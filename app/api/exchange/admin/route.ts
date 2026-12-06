import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { CreateMailboxSchema, CreateTransportRuleSchema } from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type { MailboxSummary, TransportRuleView } from '@/packages/types/src/index';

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
    kind: 'TOGGLE_RULE' | 'TOGGLE_HOLD';
    targetId: string;
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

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
    return NextResponse.json({ mailbox: mbx });
  }

  return NextResponse.json({ error: 'Invalid admin patch kind' }, { status: 400 });
}
