import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ComposeEmailSchema } from '@/packages/validators/src/index';
import { assertSameTenant, CrossTenantAccessError } from '@/packages/database/src/tenant-guard';
import {
  buildSnippet,
  computeThreadKey,
  evaluateMailboxInboxRules,
  expandDistributionGroups,
  findMailboxOwnedDraft,
  extractDomain,
} from '@/packages/mail-core/src/index';
import { OutboundRelayService } from '@/apps/mail-server/src/outbound-relay.service';
import { getTenantDataset } from '@/lib/exchange-store';
import type { EmailMessageView, SystemFolderType } from '@/packages/types/src/index';

function sanitizeBasicHtml(rawHtml: string): string {
  return rawHtml
    .replace(/<(script|iframe|object|embed|style|link|meta|base|form)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|style|link|meta|base|form)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data):[^"']*\2/gi, '$1="#"');
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ComposeEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid compose payload' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const senderMailbox = dataset.mailboxes.find((m) => m.id === input.fromMailboxId);
    if (!senderMailbox) {
      return NextResponse.json({ error: 'Sender mailbox not found in tenant' }, { status: 404 });
    }

    assertSameTenant(
      { organizationId: input.organizationId },
      senderMailbox.organizationId,
      'Mailbox'
    );

    const nowIso = new Date().toISOString();
    const prefs = dataset.mailboxPreferences.find((p) => p.mailboxId === senderMailbox.id);

    let effectiveBodyText = input.bodyText;
    if (
      input.actionMode !== 'DRAFT' &&
      input.appendSignature &&
      prefs?.autoAppendSignature &&
      prefs.signatureText.trim() &&
      !effectiveBodyText.includes(prefs.signatureText.trim())
    ) {
      effectiveBodyText = `${effectiveBodyText.trimEnd()}\n\n--\n${prefs.signatureText.trim()}`;
    }

    const safeHtml = input.bodyHtml
      ? sanitizeBasicHtml(input.bodyHtml)
      : `<p>${effectiveBodyText
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\n/g, '<br/>')}</p>`;

    // Handle Saving/Updating Drafts directly without transmitting over SMTP
    if (input.actionMode === 'DRAFT') {
      if (input.draftMessageId) {
        const existingDraft = findMailboxOwnedDraft(
          dataset.messages,
          input.draftMessageId,
          senderMailbox.id
        );
        if (!existingDraft) {
          return NextResponse.json({ error: 'Draft not found in this mailbox' }, { status: 404 });
        }
        existingDraft.to = input.to.map((addr) => ({ address: addr }));
        existingDraft.cc = input.cc.map((addr) => ({ address: addr }));
        existingDraft.bcc = input.bcc.map((addr) => ({ address: addr }));
        existingDraft.subject = input.subject.trim() || '(Draft)';
        existingDraft.bodyText = effectiveBodyText;
        existingDraft.bodyHtml = safeHtml;
        existingDraft.snippet = buildSnippet(effectiveBodyText || '(Empty draft)');
        existingDraft.importance = input.importance;
        existingDraft.readReceiptRequested = input.readReceiptRequested;
        existingDraft.receivedAt = nowIso;
        if (input.attachments.length > 0) {
          existingDraft.hasAttachments = true;
          existingDraft.attachments = input.attachments.map((a, idx) => ({
            id: `att_${crypto.randomUUID().slice(0, 6)}_${idx}`,
            filename: a.filename,
            contentType: a.contentType,
            sizeBytes: a.sizeBytes,
            scanStatus: 'CLEAN',
          }));
        }
        return NextResponse.json({ message: existingDraft, draftSaved: true });
      }

      const draftMsg: EmailMessageView = {
        id: `msg_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: input.organizationId,
        mailboxId: senderMailbox.id,
        folder: 'DRAFTS',
        threadId: `thr_${crypto.randomUUID().slice(0, 8)}`,
        internetMessageId: `<draft-${crypto.randomUUID().slice(0, 8)}@${dataset.organization.primaryDomain}>`,
        inReplyTo: input.inReplyTo,
        direction: 'OUTBOUND',
        fromAddress: senderMailbox.primaryAddress,
        fromName: senderMailbox.displayName,
        to: input.to.map((addr) => ({ address: addr })),
        cc: input.cc.map((addr) => ({ address: addr })),
        bcc: input.bcc.map((addr) => ({ address: addr })),
        subject: input.subject.trim() || '(Draft)',
        snippet: buildSnippet(effectiveBodyText || '(Empty draft)'),
        bodyText: effectiveBodyText,
        bodyHtml: safeHtml,
        importance: input.importance,
        isRead: true,
        isFlagged: false,
        categories: ['Draft'],
        readReceiptRequested: input.readReceiptRequested,
        hasAttachments: input.attachments.length > 0,
        attachments: input.attachments.map((a, idx) => ({
          id: `att_${crypto.randomUUID().slice(0, 6)}_${idx}`,
          filename: a.filename,
          contentType: a.contentType,
          sizeBytes: a.sizeBytes,
          scanStatus: 'CLEAN',
        })),
        spfResult: 'pass',
        dkimResult: 'pass',
        dmarcResult: 'pass',
        spamScore: 0,
        receivedAt: nowIso,
      };
      dataset.messages.unshift(draftMsg);
      return NextResponse.json({ message: draftMsg, draftSaved: true });
    }

    // Validate draft ownership up front, but retain the draft until scheduling or relay succeeds.
    const sourceDraftToRemove = input.draftMessageId
      ? findMailboxOwnedDraft(dataset.messages, input.draftMessageId, senderMailbox.id)
      : undefined;
    if (input.draftMessageId && !sourceDraftToRemove) {
      return NextResponse.json({ error: 'Draft not found in this mailbox' }, { status: 404 });
    }

    // Expand Distribution Lists in To / Cc / Bcc
    const expandedTo = expandDistributionGroups({
      recipients: input.to,
      groups: dataset.distributionGroups,
    });
    const expandedCc = expandDistributionGroups({
      recipients: input.cc,
      groups: dataset.distributionGroups,
    });
    const expandedBcc = expandDistributionGroups({
      recipients: input.bcc,
      groups: dataset.distributionGroups,
    });

    // Scheduled Send goes to OUTBOX + QUEUED delivery status
    if (input.actionMode === 'SCHEDULED' && input.scheduledAt) {
      const queuedId = `<queued-${crypto.randomUUID().slice(0, 8)}@${dataset.organization.primaryDomain}>`;
      const outboxMsg: EmailMessageView = {
        id: `msg_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: input.organizationId,
        mailboxId: senderMailbox.id,
        folder: 'OUTBOX',
        threadId: input.inReplyTo
          ? (dataset.messages.find((m) => m.internetMessageId === input.inReplyTo)?.threadId ??
            `thr_${computeThreadKey(input.subject, input.inReplyTo)}`)
          : `thr_${computeThreadKey(input.subject)}`,
        internetMessageId: queuedId,
        inReplyTo: input.inReplyTo,
        direction: 'OUTBOUND',
        fromAddress: senderMailbox.primaryAddress,
        fromName: senderMailbox.displayName,
        to: input.to.map((addr) => ({ address: addr })),
        cc: input.cc.map((addr) => ({ address: addr })),
        bcc: input.bcc.map((addr) => ({ address: addr })),
        subject: input.subject,
        snippet: buildSnippet(effectiveBodyText),
        bodyText: effectiveBodyText,
        bodyHtml: safeHtml,
        importance: input.importance,
        isRead: true,
        isFlagged: false,
        categories: ['Scheduled'],
        scheduledAt: input.scheduledAt,
        readReceiptRequested: input.readReceiptRequested,
        hasAttachments: input.attachments.length > 0,
        attachments: input.attachments.map((a, idx) => ({
          id: `att_${crypto.randomUUID().slice(0, 6)}_${idx}`,
          filename: a.filename,
          contentType: a.contentType,
          sizeBytes: a.sizeBytes,
          scanStatus: 'CLEAN',
        })),
        spfResult: 'pass',
        dkimResult: 'pass',
        dmarcResult: 'pass',
        spamScore: 0,
        receivedAt: nowIso,
      };
      dataset.messages.unshift(outboxMsg);
      for (const rcpt of [
        ...expandedTo.expandedAddresses,
        ...expandedCc.expandedAddresses,
        ...expandedBcc.expandedAddresses,
      ]) {
        dataset.deliveries.unshift({
          id: `del_${crypto.randomUUID().slice(0, 8)}`,
          organizationId: input.organizationId,
          internetMessageId: queuedId,
          direction: 'OUTBOUND',
          senderAddress: senderMailbox.primaryAddress,
          recipientAddress: rcpt,
          smtpStatusCode: 250,
          status: 'QUEUED',
          diagnosticText: `250 2.0.0 QUEUED — Scheduled delivery at ${input.scheduledAt}`,
          processedAt: nowIso,
        });
      }
      if (sourceDraftToRemove) {
        dataset.messages = dataset.messages.filter((message) => message !== sourceDraftToRemove);
      }
      return NextResponse.json({ message: outboxMsg, scheduled: true });
    }

    const allRecipients = Array.from(
      new Set([
        ...expandedTo.expandedAddresses,
        ...expandedCc.expandedAddresses,
        ...expandedBcc.expandedAddresses,
      ])
    );

    const relay = new OutboundRelayService({ captureStreamOnly: true });
    const relayResult = await relay.sendMail({
      organizationId: input.organizationId,
      from: senderMailbox.primaryAddress,
      fromName: senderMailbox.displayName,
      to: expandedTo.expandedAddresses,
      cc: expandedCc.expandedAddresses,
      bcc: expandedBcc.expandedAddresses,
      subject: input.subject,
      text: effectiveBodyText,
      html: safeHtml,
      inReplyTo: input.inReplyTo,
      importance: input.importance,
    });

    const parentThread = input.inReplyTo
      ? dataset.messages.find((m) => m.internetMessageId === input.inReplyTo)?.threadId
      : undefined;
    const threadId = parentThread ?? `thr_${computeThreadKey(input.subject, input.inReplyTo)}`;

    const sentMessage: EmailMessageView = {
      id: `msg_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      mailboxId: senderMailbox.id,
      folder: 'SENT',
      threadId,
      internetMessageId: relayResult.messageId,
      inReplyTo: input.inReplyTo,
      direction: 'OUTBOUND',
      fromAddress: senderMailbox.primaryAddress,
      fromName: senderMailbox.displayName,
      to: input.to.map((addr) => ({ address: addr })),
      cc: input.cc.map((addr) => ({ address: addr })),
      bcc: input.bcc.map((addr) => ({ address: addr })),
      subject: input.subject,
      snippet: buildSnippet(effectiveBodyText),
      bodyText: effectiveBodyText,
      bodyHtml: safeHtml,
      importance: input.importance,
      isRead: true,
      isFlagged: false,
      categories: [],
      readReceiptRequested: input.readReceiptRequested,
      hasAttachments: input.attachments.length > 0,
      attachments: input.attachments.map((a, idx) => ({
        id: `att_${crypto.randomUUID().slice(0, 6)}_${idx}`,
        filename: a.filename,
        contentType: a.contentType,
        sizeBytes: a.sizeBytes,
        scanStatus: 'CLEAN',
      })),
      spfResult: 'pass',
      dkimResult: 'pass',
      dmarcResult: 'pass',
      spamScore: 0,
      receivedAt: nowIso,
    };

    if (sourceDraftToRemove) {
      dataset.messages = dataset.messages.filter((message) => message !== sourceDraftToRemove);
    }
    dataset.messages.unshift(sentMessage);

    const tenantDomains = new Set(dataset.domains.map((d) => d.domainName.toLowerCase()));
    const deliveredMailboxIds = new Set<string>();

    for (const rcpt of allRecipients) {
      const domain = extractDomain(rcpt);
      const isInternal = tenantDomains.has(domain);

      dataset.deliveries.unshift({
        id: `del_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: input.organizationId,
        internetMessageId: relayResult.messageId,
        direction: isInternal ? 'INTERNAL' : 'OUTBOUND',
        senderAddress: senderMailbox.primaryAddress,
        recipientAddress: rcpt,
        smtpStatusCode: 250,
        status: 'DELIVERED',
        diagnosticText: isInternal
          ? '250 2.0.0 OK — Delivered internally within tenant boundary'
          : '250 2.0.0 OK — Signed with DKIM and queued for outbound SMTP relay',
        processedAt: nowIso,
      });

      if (isInternal) {
        const targetMbx = dataset.mailboxes.find(
          (m) =>
            m.primaryAddress.toLowerCase() === rcpt.toLowerCase() ||
            m.aliases.some((al) => al.toLowerCase() === rcpt.toLowerCase())
        );
        if (targetMbx && !deliveredMailboxIds.has(targetMbx.id)) {
          deliveredMailboxIds.add(targetMbx.id);
          const ruleResult = evaluateMailboxInboxRules({
            mailboxId: targetMbx.id,
            senderAddress: senderMailbox.primaryAddress,
            subject: input.subject,
            currentFolder: 'INBOX',
            rules: dataset.mailboxRules,
          });

          // Internal copy masks BCC headers unless target is the sender
          dataset.messages.unshift({
            ...sentMessage,
            id: `msg_${crypto.randomUUID().slice(0, 8)}`,
            mailboxId: targetMbx.id,
            bcc: undefined,
            folder: ruleResult.targetFolder,
            customFolderName: ruleResult.customFolderName,
            categories: ruleResult.categoriesToAdd,
            direction: 'INTERNAL',
            isRead: ruleResult.markAsRead,
          });

          // Trigger Automatic Reply (Out-of-Office) back to sender if enabled
          const rcptPrefs = dataset.mailboxPreferences.find((p) => p.mailboxId === targetMbx.id);
          if (rcptPrefs?.oofEnabled && targetMbx.id !== senderMailbox.id) {
            dataset.messages.unshift({
              id: `msg_${crypto.randomUUID().slice(0, 8)}`,
              organizationId: input.organizationId,
              mailboxId: senderMailbox.id,
              folder: 'INBOX',
              threadId,
              internetMessageId: `<oof-${crypto.randomUUID().slice(0, 8)}@${domain}>`,
              inReplyTo: relayResult.messageId,
              direction: 'INTERNAL',
              fromAddress: targetMbx.primaryAddress,
              fromName: targetMbx.displayName,
              to: [{ address: senderMailbox.primaryAddress, name: senderMailbox.displayName }],
              cc: [],
              subject: `${rcptPrefs.oofSubject}: ${input.subject}`,
              snippet: buildSnippet(rcptPrefs.oofMessage),
              bodyText: rcptPrefs.oofMessage,
              bodyHtml: `<p>${rcptPrefs.oofMessage.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`,
              importance: 'NORMAL',
              isRead: false,
              isFlagged: false,
              categories: ['Auto-Reply'],
              hasAttachments: false,
              attachments: [],
              spfResult: 'pass',
              dkimResult: 'pass',
              dmarcResult: 'pass',
              spamScore: 0,
              receivedAt: nowIso,
            });
          }
        }
      }
    }

    if (deliveredMailboxIds.size > 0) {
      dataset.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: input.organizationId,
        audience: 'USER',
        category: 'MAIL',
        title: input.subject,
        body: `Delivered internally to ${deliveredMailboxIds.size} tenant mailbox(es)`,
        isRead: false,
        createdAt: nowIso,
      });
    }

    return NextResponse.json({
      message: sentMessage,
      expandedRecipientsCount: allRecipients.length,
      matchedGroups: [
        ...expandedTo.matchedGroups,
        ...expandedCc.matchedGroups,
        ...expandedBcc.matchedGroups,
      ],
      rawMimePreview: relayResult.rawMimePreview,
    });
  } catch (err) {
    if (err instanceof CrossTenantAccessError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to send email' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    messageIds?: string[];
    action:
      | 'MARK_READ'
      | 'MARK_UNREAD'
      | 'TOGGLE_FLAG'
      | 'MOVE_FOLDER'
      | 'MOVE_CUSTOM_FOLDER'
      | 'ADD_CATEGORY'
      | 'REMOVE_CATEGORY'
      | 'DELETE_PERMANENT'
      | 'DISPATCH_SCHEDULED'
      | 'EMPTY_FOLDER';
    targetFolder?: SystemFolderType;
    customFolderName?: string;
    category?: string;
    mailboxId?: string;
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  if (body.action === 'EMPTY_FOLDER') {
    const folderToEmpty = body.targetFolder;
    if (folderToEmpty !== 'JUNK' && folderToEmpty !== 'DELETED') {
      return NextResponse.json(
        { error: 'EMPTY_FOLDER only permitted for JUNK or DELETED folders' },
        { status: 400 }
      );
    }
    const before = dataset.messages.length;
    dataset.messages = dataset.messages.filter((m) => {
      if (m.folder !== folderToEmpty) return true;
      if (body.mailboxId && body.mailboxId !== 'ALL' && m.mailboxId !== body.mailboxId) {
        return true;
      }
      return false;
    });
    return NextResponse.json({ updatedCount: before - dataset.messages.length });
  }

  const idSet = new Set(body.messageIds ?? []);
  if (idSet.size === 0) {
    return NextResponse.json({ error: 'No messageIds supplied' }, { status: 400 });
  }

  if (body.action === 'DISPATCH_SCHEDULED') {
    const nowIso = new Date().toISOString();
    let dispatched = 0;
    const tenantDomains = new Set(dataset.domains.map((d) => d.domainName.toLowerCase()));
    const relay = new OutboundRelayService({ captureStreamOnly: true });

    for (const msg of dataset.messages) {
      if (!idSet.has(msg.id) || msg.folder !== 'OUTBOX') continue;

      const relayResult = await relay.sendMail({
        organizationId: dataset.organization.id,
        from: msg.fromAddress,
        fromName: msg.fromName,
        to: msg.to.map((r) => r.address),
        cc: msg.cc.map((r) => r.address),
        bcc: msg.bcc?.map((r) => r.address),
        subject: msg.subject,
        text: msg.bodyText,
        html: msg.bodyHtml,
        inReplyTo: msg.inReplyTo,
        importance: msg.importance,
      });

      msg.folder = 'SENT';
      msg.scheduledAt = undefined;
      msg.categories = msg.categories.filter((c) => c !== 'Scheduled');
      msg.receivedAt = nowIso;
      msg.internetMessageId = relayResult.messageId;
      dispatched += 1;

      const allRcpts = [
        ...msg.to.map((r) => r.address),
        ...msg.cc.map((r) => r.address),
        ...(msg.bcc ?? []).map((r) => r.address),
      ];
      for (const rcpt of allRcpts) {
        const isInternal = tenantDomains.has(extractDomain(rcpt));
        dataset.deliveries.unshift({
          id: `del_${crypto.randomUUID().slice(0, 8)}`,
          organizationId: dataset.organization.id,
          internetMessageId: relayResult.messageId,
          direction: isInternal ? 'INTERNAL' : 'OUTBOUND',
          senderAddress: msg.fromAddress,
          recipientAddress: rcpt,
          smtpStatusCode: 250,
          status: 'DELIVERED',
          diagnosticText: '250 2.0.0 OK — Scheduled message dispatched immediately',
          processedAt: nowIso,
        });
      }
    }

    return NextResponse.json({ updatedCount: dispatched });
  }

  if (body.action === 'DELETE_PERMANENT') {
    dataset.messages = dataset.messages.filter((m) => !idSet.has(m.id));
  } else {
    for (const msg of dataset.messages) {
      if (!idSet.has(msg.id)) continue;
      if (body.action === 'MARK_READ') msg.isRead = true;
      if (body.action === 'MARK_UNREAD') msg.isRead = false;
      if (body.action === 'TOGGLE_FLAG') msg.isFlagged = !msg.isFlagged;
      if (body.action === 'MOVE_FOLDER' && body.targetFolder) {
        msg.folder = body.targetFolder;
        if (body.targetFolder !== 'CUSTOM') {
          msg.customFolderName = undefined;
        }
      }
      if (body.action === 'MOVE_CUSTOM_FOLDER' && body.customFolderName) {
        msg.folder = 'CUSTOM';
        msg.customFolderName = body.customFolderName;
      }
      if (body.action === 'ADD_CATEGORY' && body.category?.trim()) {
        const cat = body.category.trim();
        if (!msg.categories.includes(cat)) {
          msg.categories = [...msg.categories, cat];
        }
      }
      if (body.action === 'REMOVE_CATEGORY' && body.category?.trim()) {
        const cat = body.category.trim();
        msg.categories = msg.categories.filter((c) => c !== cat);
      }
    }
  }

  return NextResponse.json({ updatedCount: idSet.size });
}
