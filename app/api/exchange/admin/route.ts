import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  AddDomainSchema,
  CreateDistributionGroupSchema,
  CreateMailboxSchema,
  CreateTransportRuleSchema,
} from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type {
  DistributionGroupView,
  DomainRecordSummary,
  MailboxSummary,
  RbacRole,
  TenantPlan,
  TransportRuleView,
} from '@/packages/types/src/index';

export async function POST(req: NextRequest) {
  const body = await req.json();

  if (body.kind === 'MAILBOX') {
    const parsed = CreateMailboxSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid mailbox input' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const domainOwned = dataset.domains.some(
      (d) => d.domainName.toLowerCase() === input.domainName.toLowerCase()
    );
    if (!domainOwned) {
      return NextResponse.json(
        { error: `Domain '${input.domainName}' does not belong to organization '${input.organizationId}'.` },
        { status: 403 }
      );
    }

    const primaryAddress = `${input.localPart.toLowerCase()}@${input.domainName.toLowerCase()}`;
    if (dataset.mailboxes.some((m) => m.primaryAddress.toLowerCase() === primaryAddress)) {
      return NextResponse.json(
        { error: `Mailbox address '${primaryAddress}' already exists.` },
        { status: 409 }
      );
    }

    const mailbox: MailboxSummary = {
      id: `mbx_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      type: input.type,
      primaryAddress,
      displayName: input.displayName,
      department: input.type === 'SHARED' ? 'Shared Desk' : 'Enterprise Operations',
      title: input.type === 'ROOM' ? 'Conference Resource' : 'Provisioned Mailbox',
      quotaMb: input.quotaMb,
      usedMb: 0,
      litigationHold: false,
      delegates: [],
      aliases: [],
    };

    dataset.mailboxes.push(mailbox);
    dataset.organization.mailboxCount += 1;
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      actorEmail: dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
      action: 'MAILBOX_PROVISIONED',
      targetType: 'Mailbox',
      targetId: mailbox.id,
      ipAddress: '10.42.8.14',
      createdAt: new Date().toISOString(),
      details: `Provisioned ${mailbox.type} mailbox ${mailbox.primaryAddress} (${mailbox.quotaMb} MB quota)`,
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

    const input = parsed.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const domainOwned = dataset.domains.some(
      (d) => d.domainName.toLowerCase() === input.domainName.toLowerCase()
    );
    if (!domainOwned) {
      return NextResponse.json(
        { error: `Domain '${input.domainName}' does not belong to organization '${input.organizationId}'.` },
        { status: 403 }
      );
    }

    const emailAddress = `${input.localPart.toLowerCase()}@${input.domainName.toLowerCase()}`;
    if (dataset.distributionGroups.some((g) => g.emailAddress.toLowerCase() === emailAddress)) {
      return NextResponse.json(
        { error: `Distribution list '${emailAddress}' already exists.` },
        { status: 409 }
      );
    }

    const group: DistributionGroupView = {
      id: `grp_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      displayName: input.displayName,
      emailAddress,
      description: input.description,
      members: Array.from(new Set(input.members.map((m) => m.toLowerCase()))),
      allowExternalSenders: input.allowExternalSenders,
    };

    dataset.distributionGroups.push(group);
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      actorEmail: dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
      action: 'DISTRIBUTION_GROUP_CREATED',
      targetType: 'DistributionGroup',
      targetId: group.id,
      ipAddress: '10.42.8.14',
      createdAt: new Date().toISOString(),
      details: `Created distribution list ${group.emailAddress} (${group.members.length} members)`,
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
    const input = parsed.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    if (dataset.domains.some((d) => d.domainName.toLowerCase() === input.domainName)) {
      return NextResponse.json(
        { error: `Domain '${input.domainName}' is already registered.` },
        { status: 409 }
      );
    }

    const dom: DomainRecordSummary = {
      id: `dom_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      domainName: input.domainName,
      isDefault: false,
      status: 'PENDING_VERIFICATION',
      mxTarget: 'mx1.vanguard-exchange.local',
      spfRecord: 'v=spf1 include:_spf.vanguard-exchange.local ~all',
      dkimSelector: `vg${crypto.randomUUID().slice(0, 4)}`,
      dkimPublicKeyPreview: `MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A...${crypto.randomUUID().slice(0, 4)}IDAQAB`,
      dmarcPolicy: `v=DMARC1; p=quarantine; rua=mailto:dmarc@${input.domainName}`,
    };

    dataset.domains.push(dom);
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      actorEmail: dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
      action: 'DOMAIN_ADDED',
      targetType: 'Domain',
      targetId: dom.id,
      ipAddress: '10.42.8.14',
      createdAt: new Date().toISOString(),
      details: `Registered custom domain ${dom.domainName} (pending DNS verification)`,
    });

    return NextResponse.json({ domain: dom });
  }

  if (body.kind === 'TRANSPORT_RULE') {
    const parsed = CreateTransportRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid transport rule input' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const rule: TransportRuleView = {
      id: `rule_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      name: input.name,
      priority: input.priority,
      direction: input.direction,
      isEnabled: true,
      conditionSummary: input.conditionSummary,
      actionSummary: input.actionSummary,
    };

    dataset.transportRules.push(rule);
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      actorEmail: dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
      action: 'TRANSPORT_RULE_CREATED',
      targetType: 'TransportRule',
      targetId: rule.id,
      ipAddress: '10.42.8.14',
      createdAt: new Date().toISOString(),
      details: `Created transport rule '${rule.name}' (priority ${rule.priority})`,
    });

    return NextResponse.json({ rule });
  }

  return NextResponse.json({ error: 'Unsupported admin operation kind' }, { status: 400 });
}

