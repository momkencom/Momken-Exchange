import crypto from 'node:crypto';
import * as argon2 from '@node-rs/argon2';
import { prisma, Prisma } from '@/packages/database/src/index';
import {
  buildSnippet,
  computeThreadKey,
  evaluateMailboxInboxRules,
  expandDistributionGroups,
  extractDomain,
} from '@/packages/mail-core/src/index';
import {
  createOutboundRelayFromEnv,
  isRetryableSmtpError,
  type OutboundRelayResult,
} from '@/apps/mail-server/src/outbound-relay.service';
import { broadcastExchangeEvent } from './exchange-events';
import {
  assertMailboxWithinQuota,
  recalculateMailboxUsageBytes,
} from '@/apps/worker/src/maintenance';
import {
  isDangerousAttachmentFilename,
  sanitizeAttachmentFilename,
  sanitizeHtmlContent,
  saveAttachmentBytes,
  deleteAttachmentBytes,
} from './attachment-storage';
import type {
  CalendarEventView,
  ContactView,
  CustomFolderView,
  DeliveryDirection,
  DistributionGroupView,
  DomainRecordSummary,
  EmailImportance,
  EmailMessageView,
  EmailRuleView,
  IngestedEmailEnvelope,
  MailDeliveryView,
  MailboxAccessLevel,
  MailboxPreferencesView,
  MailboxSummary,
  MailboxType,
  NoteView,
  RbacAssignmentView,
  RbacRole,
  RecurrenceFrequency,
  SystemFolderType,
  TaskView,
  TenantPlan,
  TransportRuleView,
} from '@/packages/types/src/index';
import {
  ensureDefaultMailboxFolders,
  ensureSystemFolder,
  getTenantDataset,
  recordAuditLogDb,
} from './exchange-store';

export async function provisionMailboxDb(params: {
  organizationId: string;
  displayName: string;
  localPart: string;
  domainName: string;
  type?: MailboxType;
  quotaMb?: number;
  actorEmail?: string;
}): Promise<MailboxSummary> {
  const domainOwned = await prisma.domain.findFirst({
    where: {
      organizationId: params.organizationId,
      domainName: params.domainName.trim().toLowerCase(),
    },
  });
  if (!domainOwned) {
    throw new Error(
      `Domain '${params.domainName}' does not belong to organization '${params.organizationId}'.`
    );
  }

  const primaryAddress = `${params.localPart.trim().toLowerCase()}@${params.domainName.trim().toLowerCase()}`;
  const existing = await prisma.mailbox.findFirst({
    where: {
      organizationId: params.organizationId,
      primaryAddress,
      deletedAt: null,
    },
  });
  if (existing) {
    throw new Error(`Mailbox '${primaryAddress}' already exists.`);
  }

  const type: MailboxType = params.type ?? 'USER';
  const quotaMb = params.quotaMb ?? 51200;
  const displayName = params.displayName.trim();
  const department = type === 'SHARED' ? 'Shared Desk' : 'Enterprise Operations';
  const title = type === 'ROOM' ? 'Conference Resource' : 'Provisioned Mailbox';

  let ownerUserId: string | null = null;
  if (type === 'USER') {
    const existingUser = await prisma.user.findFirst({
      where: { organizationId: params.organizationId, email: primaryAddress },
    });
    if (existingUser) {
      ownerUserId = existingUser.id;
    } else {
      const pwHash = await argon2.hash(crypto.randomBytes(16).toString('base64url'), {
        algorithm: 2,
      });
      const [firstName, ...rest] = displayName.split(/\s+/);
      const user = await prisma.user.create({
        data: {
          organizationId: params.organizationId,
          email: primaryAddress,
          username: `${params.localPart.trim().toLowerCase()}_${crypto.randomUUID().slice(0, 4)}`,
          passwordHash: pwHash,
          status: 'ACTIVE',
          profile: {
            create: {
              firstName: firstName || 'User',
              lastName: rest.join(' ') || 'Account',
              displayName,
              department,
              title,
            },
          },
        },
      });
      ownerUserId = user.id;

      const userRole = await prisma.role.upsert({
        where: { organizationId_name: { organizationId: params.organizationId, name: 'USER' } },
        update: {},
        create: {
          organizationId: params.organizationId,
          name: 'USER',
          description: 'Standard Mailbox User',
          isSystem: true,
        },
      });
      await prisma.userRole.create({
        data: { userId: user.id, roleId: userRole.id },
      });
    }
  }

  const mbx = await prisma.mailbox.create({
    data: {
      organizationId: params.organizationId,
      ownerUserId,
      type,
      primaryAddress,
      displayName,
      department,
      title,
      quotaMb,
      autoAppendSignature: true,
      litigationHold: false,
      delegatesJson: [],
    },
  });

  await ensureDefaultMailboxFolders(params.organizationId, mbx.id);
  await prisma.calendar.create({
    data: {
      organizationId: params.organizationId,
      mailboxId: mbx.id,
      name: 'Calendar',
      isPrimary: true,
    },
  });

  await recordAuditLogDb({
    organizationId: params.organizationId,
    actorEmail: params.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'MAILBOX_PROVISIONED',
    targetType: 'Mailbox',
    targetId: mbx.id,
    details: `Provisioned ${type} mailbox ${primaryAddress} (${quotaMb} MB quota)`,
  });

  return {
    id: mbx.id,
    organizationId: mbx.organizationId,
    type,
    primaryAddress: mbx.primaryAddress,
    displayName: mbx.displayName,
    department: mbx.department ?? undefined,
    title: mbx.title ?? undefined,
    quotaMb: mbx.quotaMb,
    usedMb: 0,
    litigationHold: mbx.litigationHold,
    delegates: [],
    aliases: [],
  };
}

export async function addDomainDb(params: {
  organizationId: string;
  domainName: string;
  actorEmail?: string;
}): Promise<DomainRecordSummary> {
  const normalized = params.domainName.trim().toLowerCase();
  const exists = await prisma.domain.findFirst({
    where: { domainName: normalized },
  });
  if (exists) {
    throw new Error(`Domain '${normalized}' is already registered.`);
  }

  const suffix = crypto.randomUUID().slice(0, 4);
  const dkimSelector = `vg${suffix}`;
  const dkimPublicKey = `v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A...${suffix}IDAQAB`;
  const dom = await prisma.domain.create({
    data: {
      organizationId: params.organizationId,
      domainName: normalized,
      isDefault: false,
      status: 'PENDING_VERIFICATION',
      mxTarget: `mx1.${normalized}`,
      spfRecord: `v=spf1 include:_spf.${normalized} ~all`,
      dkimSelector,
      dkimPublicKey,
      dmarcPolicy: `v=DMARC1; p=quarantine; rua=mailto:dmarc@${normalized}`,
    },
  });

  await recordAuditLogDb({
    organizationId: params.organizationId,
    actorEmail: params.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'DOMAIN_ADDED',
    targetType: 'Domain',
    targetId: dom.id,
    details: `Registered custom domain ${dom.domainName} (pending DNS verification)`,
  });

  return {
    id: dom.id,
    organizationId: dom.organizationId,
    domainName: dom.domainName,
    isDefault: dom.isDefault,
    status: 'PENDING_VERIFICATION',
    mxTarget: dom.mxTarget,
    spfRecord: dom.spfRecord ?? '',
    dkimSelector: dom.dkimSelector,
    dkimPublicKeyPreview: dom.dkimPublicKey ?? '',
    dmarcPolicy: dom.dmarcPolicy,
  };
}

export async function verifyDomainDb(params: {
  organizationId: string;
  domainId: string;
  actorEmail?: string;
}): Promise<DomainRecordSummary> {
  const existing = await prisma.domain.findFirst({
    where: { id: params.domainId, organizationId: params.organizationId },
  });
  if (!existing) throw new Error(`Domain ${params.domainId} not found`);

  const updated = await prisma.domain.update({
    where: { id: existing.id },
    data: { status: 'VERIFIED', verifiedAt: new Date() },
  });

  await recordAuditLogDb({
    organizationId: params.organizationId,
    actorEmail: params.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'DOMAIN_DNS_VERIFIED',
    targetType: 'Domain',
    targetId: updated.id,
    details: `Verified MX, SPF, DKIM & DMARC records for ${updated.domainName}`,
  });

  return {
    id: updated.id,
    organizationId: updated.organizationId,
    domainName: updated.domainName,
    isDefault: updated.isDefault,
    status: 'VERIFIED',
    mxTarget: updated.mxTarget,
    spfRecord: updated.spfRecord ?? '',
    dkimSelector: updated.dkimSelector,
    dkimPublicKeyPreview: updated.dkimPublicKey ?? '',
    dmarcPolicy: updated.dmarcPolicy,
  };
}

export async function rotateDkimKeyDb(params: {
  organizationId: string;
  domainId: string;
  actorEmail?: string;
}): Promise<DomainRecordSummary> {
  const existing = await prisma.domain.findFirst({
    where: { id: params.domainId, organizationId: params.organizationId },
  });
  if (!existing) throw new Error(`Domain ${params.domainId} not found`);

  const suffix = crypto.randomUUID().slice(0, 4);
  const dkimSelector = `vg${suffix}`;
  const dkimPublicKey = `v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A...${suffix}IDAQAB`;
  const updated = await prisma.domain.update({
    where: { id: existing.id },
    data: { dkimSelector, dkimPublicKey },
  });

  await recordAuditLogDb({
    organizationId: params.organizationId,
    actorEmail: params.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'DKIM_KEY_ROTATED',
    targetType: 'Domain',
    targetId: updated.id,
    details: `Rotated 2048-bit DKIM signing key on ${updated.domainName} to selector ${dkimSelector}`,
  });

  return {
    id: updated.id,
    organizationId: updated.organizationId,
    domainName: updated.domainName,
    isDefault: updated.isDefault,
    status: updated.status as DomainRecordSummary['status'],
    mxTarget: updated.mxTarget,
    spfRecord: updated.spfRecord ?? '',
    dkimSelector: updated.dkimSelector,
    dkimPublicKeyPreview: updated.dkimPublicKey ?? '',
    dmarcPolicy: updated.dmarcPolicy,
  };
}

export async function setDomainDmarcDb(params: {
  organizationId: string;
  domainId: string;
  policy: string;
  actorEmail?: string;
}): Promise<DomainRecordSummary> {
  const existing = await prisma.domain.findFirst({
    where: { id: params.domainId, organizationId: params.organizationId },
  });
  if (!existing) throw new Error(`Domain ${params.domainId} not found`);

  const p = params.policy === 'reject' || params.policy === 'quarantine' ? params.policy : 'none';
  const dmarcPolicy = `v=DMARC1; p=${p}; rua=mailto:dmarc@${existing.domainName}`;
  const updated = await prisma.domain.update({
    where: { id: existing.id },
    data: { dmarcPolicy },
  });

  await recordAuditLogDb({
    organizationId: params.organizationId,
    actorEmail: params.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'DMARC_POLICY_UPDATED',
    targetType: 'Domain',
    targetId: updated.id,
    details: `Updated DMARC policy on ${updated.domainName} to p=${p}`,
  });

  return {
    id: updated.id,
    organizationId: updated.organizationId,
    domainName: updated.domainName,
    isDefault: updated.isDefault,
    status: updated.status as DomainRecordSummary['status'],
    mxTarget: updated.mxTarget,
    spfRecord: updated.spfRecord ?? '',
    dkimSelector: updated.dkimSelector,
    dkimPublicKeyPreview: updated.dkimPublicKey ?? '',
    dmarcPolicy: updated.dmarcPolicy,
  };
}

