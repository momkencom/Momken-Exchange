import { NextRequest, NextResponse } from 'next/server';
import { prisma, Prisma } from '@/packages/database/src/index';
import { generateSampleThreatIntelFeeds } from '@vanguard/mail-core';
import type { DomainReputationSummary, ThreatIntelligenceFeedItem } from '@vanguard/types';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { getDefaultOrganizationId } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';

const THREAT_INTELLIGENCE_KEY = 'threat_intelligence_feeds';
const REPUTATION_SUMMARY_KEY = 'domain_reputation_summary';

async function readThreatIntel(organizationId: string): Promise<ThreatIntelligenceFeedItem[]> {
  const row = await prisma.systemSetting.findFirst({
    where: { organizationId, key: THREAT_INTELLIGENCE_KEY },
    select: { valueJson: true },
  });
  if (!row || !Array.isArray(row.valueJson)) {
    const org = await prisma.organization.findFirst({ where: { id: organizationId }, select: { primaryDomain: true } });
    const sample = generateSampleThreatIntelFeeds(org?.primaryDomain || 'vanguard-exchange.local');
    const valueJson = sample as unknown as Prisma.InputJsonValue;
    await prisma.systemSetting.create({ data: { organizationId, key: THREAT_INTELLIGENCE_KEY, valueJson } }).catch(() => {});
    return sample;
  }
  return row.valueJson as unknown as ThreatIntelligenceFeedItem[];
}

async function readReputation(organizationId: string): Promise<DomainReputationSummary> {
  const row = await prisma.systemSetting.findFirst({
    where: { organizationId, key: REPUTATION_SUMMARY_KEY },
    select: { valueJson: true },
  });
  if (!row || !row.valueJson) {
    const org = await prisma.organization.findFirst({ where: { id: organizationId }, select: { primaryDomain: true } });
    const defaultRep: DomainReputationSummary = {
      domainName: org?.primaryDomain || 'vanguard-exchange.local',
      reputationScore: 98,
      outboundDeliveredCount: 1420,
      outboundBouncedCount: 4,
      spamComplaintRate: 0.0002,
      blocklistHitsCount: 0,
      tlsHandshakeSuccessRate: 1.0,
      dnssecActive: true,
      lastEvaluatedIso: new Date().toISOString(),
    };
    const valueJson = defaultRep as unknown as Prisma.InputJsonValue;
    await prisma.systemSetting.create({ data: { organizationId, key: REPUTATION_SUMMARY_KEY, valueJson } }).catch(() => {});
    return defaultRep;
  }
  return row.valueJson as unknown as DomainReputationSummary;
}

export async function GET(req: NextRequest) {
  try {
    const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
    const orgId = requestedOrg || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const [feeds, reputation] = await Promise.all([
      readThreatIntel(orgId),
      readReputation(orgId),
    ]);

    return NextResponse.json({
      feeds,
      reputation,
      checkedAtIso: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load threat intelligence' },
      { status: 500 }
    );
  }
}
