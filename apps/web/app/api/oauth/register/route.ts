import { NextRequest, NextResponse } from 'next/server';
import { getOAuthClientRecord, registerDynamicOAuthClient } from '@/apps/mcp-server/src/index';
import { savePersistedOAuthClient } from '@/lib/exchange-store';
import { ensureOAuthClientsHydrated } from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    await ensureOAuthClientsHydrated();
    const body = (await req.json()) as {
      client_name?: string;
      redirect_uris?: string[];
      scope?: string;
      token_endpoint_auth_method?: 'none' | 'client_secret_post' | 'client_secret_basic';
    };

    const result = registerDynamicOAuthClient({
      clientName: body.client_name ?? '',
      redirectUris: Array.isArray(body.redirect_uris) ? body.redirect_uris : [],
      tokenEndpointAuthMethod: body.token_endpoint_auth_method,
      scopes: body.scope ? body.scope.split(/[\s,]+/).filter(Boolean) : undefined,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: 'invalid_client_metadata',
          error_description: result.error,
        },
        { status: result.status }
      );
    }

    const fullRecord = getOAuthClientRecord(result.client.client_id);
    if (fullRecord) {
      await savePersistedOAuthClient(fullRecord as unknown as Record<string, unknown>);
    }

    return NextResponse.json(result.client, {
      status: 201,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'invalid_client_metadata',
        error_description:
          err instanceof Error ? err.message : 'Invalid dynamic client registration payload',
      },
      { status: 400 }
    );
  }
}
