import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { EDiscoverySearchSchema } from '@/packages/validators/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { recordAuditLogDb } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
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

    const candidates = await prisma.emailMessage.findMany({
      where: {
        organizationId: input.organizationId,
        deletedAt: null,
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

    const matched = candidates
      .filter((m) => {
        if (input.folder && m.folder.systemType !== input.folder) {
          return false;
        }
        if (senderLower) {
          const fromHay = `${m.fromAddress} ${m.fromName ?? ''}`.toLowerCase();
          if (!fromHay.includes(senderLower)) return false;
        }
        if (queryLower) {
          const rcptHay = m.recipients.map((r) => `${r.address} ${r.displayName ?? ''}`).join(' ');
          const attHay = m.attachments.map((a) => a.filename).join(' ');
          const fullHay = `${m.subject} ${m.fromAddress} ${m.fromName ?? ''} ${m.bodyText ?? ''} ${rcptHay} ${attHay} ${m.internetMessageId}`.toLowerCase();
          if (!fullHay.includes(queryLower)) return false;
        }
        return true;
      })
      .slice(0, input.limit)
      .map((m) => ({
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
