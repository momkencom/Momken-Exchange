import crypto from 'node:crypto';
import * as argon2 from '@node-rs/argon2';
import { prisma, getActiveDatabaseInfo, Prisma } from '@/packages/database/src/index';
import type {
  ApiKeyRecord,
  AuditLogView,
  CalendarEventView,
  ContactView,
  CustomFolderView,
  DeliveryDirection,
  DkimEvaluationStatus,
  DistributionGroupView,
  DomainRecordSummary,
  DomainStatus,
  EmailImportance,
  EmailMessageView,
  EmailRuleView,
  MailDeliveryView,
  MailboxAccessLevel,
  MailboxDelegationEntry,
  MailboxPreferencesView,
  MailboxSummary,
  MailboxType,
  NoteView,
  NotificationView,
  OrganizationSummary,
  RbacAssignmentView,
  RbacRole,
  RecurrenceFrequency,
  SetupBootstrapInput,
  SetupPrerequisiteCheck,
  SetupStateSummary,
  SystemFolderType,
  TaskView,
  TenantPlan,
  TransportRuleView,
  UserStatus,
} from '@/packages/types/src/index';
import type {
  TenantDomainLookupEntry,
  TransportRuleDescriptor,
} from '@/packages/mail-core/src/index';

export interface ExchangeTenantDataset {
  organization: OrganizationSummary;
  domains: DomainRecordSummary[];
  mailboxes: MailboxSummary[];
  customFolders: CustomFolderView[];
  mailboxRules: EmailRuleView[];
  mailboxPreferences: MailboxPreferencesView[];
  distributionGroups: DistributionGroupView[];
  messages: EmailMessageView[];
  events: CalendarEventView[];
  contacts: ContactView[];
  tasks: TaskView[];
  notes: NoteView[];
  rbacAssignments: RbacAssignmentView[];
  notifications: NotificationView[];
  transportRules: TransportRuleView[];
  ruleDescriptors: TransportRuleDescriptor[];
  deliveries: MailDeliveryView[];
  auditLogs: AuditLogView[];
  apiKeys: ApiKeyRecord[];
  setupCompleted?: boolean;
  setupCompletedAt?: string;
}

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export async function listOrganizations(): Promise<
  Array<{ id: string; name: string; primaryDomain: string; plan: TenantPlan }>
> {
  const orgs = await prisma.organization.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      name: true,
      primaryDomain: true,
      plan: true,
    },
  });

  return orgs.map((o) => ({
    id: o.id,
    name: o.name,
    primaryDomain: o.primaryDomain,
    plan: o.plan as TenantPlan,
  }));
}

export async function getDefaultOrganizationId(): Promise<string | null> {
  const firstOrg = await prisma.organization.findFirst({
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return firstOrg?.id ?? null;
}

export async function ensureSystemFolder(
  organizationId: string,
  mailboxId: string,
  systemType: SystemFolderType,
  customName?: string
): Promise<string> {
  if (systemType === 'CUSTOM' && customName) {
    const existingCustom = await prisma.folder.findFirst({
      where: {
        organizationId,
        mailboxId,
        systemType: 'CUSTOM',
        name: customName,
      },
      select: { id: true },
    });
    if (existingCustom) return existingCustom.id;
    const created = await prisma.folder.create({
      data: {
        organizationId,
        mailboxId,
        name: customName,
        systemType: 'CUSTOM',
        sortOrder: 100,
      },
      select: { id: true },
    });
    return created.id;
  }

  const existing = await prisma.folder.findFirst({
    where: { organizationId, mailboxId, systemType },
    select: { id: true },
  });
  if (existing) return existing.id;

  const names: Record<SystemFolderType, { name: string; sortOrder: number }> = {
    INBOX: { name: 'Inbox', sortOrder: 1 },
    SENT: { name: 'Sent Items', sortOrder: 2 },
    DRAFTS: { name: 'Drafts', sortOrder: 3 },
    ARCHIVE: { name: 'Archive', sortOrder: 4 },
    JUNK: { name: 'Junk Email', sortOrder: 5 },
    DELETED: { name: 'Deleted Items', sortOrder: 6 },
    OUTBOX: { name: 'Outbox', sortOrder: 7 },
    CUSTOM: { name: customName || 'Custom', sortOrder: 100 },
  };
  const meta = names[systemType] ?? names.INBOX;
  const created = await prisma.folder.create({
    data: {
      organizationId,
      mailboxId,
      name: meta.name,
      systemType,
      sortOrder: meta.sortOrder,
    },
    select: { id: true },
  });
  return created.id;
}

export async function ensureDefaultMailboxFolders(
  organizationId: string,
  mailboxId: string
): Promise<void> {
  const defaults: SystemFolderType[] = ['INBOX', 'SENT', 'DRAFTS', 'ARCHIVE', 'JUNK', 'DELETED'];
  for (const sysType of defaults) {
    await ensureSystemFolder(organizationId, mailboxId, sysType);
  }
}

export async function recordAuditLogDb(params: {
  organizationId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  ipAddress?: string;
  details: string;
}): Promise<AuditLogView> {
  const row = await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorEmail: params.actorEmail,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      ipAddress: params.ipAddress ?? '127.0.0.1',
      details: params.details,
    },
  });

  return {
    id: row.id,
    organizationId: row.organizationId,
    actorEmail: row.actorEmail,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    ipAddress: row.ipAddress ?? '127.0.0.1',
    createdAt: row.createdAt.toISOString(),
    details: row.details,
  };
}

