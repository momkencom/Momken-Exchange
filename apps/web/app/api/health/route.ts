import { NextResponse } from 'next/server';
import { prisma, getActiveDatabaseInfo } from '@/packages/database/src/index';

export const dynamic = 'force-dynamic';

export async function GET() {
  const dbInfo = getActiveDatabaseInfo();
  const startedAt = Date.now();
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    const tenantsLoaded = await prisma.organization.count({
      where: { deletedAt: null },
    });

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
      },
      { status: 200 }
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
          error: error instanceof Error ? error.message : 'Database connection error',
        },
      },
      { status: 503 }
    );
  }
}
