import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createTenantApiKey,
  getDefaultOrganizationId,
  listTenantApiKeys,
  revokeTenantApiKey,
} from '@/lib/exchange-store';
import { authenticateAnyRequest } from '@/lib/mcp-adapter';
import { authorizeRouteAccess, verifyCookieCsrfOrigin } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

const CreateApiKeySchema = z.object({
  organizationId: z.string().min(1).optional(),
  name: z.string().min(2).max(80),
  scopes: z.array(z.string().min(1)).optional(),
  createdBy: z.string().email().optional(),
});

async function verifyOptionalAuth(
  req: NextRequest,
  organizationId?: string
): Promise<
  | { ok: true; organizationId?: string; actor?: string }
  | { ok: false; response: NextResponse }
> {
  const hasExplicitCred =
    req.headers.has('authorization') ||
    req.headers.has('x-api-key') ||
    req.headers.has('x-setup-token') ||
    req.headers.has('x-vanguard-token');

  if (hasExplicitCred) {
    const auth = await authenticateAnyRequest(req);
    if (!auth.ok) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'unauthorized', error_description: auth.error },
          { status: 401 }
        ),
      };
    }
    return { ok: true, organizationId: auth.token.org, actor: auth.token.sub };
  }

  const csrf = verifyCookieCsrfOrigin({
    method: req.method,
    origin: req.headers.get('origin'),
    host: req.headers.get('host'),
    forwardedHost: req.headers.get('x-forwarded-host'),
    requestedWith: req.headers.get('x-requested-with'),
  });
  if (!csrf.ok) {
    return { ok: false, response: NextResponse.json({ error: csrf.error }, { status: 403 }) };
  }

  const orgId = organizationId || (await getDefaultOrganizationId()) || '';
  if (!orgId) return { ok: true };

  const rbac = await authorizeRouteAccess({
    req,
    organizationId: orgId,
    allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR'],
    enforceCsrf: false,
  });
  if (!rbac.ok) {
    return { ok: false, response: NextResponse.json({ error: rbac.error }, { status: rbac.status }) };
  }
  return {
    ok: true,
    organizationId: rbac.session.organizationId,
    actor: rbac.session.email ?? undefined,
  };
}

export async function GET(req: NextRequest) {
  const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
  const auth = await verifyOptionalAuth(req, requestedOrg);
  if (!auth.ok) return auth.response;

  const orgId = requestedOrg || auth.organizationId || (await getDefaultOrganizationId());

  if (!orgId) {
    return NextResponse.json({ organizationId: '', keys: [] });
  }

  const keys = (await listTenantApiKeys(orgId)).map((k) => {
    const { keyHash, ...safe } = k;
    void keyHash;
    return safe;
  });

  return NextResponse.json({
    organizationId: orgId,
    keys,
  });
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = CreateApiKeySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid API key payload' },
        { status: 400 }
      );
    }

    const auth = await verifyOptionalAuth(req, parsed.data.organizationId);
    if (!auth.ok) return auth.response;

    const orgId =
      parsed.data.organizationId ||
      auth.organizationId ||
      (await getDefaultOrganizationId());

    if (!orgId) {
      return NextResponse.json(
        { error: 'No tenant organization initialized yet' },
        { status: 404 }
      );
    }

    const { keyRecord, rawSecretKey } = await createTenantApiKey({
      orgId,
      name: parsed.data.name,
      scopes: parsed.data.scopes,
      createdBy: parsed.data.createdBy ?? auth.actor,
    });

    const { keyHash, ...safeRecord } = keyRecord;
    void keyHash;

    return NextResponse.json(
      {
        success: true,
        keyRecord: safeRecord,
        rawSecretKey,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create API key' },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
  const auth = await verifyOptionalAuth(req, requestedOrg);
  if (!auth.ok) return auth.response;

  const orgId = requestedOrg || auth.organizationId || (await getDefaultOrganizationId());
  const keyId = req.nextUrl.searchParams.get('keyId')?.trim();

  if (!orgId) {
    return NextResponse.json({ error: 'No tenant organization initialized yet' }, { status: 404 });
  }
  if (!keyId) {
    return NextResponse.json({ error: 'keyId query parameter is required' }, { status: 400 });
  }

  const revoked = await revokeTenantApiKey(orgId, keyId);
  if (!revoked) {
    return NextResponse.json({ error: 'API key not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, revoked: true, keyId });
}
