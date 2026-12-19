import { NextRequest, NextResponse } from 'next/server';
import {
  AddDomainSchema,
  CreateDistributionGroupSchema,
  CreateMailboxSchema,
  CreateTransportRuleSchema,
  PatchAdminEntitySchema,
} from '@/packages/validators/src/index';
import { getDefaultOrganizationId, getTenantDataset } from '@/lib/exchange-store';
import {
  addDomainDb,
  createDistributionGroupDb,
  createTransportRuleDb,
  patchAdminEntityDb,
  provisionMailboxDb,
} from '@/lib/exchange-mutations';
import { authenticateAnyRequest } from '@/lib/mcp-adapter';
import { authorizeRouteAccess, verifyCookieCsrfOrigin } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

async function verifyAdminRequestAuth(
  req: NextRequest,
  organizationId?: string,
  allowedRoles: Array<'ORG_ADMIN' | 'SECURITY_AUDITOR' | 'HELPDESK' | 'USER'> = [
    'ORG_ADMIN',
    'SECURITY_AUDITOR',
    'HELPDESK',
  ]
): Promise<
  | { ok: true; orgOverride?: string; actor?: string }
  | { ok: false; response: NextResponse }
> {
  const hasExplicitCred =
    req.headers.has('authorization') ||
    req.headers.has('x-api-key') ||
    req.headers.has('x-setup-token') ||
    req.headers.has('x-vanguard-token') ||
    req.nextUrl.searchParams.has('api_key');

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
    return { ok: true, orgOverride: auth.token.org, actor: auth.token.sub };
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

  const targetOrg = organizationId || (await getDefaultOrganizationId()) || '';
  if (!targetOrg) {
    return { ok: true };
  }

  const rbac = await authorizeRouteAccess({
    req,
    organizationId: targetOrg,
    allowedRoles,
    enforceCsrf: false,
  });
  if (!rbac.ok) {
    return {
      ok: false,
      response: NextResponse.json({ error: rbac.error }, { status: rbac.status }),
    };
  }
  return {
    ok: true,
    orgOverride: rbac.session.organizationId,
    actor: rbac.session.email ?? undefined,
  };
}

export async function GET(req: NextRequest) {
  const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
  const auth = await verifyAdminRequestAuth(req, requestedOrg);
  if (!auth.ok) return auth.response;

  const orgId = requestedOrg || auth.orgOverride || (await getDefaultOrganizationId());

  if (!orgId) {
    return NextResponse.json({ error: 'No tenant organization initialized yet' }, { status: 404 });
  }

  const dataset = await getTenantDataset(orgId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  return NextResponse.json({
    organization: dataset.organization,
    domains: dataset.domains,
    mailboxes: dataset.mailboxes,
    distributionGroups: dataset.distributionGroups,
    transportRules: dataset.transportRules,
    rbacAssignments: dataset.rbacAssignments,
    auditLogs: dataset.auditLogs.slice(0, 50),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const auth = await verifyAdminRequestAuth(
    req,
    typeof body?.organizationId === 'string' ? body.organizationId : undefined,
    body?.kind === 'DOMAIN' || body?.kind === 'TRANSPORT_RULE'
      ? ['ORG_ADMIN']
      : ['ORG_ADMIN', 'HELPDESK']
  );
  if (!auth.ok) return auth.response;

  try {
    if (body.kind === 'MAILBOX') {
      const parsed = CreateMailboxSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? 'Invalid mailbox input' },
          { status: 400 }
        );
      }
      const mailbox = await provisionMailboxDb({
        ...parsed.data,
        actorEmail: auth.actor,
      });
      return NextResponse.json({ mailbox });
    }

    if (body.kind === 'DISTRIBUTION_GROUP') {
      const parsed = CreateDistributionGroupSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? 'Invalid distribution group payload' },
          { status: 400 }
        );
      }
      const group = await createDistributionGroupDb({
        ...parsed.data,
        actorEmail: auth.actor,
      });
      return NextResponse.json({ group });
    }

    if (body.kind === 'DOMAIN') {
      const parsed = AddDomainSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? 'Invalid domain name' },
          { status: 400 }
        );
      }
      const domain = await addDomainDb({
        ...parsed.data,
        actorEmail: auth.actor,
      });
      return NextResponse.json({ domain });
    }

    if (body.kind === 'TRANSPORT_RULE') {
      const parsed = CreateTransportRuleSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? 'Invalid transport rule input' },
          { status: 400 }
        );
      }
      const rule = await createTransportRuleDb({
        ...parsed.data,
        actorEmail: auth.actor,
      });
      return NextResponse.json({ rule });
    }

    return NextResponse.json({ error: 'Unsupported admin operation kind' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Admin operation failed';
    const status = message.includes('already exists') || message.includes('already registered')
      ? 409
      : message.includes('does not belong')
        ? 403
        : message.includes('not found')
          ? 404
          : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const parsed = PatchAdminEntitySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid admin update payload' },
      { status: 400 }
    );
  }

  const body = parsed.data;
  const auth = await verifyAdminRequestAuth(
    req,
    body.organizationId,
    body.kind === 'MAILBOX_ADD_DELEGATE' ||
      body.kind === 'MAILBOX_REMOVE_DELEGATE' ||
      body.kind === 'MAILBOX_ADD_ALIAS' ||
      body.kind === 'MAILBOX_REMOVE_ALIAS' ||
      body.kind === 'GROUP_ADD_MEMBER' ||
      body.kind === 'GROUP_REMOVE_MEMBER'
      ? ['ORG_ADMIN', 'HELPDESK']
      : ['ORG_ADMIN']
  );
  if (!auth.ok) return auth.response;
  const dataset = await getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  try {
    const res = await patchAdminEntityDb({
      ...body,
      actorEmail: auth.actor ?? dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
    });
    return NextResponse.json(res.payload, { status: res.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Admin update failed';
    return NextResponse.json(
      { error: message },
      { status: message.includes('not found') ? 404 : 400 }
    );
  }
}