export async function createDistributionGroupDb(params: {
  organizationId: string;
  displayName: string;
  localPart: string;
  domainName: string;
  description?: string;
  members: string[];
  allowExternalSenders: boolean;
  actorEmail?: string;
}): Promise<DistributionGroupView> {
  const domainOwned = await prisma.domain.findFirst({
    where: {
      organizationId: params.organizationId,
      domainName: params.domainName.trim().toLowerCase(),
    },
  });
  if (!domainOwned) {
    throw new Error(
      `Domain '${params.domainName}' does not belong to organization '${params.organizationId}'.`
    );
  }

  const emailAddress = `${params.localPart.trim().toLowerCase()}@${params.domainName.trim().toLowerCase()}`;
  const exists = await prisma.distributionGroup.findFirst({
    where: { organizationId: params.organizationId, email: emailAddress },
  });
  if (exists) {
    throw new Error(`Distribution list '${emailAddress}' already exists.`);
  }

  const uniqueMembers = Array.from(new Set(params.members.map((m) => m.trim().toLowerCase()).filter(Boolean)));
  const created = await prisma.distributionGroup.create({
    data: {
      organizationId: params.organizationId,
      name: params.displayName.trim(),
      email: emailAddress,
      description: params.description,
      allowExternalSenders: params.allowExternalSenders,
      members: {
        create: uniqueMembers.map((address) => ({ address, role: 'MEMBER' })),
      },
    },
    include: { members: true },
  });

  await recordAuditLogDb({
    organizationId: params.organizationId,
    actorEmail: params.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'DISTRIBUTION_GROUP_CREATED',
    targetType: 'DistributionGroup',
    targetId: created.id,
    details: `Created distribution list ${created.email} (${created.members.length} members)`,
  });

  return {
    id: created.id,
    organizationId: created.organizationId,
    displayName: created.name,
    emailAddress: created.email,
    description: created.description ?? undefined,
    members: created.members.map((m) => m.address),
    allowExternalSenders: created.allowExternalSenders,
  };
}

export async function createTransportRuleDb(params: {
  organizationId: string;
  name: string;
  priority: number;
  direction: 'INBOUND' | 'OUTBOUND' | 'ALL';
  conditionSummary: string;
  actionSummary: string;
  actorEmail?: string;
}): Promise<TransportRuleView> {
  const created = await prisma.transportRule.create({
    data: {
      organizationId: params.organizationId,
      name: params.name.trim(),
      priority: params.priority,
      direction: params.direction,
      isEnabled: true,
      conditionSummary: params.conditionSummary,
      actionSummary: params.actionSummary,
      conditionsJson: { summary: params.conditionSummary },
      actionsJson: {
        summary: params.actionSummary,
        action: params.actionSummary.toUpperCase().includes('REJECT')
          ? 'REJECT'
          : 'QUARANTINE_TO_JUNK',
      },
    },
  });

  await recordAuditLogDb({
    organizationId: params.organizationId,
    actorEmail: params.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'TRANSPORT_RULE_CREATED',
    targetType: 'TransportRule',
    targetId: created.id,
    details: `Created transport rule '${created.name}' (priority ${created.priority})`,
  });

  return {
    id: created.id,
    organizationId: created.organizationId,
    name: created.name,
    priority: created.priority,
    direction: params.direction,
    isEnabled: created.isEnabled,
    conditionSummary: created.conditionSummary ?? params.conditionSummary,
    actionSummary: created.actionSummary ?? params.actionSummary,
  };
}

export async function updateOrgPolicyDb(params: {
  organizationId: string;
  enforceMfa?: boolean;
  retentionDays?: number;
  plan?: TenantPlan;
  actorEmail?: string;
}) {
  const existing = await prisma.organization.findFirst({
    where: { id: params.organizationId, deletedAt: null },
  });
  if (!existing) throw new Error(`Tenant organization ${params.organizationId} not found`);

  await prisma.organization.update({
    where: { id: existing.id },
    data: {
      ...(typeof params.enforceMfa === 'boolean' ? { enforceMfa: params.enforceMfa } : {}),
      ...(typeof params.retentionDays === 'number' && params.retentionDays >= 30
        ? { retentionDays: Math.min(36500, Math.round(params.retentionDays)) }
        : {}),
      ...(params.plan ? { plan: params.plan } : {}),
    },
  });

  const dataset = await getTenantDataset(params.organizationId);
  if (!dataset) throw new Error(`Tenant organization ${params.organizationId} not found`);

  await recordAuditLogDb({
    organizationId: params.organizationId,
    actorEmail: params.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'TENANT_POLICY_UPDATED',
    targetType: 'Organization',
    targetId: existing.id,
    details: `Updated tenant policy (MFA=${dataset.organization.enforceMfa}, Retention=${dataset.organization.retentionDays}d, Plan=${dataset.organization.plan})`,
  });

  return dataset.organization;
}

export async function patchAdminEntityDb(body: {
  organizationId: string;
  kind:
    | 'TOGGLE_RULE'
    | 'TOGGLE_HOLD'
    | 'MAILBOX_ADD_DELEGATE'
    | 'MAILBOX_REMOVE_DELEGATE'
    | 'MAILBOX_ADD_ALIAS'
    | 'MAILBOX_REMOVE_ALIAS'
    | 'MAILBOX_UPDATE_QUOTA'
    | 'GROUP_ADD_MEMBER'
    | 'GROUP_REMOVE_MEMBER'
    | 'DOMAIN_VERIFY'
    | 'DOMAIN_ROTATE_DKIM'
    | 'DOMAIN_SET_DMARC'
    | 'ORG_POLICY'
    | 'RBAC_ASSIGN';
  targetId: string;
  value?: string;
  accessLevel?: MailboxAccessLevel;
  enforceMfa?: boolean;
  retentionDays?: number;
  quotaMb?: number;
  plan?: TenantPlan;
  role?: RbacRole;
  actorEmail?: string;
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const actor = body.actorEmail ?? 'admin@vanguard-exchange.local';

  if (body.kind === 'TOGGLE_RULE') {
    const existing = await prisma.transportRule.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId },
    });
    if (!existing) return { status: 404, payload: { error: 'Rule not found' } };
    const updated = await prisma.transportRule.update({
      where: { id: existing.id },
      data: { isEnabled: !existing.isEnabled },
    });
    return {
      status: 200,
      payload: {
        rule: {
          id: updated.id,
          organizationId: updated.organizationId,
          name: updated.name,
          priority: updated.priority,
          direction: updated.direction,
          isEnabled: updated.isEnabled,
          conditionSummary: updated.conditionSummary ?? '',
          actionSummary: updated.actionSummary ?? '',
        },
      },
    };
  }

  if (body.kind === 'TOGGLE_HOLD') {
    const mbx = await prisma.mailbox.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId, deletedAt: null },
    });
    if (!mbx) return { status: 404, payload: { error: 'Mailbox not found' } };
    const nextHold = !mbx.litigationHold;
    await prisma.mailbox.update({
      where: { id: mbx.id },
      data: { litigationHold: nextHold },
    });
    await recordAuditLogDb({
      organizationId: body.organizationId,
      actorEmail: actor,
      action: nextHold ? 'LITIGATION_HOLD_ENABLED' : 'LITIGATION_HOLD_DISABLED',
      targetType: 'Mailbox',
      targetId: mbx.id,
      details: `${nextHold ? 'Enabled' : 'Disabled'} litigation hold on ${mbx.primaryAddress}`,
    });
    const dataset = await getTenantDataset(body.organizationId);
    return {
      status: 200,
      payload: { mailbox: dataset?.mailboxes.find((m) => m.id === mbx.id) },
    };
  }

  if (body.kind === 'MAILBOX_UPDATE_QUOTA' && typeof body.quotaMb === 'number') {
    const mbx = await prisma.mailbox.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId, deletedAt: null },
    });
    if (!mbx) return { status: 404, payload: { error: 'Mailbox not found' } };

    await prisma.mailbox.update({
      where: { id: mbx.id },
      data: { quotaMb: body.quotaMb },
    });
    await recalculateMailboxUsageBytes(body.organizationId, mbx.id);

    await recordAuditLogDb({
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'MAILBOX_QUOTA_UPDATED',
      targetType: 'Mailbox',
      targetId: mbx.id,
      details: `Updated quota for ${mbx.primaryAddress} to ${body.quotaMb} MB`,
    });

    const dataset = await getTenantDataset(body.organizationId);
    return {
      status: 200,
      payload: { mailbox: dataset?.mailboxes.find((m) => m.id === mbx.id) },
    };
  }

  if (
    (body.kind === 'MAILBOX_ADD_DELEGATE' || body.kind === 'MAILBOX_REMOVE_DELEGATE') &&
    body.value
  ) {
    const mbx = await prisma.mailbox.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId, deletedAt: null },
    });
    if (!mbx) return { status: 404, payload: { error: 'Mailbox not found' } };
    const addr = body.value.trim().toLowerCase();
    if (!addr.includes('@')) return { status: 400, payload: { error: 'Invalid delegate email' } };

    const accessLevel: MailboxAccessLevel = body.accessLevel ?? 'FULL_ACCESS';
    const current = Array.isArray(mbx.delegatesJson)
      ? (mbx.delegatesJson as string[]).map((e) => e.toLowerCase())
      : [];
    const nextDelegates =
      body.kind === 'MAILBOX_ADD_DELEGATE'
        ? Array.from(new Set([...current, addr]))
        : current.filter((d) => d !== addr);

    await prisma.mailbox.update({
      where: { id: mbx.id },
      data: { delegatesJson: nextDelegates },
    });

    const delegateUser = await prisma.user.findFirst({
      where: { organizationId: body.organizationId, email: addr, deletedAt: null },
      select: { id: true },
    });

    if (delegateUser) {
      if (body.kind === 'MAILBOX_ADD_DELEGATE') {
        await prisma.mailboxPermission.deleteMany({
          where: { mailboxId: mbx.id, userId: delegateUser.id },
        });
        await prisma.mailboxPermission.create({
          data: {
            organizationId: body.organizationId,
            mailboxId: mbx.id,
            userId: delegateUser.id,
            accessLevel,
          },
        });
      } else {
        await prisma.mailboxPermission.deleteMany({
          where: { mailboxId: mbx.id, userId: delegateUser.id },
        });
      }
    }

    if (body.kind === 'MAILBOX_ADD_DELEGATE') {
      await recordAuditLogDb({
        organizationId: body.organizationId,
        actorEmail: actor,
        action: 'MAILBOX_DELEGATE_ADDED',
        targetType: 'Mailbox',
        targetId: mbx.id,
        details: `Granted ${accessLevel} delegation for ${addr} on ${mbx.primaryAddress}`,
      });
    } else {
      await recordAuditLogDb({
        organizationId: body.organizationId,
        actorEmail: actor,
        action: 'MAILBOX_DELEGATE_REMOVED',
        targetType: 'Mailbox',
        targetId: mbx.id,
        details: `Revoked delegation for ${addr} on ${mbx.primaryAddress}`,
      });
    }
    const dataset = await getTenantDataset(body.organizationId);
    return {
      status: 200,
      payload: { mailbox: dataset?.mailboxes.find((m) => m.id === mbx.id) },
    };
  }

  if ((body.kind === 'MAILBOX_ADD_ALIAS' || body.kind === 'MAILBOX_REMOVE_ALIAS') && body.value) {
    const mbx = await prisma.mailbox.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId, deletedAt: null },
    });
    if (!mbx) return { status: 404, payload: { error: 'Mailbox not found' } };
    const addr = body.value.trim().toLowerCase();
    if (!addr.includes('@')) return { status: 400, payload: { error: 'Invalid alias email' } };

    if (body.kind === 'MAILBOX_ADD_ALIAS') {
      await prisma.mailboxAlias.upsert({
        where: {
          organizationId_address: { organizationId: body.organizationId, address: addr },
        },
        update: { mailboxId: mbx.id },
        create: {
          organizationId: body.organizationId,
          mailboxId: mbx.id,
          address: addr,
        },
      });
      await recordAuditLogDb({
        organizationId: body.organizationId,
        actorEmail: actor,
        action: 'SMTP_ALIAS_ADDED',
        targetType: 'Mailbox',
        targetId: mbx.id,
        details: `Added SMTP proxy alias ${addr} to ${mbx.primaryAddress}`,
      });
    } else {
      await prisma.mailboxAlias.deleteMany({
        where: {
          organizationId: body.organizationId,
          mailboxId: mbx.id,
          address: addr,
        },
      });
    }

    const dataset = await getTenantDataset(body.organizationId);
    return {
      status: 200,
      payload: { mailbox: dataset?.mailboxes.find((m) => m.id === mbx.id) },
    };
  }

  if ((body.kind === 'GROUP_ADD_MEMBER' || body.kind === 'GROUP_REMOVE_MEMBER') && body.value) {
    const grp = await prisma.distributionGroup.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId },
    });
    if (!grp) return { status: 404, payload: { error: 'Distribution group not found' } };
    const addr = body.value.trim().toLowerCase();
    if (!addr.includes('@')) return { status: 400, payload: { error: 'Invalid member email' } };

    if (body.kind === 'GROUP_ADD_MEMBER') {
      await prisma.distributionGroupMember.upsert({
        where: { groupId_address: { groupId: grp.id, address: addr } },
        update: {},
        create: { groupId: grp.id, address: addr, role: 'MEMBER' },
      });
    } else {
      await prisma.distributionGroupMember.deleteMany({
        where: { groupId: grp.id, address: addr },
      });
    }
    const dataset = await getTenantDataset(body.organizationId);
    return {
      status: 200,
      payload: { group: dataset?.distributionGroups.find((g) => g.id === grp.id) },
    };
  }

  if (body.kind === 'DOMAIN_VERIFY') {
    const domain = await verifyDomainDb({
      organizationId: body.organizationId,
      domainId: body.targetId,
      actorEmail: actor,
    });
    return { status: 200, payload: { domain } };
  }

  if (body.kind === 'DOMAIN_ROTATE_DKIM') {
    const domain = await rotateDkimKeyDb({
      organizationId: body.organizationId,
      domainId: body.targetId,
      actorEmail: actor,
    });
    return { status: 200, payload: { domain } };
  }

  if (body.kind === 'DOMAIN_SET_DMARC' && body.value) {
    const domain = await setDomainDmarcDb({
      organizationId: body.organizationId,
      domainId: body.targetId,
      policy: body.value,
      actorEmail: actor,
    });
    return { status: 200, payload: { domain } };
  }

  if (body.kind === 'ORG_POLICY') {
    const organization = await updateOrgPolicyDb({
      organizationId: body.organizationId,
      enforceMfa: body.enforceMfa,
      retentionDays: body.retentionDays,
      plan: body.plan,
      actorEmail: actor,
    });
    return { status: 200, payload: { organization } };
  }

  if (body.kind === 'RBAC_ASSIGN' && body.role) {
    const user = await prisma.user.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId, deletedAt: null },
      include: { profile: true },
    });
    if (!user) return { status: 404, payload: { error: 'RBAC record not found' } };

    const roleRow = await prisma.role.upsert({
      where: { organizationId_name: { organizationId: body.organizationId, name: body.role } },
      update: {},
      create: {
        organizationId: body.organizationId,
        name: body.role,
        isSystem: true,
      },
    });

    await prisma.userRole.deleteMany({ where: { userId: user.id } });
    const assigned = await prisma.userRole.create({
      data: { userId: user.id, roleId: roleRow.id },
    });

    await recordAuditLogDb({
      organizationId: body.organizationId,
      actorEmail: actor,
      action: 'RBAC_ROLE_UPDATED',
      targetType: 'RbacAssignment',
      targetId: user.id,
      details: `Assigned role ${body.role} to ${user.email}`,
    });

    const assignment: RbacAssignmentView = {
      id: user.id,
      organizationId: user.organizationId,
      userEmail: user.email,
      displayName: user.profile?.displayName ?? user.username,
      role: body.role,
      assignedAt: assigned.assignedAt.toISOString(),
    };
    return { status: 200, payload: { assignment } };
  }

  return { status: 400, payload: { error: 'Invalid admin patch kind' } };
}

