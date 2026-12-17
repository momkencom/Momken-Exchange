import { NextRequest, NextResponse } from 'next/server';
import {
  AddDomainSchema,
  CreateDistributionGroupSchema,
  CreateMailboxSchema,
  CreateTransportRuleSchema,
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
import type { RbacRole, TenantPlan } from '@/packages/types/src/index';

export const dynamic = 'force-dynamic';

async function verifyAdminRequestAuth(req: NextRequest): Promise<
  | { ok: true; orgOverride?: string; actor?: string }
  | { ok: false; response: NextResponse }
> {
  const hasExplicitCred =
    req.headers.has('authorization') ||
    req.headers.has('x-api-key') ||
    req.headers.has('x-setup-token') ||
    req.headers.has('x-vanguard-token') ||
    req.nextUrl.searchParams.has('api_key');

  if (!hasExplicitCred) {
    return { ok: true };
  }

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

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequestAuth(req);
  if (!auth.ok) return auth.response;

  const orgId =
    req.nextUrl.searchParams.get('organizationId')?.trim() ||
    auth.orgOverride ||
    (await getDefaultOrganizationId());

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
  const auth = await verifyAdminRequestAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json();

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
  const auth = await verifyAdminRequestAuth(req);
  if (!auth.ok) return auth.response;

  const body = (await req.json()) as {
    organizationId: string;
    kind:
      | 'TOGGLE_RULE'
      | 'TOGGLE_HOLD'
      | 'MAILBOX_ADD_DELEGATE'
      | 'MAILBOX_REMOVE_DELEGATE'
      | 'MAILBOX_ADD_ALIAS'
      | 'MAILBOX_REMOVE_ALIAS'
      | 'GROUP_ADD_MEMBER'
      | 'GROUP_REMOVE_MEMBER'
      | 'DOMAIN_VERIFY'
      | 'DOMAIN_ROTATE_DKIM'
      | 'DOMAIN_SET_DMARC'
      | 'ORG_POLICY'
      | 'RBAC_ASSIGN';
    targetId: string;
    value?: string;
    enforceMfa?: boolean;
    retentionDays?: number;
    plan?: TenantPlan;
    role?: RbacRole;
  };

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
