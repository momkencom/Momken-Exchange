import { NextRequest, NextResponse } from 'next/server';
import { getExchangeStore, getTenantDataset } from '@/lib/exchange-store';
import { NEST_DOMAIN_BOUNDARIES } from '@/apps/api/src/domain-boundaries';

export async function GET(req: NextRequest) {
  const store = getExchangeStore();
  const orgId = req.nextUrl.searchParams.get('organizationId') ?? 'org_meridian';
  const dataset = getTenantDataset(orgId);

  if (!dataset) {
    return NextResponse.json(
      { error: `Organization '${orgId}' not found or access denied.` },
      { status: 404 }
    );
  }

  const organizations = Object.values(store).map((entry) => ({
    id: entry.organization.id,
    name: entry.organization.name,
    primaryDomain: entry.organization.primaryDomain,
    plan: entry.organization.plan,
  }));

  return NextResponse.json({
    organizations,
    dataset,
    domainBoundaries: NEST_DOMAIN_BOUNDARIES,
  });
}