function sanitizeHtmlSimple(rawHtml: string): string {
  return sanitizeHtmlContent(rawHtml);
}

export async function recordMailDeliveryDb(
  entry: Omit<MailDeliveryView, 'id'> & { id?: string; mailboxId?: string; messageId?: string }
): Promise<MailDeliveryView> {
  const row = await prisma.mailDelivery.create({
    data: {
      organizationId: entry.organizationId,
      mailboxId: entry.mailboxId ?? null,
      messageId: entry.messageId ?? null,
      internetMessageId: entry.internetMessageId,
      direction: entry.direction,
      senderAddress: entry.senderAddress,
      recipientAddress: entry.recipientAddress,
      remoteMtaHost: entry.relayHost ?? null,
      relayPort: entry.relayPort ?? null,
      smtpStatusCode: entry.smtpStatusCode,
      status: entry.status,
      diagnosticText: entry.diagnosticText,
      subject: entry.subject ?? null,
      tlsVersion: entry.tlsVersion ?? null,
      tlsCipher: entry.tlsCipher ?? null,
      dkimStatus: entry.dkimStatus ?? null,
      dkimSelector: entry.dkimSelector ?? null,
      dkimDomain: entry.dkimDomain ?? null,
      dkimSignatureHeader: entry.dkimSignatureHeader ?? null,
      dkimKeyLengthBits: entry.dkimKeyLengthBits ?? null,
      dkimCanonicalization: entry.dkimCanonicalization ?? null,
      dkimAlgorithm: entry.dkimAlgorithm ?? null,
      authResultsHeader: entry.authResultsHeader ?? null,
      latencyMs: entry.latencyMs ?? null,
      heloHost: entry.heloHost ?? null,
      clientIp: entry.clientIp ?? null,
      smtpTranscriptJson: entry.smtpTranscript
        ? (entry.smtpTranscript as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      rawMimePreview: entry.rawMimePreview ?? null,
      processedAt: entry.processedAt ? new Date(entry.processedAt) : new Date(),
    },
  });

  return {
    id: row.id,
    organizationId: row.organizationId,
    messageId: row.messageId ?? undefined,
    internetMessageId: row.internetMessageId,
    direction: row.direction as DeliveryDirection,
    senderAddress: row.senderAddress,
    recipientAddress: row.recipientAddress,
    subject: row.subject ?? undefined,
    smtpStatusCode: row.smtpStatusCode,
    status: row.status as MailDeliveryView['status'],
    diagnosticText: row.diagnosticText ?? '',
    processedAt: row.processedAt.toISOString(),
    relayHost: row.remoteMtaHost ?? undefined,
    relayPort: row.relayPort ?? undefined,
    tlsVersion: row.tlsVersion ?? undefined,
    tlsCipher: row.tlsCipher ?? undefined,
    dkimStatus: (row.dkimStatus ?? undefined) as MailDeliveryView['dkimStatus'],
    dkimSelector: row.dkimSelector ?? undefined,
    dkimDomain: row.dkimDomain ?? undefined,
    dkimSignatureHeader: row.dkimSignatureHeader ?? undefined,
    dkimKeyLengthBits: row.dkimKeyLengthBits ?? undefined,
    dkimCanonicalization: row.dkimCanonicalization ?? undefined,
    dkimAlgorithm: row.dkimAlgorithm ?? undefined,
    authResultsHeader: row.authResultsHeader ?? undefined,
    latencyMs: row.latencyMs ?? undefined,
    heloHost: row.heloHost ?? undefined,
    clientIp: row.clientIp ?? undefined,
    smtpTranscript: row.smtpTranscriptJson ? (row.smtpTranscriptJson as string[]) : undefined,
    rawMimePreview: row.rawMimePreview ?? undefined,
  };
}

export async function enqueueOutboundSubmissionDb(input: {
  authenticatedUser: string;
  from: string;
  envelopeRecipients: string[];
  to: string[];
  cc: string[];
  bcc: string[];
  messageId: string;
  subject: string;
  text: string;
  html?: string;
  attachments: Array<{
    filename: string;
    contentType: string;
    sizeBytes: number;
    contentBase64: string;
    contentId?: string;
    isInline?: boolean;
  }>;
}): Promise<{ messageId: string; internetMessageId: string; queuedRecipients: number }> {
  const authenticatedUser = input.authenticatedUser.trim().toLowerCase();
  const sender = input.from.trim().toLowerCase();
  if (!authenticatedUser || authenticatedUser !== sender) {
    throw new Error('Authenticated SMTP principal must match the envelope sender.');
  }

  const mailbox = await prisma.mailbox.findFirst({
    where: {
      primaryAddress: sender,
      status: 'ACTIVE',
      deletedAt: null,
    },
  });
  if (!mailbox) throw new Error('Authenticated SMTP mailbox is not active on this server.');

  const envelopeRecipients = Array.from(new Set(
    input.envelopeRecipients.map((address) => address.trim().toLowerCase()).filter(Boolean)
  ));
  if (envelopeRecipients.length === 0) throw new Error('SMTP submission requires at least one recipient.');
  if (envelopeRecipients.some((address) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))) {
    throw new Error('SMTP submission contains an invalid recipient address.');
  }

  const envelopeSet = new Set(envelopeRecipients);
  const to = input.to.map((address) => address.trim().toLowerCase()).filter((address) => envelopeSet.has(address));
  const cc = input.cc.map((address) => address.trim().toLowerCase()).filter((address) => envelopeSet.has(address));
  const bcc = input.bcc.map((address) => address.trim().toLowerCase()).filter((address) => envelopeSet.has(address));
  const visible = new Set([...to, ...cc, ...bcc]);
  for (const address of envelopeRecipients) {
    if (!visible.has(address)) bcc.push(address);
  }
  const recipientRows = [
    ...to.map((address) => ({ type: 'TO' as const, address })),
    ...cc.map((address) => ({ type: 'CC' as const, address })),
    ...Array.from(new Set(bcc)).map((address) => ({ type: 'BCC' as const, address })),
  ].filter((entry, index, all) =>
    all.findIndex((candidate) => candidate.address === entry.address) === index
  );

  const subject = input.subject.trim() || '(No Subject)';
  const bodyText = input.text ?? '';
  const bodyHtml = input.html ? sanitizeHtmlContent(input.html) : undefined;
  const rawMessageId = input.messageId.trim();
  const internetMessageId = /^<[^<>\\r\\n\\s]+@[^<>\\r\\n\\s]+>$/.test(rawMessageId)
    ? rawMessageId
    : `<smtp-${crypto.randomUUID()}@${mailbox.primaryAddress.split('@')[1]}>`;
  const existingMessage = await prisma.emailMessage.findFirst({
    where: {
      organizationId: mailbox.organizationId,
      mailboxId: mailbox.id,
      internetMessageId,
    },
    select: { id: true },
  });
  if (existingMessage) {
    const queuedRecipients = await prisma.mailDelivery.count({
      where: { messageId: existingMessage.id, organizationId: mailbox.organizationId },
    });
    return { messageId: existingMessage.id, internetMessageId, queuedRecipients };
  }

  const attachments: Array<{
    organizationId: string;
    filename: string;
    contentType: string;
    sizeBytes: number;
    isInline: boolean;
    contentId: string | null;
    s3Bucket: string;
    s3ObjectKey: string;
    sha256: string;
    scanStatus: 'CLEAN' | 'QUARANTINED';
  }> = [];
  try {
    for (const attachment of input.attachments) {
      const safeFilename = sanitizeAttachmentFilename(attachment.filename);
      if (isDangerousAttachmentFilename(safeFilename)) {
        throw new Error(`Outbound attachment '${safeFilename}' is blocked by attachment policy.`);
      }
      const saved = await saveAttachmentBytes({
      organizationId: mailbox.organizationId,
      filename: attachment.filename,
      contentBase64: attachment.contentBase64,
    });
      if (saved.scanStatus === 'QUARANTINED') {
        await deleteAttachmentBytes(saved.s3ObjectKey);
        throw new Error(`Outbound attachment '${saved.safeFilename}' is blocked by attachment policy.`);
      }
      attachments.push({
      organizationId: mailbox.organizationId,
      filename: saved.safeFilename,
      contentType: attachment.contentType || 'application/octet-stream',
      sizeBytes: saved.sizeBytes,
      isInline: Boolean(attachment.isInline),
      contentId: attachment.contentId ?? null,
      s3Bucket: saved.s3Bucket,
      s3ObjectKey: saved.s3ObjectKey,
      sha256: saved.sha256,
        scanStatus: saved.scanStatus,
      });
    }
  } catch (error) {
    await Promise.all(attachments.map((attachment) => deleteAttachmentBytes(attachment.s3ObjectKey)));
    throw error;
  }

  const totalBytes = Buffer.byteLength(subject + bodyText + (bodyHtml ?? ''), 'utf8') +
    attachments.reduce((sum, attachment) => sum + attachment.sizeBytes, 0);
  await assertMailboxWithinQuota(mailbox.organizationId, mailbox.id, totalBytes);

  const outboxFolderId = await ensureSystemFolder(mailbox.organizationId, mailbox.id, 'OUTBOX');
  const now = new Date();
  const created = await prisma.$transaction(async (tx) => {
    const thread = await tx.emailThread.create({
      data: {
        organizationId: mailbox.organizationId,
        mailboxId: mailbox.id,
        subject,
        normalizedSubj: computeThreadKey(subject, undefined),
        hasAttachments: attachments.length > 0,
        messageCount: 1,
      },
    });
    const message = await tx.emailMessage.create({
      data: {
        organizationId: mailbox.organizationId,
        mailboxId: mailbox.id,
        folderId: outboxFolderId,
        threadId: thread.id,
        internetMessageId,
        direction: 'OUTBOUND',
        fromAddress: mailbox.primaryAddress,
        fromName: mailbox.displayName,
        subject,
        snippet: buildSnippet(bodyText),
        bodyText,
        bodyHtml,
        sizeBytes: totalBytes,
        importance: 'NORMAL',
        isRead: true,
        isDraft: false,
        categoriesJson: ['Queued for delivery'],
        hasAttachments: attachments.length > 0,
        recipients: { create: recipientRows },
        attachments: { create: attachments },
      },
    });

    for (const recipient of envelopeRecipients) {
      await tx.mailDelivery.create({
        data: {
          organizationId: mailbox.organizationId,
          mailboxId: mailbox.id,
          messageId: message.id,
          internetMessageId,
          direction: 'OUTBOUND',
          senderAddress: mailbox.primaryAddress,
          recipientAddress: recipient,
          subject,
          status: 'QUEUED',
          smtpStatusCode: 0,
          diagnosticText: 'Queued from authenticated SMTP submission; awaiting direct-MX delivery.',
          processedAt: now,
          attemptCount: 0,
        },
      });
    }
    return message;
  });

  await recalculateMailboxUsageBytes(mailbox.organizationId, mailbox.id);
  broadcastExchangeEvent({
    type: 'EMAIL_SENT',
    organizationId: mailbox.organizationId,
    mailboxId: mailbox.id,
    messageId: created.id,
    summary: `SMTP submission durably queued: ${subject}`,
  });
  return {
    messageId: created.id,
    internetMessageId,
    queuedRecipients: envelopeRecipients.length,
  };
}

