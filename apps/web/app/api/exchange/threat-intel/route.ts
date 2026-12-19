import { NextRequest, NextResponse } from 'next/server';
import { prisma, Prisma } from '@/packages/database/src/index';
import type { DomainReputationSummary, ThreatIntelligenceFeedItem } from '@/packages/types/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { getDefaultOrganizationId } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';

const THREAT_INTELLIGENCE_KEY = 'threat_intelligence_feeds';

async function computeLiveReputation(organizationId: string): Promise<DomainReputationSummary> {
  const [org, domains, deliveries, quarantinedEmails] = await Promise.all([
    prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { primaryDomain: true },
    }),
    prisma.domain.findMany({
      where: { organizationId },
      select: { status: true, dkimPublicKey: true, dmarcPolicy: true, isDefault: true, domainName: true },
    }),
    prisma.mailDelivery.findMany({
      where: { organizationId, direction: { in: ['OUTBOUND', 'INTERNAL'] } },
      select: { status: true, tlsVersion: true, dkimStatus: true },
      take: 2000,
    }),
    prisma.emailMessage.count({
      where: {
        organizationId,
        deletedAt: null,
        folder: { systemType: 'JUNK' },
      },
    }),
  ]);

  const primaryDomain =
    domains.find((d) => d.isDefault)?.domainName ?? org?.primaryDomain ?? 'vanguard-exchange.local';
  const outboundDeliveredCount = deliveries.filter((d) => d.status === 'DELIVERED').length;
  const outboundBouncedCount = deliveries.filter((d) => d.status === 'REJECTED').length;
  const quarantinedCount = deliveries.filter((d) => d.status === 'QUARANTINED').length;
  const totalEvaluated = Math.max(1, outboundDeliveredCount + outboundBouncedCount + quarantinedCount);
  const tlsEnabledCount = deliveries.filter((d) => Boolean(d.tlsVersion?.startsWith('TLS'))).length;
  const tlsHandshakeSuccessRate =
    deliveries.length > 0 ? Number((tlsEnabledCount / deliveries.length).toFixed(4)) : 1;

  const spamComplaintRate = Number(
    Math.min(1, quarantinedEmails / Math.max(1, outboundDeliveredCount + quarantinedEmails)).toFixed(4)
  );
  const bounceRatio = outboundBouncedCount / totalEvaluated;
  const verifiedDomain = domains.some((d) => d.status === 'VERIFIED');
  const dkimConfigured = domains.some((d) => Boolean(d.dkimPublicKey));
  const strictDmarc = domains.some((d) => d.dmarcPolicy === 'reject' || d.dmarcPolicy === 'quarantine');

  let score = 100;
  score -= Math.round(bounceRatio * 40);
  score -= Math.round(spamComplaintRate * 30);
  if (!verifiedDomain) score -= 5;
  if (!dkimConfigured) score -= 5;
  if (!strictDmarc) score -= 3;
  const reputationScore = Math.max(0, Math.min(100, score));

  return {
    domainName: primaryDomain,
    reputationScore,
    outboundDeliveredCount,
    outboundBouncedCount,
    spamComplaintRate,
    blocklistHitsCount: 0,
    tlsHandshakeSuccessRate,
    dnssecActive: verifiedDomain && dkimConfigured,
    lastEvaluatedIso: new Date().toISOString(),
  };
}

