import { NextRequest, NextResponse } from 'next/server';
import {
  issueAuthorizationCode,
  validateAuthorizeRequest,
} from '@/apps/mcp-server/src/index';
import { getDefaultOrganizationId, getTenantDataset } from '@/lib/exchange-store';
import {
  ensureOAuthClientsHydrated,
  persistOAuthRuntime,
  resolveMcpIssuerOrigin,
} from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  await ensureOAuthClientsHydrated();
  const searchParams = req.nextUrl.searchParams;
  const accept = req.headers.get('accept') ?? '';
  const format = searchParams.get('format');

  if (format !== 'json' && accept.includes('text/html')) {
    const origin = resolveMcpIssuerOrigin(req);
    const consentUrl = new URL('/oauth/authorize', origin);
    consentUrl.search = searchParams.toString();
    return NextResponse.redirect(consentUrl, 302);
  }

  const validation = validateAuthorizeRequest({
    clientId: searchParams.get('client_id') ?? '',
    redirectUri: searchParams.get('redirect_uri') ?? '',
    responseType: searchParams.get('response_type') ?? '',
    scope: searchParams.get('scope') ?? undefined,
    codeChallenge: searchParams.get('code_challenge') ?? undefined,
    codeChallengeMethod: searchParams.get('code_challenge_method') ?? undefined,
  });

  if (!validation.ok) {
    return NextResponse.json(
      {
        error: validation.error,
        error_description: validation.errorDescription,
      },
      { status: validation.status }
    );
  }

  return NextResponse.json({
    clientId: validation.client.clientId,
    clientName: validation.client.clientName,
    redirectUri: validation.redirectUri,
    scopes: validation.scopes,
    state: searchParams.get('state') ?? undefined,
    resource: searchParams.get('resource') ?? undefined,
  });
}

export async function POST(req: NextRequest) {
  try {
    await ensureOAuthClientsHydrated();
    const body = (await req.json()) as {
      decision: 'approve' | 'deny';
      client_id?: string;
      redirect_uri?: string;
      response_type?: string;
      scope?: string;
      code_challenge?: string;
      code_challenge_method?: string;
      state?: string;
      organizationId?: string;
      userEmail?: string;
    };

    const validation = validateAuthorizeRequest({
      clientId: body.client_id ?? '',
      redirectUri: body.redirect_uri ?? '',
      responseType: body.response_type ?? 'code',
      scope: body.scope,
      codeChallenge: body.code_challenge,
      codeChallengeMethod: body.code_challenge_method ?? 'S256',
    });

    if (!validation.ok) {
      return NextResponse.json(
        {
          error: validation.error,
          error_description: validation.errorDescription,
        },
        { status: validation.status }
      );
    }

    const redirectTarget = new URL(validation.redirectUri);

    if (body.decision === 'deny') {
      redirectTarget.searchParams.set('error', 'access_denied');
      redirectTarget.searchParams.set(
        'error_description',
        'Resource owner denied the authorization request'
      );
      if (body.state) {
        redirectTarget.searchParams.set('state', body.state);
      }
      return NextResponse.json({ redirectTo: redirectTarget.toString(), denied: true });
    }

    const orgId = body.organizationId ?? (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ error: 'No tenant organization initialized yet' }, { status: 404 });
    }
    const dataset = await getTenantDataset(orgId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const requestedActor = (body.userEmail ?? dataset.mailboxes[0]?.primaryAddress ?? '').toLowerCase();
    const matchedMailbox = dataset.mailboxes.find(
      (m) =>
        m.primaryAddress.toLowerCase() === requestedActor ||
        m.aliases.some((alias) => alias.toLowerCase() === requestedActor)
    );
    if (!matchedMailbox) {
      return NextResponse.json(
        { error: 'Authorized mailbox does not belong to selected tenant' },
        { status: 403 }
      );
    }

    const code = issueAuthorizationCode({
      clientId: validation.client.clientId,
      redirectUri: validation.redirectUri,
      scopes: validation.scopes,
      codeChallenge: validation.codeChallenge,
      organizationId: dataset.organization.id,
      userEmail: matchedMailbox.primaryAddress,
    });

    await persistOAuthRuntime();

    redirectTarget.searchParams.set('code', code);
    if (body.state) {
      redirectTarget.searchParams.set('state', body.state);
    }

    return NextResponse.json(
      {
        code,
        state: body.state ?? null,
        redirectTo: redirectTarget.toString(),
        organizationId: dataset.organization.id,
        userEmail: matchedMailbox.primaryAddress,
        scopes: validation.scopes,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: 'server_error',
        error_description: err instanceof Error ? err.message : 'Authorization failed',
      },
      { status: 500 }
    );
  }
}