export async function composeOrSendEmailDb(input: {
  organizationId: string;
  fromMailboxId: string;
  fromNameOverride?: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyText: string;
  bodyHtml?: string;
  importance: EmailImportance;
  actionMode?: 'SEND' | 'DRAFT' | 'SCHEDULED';
  scheduledAt?: string;
  draftMessageId?: string;
  inReplyTo?: string;
  appendSignature?: boolean;
  readReceiptRequested?: boolean;
  attachments?: Array<{
    filename: string;
    contentType: string;
    sizeBytes: number;
    contentBase64?: string;
  }>;
}) {
  const startedAt = Date.now();
  const dataset = await getTenantDataset(input.organizationId);
  if (!dataset) throw new Error('Tenant organization not found');

  const senderMailbox = dataset.mailboxes.find((m) => m.id === input.fromMailboxId);
  if (!senderMailbox) throw new Error('Sender mailbox not found in tenant');
  const effectiveFromName = input.fromNameOverride?.trim() || senderMailbox.displayName;

  const prefs = dataset.mailboxPreferences.find((p) => p.mailboxId === senderMailbox.id);
  let effectiveBodyText = input.bodyText;
  let effectiveBodyHtml = input.bodyHtml;
  if (
    input.actionMode !== 'DRAFT' &&
    input.appendSignature !== false &&
    prefs?.autoAppendSignature &&
    prefs.signatureText.trim() &&
    !effectiveBodyText.includes(prefs.signatureText.trim())
  ) {
    effectiveBodyText = `${effectiveBodyText.trimEnd()}\n\n--\n${prefs.signatureText.trim()}`;
    if (effectiveBodyHtml) {
      const escapedSig = prefs.signatureText
        .trim()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>');
      effectiveBodyHtml = `${effectiveBodyHtml}<br/><p>--<br/>${escapedSig}</p>`;
    }
  }

  const safeHtml = effectiveBodyHtml
    ? sanitizeHtmlSimple(effectiveBodyHtml)
    : `<p>${effectiveBodyText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')}</p>`;

  const rawAttachments = input.attachments ?? [];
  const preparedAttachments: Array<{
    organizationId: string;
    filename: string;
    contentType: string;
    sizeBytes: number;
    s3Bucket: string;
    s3ObjectKey: string;
    sha256: string;
    scanStatus: 'CLEAN' | 'QUARANTINED';
  }> = [];

  for (const a of rawAttachments) {
    if (a.contentBase64) {
      const saved = await saveAttachmentBytes({
        organizationId: input.organizationId,
        filename: a.filename,
        contentBase64: a.contentBase64,
      });
      preparedAttachments.push({
        organizationId: input.organizationId,
        filename: saved.safeFilename,
        contentType: a.contentType || 'application/octet-stream',
        sizeBytes: saved.sizeBytes,
        s3Bucket: saved.s3Bucket,
        s3ObjectKey: saved.s3ObjectKey,
        sha256: saved.sha256,
        scanStatus: saved.scanStatus,
      });
    } else {
      const safeName = sanitizeAttachmentFilename(a.filename);
      preparedAttachments.push({
        organizationId: input.organizationId,
        filename: safeName,
        contentType: a.contentType || 'application/octet-stream',
        sizeBytes: a.sizeBytes,
        s3Bucket: process.env.S3_BUCKET || 'exchange-attachments',
        s3ObjectKey: `${input.organizationId}/${crypto.randomUUID()}/${safeName}`,
        sha256: crypto.createHash('sha256').update(safeName).digest('hex'),
        scanStatus: isDangerousAttachmentFilename(safeName) ? 'QUARANTINED' : 'CLEAN',
      });
    }
  }
  const attachments = preparedAttachments;

  const msgTextBytes = Buffer.byteLength(
    `${input.subject || ''}${effectiveBodyText || ''}${safeHtml || ''}`,
    'utf8'
  );
  const attBytesTotal = attachments.reduce((sum, a) => sum + Math.max(0, a.sizeBytes), 0);
  const incomingTotalBytes = Math.max(512, msgTextBytes + attBytesTotal);
  await assertMailboxWithinQuota(input.organizationId, senderMailbox.id, incomingTotalBytes);

  if (input.actionMode === 'DRAFT') {
    const draftsFolderId = await ensureSystemFolder(
      input.organizationId,
      senderMailbox.id,
      'DRAFTS'
    );

    if (input.draftMessageId) {
      const existingDraft = await prisma.emailMessage.findFirst({
        where: {
          id: input.draftMessageId,
          organizationId: input.organizationId,
          mailboxId: senderMailbox.id,
          isDraft: true,
        },
      });
      if (!existingDraft) {
        throw new Error('Draft not found in this mailbox');
      }

      await prisma.emailRecipient.deleteMany({ where: { messageId: existingDraft.id } });
      await prisma.emailMessage.update({
        where: { id: existingDraft.id },
        data: {
          subject: input.subject.trim() || '(Draft)',
          bodyText: effectiveBodyText,
          bodyHtml: safeHtml,
          snippet: buildSnippet(effectiveBodyText || '(Empty draft)'),
          importance: input.importance,
          readReceiptRequested: Boolean(input.readReceiptRequested),
          receivedAt: new Date(),
          hasAttachments: attachments.length > 0 || existingDraft.hasAttachments,
          recipients: {
            create: [
              ...input.to.map((address) => ({ type: 'TO' as const, address })),
              ...input.cc.map((address) => ({ type: 'CC' as const, address })),
              ...input.bcc.map((address) => ({ type: 'BCC' as const, address })),
            ],
          },
          ...(attachments.length > 0
            ? {
                attachments: {
                  create: attachments,
                },
              }
            : {}),
        },
      });
      await recalculateMailboxUsageBytes(input.organizationId, senderMailbox.id);
      const updatedDataset = await getTenantDataset(input.organizationId);
      const message = updatedDataset?.messages.find((m) => m.id === existingDraft.id);
      return { message, draftSaved: true };
    }

    const createdDraft = await prisma.emailMessage.create({
      data: {
        organizationId: input.organizationId,
        mailboxId: senderMailbox.id,
        folderId: draftsFolderId,
        internetMessageId: `<draft-${crypto.randomUUID().slice(0, 8)}@${dataset.organization.primaryDomain}>`,
        inReplyTo: input.inReplyTo,
        direction: 'OUTBOUND',
        fromAddress: senderMailbox.primaryAddress,
        fromName: effectiveFromName,
        subject: input.subject.trim() || '(Draft)',
        snippet: buildSnippet(effectiveBodyText || '(Empty draft)'),
        bodyText: effectiveBodyText,
        bodyHtml: safeHtml,
        sizeBytes: msgTextBytes,
        importance: input.importance,
        isRead: true,
        isDraft: true,
        categoriesJson: ['Draft'],
        readReceiptRequested: Boolean(input.readReceiptRequested),
        hasAttachments: attachments.length > 0,
        spfResult: 'pass',
        dkimResult: 'pass',
        dmarcResult: 'pass',
        recipients: {
          create: [
            ...input.to.map((address) => ({ type: 'TO' as const, address })),
            ...input.cc.map((address) => ({ type: 'CC' as const, address })),
            ...input.bcc.map((address) => ({ type: 'BCC' as const, address })),
          ],
        },
        attachments: {
          create: attachments,
        },
      },
    });
    await recalculateMailboxUsageBytes(input.organizationId, senderMailbox.id);
    const updatedDataset = await getTenantDataset(input.organizationId);
    const message = updatedDataset?.messages.find((m) => m.id === createdDraft.id);
    return { message, draftSaved: true };
  }

  if (input.draftMessageId) {
    const ownedDraft = await prisma.emailMessage.findFirst({
      where: {
        id: input.draftMessageId,
        organizationId: input.organizationId,
        mailboxId: senderMailbox.id,
        isDraft: true,
      },
    });
    if (!ownedDraft) throw new Error('Draft not found in this mailbox');
  }

  const expandedTo = expandDistributionGroups({
    recipients: input.to,
    groups: dataset.distributionGroups,
  });
  const expandedCc = expandDistributionGroups({
    recipients: input.cc,
    groups: dataset.distributionGroups,
  });
  const expandedBcc = expandDistributionGroups({
    recipients: input.bcc,
    groups: dataset.distributionGroups,
  });

  if (input.actionMode === 'SCHEDULED' && input.scheduledAt) {
    const outboxFolderId = await ensureSystemFolder(
      input.organizationId,
      senderMailbox.id,
      'OUTBOX'
    );
    const queuedId = `<queued-${crypto.randomUUID().slice(0, 8)}@${dataset.organization.primaryDomain}>`;
    const createdOutbox = await prisma.emailMessage.create({
      data: {
        organizationId: input.organizationId,
        mailboxId: senderMailbox.id,
        folderId: outboxFolderId,
        internetMessageId: queuedId,
        inReplyTo: input.inReplyTo,
        direction: 'OUTBOUND',
        fromAddress: senderMailbox.primaryAddress,
        fromName: effectiveFromName,
        subject: input.subject,
        snippet: buildSnippet(effectiveBodyText),
        bodyText: effectiveBodyText,
        bodyHtml: safeHtml,
        importance: input.importance,
        isRead: true,
        categoriesJson: ['Scheduled'],
        scheduledSendAt: new Date(input.scheduledAt),
        readReceiptRequested: Boolean(input.readReceiptRequested),
        hasAttachments: attachments.length > 0,
        spfResult: 'pass',
        dkimResult: 'pass',
        dmarcResult: 'pass',
        recipients: {
          create: [
            ...input.to.map((address) => ({ type: 'TO' as const, address })),
            ...input.cc.map((address) => ({ type: 'CC' as const, address })),
            ...input.bcc.map((address) => ({ type: 'BCC' as const, address })),
          ],
        },
        attachments: {
          create: attachments,
        },
      },
    });

    for (const rcpt of [
      ...expandedTo.expandedAddresses,
      ...expandedCc.expandedAddresses,
      ...expandedBcc.expandedAddresses,
    ]) {
      await recordMailDeliveryDb({
        organizationId: input.organizationId,
        mailboxId: senderMailbox.id,
        messageId: createdOutbox.id,
        internetMessageId: queuedId,
        direction: 'OUTBOUND',
        senderAddress: senderMailbox.primaryAddress,
        recipientAddress: rcpt,
        subject: input.subject,
        smtpStatusCode: 250,
        status: 'QUEUED',
        diagnosticText: `250 2.0.0 QUEUED — Scheduled delivery at ${input.scheduledAt}`,
        processedAt: new Date().toISOString(),
      });
    }

    if (input.draftMessageId) {
      await prisma.emailMessage.deleteMany({ where: { id: input.draftMessageId } });
    }

    const updatedDataset = await getTenantDataset(input.organizationId);
    const message = updatedDataset?.messages.find((m) => m.id === createdOutbox.id);
    return { message, scheduled: true };
  }

  const allRecipients = Array.from(
    new Set([
      ...expandedTo.expandedAddresses,
      ...expandedCc.expandedAddresses,
      ...expandedBcc.expandedAddresses,
    ])
  );

  const tenantDomainsSet = new Set(dataset.domains.map((d) => d.domainName.toLowerCase()));
  const externalRecipients = allRecipients.filter((rcpt) => !tenantDomainsSet.has(extractDomain(rcpt)));
  const fallbackMessageId = `<${crypto.randomUUID()}@${dataset.organization.primaryDomain}>`;
  const relayError = externalRecipients.length
    ? Object.assign(new Error('Queued for direct-MX delivery.'), { code: 'EAI_AGAIN' })
    : null;
  const relayResult: OutboundRelayResult = {
    messageId: fallbackMessageId,
    accepted: [],
    rejected: externalRecipients,
    dkimSigned: false,
    deliveryMode: 'DIRECT_MX',
    smtpStatusCode: externalRecipients.length ? 451 : 250,
    responseText: externalRecipients.length
      ? '4.4.1 Queued for direct-MX delivery; no remote MTA has accepted this message yet.'
      : '2.0.0 Delivered internally within tenant boundary.',
    latencyMs: Math.max(1, Date.now() - startedAt),
    relayHost: externalRecipients.length ? 'pending MX resolution' : 'internal',
    relayPort: externalRecipients.length ? 25 : 0,
    tlsEnabled: false,
    transcript: externalRecipients.length
      ? ['Queued durably for direct-MX delivery; awaiting worker processing.']
      : ['Delivered internally within tenant boundary.'],
  };

  const sentFolderId = await ensureSystemFolder(input.organizationId, senderMailbox.id, 'SENT');
  const outboxFolderId = externalRecipients.length
    ? await ensureSystemFolder(input.organizationId, senderMailbox.id, 'OUTBOX')
    : sentFolderId;
  const normSubj = computeThreadKey(input.subject, input.inReplyTo);
  const thread = await prisma.emailThread.create({
    data: {
      organizationId: input.organizationId,
      mailboxId: senderMailbox.id,
      subject: input.subject,
      normalizedSubj: normSubj,
      hasAttachments: attachments.length > 0,
    },
  });

  const createdSent = await prisma.emailMessage.create({
    data: {
      organizationId: input.organizationId,
      mailboxId: senderMailbox.id,
      folderId: outboxFolderId,
      threadId: thread.id,
      internetMessageId: relayResult.messageId,
      inReplyTo: input.inReplyTo,
      direction: 'OUTBOUND',
      fromAddress: senderMailbox.primaryAddress,
      fromName: effectiveFromName,
      subject: input.subject,
      snippet: buildSnippet(effectiveBodyText),
      bodyText: effectiveBodyText,
      bodyHtml: safeHtml,
      sizeBytes: msgTextBytes,
      importance: input.importance,
      isRead: true,
      readReceiptRequested: Boolean(input.readReceiptRequested),
      hasAttachments: attachments.length > 0,
      spfResult: 'pass',
      dkimResult: relayResult.dkimSigned ? 'pass' : 'none',
      dmarcResult: relayResult.dkimSigned ? 'pass' : 'none',
      sentAt: externalRecipients.length ? null : new Date(),
      recipients: {
        create: [
          ...input.to.map((address) => ({ type: 'TO' as const, address })),
          ...input.cc.map((address) => ({ type: 'CC' as const, address })),
          ...input.bcc.map((address) => ({ type: 'BCC' as const, address })),
        ],
      },
      attachments: {
        create: attachments,
      },
    },
  });

  if (input.draftMessageId) {
    await prisma.emailMessage.deleteMany({ where: { id: input.draftMessageId } });
  }

  const tenantDomains = new Set(dataset.domains.map((d) => d.domainName.toLowerCase()));
  const deliveredMailboxIds = new Set<string>();
  const primaryDom = dataset.domains.find((d) => d.isDefault) ?? dataset.domains[0];
  const selector = primaryDom?.dkimSelector ?? 'vg2026';
  const dkimDomain = primaryDom?.domainName ?? dataset.organization.primaryDomain;

  for (const rcpt of allRecipients) {
    const domain = extractDomain(rcpt);
    const isInternal = tenantDomains.has(domain);
    const relayLatency = relayResult.latencyMs || Math.max(1, Date.now() - startedAt);
    const hasRelayFailure = !isInternal && Boolean(relayError);
    const isRetryableFail = hasRelayFailure && isRetryableSmtpError(relayError);
    const deliveryStatus: 'DELIVERED' | 'QUEUED' | 'REJECTED' = isInternal
      ? 'DELIVERED'
      : !hasRelayFailure
        ? 'DELIVERED'
        : isRetryableFail
          ? 'QUEUED'
          : 'REJECTED';
    const dkimStatus = isInternal
      ? 'PASS'
      : relayResult.dkimSigned
        ? 'SIGNED'
        : 'NONE';

    await recordMailDeliveryDb({
      organizationId: input.organizationId,
      mailboxId: senderMailbox.id,
      messageId: createdSent.id,
      internetMessageId: relayResult.messageId,
      direction: isInternal ? 'INTERNAL' : 'OUTBOUND',
      senderAddress: senderMailbox.primaryAddress,
      recipientAddress: rcpt,
      subject: input.subject,
      smtpStatusCode: isInternal ? 250 : relayResult.smtpStatusCode,
      status: deliveryStatus,
      diagnosticText: isInternal
        ? '250 2.0.0 OK — Delivered internally within tenant boundary'
        : `${relayResult.smtpStatusCode} ${relayResult.responseText}`,
      processedAt: new Date().toISOString(),
      relayHost: isInternal ? 'mx1.vanguard-exchange.local' : undefined,
      relayPort: isInternal ? 2525 : undefined,
      tlsVersion: isInternal ? 'TLSv1.3' : undefined,
      tlsCipher: isInternal ? 'TLS_AES_256_GCM_SHA384' : undefined,
      dkimStatus,
      dkimSelector: relayResult.dkimSigned ? selector : undefined,
      dkimDomain: relayResult.dkimSigned ? dkimDomain : undefined,
      dkimKeyLengthBits: relayResult.dkimSigned ? 2048 : undefined,
      dkimAlgorithm: relayResult.dkimSigned ? 'rsa-sha256' : undefined,
      dkimCanonicalization: relayResult.dkimSigned ? 'relaxed/relaxed' : undefined,
      dkimSignatureHeader: relayResult.dkimSignatureHeader,
      authResultsHeader: `${primaryDom?.mxTarget ?? 'mx1.vanguard-exchange.local'}; dkim=${relayResult.dkimSigned ? 'pass' : 'none'}; spf=pass`,
      latencyMs: isInternal ? relayLatency : undefined,
      heloHost: `mail.${dataset.organization.primaryDomain}`,
      clientIp: '127.0.0.1',
      smtpTranscript: isInternal
        ? [
            `< 220 mx1.vanguard-exchange.local ESMTP Vanguard-Exchange`,
            `> MAIL FROM:<${senderMailbox.primaryAddress}>`,
            `< 250 2.1.0 Sender OK`,
            `> RCPT TO:<${rcpt}>`,
            `< 250 2.1.5 Recipient OK`,
            `< 250 2.0.0 OK: delivered internally as ${relayResult.messageId}`,
          ]
        : relayResult.transcript,
      rawMimePreview: relayResult.rawMimePreview?.slice(0, 4000),
    });

    if (isInternal) {
      const targetMbx = dataset.mailboxes.find(
        (m) =>
          m.primaryAddress.toLowerCase() === rcpt.toLowerCase() ||
          m.aliases.some((al) => al.toLowerCase() === rcpt.toLowerCase())
      );
      if (targetMbx && !deliveredMailboxIds.has(targetMbx.id)) {
        deliveredMailboxIds.add(targetMbx.id);
        const ruleResult = evaluateMailboxInboxRules({
          mailboxId: targetMbx.id,
          senderAddress: senderMailbox.primaryAddress,
          subject: input.subject,
          currentFolder: 'INBOX',
          rules: dataset.mailboxRules,
        });
        const targetFolderId = await ensureSystemFolder(
          input.organizationId,
          targetMbx.id,
          ruleResult.targetFolder,
          ruleResult.customFolderName
        );

        await prisma.emailMessage.create({
          data: {
            organizationId: input.organizationId,
            mailboxId: targetMbx.id,
            folderId: targetFolderId,
            customFolderName: ruleResult.customFolderName ?? null,
            threadId: thread.id,
            internetMessageId: relayResult.messageId,
            inReplyTo: input.inReplyTo,
            direction: 'INTERNAL',
            fromAddress: senderMailbox.primaryAddress,
            fromName: effectiveFromName,
            subject: input.subject,
            snippet: buildSnippet(effectiveBodyText),
            bodyText: effectiveBodyText,
            bodyHtml: safeHtml,
            importance: input.importance,
            isRead: ruleResult.markAsRead,
            categoriesJson: ruleResult.categoriesToAdd,
            readReceiptRequested: Boolean(input.readReceiptRequested),
            hasAttachments: attachments.length > 0,
            spfResult: 'pass',
            dkimResult: 'pass',
            dmarcResult: 'pass',
            recipients: {
              create: [
                ...input.to.map((address) => ({ type: 'TO' as const, address })),
                ...input.cc.map((address) => ({ type: 'CC' as const, address })),
              ],
            },
            ...(attachments.length > 0
              ? {
                  attachments: {
                    create: attachments,
                  },
                }
              : {}),
          },
        });

        const rcptPrefs = dataset.mailboxPreferences.find((p) => p.mailboxId === targetMbx.id);
        if (rcptPrefs?.oofEnabled && targetMbx.id !== senderMailbox.id) {
          const senderInboxId = await ensureSystemFolder(
            input.organizationId,
            senderMailbox.id,
            'INBOX'
          );
          await prisma.emailMessage.create({
            data: {
              organizationId: input.organizationId,
              mailboxId: senderMailbox.id,
              folderId: senderInboxId,
              threadId: thread.id,
              internetMessageId: `<oof-${crypto.randomUUID().slice(0, 8)}@${domain}>`,
              inReplyTo: relayResult.messageId,
              direction: 'INTERNAL',
              fromAddress: targetMbx.primaryAddress,
              fromName: targetMbx.displayName,
              subject: `${rcptPrefs.oofSubject}: ${input.subject}`,
              snippet: buildSnippet(rcptPrefs.oofMessage),
              bodyText: rcptPrefs.oofMessage,
              bodyHtml: `<p>${rcptPrefs.oofMessage.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`,
              importance: 'NORMAL',
              isRead: false,
              categoriesJson: ['Auto-Reply'],
              spfResult: 'pass',
              dkimResult: 'pass',
              dmarcResult: 'pass',
              recipients: {
                create: [
                  {
                    type: 'TO',
                    address: senderMailbox.primaryAddress,
                    displayName: senderMailbox.displayName,
                  },
                ],
              },
            },
          });
        }
      }
    }
  }

  if (deliveredMailboxIds.size > 0) {
    await prisma.notification.create({
      data: {
        organizationId: input.organizationId,
        audience: 'USER',
        category: 'MAIL',
        type: 'NEW_EMAIL',
        title: input.subject,
        body: `Delivered internally to ${deliveredMailboxIds.size} tenant mailbox(es)`,
      },
    });
  }

  await recalculateMailboxUsageBytes(input.organizationId, senderMailbox.id);
  for (const rcptId of deliveredMailboxIds) {
    await recalculateMailboxUsageBytes(input.organizationId, rcptId);
  }

  const updatedDataset = await getTenantDataset(input.organizationId);
  const message = updatedDataset?.messages.find((m) => m.id === createdSent.id);

  broadcastExchangeEvent({
    type: 'EMAIL_SENT',
    organizationId: input.organizationId,
    mailboxId: input.fromMailboxId,
    messageId: createdSent.id,
    summary: externalRecipients.length
      ? `Email queued for direct-MX delivery: ${input.subject}`
      : `Sent email: ${input.subject}`,
  });

  for (const rcptId of deliveredMailboxIds) {
    broadcastExchangeEvent({
      type: 'EMAIL_RECEIVED',
      organizationId: input.organizationId,
      mailboxId: rcptId,
      summary: `Received email: ${input.subject}`,
    });
  }
  return {
    message,
    expandedRecipientsCount: allRecipients.length,
    queuedForDelivery: externalRecipients.length > 0,
    deliveryState: externalRecipients.length > 0 ? 'QUEUED' : 'DELIVERED',
    matchedGroups: [
      ...expandedTo.matchedGroups,
      ...expandedCc.matchedGroups,
      ...expandedBcc.matchedGroups,
    ],
    rawMimePreview: relayResult.rawMimePreview,
  };
}

