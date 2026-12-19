import { NextRequest, NextResponse } from 'next/server';
import { revokeMcpToken } from '@/apps/mcp-server/src/index';
import { ensureOAuthClientsHydrated, persistOAuthRuntime } from '@/lib/mcp-adapter';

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
      return NextResponse.json(
        { error: 'invalid_request', error_description: 'Missing token parameter' },
        { status: 400 }
      );
    }

    const result = revokeMcpToken(token);
    await persistOAuthRuntime();
    return NextResponse.json({ active: false, revoked: result.revoked }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'invalid_request',
        error_description: err instanceof Error ? err.message : 'Token revocation failed',
      },
      { status: 400 }
    );
  }
}
