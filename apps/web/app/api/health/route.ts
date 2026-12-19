import { NextResponse } from 'next/server';
import { prisma, getActiveDatabaseInfo } from '@/packages/database/src/index';
import { resolveOutboundRelayMode } from '@/apps/mail-server/src/outbound-relay.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  const dbInfo = getActiveDatabaseInfo();
  const startedAt = Date.now();
  const isProd = process.env.NODE_ENV === 'production';

  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    const [tenantsLoaded, activeDomains, queuedDeliveries] = await Promise.all([
      prisma.organization.count({ where: { deletedAt: null } }),
      prisma.domain.count({ where: { status: 'VERIFIED' } }),
      prisma.mailDelivery.count({ where: { status: 'QUEUED' } }),
    ]);

    return NextResponse.json(
      {
        status: 'ok',
        service: 'vanguard-web',
        timestampIso: new Date().toISOString(),
        tenantsLoaded,
        setupCompleted: tenantsLoaded > 0,
        database: {
          connected: true,
          provider: dbInfo.provider,
          latencyMs: Date.now() - startedAt,
        },
        transport: {
          relayMode: resolveOutboundRelayMode(),
          verifiedDomains: activeDomains,
          queuedDeliveries,
          ingestSecretConfigured: Boolean(process.env.INGEST_SHARED_SECRET?.trim()),
          mfaKeyConfigured: Boolean(process.env.MFA_ENCRYPTION_KEY?.trim()),
          dkimKeyConfigured: Boolean(process.env.DKIM_PRIVATE_KEY?.trim()),
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        status: 'degraded',
        service: 'vanguard-web',
        timestampIso: new Date().toISOString(),
        tenantsLoaded: 0,
        setupCompleted: false,
        database: {
          connected: false,
          provider: dbInfo.provider,
          ...(isProd
            ? { error: 'Database connectivity check failed' }
            : { error: error instanceof Error ? error.message : 'Database connection error' }),
        },
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
