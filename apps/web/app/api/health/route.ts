import { NextResponse } from 'next/server';
import { getExchangeStore } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const store = getExchangeStore();
  const organizations = Object.values(store);

  return NextResponse.json(
    {
      status: 'ok',
      service: 'vanguard-web',
      timestampIso: new Date().toISOString(),
      tenantsLoaded: organizations.length,
    },
    { status: 200 }
  );
}
