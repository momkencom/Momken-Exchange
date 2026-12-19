import { NextRequest, NextResponse } from 'next/server';
import { getTenantDataset, listOrganizations } from '@/lib/exchange-store';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { NEST_DOMAIN_BOUNDARIES } from '@/apps/api/src/domain-boundaries';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const organizations = await listOrganizations();
  const requestedOrgId = req.nextUrl.searchParams.get('organizationId')?.trim();
  const targetOrgId = requestedOrgId || organizations[0]?.id;

  if (!targetOrgId) {
    return NextResponse.json(
      { error: 'System is not initialized yet. Run /setup first.', organizations: [] },
      { status: 404 }
    );
  }

  const rbac = await authorizeRouteAccess({
    req,
    organizationId: targetOrgId,
    allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
    enforceCsrf: false,
  });
  if (!rbac.ok) {
    return NextResponse.json({ error: rbac.error }, { status: rbac.status });
  }

  const dataset = await getTenantDataset(targetOrgId);
  if (!dataset) {
    return NextResponse.json(
      { error: `Organization '${targetOrgId}' not found or access denied.` },
      { status: 404 }
    );
  }

  return NextResponse.json({
    organizations,
    dataset,
    domainBoundaries: NEST_DOMAIN_BOUNDARIES,
  });
}