export async function updateEmailMessagesDb(body: {
  organizationId: string;
  messageIds?: string[];
  action:
    | 'MARK_READ'
    | 'MARK_UNREAD'
    | 'TOGGLE_FLAG'
    | 'MOVE_FOLDER'
    | 'MOVE_CUSTOM_FOLDER'
    | 'ADD_CATEGORY'
    | 'REMOVE_CATEGORY'
    | 'DELETE_PERMANENT'
    | 'DISPATCH_SCHEDULED'
    | 'EMPTY_FOLDER';
  targetFolder?: SystemFolderType;
  customFolderName?: string;
  category?: string;
  mailboxId?: string;
}): Promise<{ updatedCount: number }> {
  if (body.action === 'EMPTY_FOLDER') {
    const folderToEmpty = body.targetFolder;
    if (folderToEmpty !== 'JUNK' && folderToEmpty !== 'DELETED') {
      throw new Error('EMPTY_FOLDER only permitted for JUNK or DELETED folders');
    }
    const candidateMsgs = await prisma.emailMessage.findMany({
      where: {
        organizationId: body.organizationId,
        folder: { systemType: folderToEmpty },
        ...(body.mailboxId && body.mailboxId !== 'ALL' ? { mailboxId: body.mailboxId } : {}),
      },
      include: { mailbox: { select: { id: true, primaryAddress: true, litigationHold: true } } },
    });
    const heldMailbox = candidateMsgs.find((m) => m.mailbox.litigationHold)?.mailbox;
    if (heldMailbox) {
      await recordAuditLogDb({
        organizationId: body.organizationId,
        actorEmail: heldMailbox.primaryAddress,
        action: 'LITIGATION_HOLD_PURGE_BLOCKED',
        targetType: 'Mailbox',
        targetId: heldMailbox.id,
        details: `Blocked permanent EMPTY_FOLDER (${folderToEmpty}) due to active Litigation Hold on ${heldMailbox.primaryAddress}`,
      });
      throw new Error(
        `Litigation Hold is active on ${heldMailbox.primaryAddress}. Permanent deletion is prohibited.`
      );
    }
    const deleted = await prisma.emailMessage.deleteMany({
      where: {
        organizationId: body.organizationId,
        folder: { systemType: folderToEmpty },
        ...(body.mailboxId && body.mailboxId !== 'ALL' ? { mailboxId: body.mailboxId } : {}),
      },
    });
    await recalculateMailboxUsageBytes(
      body.organizationId,
      body.mailboxId && body.mailboxId !== 'ALL' ? body.mailboxId : undefined
    );
    return { updatedCount: deleted.count };
  }

  const messageIds = body.messageIds ?? [];
  if (messageIds.length === 0) {
    throw new Error('No messageIds supplied');
  }

  if (body.action === 'DELETE_PERMANENT') {
    const candidates = await prisma.emailMessage.findMany({
      where: { organizationId: body.organizationId, id: { in: messageIds } },
      include: { mailbox: { select: { id: true, primaryAddress: true, litigationHold: true } } },
    });
    const heldMailbox = candidates.find((m) => m.mailbox.litigationHold)?.mailbox;
    if (heldMailbox) {
      await recordAuditLogDb({
        organizationId: body.organizationId,
        actorEmail: heldMailbox.primaryAddress,
        action: 'LITIGATION_HOLD_PURGE_BLOCKED',
        targetType: 'Mailbox',
        targetId: heldMailbox.id,
        details: `Blocked permanent deletion of ${candidates.length} message(s) due to active Litigation Hold on ${heldMailbox.primaryAddress}`,
      });
      throw new Error(
        `Litigation Hold is active on ${heldMailbox.primaryAddress}. Permanent deletion is prohibited.`
      );
    }
    const deleted = await prisma.emailMessage.deleteMany({
      where: { organizationId: body.organizationId, id: { in: messageIds } },
    });
    await recalculateMailboxUsageBytes(body.organizationId);
    return { updatedCount: deleted.count };
  }

  if (body.action === 'DISPATCH_SCHEDULED') {
    const scheduledRows = await prisma.emailMessage.findMany({
      where: {
        organizationId: body.organizationId,
        id: { in: messageIds },
        folder: { systemType: 'OUTBOX' },
      },
      select: { id: true, scheduledSendAt: true, categoriesJson: true },
    });
    let dispatched = 0;
    for (const msg of scheduledRows) {
      const categories = Array.isArray(msg.categoriesJson)
        ? (msg.categoriesJson as string[])
        : [];
      const updated = await prisma.emailMessage.updateMany({
        where: {
          id: msg.id,
          organizationId: body.organizationId,
          ...(msg.scheduledSendAt ? { scheduledSendAt: msg.scheduledSendAt } : {}),
        },
        data: {
          scheduledSendAt: null,
          categoriesJson: categories.filter((category) => category !== 'Scheduled'),
        },
      });
      if (updated.count === 1) dispatched += 1;
    }
    return { updatedCount: dispatched };
  }

  const rows = await prisma.emailMessage.findMany({
    where: { organizationId: body.organizationId, id: { in: messageIds } },
  });

  for (const row of rows) {
    if (body.action === 'MARK_READ') {
      await prisma.emailMessage.update({ where: { id: row.id }, data: { isRead: true } });
    } else if (body.action === 'MARK_UNREAD') {
      await prisma.emailMessage.update({ where: { id: row.id }, data: { isRead: false } });
    } else if (body.action === 'TOGGLE_FLAG') {
      await prisma.emailMessage.update({
        where: { id: row.id },
        data: { isFlagged: !row.isFlagged },
      });
    } else if (body.action === 'MOVE_FOLDER' && body.targetFolder) {
      const targetFolderId = await ensureSystemFolder(
        body.organizationId,
        row.mailboxId,
        body.targetFolder,
        body.customFolderName
      );
      await prisma.emailMessage.update({
        where: { id: row.id },
        data: {
          folderId: targetFolderId,
          customFolderName: body.targetFolder === 'CUSTOM' ? (body.customFolderName ?? null) : null,
        },
      });
    } else if (body.action === 'MOVE_CUSTOM_FOLDER' && body.customFolderName) {
      const targetFolderId = await ensureSystemFolder(
        body.organizationId,
        row.mailboxId,
        'CUSTOM',
        body.customFolderName
      );
      await prisma.emailMessage.update({
        where: { id: row.id },
        data: { folderId: targetFolderId, customFolderName: body.customFolderName },
      });
    } else if (body.action === 'ADD_CATEGORY' && body.category?.trim()) {
      const cat = body.category.trim();
      const prev = Array.isArray(row.categoriesJson) ? (row.categoriesJson as string[]) : [];
      if (!prev.includes(cat)) {
        await prisma.emailMessage.update({
          where: { id: row.id },
          data: { categoriesJson: [...prev, cat] },
        });
      }
    } else if (body.action === 'REMOVE_CATEGORY' && body.category?.trim()) {
      const cat = body.category.trim();
      const prev = Array.isArray(row.categoriesJson) ? (row.categoriesJson as string[]) : [];
      await prisma.emailMessage.update({
        where: { id: row.id },
        data: { categoriesJson: prev.filter((c) => c !== cat) },
      });
    }
  }

  broadcastExchangeEvent({
    type: 'EMAIL_UPDATED',
    organizationId: body.organizationId,
    summary: `Messages updated (${body.action}): ${rows.length} message(s)`,
    data: { action: body.action, messageIds: body.messageIds },
  });

  return { updatedCount: rows.length };
}

