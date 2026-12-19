import { NextRequest, NextResponse } from 'next/server';
import { exchangeOAuthToken } from '@/apps/mcp-server/src/index';
import { getDefaultOrganizationId } from '@/lib/exchange-store';
import {
  ensureOAuthClientsHydrated,
  persistOAuthRuntime,
  resolveMcpIssuerOrigin,
} from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

function parseBasicClientCredentials(authHeader: string | null): {
  client_id?: string;
  client_secret?: string;
} {
  if (!authHeader || !authHeader.startsWith('Basic ')) {
    return {};
  }
  try {
    const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    if (sep <= 0) return {};
    return {
      client_id: decodeURIComponent(decoded.slice(0, sep)),
      client_secret: decodeURIComponent(decoded.slice(sep + 1)),
    };
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureOAuthClientsHydrated();
    const contentType = req.headers.get('content-type') ?? '';
    const params: Record<string, string | undefined> = {};

    if (contentType.includes('application/x-www-form-urlencoded')) {
      const formText = await req.text();
      const sp = new URLSearchParams(formText);
      sp.forEach((value, key) => {
        params[key] = value;
      });
    } else {
      const json = (await req.json()) as Record<string, unknown>;
      for (const [k, v] of Object.entries(json)) {
        if (typeof v === 'string') {
          params[k] = v;
        }
      }
    }

    const basicCreds = parseBasicClientCredentials(req.headers.get('authorization'));
    const issuer = resolveMcpIssuerOrigin(req);
    const defaultOrganizationId =
      params.grant_type === 'client_credentials' && !params.organization_id
        ? (await getDefaultOrganizationId()) ?? undefined
        : undefined;

    const result = exchangeOAuthToken({
      grantType: params.grant_type ?? '',
      code: params.code,
      redirectUri: params.redirect_uri,
      clientId: params.client_id ?? basicCreds.client_id,
      clientSecret: params.client_secret ?? basicCreds.client_secret,
      codeVerifier: params.code_verifier,
      refreshToken: params.refresh_token,
      scope: params.scope,
      organizationId: params.organization_id,
      defaultOrganizationId,
      userEmail: params.user_email,
      issuerOrigin: issuer,
    });

    if (!result.ok) {
      await persistOAuthRuntime();
      return NextResponse.json(
        {
          error: result.error,
          error_description: result.error_description,
        },
        {
          status: result.status,
          headers: {
            'Cache-Control': 'no-store',
            Pragma: 'no-cache',
          },
        }
      );
    }

    await persistOAuthRuntime();
    return NextResponse.json(result.body, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'invalid_request',
        error_description: err instanceof Error ? err.message : 'Malformed token request',
      },
      { status: 400 }
    );
  }
}