async function readThreatIntelFromSignals(organizationId: string): Promise<ThreatIntelligenceFeedItem[]> {
  const row = await prisma.systemSetting.findFirst({
    where: { organizationId, key: THREAT_INTELLIGENCE_KEY },
    select: { valueJson: true },
  });
  const stored = Array.isArray(row?.valueJson)
    ? (row.valueJson as unknown as ThreatIntelligenceFeedItem[])
    : [];

  // Derive live threat indicators from quarantined deliveries & rejected inbound traffic
  const liveRiskDeliveries = await prisma.mailDelivery.findMany({
    where: {
      organizationId,
      status: { in: ['QUARANTINED', 'REJECTED'] },
    },
    orderBy: { processedAt: 'desc' },
    take: 25,
    select: {
      id: true,
      senderAddress: true,
      clientIp: true,
      direction: true,
      diagnosticText: true,
      status: true,
      processedAt: true,
    },
  });

  const derived: ThreatIntelligenceFeedItem[] = liveRiskDeliveries.map((d) => {
    const senderDomain = d.senderAddress.split('@')[1] || d.senderAddress;
    const isRejected = d.status === 'REJECTED';
    const tsIso = d.processedAt.toISOString();
    return {
      id: `live-${d.id}`,
      indicator: d.clientIp || senderDomain,
      indicatorType: d.clientIp ? 'IP' : 'DOMAIN',
      threatType: isRejected ? 'PHISHING' : 'SPAMBOT',
      severity: isRejected ? 'HIGH' : 'MEDIUM',
      confidenceScore: isRejected ? 92 : 78,
      sourceFeed: d.direction === 'INBOUND' ? 'Inbound SMTP Policy' : 'Outbound Relay Monitor',
      firstSeenIso: tsIso,
      lastActiveIso: tsIso,
      description: (d.diagnosticText ?? 'Flagged by mail transport policy').slice(0, 180),
    };
  });

  const seen = new Set<string>();
  const combined: ThreatIntelligenceFeedItem[] = [];
  for (const item of [...derived, ...stored]) {
    const key = `${item.indicatorType}:${item.indicator.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
  }
  return combined.slice(0, 50);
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
      readThreatIntelFromSignals(orgId),
      computeLiveReputation(orgId),
    ]);

    return NextResponse.json(
      {
        feeds,
        reputation,
        checkedAtIso: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load threat intelligence' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      organizationId?: string;
      indicator?: string;
      indicatorType?: ThreatIntelligenceFeedItem['indicatorType'];
      threatType?: ThreatIntelligenceFeedItem['threatType'];
      severity?: ThreatIntelligenceFeedItem['severity'];
      description?: string;
    } | null;

    const orgId = body?.organizationId?.trim() || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const indicator = body?.indicator?.trim();
    if (!indicator || indicator.length > 255) {
      return NextResponse.json({ error: 'A valid threat indicator is required' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const item: ThreatIntelligenceFeedItem = {
      id: `ioc-${Date.now()}`,
      indicator,
      indicatorType:
        body?.indicatorType &&
        ['IP', 'DOMAIN', 'SENDER_EMAIL', 'ATTACHMENT_HASH'].includes(body.indicatorType)
          ? body.indicatorType
          : 'DOMAIN',
      threatType:
        body?.threatType &&
        ['SPAMBOT', 'PHISHING', 'MALWARE', 'COMMAND_AND_CONTROL'].includes(body.threatType)
          ? body.threatType
          : 'PHISHING',
      severity:
        body?.severity && ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(body.severity)
          ? body.severity
          : 'HIGH',
      confidenceScore: 95,
      sourceFeed: 'Admin Watchlist',
      firstSeenIso: nowIso,
      lastActiveIso: nowIso,
      description: (body?.description?.trim() || 'Added manually by security administrator').slice(0, 240),
    };

    const existing = await prisma.systemSetting.findFirst({
      where: { organizationId: orgId, key: THREAT_INTELLIGENCE_KEY },
      select: { id: true, valueJson: true },
    });
    const prev = Array.isArray(existing?.valueJson)
      ? (existing.valueJson as unknown as ThreatIntelligenceFeedItem[])
      : [];
    const next = [item, ...prev].slice(0, 50);

    if (existing) {
      await prisma.systemSetting.update({
        where: { id: existing.id },
        data: { valueJson: next as unknown as Prisma.InputJsonValue },
      });
    } else {
      await prisma.systemSetting.create({
        data: {
          organizationId: orgId,
          key: THREAT_INTELLIGENCE_KEY,
          valueJson: next as unknown as Prisma.InputJsonValue,
        },
      });
    }

    return NextResponse.json({ ok: true, item, feeds: next }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save threat indicator' },
      { status: 500 }
    );
  }
}
