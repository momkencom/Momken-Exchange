import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { EDiscoverySearchSchema } from '@/packages/validators/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { recordAuditLogDb } from '@/lib/exchange-store';
import {
  buildZipArchive,
  formatMessageAsEml,
  formatMessagesAsMbox,
  sanitizeArchiveFilename,
  type EDiscoveryExportMessage,
} from '@/lib/ediscovery-export';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = EDiscoverySearchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid eDiscovery query payload' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: input.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const startTs = input.startDate ? Date.parse(input.startDate) : NaN;
    const endTs = input.endDate ? Date.parse(input.endDate) : NaN;
    const explicitMessageIds =
      input.messageIds && input.messageIds.length > 0 ? new Set(input.messageIds) : null;

    const candidates = await prisma.emailMessage.findMany({
      where: {
        organizationId: input.organizationId,
        deletedAt: null,
        ...(explicitMessageIds ? { id: { in: Array.from(explicitMessageIds) } } : {}),
        ...(input.mailboxId && input.mailboxId !== 'ALL' ? { mailboxId: input.mailboxId } : {}),
        ...(input.holdOnly ? { mailbox: { litigationHold: true } } : {}),
        ...(!Number.isNaN(startTs) || !Number.isNaN(endTs)
          ? {
              receivedAt: {
                ...(!Number.isNaN(startTs) ? { gte: new Date(startTs) } : {}),
                ...(!Number.isNaN(endTs) ? { lte: new Date(endTs + 86_399_000) } : {}),
              },
            }
          : {}),
      },
      include: {
        mailbox: { select: { id: true, primaryAddress: true, displayName: true, litigationHold: true } },
        folder: { select: { systemType: true, name: true } },
        recipients: true,
        attachments: true,
      },
      orderBy: { receivedAt: 'desc' },
      take: 400,
    });

    const queryLower = input.query.trim().toLowerCase();
    const senderLower = input.sender?.trim().toLowerCase() || '';

    const filteredCandidates = candidates
      .filter((m) => {
        if (input.folder && m.folder.systemType !== input.folder) {
          return false;
        }
        if (senderLower) {
          const fromHay = `${m.fromAddress} ${m.fromName ?? ''}`.toLowerCase();
          if (!fromHay.includes(senderLower)) return false;
        }
        if (!explicitMessageIds && queryLower) {
          const rcptHay = m.recipients.map((r) => `${r.address} ${r.displayName ?? ''}`).join(' ');
          const attHay = m.attachments.map((a) => a.filename).join(' ');
          const fullHay = `${m.subject} ${m.fromAddress} ${m.fromName ?? ''} ${m.bodyText ?? ''} ${rcptHay} ${attHay} ${m.internetMessageId}`.toLowerCase();
          if (!fullHay.includes(queryLower)) return false;
        }
        return true;
      })
      .slice(0, input.limit);

    if (input.exportFormat !== 'JSON') {
      if (filteredCandidates.length === 0) {
        return NextResponse.json(
          { error: 'No matching messages available to export.' },
          { status: 404 }
        );
      }

      const exportRows: EDiscoveryExportMessage[] = filteredCandidates.map((m) => ({
        id: m.id,
        internetMessageId: m.internetMessageId,
        inReplyTo: m.inReplyTo,
        threadId: m.threadId ?? m.id,
        mailboxAddress: m.mailbox.primaryAddress,
        mailboxDisplayName: m.mailbox.displayName,
        litigationHold: m.mailbox.litigationHold,
        folder: m.folder.systemType,
        fromAddress: m.fromAddress,
        fromName: m.fromName,
        toAddresses: m.recipients.filter((r) => r.type === 'TO').map((r) => r.address),
        ccAddresses: m.recipients.filter((r) => r.type === 'CC').map((r) => r.address),
        subject: m.subject,
        bodyText: m.bodyText ?? '',
        bodyHtml: m.bodyHtml,
        receivedAt: m.receivedAt,
        spfResult: m.spfResult ?? 'none',
        dkimResult: m.dkimResult ?? 'none',
        dmarcResult: m.dmarcResult ?? 'none',
        attachments: m.attachments.map((a) => ({
          filename: a.filename,
          contentType: a.contentType,
          sizeBytes: a.sizeBytes,
        })),
      }));

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const actorEmail = rbac.session.email ?? 'auditor@vanguard-exchange.local';

      await recordAuditLogDb({
        organizationId: input.organizationId,
        actorEmail,
        action: `EDISCOVERY_EXPORT_${input.exportFormat}`,
        targetType: 'Organization',
        targetId: input.organizationId,
        details: `eDiscovery ${input.exportFormat} archive export of ${exportRows.length} message(s) (query="${input.query}", holdOnly=${input.holdOnly})`,
      });

      if (input.exportFormat === 'EML') {
        const first = exportRows[0];
        const eml = formatMessageAsEml(first);
        const fileName = `${sanitizeArchiveFilename(first.subject || first.id, 'message')}.eml`;
        return new NextResponse(eml, {
          status: 200,
          headers: {
            'Content-Type': 'message/rfc822; charset=utf-8',
            'Content-Disposition': `attachment; filename="${fileName}"`,
            'Cache-Control': 'no-store',
          },
        });
      }

      if (input.exportFormat === 'MBOX') {
        const mbox = formatMessagesAsMbox(exportRows);
        const fileName = `${sanitizeArchiveFilename(input.organizationId, 'tenant')}-ediscovery-${stamp}.mbox`;
        return new NextResponse(mbox, {
          status: 200,
          headers: {
            'Content-Type': 'application/mbox; charset=utf-8',
            'Content-Disposition': `attachment; filename="${fileName}"`,
            'Cache-Control': 'no-store',
          },
        });
      }

      // EML_ZIP
      const zipEntries = exportRows.map((msg, idx) => {
        const indexPrefix = String(idx + 1).padStart(3, '0');
        const slug = sanitizeArchiveFilename(msg.subject || msg.id, `msg-${idx + 1}`);
        return {
          name: `messages/${indexPrefix}-${slug}.eml`,
          content: formatMessageAsEml(msg),
        };
      });

      zipEntries.push({
        name: 'manifest.json',
        content: JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            exportedBy: actorEmail,
            organizationId: input.organizationId,
            query: input.query,
            holdOnly: input.holdOnly,
            messageCount: exportRows.length,
            messages: exportRows.map((m, idx) => ({
              archivePath: `messages/${String(idx + 1).padStart(3, '0')}-${sanitizeArchiveFilename(m.subject || m.id, `msg-${idx + 1}`)}.eml`,
              id: m.id,
              internetMessageId: m.internetMessageId,
              mailboxAddress: m.mailboxAddress,
              litigationHold: m.litigationHold,
              folder: m.folder,
              fromAddress: m.fromAddress,
              toAddresses: m.toAddresses,
              subject: m.subject,
              receivedAt:
                m.receivedAt instanceof Date ? m.receivedAt.toISOString() : m.receivedAt,
            })),
          },
          null,
          2
        ),
      });

      const zipBuffer = buildZipArchive(zipEntries);
      const zipFileName = `${sanitizeArchiveFilename(input.organizationId, 'tenant')}-ediscovery-eml-${stamp}.zip`;

      return new NextResponse(new Uint8Array(zipBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${zipFileName}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const matched = filteredCandidates.map((m) => ({
      id: m.id,
      mailboxId: m.mailboxId,
      mailboxAddress: m.mailbox.primaryAddress,
      mailboxName: m.mailbox.displayName,
      litigationHold: m.mailbox.litigationHold,
      folder: m.folder.systemType,
      internetMessageId: m.internetMessageId,
      fromAddress: m.fromAddress,
      fromName: m.fromName ?? m.fromAddress,
      toAddresses: m.recipients.filter((r) => r.type === 'TO').map((r) => r.address),
      subject: m.subject,
      snippet: m.snippet ?? '',
      receivedAt: m.receivedAt.toISOString(),
      hasAttachments: m.hasAttachments,
      attachmentNames: m.attachments.map((a) => a.filename),
      spamScore: m.spamScore,
    }));

    await recordAuditLogDb({
      organizationId: input.organizationId,
      actorEmail: rbac.session.email ?? 'auditor@vanguard-exchange.local',
      action: 'EDISCOVERY_SEARCH_RUN',
      targetType: 'Organization',
      targetId: input.organizationId,
      details: `eDiscovery search query="${input.query}" holdOnly=${input.holdOnly} returned ${matched.length} match(es)`,
    });

    return NextResponse.json({
      count: matched.length,
      results: matched,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'eDiscovery search failed' },
      { status: 500 }
    );
  }
}
