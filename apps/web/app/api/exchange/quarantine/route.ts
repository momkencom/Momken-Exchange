import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import {
  QuarantineActionSchema,
  QuarantineQuerySchema,
} from '@/packages/validators/src/index';
import {
  releaseQuarantinedMessageDb,
  rejectQuarantinedMessageDb,
} from '@/apps/web/lib/exchange-mutations';
import { sanitizeHtmlContent } from '@/lib/attachment-storage';
import { authorizeRouteAccess } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const parsedQuery = QuarantineQuerySchema.safeParse({
      organizationId: searchParams.get('organizationId') ?? '',
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        { error: parsedQuery.error.issues[0]?.message ?? 'organizationId is required' },
        { status: 400 }
      );
    }

    const { organizationId } = parsedQuery.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    // Fetch ALL JUNK folders across every mailbox in the tenant (fixes multi-mailbox bug)
    const junkFolders = await prisma.folder.findMany({
      where: { organizationId, systemType: 'JUNK' },
      select: { id: true },
    });
    const junkFolderIds = junkFolders.map((f) => f.id);
    const junkFolderIdSet = new Set(junkFolderIds);

    // Fetch candidates cleanly across both SQLite and PostgreSQL without fragile JSON string_contains
    const messages = await prisma.emailMessage.findMany({
      where: {
        organizationId,
        deletedAt: null,
      },
      include: {
        mailbox: true,
        recipients: true,
        attachments: true,
      },
      orderBy: { receivedAt: 'desc' },
      take: 250,
    });

    const quarantinedRows = messages.filter((m) => {
      if (junkFolderIdSet.has(m.folderId)) return true;
      const cats = Array.isArray(m.categoriesJson) ? (m.categoriesJson as string[]) : [];
      if (cats.some((c) => typeof c === 'string' && c.toLowerCase() === 'quarantined')) {
        return true;
      }
      return m.dmarcResult === 'fail';
    });

    // Query recent quarantined mail deliveries for rich SMTP transcripts & diagnostics
    const deliveries = await prisma.mailDelivery.findMany({
      where: {
        organizationId,
        status: 'QUARANTINED',
      },
      orderBy: { processedAt: 'desc' },
      take: 100,
    });

    const deliveryByMsgId = new Map(
      deliveries.filter((d) => d.messageId).map((d) => [d.messageId as string, d])
    );
    const deliveryByInternetId = new Map(
      deliveries.map((d) => [d.internetMessageId, d])
    );

    const quarantinedItems = quarantinedRows.slice(0, 100).map((m) => {
      const delivery =
        deliveryByMsgId.get(m.id) ??
        (m.internetMessageId ? deliveryByInternetId.get(m.internetMessageId) : undefined);
      const categories = Array.isArray(m.categoriesJson) ? (m.categoriesJson as string[]) : [];
      const to = m.recipients
        .filter((r) => r.type === 'TO')
        .map((r) => ({ address: r.address, name: r.displayName ?? undefined }));
      const cc = m.recipients
        .filter((r) => r.type === 'CC')
        .map((r) => ({ address: r.address, name: r.displayName ?? undefined }));

      const transcript = Array.isArray(delivery?.smtpTranscriptJson)
        ? (delivery.smtpTranscriptJson as string[])
        : [];

      return {
        id: m.id,
        internetMessageId: m.internetMessageId,
        mailboxId: m.mailboxId,
        mailboxAddress: m.mailbox?.primaryAddress ?? '',
        mailboxName: m.mailbox?.displayName ?? '',
        fromAddress: m.fromAddress,
        fromName: m.fromName ?? m.fromAddress,
        to,
        cc,
        subject: m.subject,
        snippet: m.snippet ?? '',
        bodyText: m.bodyText ?? '',
        bodyHtml: m.bodyHtml ? sanitizeHtmlContent(m.bodyHtml) : '',
        receivedAt: m.receivedAt.toISOString(),
        spfResult: m.spfResult ?? 'none',
        dkimResult: m.dkimResult ?? 'none',
        dmarcResult: m.dmarcResult ?? 'none',
        spamScore: m.spamScore ?? 0,
        hasAttachments: m.hasAttachments,
        attachmentCount: m.attachments.length,
        attachments: m.attachments.map((att) => ({
          id: att.id,
          filename: att.filename,
          contentType: att.contentType,
          sizeBytes: att.sizeBytes,
          scanStatus: att.scanStatus as 'CLEAN' | 'QUARANTINED',
        })),
        categories,
        diagnosticText:
          delivery?.diagnosticText ?? 'Flagged by inbound gateway policy evaluation',
        clientIp: delivery?.clientIp ?? 'Unknown',
        tlsVersion: delivery?.tlsVersion ?? 'TLSv1.3',
        heloHost: delivery?.heloHost ?? '',
        smtpTranscript: transcript,
        rawMimePreview: delivery?.rawMimePreview ?? '',
      };
    });

    return NextResponse.json({
      count: quarantinedItems.length,
      quarantinedMessages: quarantinedItems,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load quarantine queue';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = QuarantineActionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid quarantine action payload' },
        { status: 400 }
      );
    }

    const { organizationId, messageId, messageIds, action, targetFolder, reason, actorEmail } =
      parsed.data;

    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }
    const effectiveActor = rbac.session.email ?? actorEmail ?? 'admin@vanguard-exchange.local';

    const targetIds = Array.from(
      new Set([...(messageId ? [messageId] : []), ...(messageIds ?? [])])
    );

    const processed: Array<{ messageId: string; status: string }> = [];
    const failed: Array<{ messageId: string; error: string }> = [];

    for (const id of targetIds) {
      try {
        if (action === 'RELEASE') {
          await releaseQuarantinedMessageDb({
            organizationId,
            messageId: id,
            targetFolder: targetFolder ?? 'INBOX',
            actorEmail: effectiveActor,
          });
          processed.push({ messageId: id, status: 'RELEASED' });
        } else {
          await rejectQuarantinedMessageDb({
            organizationId,
            messageId: id,
            reason: reason ?? 'Rejected by security administrator',
            actorEmail: effectiveActor,
          });
          processed.push({ messageId: id, status: 'REJECTED' });
        }
      } catch (err) {
        failed.push({
          messageId: id,
          error: err instanceof Error ? err.message : 'Action failed',
        });
      }
    }

    if (processed.length === 0 && failed.length > 0) {
      return NextResponse.json(
        { error: failed[0].error, processed, failed },
        { status: failed[0].error.includes('not found') ? 404 : 400 }
      );
    }

    return NextResponse.json({
      success: true,
      action: action === 'RELEASE' ? 'RELEASED' : 'REJECTED',
      processedCount: processed.length,
      failedCount: failed.length,
      processed,
      failed,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal quarantine action failure';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