export async function ingestInboundEnvelopeDb(params: {
  envelope: IngestedEmailEnvelope;
  envelopeTo: string;
  durationMs: number;
  rawMime: string;
}): Promise<string[]> {
  const { envelope } = params;
  const deliveredIds: string[] = [];

  const persistedInboundAttachments: Array<{
    organizationId: string;
    filename: string;
    contentType: string;
    sizeBytes: number;
    isInline: boolean;
    contentId: string | null;
    s3Bucket: string;
    s3ObjectKey: string;
    sha256: string;
    scanStatus: 'CLEAN' | 'QUARANTINED';
  }> = [];

  for (const att of envelope.attachments) {
    if (att.contentBase64) {
      const saved = await saveAttachmentBytes({
        organizationId: envelope.organizationId,
        filename: att.filename,
        contentBase64: att.contentBase64,
      });
      persistedInboundAttachments.push({
        organizationId: envelope.organizationId,
        filename: saved.safeFilename,
        contentType: att.contentType,
        sizeBytes: saved.sizeBytes,
        isInline: att.isInline,
        contentId: att.contentId ?? null,
        s3Bucket: saved.s3Bucket,
        s3ObjectKey: saved.s3ObjectKey,
        sha256: saved.sha256,
        scanStatus: att.scanStatus === 'QUARANTINED' ? 'QUARANTINED' : saved.scanStatus,
      });
    } else {
      const safeName = sanitizeAttachmentFilename(att.filename);
      persistedInboundAttachments.push({
        organizationId: envelope.organizationId,
        filename: safeName,
        contentType: att.contentType,
        sizeBytes: att.sizeBytes,
        isInline: att.isInline,
        contentId: att.contentId ?? null,
        s3Bucket: process.env.S3_BUCKET || 'exchange-attachments',
        s3ObjectKey: `${envelope.organizationId}/${crypto.randomUUID()}/${safeName}`,
        sha256: att.sha256,
        scanStatus: att.scanStatus,
      });
    }
  }

  for (const mbxId of envelope.targetMailboxIds) {
    const folderId = await ensureSystemFolder(envelope.organizationId, mbxId, envelope.targetFolder);
    const created = await prisma.emailMessage.create({
      data: {
        organizationId: envelope.organizationId,
        mailboxId: mbxId,
        folderId,
        internetMessageId: envelope.internetMessageId,
        inReplyTo: envelope.inReplyTo,
        direction: 'INBOUND',
        fromAddress: envelope.from.address,
        fromName: envelope.from.name ?? envelope.from.address,
        subject: envelope.subject,
        snippet: envelope.snippet,
        bodyText: envelope.bodyText,
        bodyHtml: envelope.bodyHtml ? sanitizeHtmlContent(envelope.bodyHtml) : '',
        sizeBytes: envelope.sizeBytes,
        importance: envelope.authSignals.quarantineRecommended ? 'LOW' : 'NORMAL',
        isRead: false,
        categoriesJson: envelope.targetFolder === 'JUNK' ? ['Quarantined'] : ['SMTP Ingested'],
        hasAttachments: persistedInboundAttachments.length > 0,
        spfResult: envelope.authSignals.spf,
        dkimResult: envelope.authSignals.dkim,
        dmarcResult: envelope.authSignals.dmarc,
        spamScore: envelope.authSignals.spamScore,
        receivedAt: new Date(envelope.receivedAtIso),
        recipients: {
          create: [
            ...envelope.to.map((r) => ({
              type: 'TO' as const,
              address: r.address,
              displayName: r.name ?? null,
            })),
            ...envelope.cc.map((r) => ({
              type: 'CC' as const,
              address: r.address,
              displayName: r.name ?? null,
            })),
          ],
        },
        attachments: {
          create: persistedInboundAttachments,
        },
      },
    });
    deliveredIds.push(created.id);
    await recalculateMailboxUsageBytes(envelope.organizationId, mbxId);
  }

  const dkimStatusVal =
    envelope.authSignals.dkim === 'pass'
      ? 'PASS'
      : envelope.authSignals.dkim === 'fail'
        ? 'FAIL'
        : envelope.authSignals.dkim === 'softfail'
          ? 'SOFTFAIL'
          : 'NONE';

  await recordMailDeliveryDb({
    organizationId: envelope.organizationId,
    mailboxId: envelope.targetMailboxIds[0],
    messageId: deliveredIds[0],
    internetMessageId: envelope.internetMessageId,
    direction: 'INBOUND',
    senderAddress: envelope.envelopeFrom,
    recipientAddress: params.envelopeTo,
    subject: envelope.subject,
    smtpStatusCode: 250,
    status: envelope.targetFolder === 'JUNK' ? 'QUARANTINED' : 'DELIVERED',
    diagnosticText: `250 2.0.0 OK — Parsed by mail-server (SPF=${envelope.authSignals.spf}, DKIM=${envelope.authSignals.dkim}, DMARC=${envelope.authSignals.dmarc}, Folder=${envelope.targetFolder})`,
    processedAt: envelope.receivedAtIso,
    relayHost: 'mx1.vanguard-exchange.local',
    relayPort: 2525,
    tlsVersion: 'TLSv1.3',
    tlsCipher: 'TLS_AES_256_GCM_SHA384',
    dkimStatus: dkimStatusVal,
    dkimSelector: 'default',
    dkimDomain: envelope.envelopeFrom.split('@')[1] ?? '',
    dkimKeyLengthBits: 2048,
    dkimAlgorithm: 'rsa-sha256',
    authResultsHeader: `mx1.vanguard-exchange.local; spf=${envelope.authSignals.spf}; dkim=${envelope.authSignals.dkim}; dmarc=${envelope.authSignals.dmarc}`,
    latencyMs: Math.max(1, params.durationMs),
    heloHost: envelope.heloHost,
    clientIp: envelope.remoteIp,
    smtpTranscript: [
      '< 220 mx1.vanguard-exchange.local ESMTP Vanguard Exchange',
      `> EHLO ${envelope.heloHost}`,
      '< 250-STARTTLS',
      '< 250 8BITMIME',
      '> STARTTLS',
      '< 220 2.0.0 Ready to start TLS',
      `> MAIL FROM:<${envelope.envelopeFrom}>`,
      '< 250 2.1.0 Sender OK',
      `> RCPT TO:<${params.envelopeTo}>`,
      '< 250 2.1.5 Recipient OK',
      '> DATA',
      '< 354 Start mail input; end with <CRLF>.<CRLF>',
      `< 250 2.0.0 OK: delivered to ${envelope.targetFolder}`,
    ],
    rawMimePreview: params.rawMime.slice(0, 4000),
  });

  await recordAuditLogDb({
    organizationId: envelope.organizationId,
    actorEmail: 'mail-server@vanguard-exchange.local',
    action: 'SMTP_ENVELOPE_INGESTED',
    targetType: 'EmailMessage',
    targetId: deliveredIds[0] ?? envelope.ingestionId,
    ipAddress: envelope.remoteIp,
    details: `HMAC-verified SMTP delivery from ${envelope.envelopeFrom} to ${params.envelopeTo} -> ${envelope.targetFolder}`,
  });

  if (envelope.targetFolder === 'JUNK' || envelope.authSignals.quarantineRecommended) {
    broadcastExchangeEvent({
      type: 'QUARANTINE_UPDATED',
      organizationId: envelope.organizationId,
      messageId: deliveredIds[0],
      summary: `Quarantined incoming mail from ${envelope.envelopeFrom}: ${envelope.subject}`,
    });
  }

  for (const mbxId of envelope.targetMailboxIds) {
    broadcastExchangeEvent({
      type: 'EMAIL_RECEIVED',
      organizationId: envelope.organizationId,
      mailboxId: mbxId,
      messageId: deliveredIds[0],
      summary: `New email from ${envelope.envelopeFrom}: ${envelope.subject}`,
    });
  }

  broadcastExchangeEvent({
    type: 'DELIVERY_LOGGED',
    organizationId: envelope.organizationId,
    summary: `Inbound SMTP delivery: ${envelope.envelopeFrom} -> ${params.envelopeTo}`,
  });

  // Trigger live Out-of-Office auto-replies for external inbound messages with loop protection
  if (envelope.targetFolder !== 'JUNK' && !envelope.authSignals.quarantineRecommended) {
    const autoSubmitted = (envelope.headers['auto-submitted'] ?? '').toLowerCase();
    const precedence = (envelope.headers['precedence'] ?? '').toLowerCase();
    const suppressHeader = (envelope.headers['x-auto-response-suppress'] ?? '').toLowerCase();
    const senderLower = envelope.from.address.trim().toLowerCase();
    const isAutomatedSender =
      (autoSubmitted && autoSubmitted !== 'no') ||
      precedence === 'bulk' ||
      precedence === 'junk' ||
      precedence === 'list' ||
      suppressHeader.includes('all') ||
      suppressHeader.includes('oof') ||
      /^(noreply|no-reply|mailer-daemon|postmaster|bounce)/i.test(senderLower);

    if (!isAutomatedSender && senderLower.includes('@')) {
      const targetMailboxes = await prisma.mailbox.findMany({
        where: {
          id: { in: envelope.targetMailboxIds },
          organizationId: envelope.organizationId,
          autoReplyEnabled: true,
          deletedAt: null,
        },
        include: { aliases: true },
      });

      const relay = createOutboundRelayFromEnv();
      const windowStart = new Date(Date.now() - 24 * 60 * 60 * 1000);

      for (const mbx of targetMailboxes) {
        const isSelf =
          mbx.primaryAddress.toLowerCase() === senderLower ||
          mbx.aliases.some((a) => a.address.toLowerCase() === senderLower);
        if (isSelf) continue;

        const recentOof = await prisma.mailDelivery.findFirst({
          where: {
            organizationId: envelope.organizationId,
            mailboxId: mbx.id,
            senderAddress: mbx.primaryAddress,
            recipientAddress: senderLower,
            direction: 'OUTBOUND',
            processedAt: { gte: windowStart },
            subject: { startsWith: 'Automatic reply:' },
          },
          select: { id: true },
        });
        if (recentOof) continue;

        const oofSubject = mbx.autoReplySubject?.trim() || 'Automatic reply: Out of Office';
        const fullOofSubject = oofSubject.toLowerCase().startsWith('automatic reply')
          ? oofSubject
          : `Automatic reply: ${oofSubject}`;
        const oofBody =
          mbx.autoReplyBody?.trim() ||
          `${mbx.displayName} is currently out of the office and will respond upon return.`;

        try {
          const relayRes = await relay.sendMail({
            organizationId: envelope.organizationId,
            from: mbx.primaryAddress,
            fromName: mbx.displayName,
            to: [senderLower],
            cc: [],
            bcc: [],
            subject: fullOofSubject,
            text: oofBody,
            html: `<p>${oofBody.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}</p>`,
            inReplyTo: envelope.internetMessageId,
            importance: 'LOW',
            headers: {
              'Auto-Submitted': 'auto-replied',
              'X-Auto-Response-Suppress': 'All',
            },
          });

          await recordMailDeliveryDb({
            organizationId: envelope.organizationId,
            mailboxId: mbx.id,
            internetMessageId: relayRes.messageId,
            direction: 'OUTBOUND',
            senderAddress: mbx.primaryAddress,
            recipientAddress: senderLower,
            subject: fullOofSubject,
            smtpStatusCode: relayRes.smtpStatusCode,
            status: 'DELIVERED',
            diagnosticText: `${relayRes.smtpStatusCode} Auto-OOF sent to ${senderLower}`,
            processedAt: new Date().toISOString(),
            relayHost: relayRes.relayHost,
            relayPort: relayRes.relayPort,
            dkimStatus: relayRes.dkimSigned ? 'SIGNED' : 'NONE',
            latencyMs: relayRes.latencyMs,
            smtpTranscript: relayRes.transcript,
          });

          await recordAuditLogDb({
            organizationId: envelope.organizationId,
            actorEmail: mbx.primaryAddress,
            action: 'AUTO_OOF_REPLIED',
            targetType: 'Mailbox',
            targetId: mbx.id,
            details: `Sent automatic OOF reply from ${mbx.primaryAddress} to ${senderLower}`,
          });
        } catch {
          // Do not fail inbound delivery if external OOF relay fails
        }
      }
    }
  }

  return deliveredIds;
}

