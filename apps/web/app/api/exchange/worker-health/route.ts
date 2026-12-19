import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { getWorkerMetrics } from '@/apps/worker/src/index';
import { resolveOutboundRelayMode } from '@/apps/mail-server/src/outbound-relay.service';
import { getDefaultOrganizationId, getTenantDataset } from '@/lib/exchange-store';
import { authorizeRouteAccess } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const requestedOrgId = req.nextUrl.searchParams.get('organizationId')?.trim() || undefined;
    const organizationId = requestedOrgId || (await getDefaultOrganizationId());
    if (!organizationId) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }
    const dataset = await getTenantDataset(organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const [outboxScheduled, queuedCount, deliveredCount, rejectedCount, quarantinedDeliveries, junkMessages] =
      await Promise.all([
        prisma.emailMessage.count({
          where: {
            organizationId,
            deletedAt: null,
            folder: { systemType: 'OUTBOX' },
          },
        }),
        prisma.mailDelivery.count({ where: { organizationId, status: 'QUEUED' } }),
        prisma.mailDelivery.count({ where: { organizationId, status: 'DELIVERED' } }),
        prisma.mailDelivery.count({ where: { organizationId, status: 'REJECTED' } }),
        prisma.mailDelivery.count({ where: { organizationId, status: 'QUARANTINED' } }),
        prisma.emailMessage.count({
          where: {
            organizationId,
            deletedAt: null,
            folder: { systemType: 'JUNK' },
          },
        }),
      ]);

    const worker = getWorkerMetrics();
    const relayMode = resolveOutboundRelayMode();

    return NextResponse.json(
      {
        organizationId,
        relayMode,
        worker: {
          ...worker,
          relayMode,
        },
        queues: {
          outboxScheduled,
          queuedDeliveries: queuedCount,
          deliveredDeliveries: deliveredCount,
          rejectedDeliveries: rejectedCount,
          quarantinedTotal: Math.max(quarantinedDeliveries, junkMessages),
        },
        checkedAtIso: new Date().toISOString(),
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load worker health metrics' },
      { status: 500 }
    );
  }
}
