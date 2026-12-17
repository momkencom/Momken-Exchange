import { NextRequest, NextResponse } from 'next/server';
import { buildAuthorizationServerMetadata } from '@/apps/mcp-server/src/index';
import { resolveMcpIssuerOrigin } from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = resolveMcpIssuerOrigin(req);
  return NextResponse.json(buildAuthorizationServerMetadata(origin), {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