export async function PATCH(req: NextRequest) {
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

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const nowIso = new Date().toISOString();
  const actor = dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local';

  if (body.kind === 'TOGGLE_RULE') {
    const rule = dataset.transportRules.find((r) => r.id === body.targetId);
    if (!rule) return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
    rule.isEnabled = !rule.isEnabled;
    const desc = dataset.ruleDescriptors.find((d) => d.id === body.targetId);
    if (desc) desc.isEnabled = rule.isEnabled;
    return NextResponse.json({ rule });
  }

  if (body.kind === 'TOGGLE_HOLD') {
    const mbx = dataset.mailboxes.find((m) => m.id === body.targetId);
    if (!mbx) return NextResponse.json({ error: 'Mailbox not found' }, { status: 404 });
    mbx.litigationHold = !mbx.litigationHold;
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: body.organizationId,
      actorEmail: actor,
      action: mbx.litigationHold ? 'LITIGATION_HOLD_ENABLED' : 'LITIGATION_HOLD_DISABLED',
      targetType: 'Mailbox',
      targetId: mbx.id,
      ipAddress: '10.42.8.14',
      createdAt: nowIso,
      details: `${mbx.litigationHold ? 'Enabled' : 'Disabled'} litigation hold on ${mbx.primaryAddress}`,
    });
    return NextResponse.json({ mailbox: mbx });
  }

  if (body.kind === 'MAILBOX_ADD_DELEGATE' && body.value) {
    const mbx = dataset.mailboxes.find((m) => m.id === body.targetId);
    if (!mbx) return NextResponse.json({ error: 'Mailbox not found' }, { status: 404 });
    const addr = body.value.trim().toLowerCase();
    if (!addr.includes('@')) return NextResponse.json({ error: 'Invalid delegate email' }, { status: 400 });
    if (!mbx.delegates.includes(addr)) mbx.delegates.push(addr);
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'MAILBOX_DELEGATE_ADDED',
      targetType: 'Mailbox',
      targetId: mbx.id,
      ipAddress: '10.42.8.14',
      createdAt: nowIso,
      details: `Granted FullAccess/SendAs delegation for ${addr} on ${mbx.primaryAddress}`,
    });
    return NextResponse.json({ mailbox: mbx });
  }

  if (body.kind === 'MAILBOX_REMOVE_DELEGATE' && body.value) {
    const mbx = dataset.mailboxes.find((m) => m.id === body.targetId);
    if (!mbx) return NextResponse.json({ error: 'Mailbox not found' }, { status: 404 });
    const addr = body.value.trim().toLowerCase();
    mbx.delegates = mbx.delegates.filter((d) => d.toLowerCase() !== addr);
    return NextResponse.json({ mailbox: mbx });
  }

  if (body.kind === 'MAILBOX_ADD_ALIAS' && body.value) {
    const mbx = dataset.mailboxes.find((m) => m.id === body.targetId);
    if (!mbx) return NextResponse.json({ error: 'Mailbox not found' }, { status: 404 });
    const addr = body.value.trim().toLowerCase();
    if (!addr.includes('@')) return NextResponse.json({ error: 'Invalid alias email' }, { status: 400 });
    if (!mbx.aliases.includes(addr)) mbx.aliases.push(addr);
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'SMTP_ALIAS_ADDED',
      targetType: 'Mailbox',
      targetId: mbx.id,
      ipAddress: '10.42.8.14',
      createdAt: nowIso,
      details: `Added SMTP proxy alias ${addr} to ${mbx.primaryAddress}`,
    });
    return NextResponse.json({ mailbox: mbx });
  }

  if (body.kind === 'MAILBOX_REMOVE_ALIAS' && body.value) {
    const mbx = dataset.mailboxes.find((m) => m.id === body.targetId);
    if (!mbx) return NextResponse.json({ error: 'Mailbox not found' }, { status: 404 });
    const addr = body.value.trim().toLowerCase();
    mbx.aliases = mbx.aliases.filter((a) => a.toLowerCase() !== addr);
    return NextResponse.json({ mailbox: mbx });
  }

  if (body.kind === 'GROUP_ADD_MEMBER' && body.value) {
    const grp = dataset.distributionGroups.find((g) => g.id === body.targetId);
    if (!grp) return NextResponse.json({ error: 'Distribution group not found' }, { status: 404 });
    const addr = body.value.trim().toLowerCase();
    if (!addr.includes('@')) return NextResponse.json({ error: 'Invalid member email' }, { status: 400 });
    if (!grp.members.includes(addr)) grp.members.push(addr);
    return NextResponse.json({ group: grp });
  }

  if (body.kind === 'GROUP_REMOVE_MEMBER' && body.value) {
    const grp = dataset.distributionGroups.find((g) => g.id === body.targetId);
    if (!grp) return NextResponse.json({ error: 'Distribution group not found' }, { status: 404 });
    const addr = body.value.trim().toLowerCase();
    grp.members = grp.members.filter((m) => m.toLowerCase() !== addr);
    return NextResponse.json({ group: grp });
  }

  if (body.kind === 'DOMAIN_VERIFY') {
    const dom = dataset.domains.find((d) => d.id === body.targetId);
    if (!dom) return NextResponse.json({ error: 'Domain not found' }, { status: 404 });
    dom.status = 'VERIFIED';
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'DOMAIN_DNS_VERIFIED',
      targetType: 'Domain',
      targetId: dom.id,
      ipAddress: '10.42.8.14',
      createdAt: nowIso,
      details: `Verified MX, SPF, DKIM & DMARC records for ${dom.domainName}`,
    });
    return NextResponse.json({ domain: dom });
  }

  if (body.kind === 'DOMAIN_ROTATE_DKIM') {
    const dom = dataset.domains.find((d) => d.id === body.targetId);
    if (!dom) return NextResponse.json({ error: 'Domain not found' }, { status: 404 });
    const nextSuffix = crypto.randomUUID().slice(0, 4);
    dom.dkimSelector = `vg${nextSuffix}`;
    dom.dkimPublicKeyPreview = `MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A...${nextSuffix}IDAQAB`;
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'DKIM_KEY_ROTATED',
      targetType: 'Domain',
      targetId: dom.id,
      ipAddress: '10.42.8.14',
      createdAt: nowIso,
      details: `Rotated 2048-bit DKIM signing key on ${dom.domainName} to selector ${dom.dkimSelector}`,
    });
    return NextResponse.json({ domain: dom });
  }

  if (body.kind === 'DOMAIN_SET_DMARC' && body.value) {
    const dom = dataset.domains.find((d) => d.id === body.targetId);
    if (!dom) return NextResponse.json({ error: 'Domain not found' }, { status: 404 });
    const p = body.value === 'reject' || body.value === 'quarantine' ? body.value : 'none';
    dom.dmarcPolicy = `v=DMARC1; p=${p}; rua=mailto:dmarc@${dom.domainName}`;
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'DMARC_POLICY_UPDATED',
      targetType: 'Domain',
      targetId: dom.id,
      ipAddress: '10.42.8.14',
      createdAt: nowIso,
      details: `Updated DMARC policy on ${dom.domainName} to p=${p}`,
    });
    return NextResponse.json({ domain: dom });
  }

  if (body.kind === 'ORG_POLICY') {
    if (typeof body.enforceMfa === 'boolean') {
      dataset.organization.enforceMfa = body.enforceMfa;
    }
    if (typeof body.retentionDays === 'number' && body.retentionDays >= 30) {
      dataset.organization.retentionDays = Math.min(36500, Math.round(body.retentionDays));
    }
    if (body.plan) {
      dataset.organization.plan = body.plan;
    }
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'TENANT_POLICY_UPDATED',
      targetType: 'Organization',
      targetId: dataset.organization.id,
      ipAddress: '10.42.8.14',
      createdAt: nowIso,
      details: `Updated tenant policy (MFA=${dataset.organization.enforceMfa}, Retention=${dataset.organization.retentionDays}d, Plan=${dataset.organization.plan})`,
    });
    return NextResponse.json({ organization: dataset.organization });
  }

  if (body.kind === 'RBAC_ASSIGN' && body.role) {
    const assignment = dataset.rbacAssignments.find((r) => r.id === body.targetId);
    if (!assignment) return NextResponse.json({ error: 'RBAC record not found' }, { status: 404 });
    assignment.role = body.role;
    assignment.assignedAt = nowIso;
    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'RBAC_ROLE_UPDATED',
      targetType: 'RbacAssignment',
      targetId: assignment.id,
      ipAddress: '10.42.8.14',
      createdAt: nowIso,
      details: `Assigned role ${assignment.role} to ${assignment.userEmail}`,
    });
    return NextResponse.json({ assignment });
  }

  return NextResponse.json({ error: 'Invalid admin patch kind' }, { status: 400 });
}
