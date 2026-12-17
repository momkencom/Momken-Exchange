import { NextRequest, NextResponse } from 'next/server';
import { buildProtectedResourceMetadata } from '@/apps/mcp-server/src/index';
import { resolveMcpIssuerOrigin } from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = resolveMcpIssuerOrigin(req);
  return NextResponse.json(buildProtectedResourceMetadata(origin), {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
