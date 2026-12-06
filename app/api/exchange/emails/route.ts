import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ComposeEmailSchema } from '@/packages/validators/src/index';
import { assertSameTenant, CrossTenantAccessError } from '@/packages/database/src/tenant-guard';
import { buildSnippet, extractDomain } from '@/packages/mail-core/src/index';
import { OutboundRelayService } from '@/apps/mail-server/src/outbound-relay.service';
import { getTenantDataset } from '@/lib/exchange-store';
import type { EmailMessageView } from '@/packages/types/src/index';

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

    const relay = new OutboundRelayService({ captureStreamOnly: true });
    const relayResult = await relay.sendMail({
      organizationId: input.organizationId,
      from: senderMailbox.primaryAddress,
      fromName: senderMailbox.displayName,
      to: input.to,
      cc: input.cc,
      bcc: input.bcc,
      subject: input.subject,
      text: input.bodyText,
      html: input.bodyHtml,
      inReplyTo: input.inReplyTo,
      importance: input.importance,
    });

    const nowIso = new Date().toISOString();
    const sentMessage: EmailMessageView = {
      id: `msg_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      mailboxId: senderMailbox.id,
      folder: 'SENT',
      threadId: `thr_${crypto.randomUUID().slice(0, 8)}`,
      internetMessageId: relayResult.messageId,
      inReplyTo: input.inReplyTo,
      direction: 'OUTBOUND',
      fromAddress: senderMailbox.primaryAddress,
      fromName: senderMailbox.displayName,
      to: input.to.map((addr) => ({ address: addr })),
      cc: input.cc.map((addr) => ({ address: addr })),
      subject: input.subject,
      snippet: buildSnippet(input.bodyText),
      bodyText: input.bodyText,
      bodyHtml:
        input.bodyHtml ??
        `<p>${input.bodyText.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}</p>`,
      importance: input.importance,
      isRead: true,
      isFlagged: false,
      categories: [],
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

    dataset.messages.unshift(sentMessage);

    // Deliver internal copies if any recipient belongs to the same organization
    const tenantDomains = new Set(dataset.domains.map((d) => d.domainName.toLowerCase()));
    const allRecipients = [...input.to, ...input.cc, ...input.bcc];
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
        if (targetMbx) {
          dataset.messages.unshift({
            ...sentMessage,
            id: `msg_${crypto.randomUUID().slice(0, 8)}`,
            mailboxId: targetMbx.id,
            folder: 'INBOX',
            direction: 'INTERNAL',
            isRead: false,
          });
        }
      }
    }

    return NextResponse.json({
      message: sentMessage,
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
    messageIds: string[];
    action: 'MARK_READ' | 'MARK_UNREAD' | 'TOGGLE_FLAG' | 'MOVE_FOLDER' | 'DELETE_PERMANENT';
    targetFolder?: EmailMessageView['folder'];
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const idSet = new Set(body.messageIds ?? []);
  if (idSet.size === 0) {
    return NextResponse.json({ error: 'No messageIds supplied' }, { status: 400 });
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
      }
    }
  }

  return NextResponse.json({ updatedCount: idSet.size });
}
