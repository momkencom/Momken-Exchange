import { NextRequest, NextResponse } from 'next/server';
import { verifyMcpBearerToken } from '@/apps/mcp-server/src/index';
import { ensureOAuthClientsHydrated } from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    await ensureOAuthClientsHydrated();
    const contentType = req.headers.get('content-type') ?? '';
    let token = '';

    if (contentType.includes('application/x-www-form-urlencoded')) {
      const form = new URLSearchParams(await req.text());
      token = form.get('token') ?? '';
    } else {
      const body = (await req.json()) as { token?: string };
      token = body.token ?? '';
    }

    if (!token) {
      return NextResponse.json({ active: false }, { status: 200 });
    }

    const verified = verifyMcpBearerToken(`Bearer ${token}`);
    if (!verified.ok) {
      return NextResponse.json({ active: false }, { status: 200 });
    }

    return NextResponse.json(
      {
        active: true,
        sub: verified.token.sub,
        org: verified.token.org,
        client_id: verified.token.clientId,
        scope: verified.token.scopes.join(' '),
        exp: verified.token.exp,
        iat: verified.token.iat,
        iss: verified.token.iss,
        aud: verified.token.aud,
        jti: verified.token.jti,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch {
    return NextResponse.json({ active: false }, { status: 200 });
  }
}
