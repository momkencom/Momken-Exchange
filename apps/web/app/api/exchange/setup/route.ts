import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  bootstrapSystemTenant,
  getDefaultOrganizationId,
  getSystemSetupState,
  getTenantDataset,
} from '@/lib/exchange-store';
import { authorizeRouteAccess, verifyCookieCsrfOrigin } from '@/lib/auth-session';
import { authenticateAnyRequest, resolveMcpIssuerOrigin } from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

const SetupBootstrapSchema = z.object({
  organizationName: z.string().min(2).max(120),
  primaryDomain: z
    .string()
    .min(3)
    .max(120)
    .regex(/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, 'Must be a valid domain name (e.g. acme-corp.com)'),
  adminDisplayName: z.string().min(2).max(120),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(8).max(128).optional(),
  plan: z.enum(['STANDARD', 'ENTERPRISE', 'SOVEREIGN']).optional(),
  enableLitigationHold: z.boolean().optional(),
  smtpRelayHost: z.string().optional(),
  smtpRelayPort: z.number().int().min(1).max(65535).optional(),
  dkimSelector: z.string().min(2).max(32).optional(),
  dmarcPolicy: z.enum(['none', 'quarantine', 'reject']).optional(),
  generateMasterApiKey: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const hasExplicitCred =
    req.headers.has('authorization') ||
    req.headers.has('x-api-key') ||
    req.headers.has('x-setup-token') ||
    req.headers.has('x-vanguard-token');

  if (hasExplicitCred) {
    const auth = await authenticateAnyRequest(req);
    if (!auth.ok) {
      return NextResponse.json(
        { error: 'unauthorized', error_description: auth.error },
        { status: 401 }
      );
    }
  }

  const origin = resolveMcpIssuerOrigin(req);
  const setupState = await getSystemSetupState();

  return NextResponse.json({
    setupState,
    endpoints: {
      mcp: `${origin}/mcp`,
      oauthProtectedResource: `${origin}/.well-known/oauth-protected-resource`,
      oauthAuthorizationServer: `${origin}/.well-known/oauth-authorization-server`,
      setupBootstrapApi: `${origin}/api/exchange/setup`,
      apiKeysApi: `${origin}/api/exchange/api-keys`,
      adminManagementApi: `${origin}/api/exchange/admin`,
      healthCheck: `${origin}/api/health`,
    },
    supportedAuthMethods: [
      {
        id: 'oauth2_pkce',
        label: 'OAuth 2.0 Authorization Code + PKCE S256',
        header: 'Authorization: Bearer <oauth2_jwt>',
      },
      {
        id: 'oauth2_client_credentials',
        label: 'OAuth 2.0 Client Credentials (Machine-to-Machine)',
        header: 'Authorization: Bearer <oauth2_jwt>',
      },
      {
        id: 'api_key',
        label: 'Tenant API Key',
        header: 'X-API-Key: vgk_live_... (or Authorization: Bearer / ApiKey)',
      },
      {
        id: 'setup_token',
        label: 'Bootstrap Setup Token',
        header: 'X-Setup-Token: setup_... (valid for initial unbootstrapped setup or SETUP_BOOTSTRAP_TOKEN)',
      },
      {
        id: 'http_basic',
        label: 'HTTP Basic Auth (Email + API Key)',
        header: 'Authorization: Basic base64(admin@domain:vgk_live_...)',
      },
    ],
  });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCookieCsrfOrigin({
    method: req.method,
    origin: req.headers.get('origin'),
    host: req.headers.get('host'),
    forwardedHost: req.headers.get('x-forwarded-host'),
    requestedWith: req.headers.get('x-requested-with'),
  });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const hasExplicitCred =
    req.headers.has('authorization') ||
    req.headers.has('x-api-key') ||
    req.headers.has('x-setup-token') ||
    req.headers.has('x-vanguard-token');

  const setupState = await getSystemSetupState();
  if (hasExplicitCred) {
    const auth = await authenticateAnyRequest(req);
    if (!auth.ok) {
      return NextResponse.json(
        { error: 'unauthorized', error_description: auth.error },
        { status: 401 }
      );
    }
  } else if (setupState.isSetupCompleted) {
    const defaultOrgId = await getDefaultOrganizationId();
    if (!defaultOrgId) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: defaultOrgId,
      allowedRoles: ['ORG_ADMIN'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return NextResponse.json(
        {
          error: 'unauthorized',
          error_description: 'System is already initialized. Sign in as ORG_ADMIN or provide a valid setup token / API key.',
        },
        { status: rbac.status }
      );
    }
  }

  try {
    const raw = await req.json();
    const parsed = SetupBootstrapSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'validation_error',
          message: parsed.error.issues[0]?.message ?? 'Invalid setup configuration payload',
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const result = await bootstrapSystemTenant(parsed.data);
    const tenantDataset = await getTenantDataset(result.tenantId);
    const origin = resolveMcpIssuerOrigin(req);

    return NextResponse.json({
      success: true,
      tenantId: result.tenantId,
      primaryDomain: result.primaryDomain,
      adminEmail: result.adminEmail,
      masterApiKey: result.masterApiKey,
      domains: tenantDataset?.domains ?? [],
      mcpConfigSnippet: {
        mcpServers: {
          'vanguard-exchange': {
            type: 'http',
            url: `${origin}/mcp`,
            headers: result.masterApiKey
              ? { 'X-API-Key': result.masterApiKey }
              : { Authorization: 'Bearer <OAUTH2_ACCESS_TOKEN>' },
          },
        },
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: 'setup_failed', message: err instanceof Error ? err.message : 'Bootstrap failed' },
      { status: 500 }
    );
  }
}