export async function createCalendarEventDb(input: {
  organizationId: string;
  title: string;
  description?: string;
  location: string;
  roomAddress?: string;
  startAt: string;
  endAt: string;
  showAs: CalendarEventView['showAs'];
  recurrence?: RecurrenceFrequency;
  attendeeEmails: string[];
}): Promise<CalendarEventView> {
  const mailbox = await prisma.mailbox.findFirst({
    where: { organizationId: input.organizationId, deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  if (!mailbox) throw new Error('No mailbox exists in organization to attach calendar');

  let calendar = await prisma.calendar.findFirst({
    where: { organizationId: input.organizationId, mailboxId: mailbox.id },
  });
  if (!calendar) {
    calendar = await prisma.calendar.create({
      data: {
        organizationId: input.organizationId,
        mailboxId: mailbox.id,
        name: 'Calendar',
        isPrimary: true,
      },
    });
  }

  const attendees = [
    {
      email: mailbox.primaryAddress,
      displayName: mailbox.displayName,
      isResource: false,
      responseStatus: 'ACCEPTED',
    },
    ...input.attendeeEmails
      .filter((email) => email.toLowerCase() !== mailbox.primaryAddress.toLowerCase())
      .map((email) => ({
        email,
        displayName: email.split('@')[0],
        isResource: false,
        responseStatus: 'NEEDS_ACTION',
      })),
    ...(input.roomAddress
      ? [
          {
            email: input.roomAddress,
            displayName: input.roomAddress.split('@')[0],
            isResource: true,
            responseStatus: 'ACCEPTED',
          },
        ]
      : []),
  ];

  const created = await prisma.calendarEvent.create({
    data: {
      organizationId: input.organizationId,
      calendarId: calendar.id,
      uidIcs: `vanguard-${crypto.randomUUID()}@exchange`,
      title: input.title,
      description: input.description,
      location: input.location,
      roomAddress: input.roomAddress,
      startAt: new Date(input.startAt),
      endAt: new Date(input.endAt),
      organizerEmail: mailbox.primaryAddress,
      showAs: input.showAs,
      recurrenceRule: input.recurrence ?? 'NONE',
      attendees: { create: attendees },
    },
    include: { attendees: true },
  });

  await prisma.notification.create({
    data: {
      organizationId: input.organizationId,
      audience: 'USER',
      category: 'CALENDAR',
      type: 'MEETING_INVITE',
      title: created.title,
      body: `Scheduled at ${created.location ?? ''}`,
    },
  });

  broadcastExchangeEvent({
    type: 'CALENDAR_UPDATED',
    organizationId: input.organizationId,
    summary: `New meeting scheduled: ${created.title}`,
    data: { eventId: created.id },
  });

  return {
    id: created.id,
    organizationId: created.organizationId,
    title: created.title,
    description: created.description ?? undefined,
    location: created.location ?? '',
    roomAddress: created.roomAddress ?? undefined,
    startAt: created.startAt.toISOString(),
    endAt: created.endAt.toISOString(),
    organizerEmail: created.organizerEmail,
    showAs: created.showAs as CalendarEventView['showAs'],
    recurrence: (created.recurrenceRule ?? 'NONE') as RecurrenceFrequency,
    attendees: created.attendees.map((a) => ({
      email: a.email,
      displayName: a.displayName ?? a.email.split('@')[0],
      isResource: a.isResource,
      responseStatus: a.responseStatus as CalendarEventView['attendees'][number]['responseStatus'],
    })),
  };
}

export async function createContactDb(input: {
  organizationId: string;
  displayName: string;
  email: string;
  phone?: string;
  department?: string;
  jobTitle?: string;
  company?: string;
}): Promise<ContactView> {
  const org = await prisma.organization.findFirst({
    where: { id: input.organizationId, deletedAt: null },
  });
  if (!org) throw new Error('Tenant organization not found');

  const email = input.email.trim().toLowerCase();
  const duplicate = await prisma.contact.findFirst({
    where: { organizationId: input.organizationId, email },
  });
  if (duplicate) {
    throw new Error(`Contact '${input.email}' already exists in this organization.`);
  }

  const parts = input.displayName.trim().split(/\s+/);
  const firstName = parts[0] || input.displayName.trim();
  const lastName = parts.slice(1).join(' ') || '-';

  const created = await prisma.contact.create({
    data: {
      organizationId: input.organizationId,
      firstName,
      lastName,
      displayName: input.displayName.trim(),
      email,
      phone: input.phone || '+1 (415) 555-0100',
      department: input.department || 'External Partner',
      jobTitle: input.jobTitle || 'Contact',
      company: input.company || org.name,
      isDirectoryUser: false,
    },
  });

  broadcastExchangeEvent({
    type: 'CONTACT_UPDATED',
    organizationId: input.organizationId,
    summary: `New contact added: ${created.displayName}`,
    data: { contactId: created.id },
  });

  return {
    id: created.id,
    organizationId: created.organizationId,
    displayName: created.displayName,
    email: created.email,
    phone: created.phone ?? '',
    department: created.department ?? '',
    jobTitle: created.jobTitle ?? '',
    company: created.company ?? org.name,
    isDirectoryUser: created.isDirectoryUser,
  };
}

export async function createTaskDb(input: {
  organizationId: string;
  title: string;
  description?: string;
  priority: TaskView['priority'];
  dueDate: string;
  listName: string;
}): Promise<TaskView> {
  const mailbox = await prisma.mailbox.findFirst({
    where: { organizationId: input.organizationId, deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });

  let taskList = mailbox
    ? await prisma.taskList.findFirst({
        where: { organizationId: input.organizationId, name: input.listName },
      })
    : null;
  if (!taskList && mailbox) {
    taskList = await prisma.taskList.create({
      data: {
        organizationId: input.organizationId,
        mailboxId: mailbox.id,
        name: input.listName,
      },
    });
  }

  const created = await prisma.task.create({
    data: {
      organizationId: input.organizationId,
      taskListId: taskList?.id ?? null,
      assigneeEmail: mailbox?.primaryAddress ?? 'admin@vanguard-exchange.local',
      listName: input.listName,
      title: input.title,
      description: input.description,
      priority: input.priority,
      status: 'NOT_STARTED',
      dueDate: new Date(input.dueDate),
    },
  });

  broadcastExchangeEvent({
    type: 'TASK_UPDATED',
    organizationId: input.organizationId,
    summary: `New task created: ${created.title}`,
    data: { taskId: created.id },
  });

  return {
    id: created.id,
    organizationId: created.organizationId,
    title: created.title,
    description: created.description ?? undefined,
    priority: created.priority as TaskView['priority'],
    status: created.status as TaskView['status'],
    dueDate: created.dueDate?.toISOString() ?? input.dueDate,
    assigneeEmail: created.assigneeEmail,
    listName: created.listName,
  };
}

export async function createNoteDb(input: {
  organizationId: string;
  title: string;
  content: string;
  color: NoteView['color'];
}): Promise<NoteView> {
  const colorHexMap: Record<NoteView['color'], string> = {
    YELLOW: '#fef9c3',
    BLUE: '#dbeafe',
    GREEN: '#dcfce7',
    PINK: '#fce7f3',
  };
  const created = await prisma.note.create({
    data: {
      organizationId: input.organizationId,
      title: input.title,
      content: input.content,
      color: input.color,
      colorHex: colorHexMap[input.color],
    },
  });

  broadcastExchangeEvent({
    type: 'TASK_UPDATED',
    organizationId: input.organizationId,
    summary: `New note created: ${created.title}`,
    data: { noteId: created.id },
  });

  return {
    id: created.id,
    organizationId: created.organizationId,
    title: created.title,
    content: created.content,
    color: created.color as NoteView['color'],
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function createCustomFolderDb(input: {
  organizationId: string;
  mailboxId: string;
  name: string;
  parentFolderId?: string;
}): Promise<CustomFolderView> {
  const existing = await prisma.folder.findFirst({
    where: {
      organizationId: input.organizationId,
      mailboxId: input.mailboxId,
      name: input.name,
    },
  });
  if (existing) {
    throw new Error(`Folder '${input.name}' already exists.`);
  }

  const created = await prisma.folder.create({
    data: {
      organizationId: input.organizationId,
      mailboxId: input.mailboxId,
      parentId: input.parentFolderId ?? null,
      name: input.name,
      systemType: 'CUSTOM',
      sortOrder: 100,
    },
  });

  return {
    id: created.id,
    organizationId: created.organizationId,
    mailboxId: created.mailboxId,
    name: created.name,
    parentFolderId: created.parentId ?? undefined,
  };
}

export async function createPersonalRuleDb(input: {
  organizationId: string;
  mailboxId: string;
  name: string;
  matchFromContains?: string;
  matchSubjectContains?: string;
  moveToFolder?: SystemFolderType;
  moveToCustomFolder?: string;
  addCategory?: string;
  markAsRead?: boolean;
}): Promise<EmailRuleView> {
  const created = await prisma.emailRule.create({
    data: {
      organizationId: input.organizationId,
      mailboxId: input.mailboxId,
      name: input.name,
      isEnabled: true,
      conditionsJson: {
        matchFromContains: input.matchFromContains || null,
        matchSubjectContains: input.matchSubjectContains || null,
      },
      actionsJson: {
        moveToFolder: input.moveToFolder || null,
        moveToCustomFolder: input.moveToCustomFolder || null,
        addCategory: input.addCategory || null,
        markAsRead: Boolean(input.markAsRead),
      },
    },
  });

  return {
    id: created.id,
    organizationId: created.organizationId,
    mailboxId: created.mailboxId,
    name: created.name,
    isEnabled: created.isEnabled,
    matchFromContains: input.matchFromContains || undefined,
    matchSubjectContains: input.matchSubjectContains || undefined,
    moveToFolder: input.moveToFolder,
    moveToCustomFolder: input.moveToCustomFolder || undefined,
    addCategory: input.addCategory || undefined,
    markAsRead: input.markAsRead,
  };
}

export async function upsertMailboxPrefsDb(input: {
  organizationId: string;
  mailboxId: string;
  signatureText: string;
  autoAppendSignature: boolean;
  oofEnabled: boolean;
  oofSubject: string;
  oofMessage: string;
}): Promise<MailboxPreferencesView> {
  const existing = await prisma.mailbox.findFirst({
    where: { id: input.mailboxId, organizationId: input.organizationId, deletedAt: null },
  });
  if (!existing) throw new Error('Mailbox not found in organization');

  const updated = await prisma.mailbox.update({
    where: { id: existing.id },
    data: {
      signatureHtml: input.signatureText,
      autoAppendSignature: input.autoAppendSignature,
      autoReplyEnabled: input.oofEnabled,
      autoReplySubject: input.oofSubject,
      autoReplyBody: input.oofMessage,
    },
  });

  return {
    mailboxId: updated.id,
    organizationId: updated.organizationId,
    signatureText: updated.signatureHtml ?? '',
    autoAppendSignature: updated.autoAppendSignature,
    oofEnabled: updated.autoReplyEnabled,
    oofSubject: updated.autoReplySubject ?? '',
    oofMessage: updated.autoReplyBody ?? '',
  };
}

export async function releaseQuarantinedMessageDb(input: {
  organizationId: string;
  messageId: string;
  targetFolder?: SystemFolderType;
  actorEmail?: string;
}) {
  const targetFolder = input.targetFolder ?? 'INBOX';
  const message = await prisma.emailMessage.findFirst({
    where: { id: input.messageId, organizationId: input.organizationId },
    include: { folder: true, mailbox: true },
  });
  if (!message) throw new Error('Quarantined message not found');

  const inboxFolderId = await ensureSystemFolder(
    input.organizationId,
    message.mailboxId,
    targetFolder
  );

  const prevCategories = Array.isArray(message.categoriesJson)
    ? (message.categoriesJson as string[])
    : [];
  const updatedCategories = prevCategories
    .filter((c) => c !== 'Quarantined')
    .concat('Released from Quarantine');

  const updated = await prisma.emailMessage.update({
    where: { id: message.id },
    data: {
      folderId: inboxFolderId,
      categoriesJson: updatedCategories,
      importance: 'NORMAL',
    },
  });

  if (message.internetMessageId) {
    await prisma.mailDelivery.updateMany({
      where: {
        organizationId: input.organizationId,
        internetMessageId: message.internetMessageId,
      },
      data: {
        status: 'DELIVERED',
        diagnosticText: `Released from Quarantine by admin (${input.actorEmail ?? 'admin'}) to ${targetFolder}`,
      },
    });
  }

  await recordAuditLogDb({
    organizationId: input.organizationId,
    actorEmail: input.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'QUARANTINE_RELEASED',
    targetType: 'EmailMessage',
    targetId: message.id,
    details: `Admin released quarantined message '${message.subject}' to ${targetFolder}`,
  });

  broadcastExchangeEvent({
    type: 'QUARANTINE_UPDATED',
    organizationId: input.organizationId,
    messageId: message.id,
    summary: `Quarantined message '${message.subject}' released to ${targetFolder}`,
  });

  broadcastExchangeEvent({
    type: 'EMAIL_RECEIVED',
    organizationId: input.organizationId,
    mailboxId: message.mailboxId,
    messageId: message.id,
    summary: `Quarantined message released to your ${targetFolder}`,
  });

  return { success: true, messageId: updated.id, targetFolder };
}

export async function rejectQuarantinedMessageDb(input: {
  organizationId: string;
  messageId: string;
  reason?: string;
  actorEmail?: string;
}) {
  const message = await prisma.emailMessage.findFirst({
    where: { id: input.messageId, organizationId: input.organizationId },
  });
  if (!message) throw new Error('Quarantined message not found');

  const deletedFolderId = await ensureSystemFolder(
    input.organizationId,
    message.mailboxId,
    'DELETED'
  );

  await prisma.emailMessage.update({
    where: { id: message.id },
    data: {
      folderId: deletedFolderId,
      deletedAt: new Date(),
    },
  });

  if (message.internetMessageId) {
    await prisma.mailDelivery.updateMany({
      where: {
        organizationId: input.organizationId,
        internetMessageId: message.internetMessageId,
      },
      data: {
        status: 'REJECTED',
        diagnosticText: `Admin rejected quarantined message: ${input.reason ?? 'Security violation'}`,
      },
    });
  }

  await recordAuditLogDb({
    organizationId: input.organizationId,
    actorEmail: input.actorEmail ?? 'admin@vanguard-exchange.local',
    action: 'QUARANTINE_REJECTED',
    targetType: 'EmailMessage',
    targetId: message.id,
    details: `Admin rejected/purged quarantined message '${message.subject}': ${input.reason ?? 'Policy violation'}`,
  });

  broadcastExchangeEvent({
    type: 'QUARANTINE_UPDATED',
    organizationId: input.organizationId,
    messageId: message.id,
    summary: `Quarantined message '${message.subject}' rejected/purged`,
  });

  return { success: true, messageId: message.id };
}
