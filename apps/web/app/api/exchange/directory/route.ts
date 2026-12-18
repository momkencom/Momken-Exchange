import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { asRecord, buildTenantDomainDirectory } from '@/lib/exchange-store';
import { authenticateAnyRequest } from '@/lib/mcp-adapter';
import type { TransportRuleDescriptor } from '@/packages/mail-core/src/index';

export const dynamic = 'force-dynamic';

function timingSafeMatch(expected: string, actual: string): boolean {
  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(actual, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(req: NextRequest) {
  const configuredSecret = process.env.INGEST_SHARED_SECRET?.trim() ?? '';
  const providedSecret =
    req.headers.get('x-vanguard-ingest-secret')?.trim() ||
    req.headers.get('x-ingest-secret')?.trim() ||
    '';

  const hasValidIngestSecret =
    configuredSecret.length > 0 &&
    providedSecret.length > 0 &&
    timingSafeMatch(configuredSecret, providedSecret);

  if (!hasValidIngestSecret) {
    const auth = await authenticateAnyRequest(req);
    if (!auth.ok) {
      return NextResponse.json(
        { error: 'unauthorized', error_description: auth.error },
        { status: 401 }
      );
    }
  }

  const [directory, rules] = await Promise.all([
    buildTenantDomainDirectory(),
    prisma.transportRule.findMany({
      where: {
        isEnabled: true,
        organization: { deletedAt: null },
      },
      orderBy: { priority: 'asc' },
    }),
  ]);

  const transportRulesByOrg: Record<string, TransportRuleDescriptor[]> = {};
  for (const r of rules) {
    const cond = asRecord(r.conditionsJson);
    const act = asRecord(r.actionsJson);
    const actionType: TransportRuleDescriptor['action'] =
      act.action === 'REJECT' ||
      act.action === 'PREPEND_SUBJECT' ||
      act.action === 'TAG_EXTERNAL' ||
      act.action === 'QUARANTINE_TO_JUNK'
        ? act.action
        : 'QUARANTINE_TO_JUNK';

    const list = transportRulesByOrg[r.organizationId] ?? [];
    list.push({
      id: r.id,
      name: r.name,
      isEnabled: r.isEnabled,
      direction: (['INBOUND', 'OUTBOUND', 'ALL'].includes(r.direction)
        ? r.direction
        : 'ALL') as TransportRuleDescriptor['direction'],
      priority: r.priority,
      minSpamScore: typeof cond.minSpamScore === 'number' ? cond.minSpamScore : undefined,
      matchSubjectContains:
        typeof cond.subjectContains === 'string'
          ? cond.subjectContains
          : typeof cond.matchSubjectContains === 'string'
            ? cond.matchSubjectContains
            : undefined,
      matchSenderDomain:
        typeof cond.matchSenderDomain === 'string' ? cond.matchSenderDomain : undefined,
      action: actionType,
      actionParam:
        typeof act.tagValue === 'string'
          ? act.tagValue
          : typeof act.actionParam === 'string'
            ? act.actionParam
            : undefined,
    });
    transportRulesByOrg[r.organizationId] = list;
  }

  return NextResponse.json({
    directory,
    transportRulesByOrg,
    fetchedAt: new Date().toISOString(),
  });
}