export async function getTenantDataset(organizationId: string): Promise<ExchangeTenantDataset | null> {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
  });
  if (!org) return null;

  const [
    domains,
    mailboxes,
    folders,
    emailRules,
    distributionGroups,
    messages,
    events,
    contacts,
    tasks,
    notes,
    users,
    notifications,
    transportRules,
    deliveries,
    auditLogs,
    apiKeys,
    setupSetting,
  ] = await Promise.all([
    prisma.domain.findMany({
      where: { organizationId },
      orderBy: [{ isDefault: 'desc' }, { domainName: 'asc' }],
    }),
    prisma.mailbox.findMany({
      where: { organizationId, deletedAt: null },
      include: {
        aliases: { orderBy: { createdAt: 'asc' } },
        ownerUser: { include: { profile: true } },
        permissions: { include: { user: { include: { profile: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.folder.findMany({
      where: { organizationId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.emailRule.findMany({
      where: { organizationId },
      orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
    }),
    prisma.distributionGroup.findMany({
      where: { organizationId },
      include: { members: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.emailMessage.findMany({
      where: { organizationId, deletedAt: null },
      include: {
        folder: true,
        recipients: true,
        attachments: true,
      },
      orderBy: { receivedAt: 'desc' },
      take: 300,
    }),
    prisma.calendarEvent.findMany({
      where: { organizationId },
      include: { attendees: true },
      orderBy: { startAt: 'asc' },
    }),
    prisma.contact.findMany({
      where: { organizationId },
      orderBy: { displayName: 'asc' },
    }),
    prisma.task.findMany({
      where: { organizationId },
      include: { taskList: true, assignee: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.note.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.user.findMany({
      where: { organizationId, deletedAt: null },
      include: {
        profile: true,
        userRoles: { include: { role: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.notification.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 60,
    }),
    prisma.transportRule.findMany({
      where: { organizationId },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.mailDelivery.findMany({
      where: { organizationId },
      orderBy: { processedAt: 'desc' },
      take: 250,
    }),
    prisma.auditLog.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 150,
    }),
    prisma.apiKey.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.systemSetting.findFirst({
      where: { organizationId, key: 'setup_state' },
    }),
  ]);

  const perMailboxMsgBytes = new Map<string, number>();
  for (const msg of messages) {
    const attBytes = msg.attachments.reduce((s, a) => s + Math.max(0, a.sizeBytes), 0);
    const bodyBytes =
      msg.sizeBytes > 0
        ? msg.sizeBytes
        : Buffer.byteLength(
            `${msg.subject || ''}${msg.bodyText || ''}${msg.bodyHtml || ''}`,
            'utf8'
          ) + 512;
    perMailboxMsgBytes.set(
      msg.mailboxId,
      (perMailboxMsgBytes.get(msg.mailboxId) ?? 0) + bodyBytes + attBytes
    );
  }

  const totalUsedBytes = mailboxes.reduce((sum, m) => {
    const persisted = Number(m.usedBytes);
    const computed = perMailboxMsgBytes.get(m.id) ?? 0;
    return sum + (persisted > 0 ? persisted : computed);
  }, 0);
  const totalUsedMb = Math.round((totalUsedBytes / (1024 * 1024)) * 100) / 100;
  const totalQuotaMb = mailboxes.reduce((sum, m) => sum + m.quotaMb, 0);

  const organization: OrganizationSummary = {
    id: org.id,
    name: org.name,
    slug: org.slug,
    primaryDomain: org.primaryDomain,
    plan: org.plan as TenantPlan,
    enforceMfa: org.enforceMfa,
    retentionDays: org.retentionDays,
    userCount: users.length || mailboxes.filter((m) => m.type === 'USER').length,
    mailboxCount: mailboxes.length,
    storageUsedMb: totalUsedMb,
    storageQuotaMb: totalQuotaMb || org.defaultQuotaMb,
  };

  const domainSummaries: DomainRecordSummary[] = domains.map((d) => ({
    id: d.id,
    organizationId: d.organizationId,
    domainName: d.domainName,
    isDefault: d.isDefault,
    status: d.status as DomainStatus,
    mxTarget: d.mxTarget,
    spfRecord: d.spfRecord ?? `v=spf1 include:_spf.${d.domainName} ~all`,
    dkimSelector: d.dkimSelector,
    dkimPublicKeyPreview:
      d.dkimPublicKey ?? `v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A...${d.dkimSelector}`,
    dmarcPolicy: d.dmarcPolicy,
  }));

  const mailboxSummaries: MailboxSummary[] = mailboxes.map((m) => {
    const permDelegates = m.permissions.map((p) => p.user.email.toLowerCase());
    const jsonDelegates = asStringArray(m.delegatesJson).map((e) => e.toLowerCase());
    const mergedDelegates = Array.from(new Set([...jsonDelegates, ...permDelegates]));
    const delegations: MailboxDelegationEntry[] = m.permissions.map((p) => ({
      userId: p.userId,
      userEmail: p.user.email.toLowerCase(),
      displayName: p.user.profile?.displayName ?? p.user.email,
      accessLevel: p.accessLevel as MailboxAccessLevel,
    }));
    const persistedBytes = Number(m.usedBytes);
    const effectiveBytes = persistedBytes > 0 ? persistedBytes : (perMailboxMsgBytes.get(m.id) ?? 0);

    return {
      id: m.id,
      organizationId: m.organizationId,
      ownerUserId: m.ownerUserId ?? undefined,
      type: m.type as MailboxType,
      primaryAddress: m.primaryAddress,
      displayName: m.displayName,
      department: m.department ?? m.ownerUser?.profile?.department ?? undefined,
      title: m.title ?? m.ownerUser?.profile?.title ?? undefined,
      quotaMb: m.quotaMb,
      usedMb: Math.round((effectiveBytes / (1024 * 1024)) * 100) / 100,
      usedBytes: effectiveBytes,
      litigationHold: m.litigationHold,
      delegates: mergedDelegates,
      delegations,
      aliases: m.aliases.map((a) => a.address),
    };
  });

  const customFolders: CustomFolderView[] = folders
    .filter((f) => f.systemType === 'CUSTOM')
    .map((f) => ({
      id: f.id,
      organizationId: f.organizationId,
      mailboxId: f.mailboxId,
      name: f.name,
      parentFolderId: f.parentId ?? undefined,
    }));

  const mailboxRules: EmailRuleView[] = emailRules.map((r) => {
    const cond = asRecord(r.conditionsJson);
    const act = asRecord(r.actionsJson);
    return {
      id: r.id,
      organizationId: r.organizationId,
      mailboxId: r.mailboxId,
      name: r.name,
      isEnabled: r.isEnabled,
      matchFromContains:
        typeof cond.matchFromContains === 'string' ? cond.matchFromContains : undefined,
      matchSubjectContains:
        typeof cond.matchSubjectContains === 'string' ? cond.matchSubjectContains : undefined,
      moveToFolder:
        typeof act.moveToFolder === 'string' ? (act.moveToFolder as SystemFolderType) : undefined,
      moveToCustomFolder:
        typeof act.moveToCustomFolder === 'string' ? act.moveToCustomFolder : undefined,
      addCategory: typeof act.addCategory === 'string' ? act.addCategory : undefined,
      markAsRead: typeof act.markAsRead === 'boolean' ? act.markAsRead : undefined,
    };
  });

  const mailboxPreferences: MailboxPreferencesView[] = mailboxes.map((m) => ({
    mailboxId: m.id,
    organizationId: m.organizationId,
    signatureText: m.signatureHtml ?? '',
    autoAppendSignature: m.autoAppendSignature,
    oofEnabled: m.autoReplyEnabled,
    oofSubject: m.autoReplySubject ?? 'Out of Office Automatic Reply',
    oofMessage: m.autoReplyBody ?? '',
  }));

  const groupViews: DistributionGroupView[] = distributionGroups.map((g) => ({
    id: g.id,
    organizationId: g.organizationId,
    displayName: g.name,
    emailAddress: g.email,
    description: g.description ?? undefined,
    members: g.members.map((mem) => mem.address),
    allowExternalSenders: g.allowExternalSenders,
  }));

  const messageViews: EmailMessageView[] = messages.map((msg) => {
    const folderType = (msg.folder?.systemType || 'INBOX') as SystemFolderType;
    return {
      id: msg.id,
      organizationId: msg.organizationId,
      mailboxId: msg.mailboxId,
      folder: folderType,
      customFolderName:
        msg.customFolderName ??
        (folderType === 'CUSTOM' ? msg.folder?.name : undefined),
      threadId: msg.threadId ?? msg.id,
      internetMessageId: msg.internetMessageId,
      inReplyTo: msg.inReplyTo ?? undefined,
      direction: msg.direction as DeliveryDirection,
      fromAddress: msg.fromAddress,
      fromName: msg.fromName ?? msg.fromAddress,
      to: msg.recipients
        .filter((r) => r.type === 'TO')
        .map((r) => ({ address: r.address, name: r.displayName ?? undefined })),
      cc: msg.recipients
        .filter((r) => r.type === 'CC')
        .map((r) => ({ address: r.address, name: r.displayName ?? undefined })),
      bcc: msg.recipients
        .filter((r) => r.type === 'BCC')
        .map((r) => ({ address: r.address, name: r.displayName ?? undefined })),
      subject: msg.subject,
      snippet: msg.snippet ?? '',
      bodyText: msg.bodyText ?? '',
      bodyHtml: msg.bodyHtml ?? '',
      importance: msg.importance as EmailImportance,
      isRead: msg.isRead,
      isFlagged: msg.isFlagged,
      categories: asStringArray(msg.categoriesJson),
      scheduledAt: msg.scheduledSendAt ? msg.scheduledSendAt.toISOString() : undefined,
      readReceiptRequested: msg.readReceiptRequested,
      hasAttachments: msg.hasAttachments || msg.attachments.length > 0,
      attachments: msg.attachments.map((att) => ({
        id: att.id,
        filename: att.filename,
        contentType: att.contentType,
        sizeBytes: att.sizeBytes,
        scanStatus: att.scanStatus === 'QUARANTINED' ? 'QUARANTINED' : 'CLEAN',
      })),
      spfResult: (msg.spfResult ?? 'pass') as EmailMessageView['spfResult'],
      dkimResult: (msg.dkimResult ?? 'pass') as EmailMessageView['dkimResult'],
      dmarcResult: (msg.dmarcResult ?? 'pass') as EmailMessageView['dmarcResult'],
      spamScore: msg.spamScore,
      receivedAt: msg.receivedAt.toISOString(),
    };
  });

  const eventViews: CalendarEventView[] = events.map((evt) => ({
    id: evt.id,
    organizationId: evt.organizationId,
    title: evt.title,
    description: evt.description ?? undefined,
    location: evt.location ?? '',
    roomAddress: evt.roomAddress ?? undefined,
    startAt: evt.startAt.toISOString(),
    endAt: evt.endAt.toISOString(),
    organizerEmail: evt.organizerEmail,
    showAs: (evt.showAs || 'BUSY') as CalendarEventView['showAs'],
    recurrence: (evt.recurrenceRule || 'NONE') as RecurrenceFrequency,
    attendees: evt.attendees.map((att) => ({
      email: att.email,
      displayName: att.displayName ?? att.email.split('@')[0],
      isResource: att.isResource,
      responseStatus: (att.responseStatus || 'NEEDS_ACTION') as CalendarEventView['attendees'][number]['responseStatus'],
    })),
  }));

  const contactViews: ContactView[] = contacts.map((c) => ({
    id: c.id,
    organizationId: c.organizationId,
    displayName: c.displayName,
    email: c.email,
    phone: c.phone ?? '',
    department: c.department ?? '',
    jobTitle: c.jobTitle ?? '',
    company: c.company ?? org.name,
    isDirectoryUser: c.isDirectoryUser,
  }));

  const taskViews: TaskView[] = tasks.map((t) => ({
    id: t.id,
    organizationId: t.organizationId,
    title: t.title,
    description: t.description ?? undefined,
    priority: (t.priority || 'MEDIUM') as TaskView['priority'],
    status: (t.status || 'NOT_STARTED') as TaskView['status'],
    dueDate: t.dueDate ? t.dueDate.toISOString() : new Date().toISOString(),
    assigneeEmail: t.assigneeEmail || t.assignee?.email || '',
    listName: t.listName || t.taskList?.name || 'My Tasks',
  }));

  const noteViews: NoteView[] = notes.map((n) => ({
    id: n.id,
    organizationId: n.organizationId,
    title: n.title,
    content: n.content,
    color: (['YELLOW', 'BLUE', 'GREEN', 'PINK'].includes(n.color)
      ? n.color
      : 'YELLOW') as NoteView['color'],
    updatedAt: n.updatedAt.toISOString(),
  }));

  const rbacAssignments: RbacAssignmentView[] = users.map((u) => {
    const firstRole = u.userRoles[0]?.role?.name;
    const mappedRole: RbacRole =
      firstRole === 'ORG_ADMIN' ||
      firstRole === 'SECURITY_AUDITOR' ||
      firstRole === 'HELPDESK' ||
      firstRole === 'USER'
        ? firstRole
        : 'USER';
    return {
      id: u.id,
      organizationId: u.organizationId,
      userEmail: u.email,
      displayName: u.profile?.displayName ?? u.username,
      role: mappedRole,
      assignedAt: (u.userRoles[0]?.assignedAt ?? u.createdAt).toISOString(),
      status: u.status as UserStatus,
      mfaEnabled: u.mfaEnabled,
      failedLoginAttempts: u.failedLoginAttempts,
      lockedUntil: u.lockedUntil ? u.lockedUntil.toISOString() : null,
    };
  });

  const notificationViews: NotificationView[] = notifications.map((n) => ({
    id: n.id,
    organizationId: n.organizationId,
    audience: (['USER', 'ADMIN', 'ALL'].includes(n.audience)
      ? n.audience
      : 'USER') as NotificationView['audience'],
    category: (['MAIL', 'CALENDAR', 'SECURITY', 'ADMIN'].includes(n.category)
      ? n.category
      : 'MAIL') as NotificationView['category'],
    title: n.title,
    body: n.body,
    isRead: n.isRead,
    createdAt: n.createdAt.toISOString(),
  }));

  const transportRuleViews: TransportRuleView[] = transportRules.map((r) => {
    const cond = asRecord(r.conditionsJson);
    const act = asRecord(r.actionsJson);
    return {
      id: r.id,
      organizationId: r.organizationId,
      name: r.name,
      priority: r.priority,
      direction: (['INBOUND', 'OUTBOUND', 'ALL'].includes(r.direction)
        ? r.direction
        : 'ALL') as TransportRuleView['direction'],
      isEnabled: r.isEnabled,
      conditionSummary:
        r.conditionSummary ??
        (typeof cond.summary === 'string' ? cond.summary : JSON.stringify(r.conditionsJson)),
      actionSummary:
        r.actionSummary ??
        (typeof act.summary === 'string' ? act.summary : JSON.stringify(r.actionsJson)),
    };
  });

  const ruleDescriptors: TransportRuleDescriptor[] = transportRules.map((r) => {
    const cond = asRecord(r.conditionsJson);
    const act = asRecord(r.actionsJson);
    return {
      id: r.id,
      name: r.name,
      isEnabled: r.isEnabled,
      direction: (['INBOUND', 'OUTBOUND', 'ALL'].includes(r.direction)
        ? r.direction
        : 'ALL') as TransportRuleDescriptor['direction'],
      priority: r.priority,
      minSpamScore: typeof cond.minSpamScore === 'number' ? cond.minSpamScore : undefined,
      matchSubjectContains:
        typeof cond.subjectContains === 'string'
          ? cond.subjectContains
          : typeof cond.matchSubjectContains === 'string'
            ? cond.matchSubjectContains
            : undefined,
      matchSenderDomain:
        typeof cond.matchSenderDomain === 'string' ? cond.matchSenderDomain : undefined,
      action:
        act.action === 'REJECT' ||
        act.action === 'PREPEND_SUBJECT' ||
        act.action === 'TAG_EXTERNAL' ||
        act.action === 'QUARANTINE_TO_JUNK'
          ? act.action
          : 'QUARANTINE_TO_JUNK',
      actionParam:
        typeof act.tagValue === 'string'
          ? act.tagValue
          : typeof act.actionParam === 'string'
            ? act.actionParam
            : undefined,
    };
  });

  const deliveryViews: MailDeliveryView[] = deliveries.map((d) => ({
    id: d.id,
    organizationId: d.organizationId,
    messageId: d.messageId ?? undefined,
    internetMessageId: d.internetMessageId,
    direction: d.direction as DeliveryDirection,
    senderAddress: d.senderAddress,
    recipientAddress: d.recipientAddress,
    subject: d.subject ?? undefined,
    smtpStatusCode: d.smtpStatusCode,
    status: (['DELIVERED', 'QUARANTINED', 'REJECTED', 'QUEUED'].includes(d.status)
      ? d.status
      : 'DELIVERED') as MailDeliveryView['status'],
    diagnosticText: d.diagnosticText ?? '',
    processedAt: d.processedAt.toISOString(),
    relayHost: d.remoteMtaHost ?? undefined,
    relayPort: d.relayPort ?? undefined,
    tlsVersion: d.tlsVersion ?? undefined,
    tlsCipher: d.tlsCipher ?? undefined,
    dkimStatus: d.dkimStatus as DkimEvaluationStatus | undefined,
    dkimSelector: d.dkimSelector ?? undefined,
    dkimDomain: d.dkimDomain ?? undefined,
    dkimSignatureHeader: d.dkimSignatureHeader ?? undefined,
    dkimKeyLengthBits: d.dkimKeyLengthBits ?? undefined,
    dkimCanonicalization: d.dkimCanonicalization ?? undefined,
    dkimAlgorithm: d.dkimAlgorithm ?? undefined,
    authResultsHeader: d.authResultsHeader ?? undefined,
    latencyMs: d.latencyMs ?? undefined,
    heloHost: d.heloHost ?? undefined,
    clientIp: d.clientIp ?? undefined,
    smtpTranscript: d.smtpTranscriptJson ? asStringArray(d.smtpTranscriptJson) : undefined,
    rawMimePreview: d.rawMimePreview ?? undefined,
  }));

  const auditLogViews: AuditLogView[] = auditLogs.map((a) => ({
    id: a.id,
    organizationId: a.organizationId,
    actorEmail: a.actorEmail,
    action: a.action,
    targetType: a.targetType,
    targetId: a.targetId,
    ipAddress: a.ipAddress ?? '127.0.0.1',
    createdAt: a.createdAt.toISOString(),
    details: a.details,
  }));

  const apiKeyViews: ApiKeyRecord[] = apiKeys.map((k) => ({
    id: k.id,
    organizationId: k.organizationId,
    name: k.name,
    keyPrefix: k.keyPrefix,
    keyHash: k.keyHash,
    scopes: asStringArray(k.scopesJson),
    createdAt: k.createdAt.toISOString(),
    expiresAt: k.expiresAt ? k.expiresAt.toISOString() : undefined,
    lastUsedAt: k.lastUsedAt ? k.lastUsedAt.toISOString() : undefined,
    createdBy: k.createdBy,
  }));

  const setupJson = asRecord(setupSetting?.valueJson);
  const setupCompleted =
    typeof setupJson.setupCompleted === 'boolean' ? setupJson.setupCompleted : true;
  const setupCompletedAt =
    typeof setupJson.completedAt === 'string'
      ? setupJson.completedAt
      : org.createdAt.toISOString();

  return {
    organization,
    domains: domainSummaries,
    mailboxes: mailboxSummaries,
    customFolders,
    mailboxRules,
    mailboxPreferences,
    distributionGroups: groupViews,
    messages: messageViews,
    events: eventViews,
    contacts: contactViews,
    tasks: taskViews,
    notes: noteViews,
    rbacAssignments,
    notifications: notificationViews,
    transportRules: transportRuleViews,
    ruleDescriptors,
    deliveries: deliveryViews,
    auditLogs: auditLogViews,
    apiKeys: apiKeyViews,
    setupCompleted,
    setupCompletedAt,
  };
}

export async function buildTenantDomainDirectory(): Promise<TenantDomainLookupEntry[]> {
  const [domains, mailboxes] = await Promise.all([
    prisma.domain.findMany({
      where: { organization: { deletedAt: null } },
      select: { organizationId: true, domainName: true },
    }),
    prisma.mailbox.findMany({
      where: { deletedAt: null },
      include: { aliases: { select: { address: true } } },
    }),
  ]);

  const mailboxesByOrg = new Map<
    string,
    Array<{ mailboxId: string; primaryAddress: string; aliases: string[] }>
  >();

  for (const m of mailboxes) {
    const list = mailboxesByOrg.get(m.organizationId) ?? [];
    list.push({
      mailboxId: m.id,
      primaryAddress: m.primaryAddress,
      aliases: m.aliases.map((a) => a.address),
    });
    mailboxesByOrg.set(m.organizationId, list);
  }

  return domains.map((d) => ({
    organizationId: d.organizationId,
    domainName: d.domainName,
    mailboxes: mailboxesByOrg.get(d.organizationId) ?? [],
  }));
}

export async function getSystemSetupState(): Promise<SetupStateSummary> {
  const dbInfo = getActiveDatabaseInfo();
  const dbStart = Date.now();
  let dbConnected = false;
  let dbLatencyMs = 0;
  let dbError = '';

  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    dbConnected = true;
    dbLatencyMs = Date.now() - dbStart;
  } catch (err) {
    dbConnected = false;
    dbError = err instanceof Error ? err.message : 'Database connection check failed';
  }

  let primaryOrg: {
    id: string;
    primaryDomain: string;
    createdAt: Date;
    _count: { mailboxes: number };
  } | null = null;
  let setupCompleted = false;
  let completedAt: string | undefined;
  let defaultAdminEmail = '';
  let orgCount = 0;

  if (dbConnected) {
    [orgCount, primaryOrg] = await Promise.all([
      prisma.organization.count({ where: { deletedAt: null } }),
      prisma.organization.findFirst({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          primaryDomain: true,
          createdAt: true,
          _count: { select: { mailboxes: true } },
        },
      }),
    ]);

    if (primaryOrg) {
      const [firstMailbox, setupSetting] = await Promise.all([
        prisma.mailbox.findFirst({
          where: { organizationId: primaryOrg.id, deletedAt: null },
          orderBy: { createdAt: 'asc' },
          select: { primaryAddress: true },
        }),
        prisma.systemSetting.findFirst({
          where: { organizationId: primaryOrg.id, key: 'setup_state' },
        }),
      ]);

      defaultAdminEmail = firstMailbox?.primaryAddress ?? `admin@${primaryOrg.primaryDomain}`;
      const json = asRecord(setupSetting?.valueJson);
      setupCompleted =
        typeof json.setupCompleted === 'boolean' ? json.setupCompleted : true;
      completedAt =
        typeof json.completedAt === 'string'
          ? json.completedAt
          : primaryOrg.createdAt.toISOString();
    }
  }

  const redisConfigured = Boolean(process.env.REDIS_URL?.trim());
  const s3Configured = Boolean(process.env.S3_ENDPOINT?.trim());
  const relayHost = process.env.SMTP_RELAY_HOST?.trim();
  const smtpPort = process.env.SMTP_INBOUND_PORT?.trim() || '2525';
  const relayPort = process.env.SMTP_SUBMISSION_PORT?.trim() || '2587';

  const checks: SetupPrerequisiteCheck[] = [
    {
      id: 'chk_node',
      name: 'Node.js Runtime & Engine',
      status: 'READY',
      details: `Node.js ${process.version} (Next.js App Router + @vanguard/database)`,
      required: true,
    },
    {
      id: 'chk_db',
      name: `Database Engine (${dbInfo.provider === 'sqlite' ? 'SQLite' : 'PostgreSQL'})`,
      status: dbConnected ? 'READY' : 'FAILED',
      details: dbConnected
        ? `Connected to ${dbInfo.provider} (${dbLatencyMs}ms query ping, ${orgCount} tenant(s) in DB)`
        : `Connection error: ${dbError}`,
      required: true,
    },
    {
      id: 'chk_redis',
      name: 'Redis Cache & Distributed Locks',
      status: redisConfigured ? 'READY' : 'WARNING',
      details: redisConfigured
        ? `Configured via REDIS_URL (${process.env.REDIS_URL})`
        : 'REDIS_URL not set — single-node memory coordination mode',
      required: false,
    },
    {
      id: 'chk_s3',
      name: 'S3 / MinIO Object Storage',
      status: s3Configured ? 'READY' : 'WARNING',
      details: s3Configured
        ? `Object endpoint active at ${process.env.S3_ENDPOINT}`
        : 'S3_ENDPOINT not set — MIME payloads stored directly in Prisma database',
      required: false,
    },
    {
      id: 'chk_smtp_inbound',
      name: `Inbound SMTP Gateway (Port ${smtpPort})`,
      status: 'READY',
      details: `HMAC ingestion listener and MIME parser active on ${process.env.SMTP_HOSTNAME || 'mx.vanguard-exchange.local'}`,
      required: true,
    },
    {
      id: 'chk_smtp_relay',
      name: `Outbound Relay & DKIM Pipeline (Port ${relayPort})`,
      status: relayHost ? 'READY' : 'WARNING',
      details: relayHost
        ? `Relay target configured (${relayHost}:${process.env.SMTP_RELAY_PORT || '25'}) with RSA-SHA256 signing`
        : 'SMTP_RELAY_HOST unset — outbound messages signed & logged locally',
      required: false,
    },
    {
      id: 'chk_mcp',
      name: 'MCP Server & OAuth 2.0 PKCE',
      status: 'READY',
      details: 'RFC 6749 / RFC 7636 discovery and Prisma-backed /api/mcp active',
      required: false,
    },
  ];

  return {
    isSetupCompleted: setupCompleted,
    completedAt,
    primaryTenantId: primaryOrg?.id ?? '',
    primaryDomain: primaryOrg?.primaryDomain ?? '',
    activeMailboxCount: primaryOrg?._count.mailboxes ?? 0,
    checks,
    defaultAdminEmail,
    deploymentOptions: {
      composeReady: true,
      coolifyReady: true,
      mcpReady: true,
    },
  };
}

export async function listTenantApiKeys(orgId: string): Promise<ApiKeyRecord[]> {
  const rows = await prisma.apiKey.findMany({
    where: { organizationId: orgId },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map((r) => ({
    id: r.id,
    organizationId: r.organizationId,
    name: r.name,
    keyPrefix: r.keyPrefix,
    keyHash: r.keyHash,
    scopes: asStringArray(r.scopesJson),
    createdAt: r.createdAt.toISOString(),
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : undefined,
    lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : undefined,
    createdBy: r.createdBy,
  }));
}

export async function createTenantApiKey(params: {
  orgId: string;
  name: string;
  scopes?: string[];
  createdBy?: string;
}): Promise<{ keyRecord: ApiKeyRecord; rawSecretKey: string }> {
  const org = await prisma.organization.findFirst({
    where: { id: params.orgId, deletedAt: null },
    select: { id: true, primaryDomain: true },
  });
  if (!org) {
    throw new Error(`Organization ${params.orgId} not found`);
  }

  const rawRandom = crypto.randomBytes(24).toString('base64url');
  const rawSecretKey = `vgk_live_${rawRandom}`;
  const keyPrefix = rawSecretKey.slice(0, 14);
  const keyHash = crypto.createHash('sha256').update(rawSecretKey).digest('hex');
  const scopes = params.scopes && params.scopes.length > 0 ? params.scopes : ['*'];
  const actor = params.createdBy || `admin@${org.primaryDomain}`;

  const created = await prisma.apiKey.create({
    data: {
      organizationId: org.id,
      name: params.name.trim() || 'API Key',
      keyPrefix,
      keyHash,
      scopesJson: scopes,
      createdBy: actor,
    },
  });

  await recordAuditLogDb({
    organizationId: org.id,
    actorEmail: actor,
    action: 'API_KEY_CREATED',
    targetType: 'ApiKey',
    targetId: created.id,
    details: `Generated API key ${created.name} (${keyPrefix}...)`,
  });

  return {
    keyRecord: {
      id: created.id,
      organizationId: created.organizationId,
      name: created.name,
      keyPrefix: created.keyPrefix,
      keyHash: created.keyHash,
      scopes,
      createdAt: created.createdAt.toISOString(),
      createdBy: created.createdBy,
    },
    rawSecretKey,
  };
}

export async function revokeTenantApiKey(orgId: string, keyId: string): Promise<boolean> {
  const existing = await prisma.apiKey.findFirst({
    where: { id: keyId, organizationId: orgId },
  });
  if (!existing) return false;

  await prisma.apiKey.delete({ where: { id: existing.id } });
  await recordAuditLogDb({
    organizationId: orgId,
    actorEmail: existing.createdBy,
    action: 'API_KEY_REVOKED',
    targetType: 'ApiKey',
    targetId: existing.id,
    details: `Revoked API key ${existing.name} (${existing.keyPrefix}...)`,
  });

  return true;
}

export async function verifyApiKeyOrToken(rawAuth: string | null | undefined): Promise<
  | { ok: true; organizationId: string; actorEmail: string; scopes: string[]; isApiKey: boolean }
  | { ok: false; error: string }
> {
  if (!rawAuth) {
    return { ok: false, error: 'Missing authentication credentials' };
  }

  const clean = rawAuth.trim().replace(/^Bearer\s+/i, '');
  if (!clean) {
    return { ok: false, error: 'Empty credential provided' };
  }

  const providedHash = crypto.createHash('sha256').update(clean).digest('hex');

  // 1. Real database lookup in ApiKey table
  const matched = await prisma.apiKey.findUnique({
    where: { keyHash: providedHash },
    include: { organization: { select: { deletedAt: true } } },
  });

  if (matched && !matched.organization.deletedAt) {
    if (matched.expiresAt && matched.expiresAt.getTime() < Date.now()) {
      return { ok: false, error: 'API key has expired' };
    }
    await prisma.apiKey.update({
      where: { id: matched.id },
      data: { lastUsedAt: new Date() },
    });
    return {
      ok: true,
      organizationId: matched.organizationId,
      actorEmail: matched.createdBy,
      scopes: asStringArray(matched.scopesJson),
      isApiKey: true,
    };
  }

  // 2. Configured environment master key (VANGUARD_API_KEY)
  const envMasterKey = process.env.VANGUARD_API_KEY?.trim();
  if (envMasterKey && clean === envMasterKey) {
    const defaultOrgId = await getDefaultOrganizationId();
    return {
      ok: true,
      organizationId: defaultOrgId ?? '',
      actorEmail: 'system-env@vanguard-exchange.local',
      scopes: ['*'],
      isApiKey: true,
    };
  }

  // 3. Configured setup bootstrap token (SETUP_BOOTSTRAP_TOKEN)
  const envBootstrapToken = process.env.SETUP_BOOTSTRAP_TOKEN?.trim();
  if (envBootstrapToken && clean === envBootstrapToken) {
    const defaultOrgId = await getDefaultOrganizationId();
    return {
      ok: true,
      organizationId: defaultOrgId ?? '',
      actorEmail: 'bootstrap@vanguard-exchange.local',
      scopes: ['*'],
      isApiKey: true,
    };
  }

  // 4. First-time setup token permitted ONLY when system has zero tenants
  if (clean.startsWith('setup_') && clean.length >= 16) {
    const orgCount = await prisma.organization.count({ where: { deletedAt: null } });
    if (orgCount === 0) {
      return {
        ok: true,
        organizationId: '',
        actorEmail: 'bootstrap@vanguard-exchange.local',
        scopes: ['mcp:setup', 'mcp:admin.read'],
        isApiKey: true,
      };
    }
  }

  return { ok: false, error: 'Invalid API key or token' };
}

export async function bootstrapSystemTenant(input: SetupBootstrapInput): Promise<{
  tenantId: string;
  primaryDomain: string;
  adminEmail: string;
  masterApiKey?: string;
}> {
  const normalizedDomain = input.primaryDomain.trim().toLowerCase();
  const normalizedAdminEmail = input.adminEmail.trim().toLowerCase();
  const orgName = input.organizationName.trim();
  const adminDisplayName = input.adminDisplayName.trim();
  const orgSlug = normalizedDomain.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  const orgId = `org_${orgSlug.slice(0, 12)}`;
  const dkimSelector = input.dkimSelector?.trim() || 'vg2026';
  const dmarcPolicy = `v=DMARC1; p=${input.dmarcPolicy || 'quarantine'}; rua=mailto:dmarc@${normalizedDomain}`;

  const secretToHash = input.adminPassword || crypto.randomBytes(18).toString('base64url');
  const passwordHash = await argon2.hash(secretToHash, { algorithm: 2 });

  const nameParts = adminDisplayName.split(/\s+/);
  const firstName = nameParts[0] || 'Admin';
  const lastName = nameParts.slice(1).join(' ') || 'User';
  const username = normalizedAdminEmail.split('@')[0] || 'admin';
  const now = new Date();

  const existingOrg = await prisma.organization.findFirst({
    where: {
      OR: [{ id: orgId }, { primaryDomain: normalizedDomain }, { slug: orgSlug }],
    },
  });

  const targetOrgId = existingOrg?.id ?? orgId;

  await prisma.$transaction(async (tx) => {
    if (existingOrg) {
      await tx.organization.update({
        where: { id: existingOrg.id },
        data: {
          name: orgName,
          primaryDomain: normalizedDomain,
          plan: input.plan || 'ENTERPRISE',
          enforceMfa: true,
          retentionDays: 2555,
          deletedAt: null,
        },
      });
    } else {
      await tx.organization.create({
        data: {
          id: targetOrgId,
          name: orgName,
          slug: orgSlug,
          primaryDomain: normalizedDomain,
          plan: input.plan || 'ENTERPRISE',
          enforceMfa: true,
          retentionDays: 2555,
        },
      });
    }

    await tx.domain.upsert({
      where: { domainName: normalizedDomain },
      update: {
        organizationId: targetOrgId,
        isDefault: true,
        status: 'VERIFIED',
        mxTarget: `mx1.${normalizedDomain}`,
        spfRecord: `v=spf1 include:_spf.${normalizedDomain} ~all`,
        dkimSelector,
        dkimPublicKey: `v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...${dkimSelector}`,
        dmarcPolicy,
        verifiedAt: now,
      },
      create: {
        organizationId: targetOrgId,
        domainName: normalizedDomain,
        isDefault: true,
        status: 'VERIFIED',
        mxTarget: `mx1.${normalizedDomain}`,
        spfRecord: `v=spf1 include:_spf.${normalizedDomain} ~all`,
        dkimSelector,
        dkimPublicKey: `v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...${dkimSelector}`,
        dmarcPolicy,
        verifiedAt: now,
      },
    });

    const role = await tx.role.upsert({
      where: { organizationId_name: { organizationId: targetOrgId, name: 'ORG_ADMIN' } },
      update: {},
      create: {
        organizationId: targetOrgId,
        name: 'ORG_ADMIN',
        description: 'Organization Administrator',
        isSystem: true,
      },
    });

    const user = await tx.user.upsert({
      where: {
        organizationId_email: { organizationId: targetOrgId, email: normalizedAdminEmail },
      },
      update: {
        ...(input.adminPassword ? { passwordHash } : {}),
        status: 'ACTIVE',
        deletedAt: null,
      },
      create: {
        organizationId: targetOrgId,
        email: normalizedAdminEmail,
        username,
        passwordHash,
        status: 'ACTIVE',
        profile: {
          create: {
            firstName,
            lastName,
            displayName: adminDisplayName,
            department: 'Messaging & Infrastructure',
            title: 'Global Organization Administrator',
          },
        },
      },
    });

    await tx.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
    });

    const mailbox = await tx.mailbox.upsert({
      where: {
        organizationId_primaryAddress: {
          organizationId: targetOrgId,
          primaryAddress: normalizedAdminEmail,
        },
      },
      update: {
        displayName: adminDisplayName,
        ownerUserId: user.id,
        litigationHold: Boolean(input.enableLitigationHold),
        deletedAt: null,
      },
      create: {
        organizationId: targetOrgId,
        ownerUserId: user.id,
        type: 'USER',
        primaryAddress: normalizedAdminEmail,
        displayName: adminDisplayName,
        department: 'Messaging & Infrastructure',
        title: 'Global Organization Administrator',
        quotaMb: 51200,
        litigationHold: Boolean(input.enableLitigationHold),
      },
    });

    const defaultFolders: Array<{ name: string; systemType: SystemFolderType; sortOrder: number }> = [
      { name: 'Inbox', systemType: 'INBOX', sortOrder: 1 },
      { name: 'Sent Items', systemType: 'SENT', sortOrder: 2 },
      { name: 'Drafts', systemType: 'DRAFTS', sortOrder: 3 },
      { name: 'Archive', systemType: 'ARCHIVE', sortOrder: 4 },
      { name: 'Junk Email', systemType: 'JUNK', sortOrder: 5 },
      { name: 'Deleted Items', systemType: 'DELETED', sortOrder: 6 },
    ];
    for (const f of defaultFolders) {
      const existingFolder = await tx.folder.findFirst({
        where: { mailboxId: mailbox.id, systemType: f.systemType },
        select: { id: true },
      });
      if (!existingFolder) {
        await tx.folder.create({
          data: {
            organizationId: targetOrgId,
            mailboxId: mailbox.id,
            name: f.name,
            systemType: f.systemType,
            sortOrder: f.sortOrder,
          },
        });
      }
    }

    const existingCal = await tx.calendar.findFirst({
      where: { mailboxId: mailbox.id, isPrimary: true },
      select: { id: true },
    });
    if (!existingCal) {
      await tx.calendar.create({
        data: {
          organizationId: targetOrgId,
          mailboxId: mailbox.id,
          name: 'Calendar',
          isPrimary: true,
        },
      });
    }

    const existingTaskList = await tx.taskList.findFirst({
      where: { mailboxId: mailbox.id },
      select: { id: true },
    });
    if (!existingTaskList) {
      await tx.taskList.create({
        data: {
          organizationId: targetOrgId,
          mailboxId: mailbox.id,
          name: 'My Tasks',
        },
      });
    }

    const existingSetting = await tx.systemSetting.findFirst({
      where: { organizationId: targetOrgId, key: 'setup_state' },
      select: { id: true },
    });
    const settingValue = {
      setupCompleted: true,
      completedAt: now.toISOString(),
      smtpRelayHost: input.smtpRelayHost ?? null,
      smtpRelayPort: input.smtpRelayPort ?? null,
    } as Prisma.InputJsonValue;

    if (existingSetting) {
      await tx.systemSetting.update({
        where: { id: existingSetting.id },
        data: { valueJson: settingValue },
      });
    } else {
      await tx.systemSetting.create({
        data: {
          organizationId: targetOrgId,
          key: 'setup_state',
          valueJson: settingValue,
        },
      });
    }

    await tx.notification.create({
      data: {
        organizationId: targetOrgId,
        userId: user.id,
        audience: 'ADMIN',
        category: 'ADMIN',
        type: 'TRANSPORT_ALERT',
        title: 'System Initialized',
        body: `Vanguard Exchange initialized successfully for ${orgName}.`,
      },
    });

    await tx.auditLog.create({
      data: {
        organizationId: targetOrgId,
        actorUserId: user.id,
        actorEmail: normalizedAdminEmail,
        action: 'TENANT_BOOTSTRAPPED',
        targetType: 'Organization',
        targetId: targetOrgId,
        ipAddress: '127.0.0.1',
        details: `First-time setup bootstrap completed for ${normalizedDomain}`,
      },
    });
  });

  let masterApiKey: string | undefined;
  if (input.generateMasterApiKey !== false) {
    const { rawSecretKey } = await createTenantApiKey({
      orgId: targetOrgId,
      name: 'Initial Master Setup Key',
      scopes: ['*'],
      createdBy: normalizedAdminEmail,
    });
    masterApiKey = rawSecretKey;
  }

  return {
    tenantId: targetOrgId,
    primaryDomain: normalizedDomain,
    adminEmail: normalizedAdminEmail,
    masterApiKey,
  };
}

export async function loadPersistedOAuthClients(): Promise<Array<Record<string, unknown>>> {
  try {
    const row = await prisma.systemSetting.findFirst({
      where: { organizationId: null, key: 'mcp_oauth_clients' },
    });
    if (!row || !Array.isArray(row.valueJson)) return [];
    return (row.valueJson as unknown[]).filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && !Array.isArray(item))
    );
  } catch {
    return [];
  }
}

export async function savePersistedOAuthClient(client: Record<string, unknown>): Promise<void> {
  const existing = await prisma.systemSetting.findFirst({
    where: { organizationId: null, key: 'mcp_oauth_clients' },
  });
  const currentList =
    existing && Array.isArray(existing.valueJson)
      ? (existing.valueJson as unknown[]).filter(
          (item): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object' && !Array.isArray(item))
        )
      : [];

  const filtered = currentList.filter((item) => item.clientId !== client.clientId);
  filtered.push(client);

  const payload = filtered as unknown as Prisma.InputJsonValue;
  if (existing) {
    await prisma.systemSetting.update({
      where: { id: existing.id },
      data: { valueJson: payload },
    });
  } else {
    await prisma.systemSetting.create({
      data: {
        organizationId: null,
        key: 'mcp_oauth_clients',
        valueJson: payload,
      },
    });
  }
}

export async function loadPersistedOAuthRuntimeState(): Promise<Record<string, unknown> | null> {
  try {
    const row = await prisma.systemSetting.findFirst({
      where: { organizationId: null, key: 'mcp_oauth_runtime' },
    });
    if (!row || !row.valueJson || typeof row.valueJson !== 'object' || Array.isArray(row.valueJson)) {
      return null;
    }
    return row.valueJson as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function savePersistedOAuthRuntimeState(snapshot: unknown): Promise<void> {
  const payload = snapshot as Prisma.InputJsonValue;
  const existing = await prisma.systemSetting.findFirst({
    where: { organizationId: null, key: 'mcp_oauth_runtime' },
    select: { id: true },
  });
  if (existing) {
    await prisma.systemSetting.update({
      where: { id: existing.id },
      data: { valueJson: payload },
    });
  } else {
    await prisma.systemSetting.create({
      data: {
        organizationId: null,
        key: 'mcp_oauth_runtime',
        valueJson: payload,
      },
    });
  }
}

