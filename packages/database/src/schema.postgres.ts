import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { pgTable, pgEnum, text, integer, bigint, real, boolean, timestamp, jsonb, customType, index, uniqueIndex, foreignKey, primaryKey } from 'drizzle-orm/pg-core';
export const TenantPlanEnum = pgEnum("TenantPlan", ["STANDARD", "ENTERPRISE", "SOVEREIGN"]);
export const TenantStatusEnum = pgEnum("TenantStatus", ["ACTIVE", "SUSPENDED", "PENDING_DELETION"]);
export const DomainStatusEnum = pgEnum("DomainStatus", ["PENDING_VERIFICATION", "VERIFIED", "SUSPENDED"]);
export const UserStatusEnum = pgEnum("UserStatus", ["ACTIVE", "INVITED", "SUSPENDED", "LOCKED"]);
export const MailboxTypeEnum = pgEnum("MailboxType", ["USER", "SHARED", "ROOM", "EQUIPMENT"]);
export const MailboxStatusEnum = pgEnum("MailboxStatus", ["ACTIVE", "ARCHIVED", "LITIGATION_HOLD", "SUSPENDED"]);
export const MailboxAccessLevelEnum = pgEnum("MailboxAccessLevel", ["FULL_ACCESS", "SEND_AS", "SEND_ON_BEHALF", "READ_ONLY"]);
export const SystemFolderTypeEnum = pgEnum("SystemFolderType", ["INBOX", "SENT", "DRAFTS", "DELETED", "JUNK", "ARCHIVE", "OUTBOX", "CUSTOM"]);
export const EmailImportanceEnum = pgEnum("EmailImportance", ["LOW", "NORMAL", "HIGH"]);
export const RecipientTypeEnum = pgEnum("RecipientType", ["TO", "CC", "BCC"]);
export const DeliveryDirectionEnum = pgEnum("DeliveryDirection", ["INBOUND", "OUTBOUND", "INTERNAL"]);

export const organization = pgTable("Organization", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    primaryDomain: text("primaryDomain").notNull().unique(),
    plan: TenantPlanEnum("plan").notNull().default("ENTERPRISE"),
    status: TenantStatusEnum("status").notNull().default("ACTIVE"),
    defaultQuotaMb: integer("defaultQuotaMb").notNull().default(51200),
    maxUsers: integer("maxUsers").notNull().default(5000),
    enforceMfa: boolean("enforceMfa").notNull().default(false),
    passwordMinLength: integer("passwordMinLength").notNull().default(12),
    retentionDays: integer("retentionDays").notNull().default(2555),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
    deletedAt: timestamp("deletedAt", { mode: 'date' }),
  }, (t) => [
    index("ix_Organization_status_deletedAt").on(t.status, t.deletedAt),
  ]);

export const domain = pgTable("Domain", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    domainName: text("domainName").notNull().unique(),
    isDefault: boolean("isDefault").notNull().default(false),
    status: DomainStatusEnum("status").notNull().default("PENDING_VERIFICATION"),
    mxTarget: text("mxTarget").notNull().default("mx1.vanguard-exchange.local"),
    spfRecord: text("spfRecord"),
    dkimSelector: text("dkimSelector").notNull().default("vg2026"),
    dkimPublicKey: text("dkimPublicKey"),
    dkimPrivateKeyEnc: text("dkimPrivateKeyEnc"),
    dmarcPolicy: text("dmarcPolicy").notNull().default("v=DMARC1; p=quarantine; rua=mailto:dmarc@vanguard-exchange.local"),
    verifiedAt: timestamp("verifiedAt", { mode: 'date' }),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
  }, (t) => [
    uniqueIndex("uq_Domain_organizationId_domainName").on(t.organizationId, t.domainName),
    index("ix_Domain_organizationId_status").on(t.organizationId, t.status),
    foreignKey({ name: "fk_Domain_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const domainVerification = pgTable("DomainVerification", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    domainId: text("domainId").notNull(),
    recordType: text("recordType").notNull(),
    host: text("host").notNull(),
    expectedValue: text("expectedValue").notNull(),
    observedValue: text("observedValue"),
    isVerified: boolean("isVerified").notNull().default(false),
    checkedAt: timestamp("checkedAt", { mode: 'date' }),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_DomainVerification_organizationId_domainId").on(t.organizationId, t.domainId),
    foreignKey({ name: "fk_DomainVerification_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_DomainVerification_domainId", columns: [t.domainId] as const, foreignColumns: [domain.id] as const }).onDelete("cascade"),
  ]);

export const user = pgTable("User", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    email: text("email").notNull(),
    username: text("username").notNull(),
    passwordHash: text("passwordHash").notNull(),
    status: UserStatusEnum("status").notNull().default("ACTIVE"),
    mfaEnabled: boolean("mfaEnabled").notNull().default(false),
    mfaSecretEnc: text("mfaSecretEnc"),
    mfaLastTotpStep: integer("mfaLastTotpStep"),
    failedLoginAttempts: integer("failedLoginAttempts").notNull().default(0),
    lockedUntil: timestamp("lockedUntil", { mode: 'date' }),
    lastLoginAt: timestamp("lastLoginAt", { mode: 'date' }),
    lastLoginIp: text("lastLoginIp"),
    preferredLocale: text("preferredLocale").notNull().default("en"),
    preferredTheme: text("preferredTheme").notNull().default("light"),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
    deletedAt: timestamp("deletedAt", { mode: 'date' }),
  }, (t) => [
    uniqueIndex("uq_User_organizationId_email").on(t.organizationId, t.email),
    uniqueIndex("uq_User_organizationId_username").on(t.organizationId, t.username),
    index("ix_User_organizationId_status_deletedAt").on(t.organizationId, t.status, t.deletedAt),
    foreignKey({ name: "fk_User_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const userProfile = pgTable("UserProfile", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    userId: text("userId").notNull().unique(),
    firstName: text("firstName").notNull(),
    lastName: text("lastName").notNull(),
    displayName: text("displayName").notNull(),
    title: text("title"),
    department: text("department"),
    team: text("team"),
    officeLocation: text("officeLocation"),
    phone: text("phone"),
    timezone: text("timezone").notNull().default("UTC"),
    avatarUrl: text("avatarUrl"),
    managerId: text("managerId"),
    updatedAt: timestamp("updatedAt", { mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
  }, (t) => [
    foreignKey({ name: "fk_UserProfile_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const role = pgTable("Role", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isSystem: boolean("isSystem").notNull().default(false),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    uniqueIndex("uq_Role_organizationId_name").on(t.organizationId, t.name),
    foreignKey({ name: "fk_Role_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const permission = pgTable("Permission", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    code: text("code").notNull().unique(),
    resource: text("resource").notNull(),
    action: text("action").notNull(),
    description: text("description"),
  }, (t) => [
  ]);

export const rolePermission = pgTable("RolePermission", {
    roleId: text("roleId").notNull(),
    permissionId: text("permissionId").notNull(),
  }, (t) => [
    primaryKey({ columns: [t.roleId, t.permissionId] as const }),
    foreignKey({ name: "fk_RolePermission_roleId", columns: [t.roleId] as const, foreignColumns: [role.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_RolePermission_permissionId", columns: [t.permissionId] as const, foreignColumns: [permission.id] as const }).onDelete("cascade"),
  ]);

export const userRole = pgTable("UserRole", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    userId: text("userId").notNull(),
    roleId: text("roleId").notNull(),
    assignedAt: timestamp("assignedAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    uniqueIndex("uq_UserRole_userId_roleId").on(t.userId, t.roleId),
    foreignKey({ name: "fk_UserRole_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_UserRole_roleId", columns: [t.roleId] as const, foreignColumns: [role.id] as const }).onDelete("cascade"),
  ]);

export const session = pgTable("Session", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    userId: text("userId").notNull(),
    refreshTokenHash: text("refreshTokenHash").notNull().unique(),
    userAgent: text("userAgent"),
    ipAddress: text("ipAddress"),
    expiresAt: timestamp("expiresAt", { mode: 'date' }).notNull(),
    revokedAt: timestamp("revokedAt", { mode: 'date' }),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_Session_organizationId_userId_revokedAt").on(t.organizationId, t.userId, t.revokedAt),
    foreignKey({ name: "fk_Session_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Session_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const mfaRecoveryCode = pgTable("MfaRecoveryCode", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    userId: text("userId").notNull(),
    codeHash: text("codeHash").notNull().unique(),
    usedAt: timestamp("usedAt", { mode: 'date' }),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_MfaRecoveryCode_userId_usedAt").on(t.userId, t.usedAt),
    foreignKey({ name: "fk_MfaRecoveryCode_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const mailbox = pgTable("Mailbox", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    ownerUserId: text("ownerUserId"),
    type: MailboxTypeEnum("type").notNull().default("USER"),
    status: MailboxStatusEnum("status").notNull().default("ACTIVE"),
    primaryAddress: text("primaryAddress").notNull(),
    displayName: text("displayName").notNull(),
    quotaMb: integer("quotaMb").notNull().default(51200),
    usedBytes: bigint("usedBytes", { mode: 'bigint' }).notNull().default(sql`0`),
    autoReplyEnabled: boolean("autoReplyEnabled").notNull().default(false),
    autoReplySubject: text("autoReplySubject"),
    autoReplyBody: text("autoReplyBody"),
    signatureHtml: text("signatureHtml"),
    litigationHold: boolean("litigationHold").notNull().default(false),
    roomCapacity: integer("roomCapacity"),
    roomLocation: text("roomLocation"),
    equipmentAssetTag: text("equipmentAssetTag"),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
    deletedAt: timestamp("deletedAt", { mode: 'date' }),
  }, (t) => [
    uniqueIndex("uq_Mailbox_organizationId_primaryAddress").on(t.organizationId, t.primaryAddress),
    index("ix_Mailbox_organizationId_type_status_deletedAt").on(t.organizationId, t.type, t.status, t.deletedAt),
    foreignKey({ name: "fk_Mailbox_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Mailbox_ownerUserId", columns: [t.ownerUserId] as const, foreignColumns: [user.id] as const }).onDelete("set null"),
  ]);

export const mailboxAlias = pgTable("MailboxAlias", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    address: text("address").notNull(),
    isPrimary: boolean("isPrimary").notNull().default(false),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    uniqueIndex("uq_MailboxAlias_organizationId_address").on(t.organizationId, t.address),
    index("ix_MailboxAlias_mailboxId").on(t.mailboxId),
    foreignKey({ name: "fk_MailboxAlias_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_MailboxAlias_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const mailboxPermission = pgTable("MailboxPermission", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    userId: text("userId").notNull(),
    accessLevel: MailboxAccessLevelEnum("accessLevel").notNull(),
    grantedAt: timestamp("grantedAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    uniqueIndex("uq_MailboxPermission_mailboxId_userId_accessLevel").on(t.mailboxId, t.userId, t.accessLevel),
    index("ix_MailboxPermission_organizationId_userId").on(t.organizationId, t.userId),
    foreignKey({ name: "fk_MailboxPermission_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_MailboxPermission_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_MailboxPermission_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const folder = pgTable("Folder", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    parentId: text("parentId"),
    name: text("name").notNull(),
    systemType: SystemFolderTypeEnum("systemType").notNull().default("CUSTOM"),
    sortOrder: integer("sortOrder").notNull().default(100),
    unreadCount: integer("unreadCount").notNull().default(0),
    totalCount: integer("totalCount").notNull().default(0),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
  }, (t) => [
    uniqueIndex("uq_Folder_mailboxId_parentId_name").on(t.mailboxId, t.parentId, t.name),
    index("ix_Folder_organizationId_mailboxId_systemType").on(t.organizationId, t.mailboxId, t.systemType),
    foreignKey({ name: "fk_Folder_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Folder_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Folder_parentId", columns: [t.parentId] as const, foreignColumns: [t.id] as const }).onDelete("set null"),
  ]);

export const emailThread = pgTable("EmailThread", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    subject: text("subject").notNull(),
    normalizedSubj: text("normalizedSubj").notNull(),
    lastMessageAt: timestamp("lastMessageAt", { mode: 'date' }).notNull().defaultNow(),
    messageCount: integer("messageCount").notNull().default(1),
    unreadCount: integer("unreadCount").notNull().default(0),
    hasAttachments: boolean("hasAttachments").notNull().default(false),
  }, (t) => [
    index("ix_EmailThread_organizationId_mailboxId_lastMessageAt").on(t.organizationId, t.mailboxId, t.lastMessageAt),
    foreignKey({ name: "fk_EmailThread_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailThread_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const emailMessage = pgTable("EmailMessage", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    folderId: text("folderId").notNull(),
    threadId: text("threadId"),
    internetMessageId: text("internetMessageId").notNull(),
    inReplyTo: text("inReplyTo"),
    referencesHeader: text("referencesHeader").array().notNull().default(sql`ARRAY[]::text[]`),
    direction: DeliveryDirectionEnum("direction").notNull().default("INBOUND"),
    fromAddress: text("fromAddress").notNull(),
    fromName: text("fromName"),
    replyToAddress: text("replyToAddress"),
    subject: text("subject").notNull(),
    snippet: text("snippet"),
    bodyText: text("bodyText"),
    bodyHtml: text("bodyHtml"),
    rawS3Key: text("rawS3Key"),
    sizeBytes: integer("sizeBytes").notNull().default(0),
    importance: EmailImportanceEnum("importance").notNull().default("NORMAL"),
    isRead: boolean("isRead").notNull().default(false),
    isDraft: boolean("isDraft").notNull().default(false),
    isFlagged: boolean("isFlagged").notNull().default(false),
    hasAttachments: boolean("hasAttachments").notNull().default(false),
    spfResult: text("spfResult"),
    dkimResult: text("dkimResult"),
    dmarcResult: text("dmarcResult"),
    spamScore: real("spamScore").notNull().default(0),
    scheduledSendAt: timestamp("scheduledSendAt", { mode: 'date' }),
    sentAt: timestamp("sentAt", { mode: 'date' }),
    receivedAt: timestamp("receivedAt", { mode: 'date' }).notNull().defaultNow(),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
    deletedAt: timestamp("deletedAt", { mode: 'date' }),
  }, (t) => [
    uniqueIndex("uq_EmailMessage_organizationId_mailboxId_internetMessageId").on(t.organizationId, t.mailboxId, t.internetMessageId),
    index("ix_EmailMessage_organizationId_mailboxId_folderId_received").on(t.organizationId, t.mailboxId, t.folderId, t.receivedAt),
    index("ix_EmailMessage_organizationId_mailboxId_isRead").on(t.organizationId, t.mailboxId, t.isRead),
    index("ix_EmailMessage_threadId").on(t.threadId),
    foreignKey({ name: "fk_EmailMessage_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailMessage_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailMessage_folderId", columns: [t.folderId] as const, foreignColumns: [folder.id] as const }).onDelete("restrict"),
    foreignKey({ name: "fk_EmailMessage_threadId", columns: [t.threadId] as const, foreignColumns: [emailThread.id] as const }).onDelete("set null"),
  ]);

export const emailRecipient = pgTable("EmailRecipient", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    messageId: text("messageId").notNull(),
    type: RecipientTypeEnum("type").notNull(),
    address: text("address").notNull(),
    displayName: text("displayName"),
  }, (t) => [
    index("ix_EmailRecipient_messageId_type").on(t.messageId, t.type),
    index("ix_EmailRecipient_address").on(t.address),
    foreignKey({ name: "fk_EmailRecipient_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("cascade"),
  ]);

export const emailAttachment = pgTable("EmailAttachment", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    messageId: text("messageId").notNull(),
    filename: text("filename").notNull(),
    contentType: text("contentType").notNull(),
    sizeBytes: integer("sizeBytes").notNull(),
    contentId: text("contentId"),
    isInline: boolean("isInline").notNull().default(false),
    s3Bucket: text("s3Bucket").notNull(),
    s3ObjectKey: text("s3ObjectKey").notNull(),
    sha256: text("sha256").notNull(),
    scanStatus: text("scanStatus").notNull().default("CLEAN"),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_EmailAttachment_organizationId_messageId").on(t.organizationId, t.messageId),
    foreignKey({ name: "fk_EmailAttachment_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailAttachment_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("cascade"),
  ]);

export const emailFlag = pgTable("EmailFlag", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    messageId: text("messageId").notNull(),
    userId: text("userId").notNull(),
    status: text("status").notNull().default("FLAGGED"),
    dueDate: timestamp("dueDate", { mode: 'date' }),
    reminderAt: timestamp("reminderAt", { mode: 'date' }),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    uniqueIndex("uq_EmailFlag_messageId_userId").on(t.messageId, t.userId),
    foreignKey({ name: "fk_EmailFlag_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailFlag_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailFlag_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const emailCategory = pgTable("EmailCategory", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    colorHex: text("colorHex").notNull(),
  }, (t) => [
    uniqueIndex("uq_EmailCategory_organizationId_name").on(t.organizationId, t.name),
    foreignKey({ name: "fk_EmailCategory_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const emailMessageCategory = pgTable("EmailMessageCategory", {
    messageId: text("messageId").notNull(),
    categoryId: text("categoryId").notNull(),
  }, (t) => [
    primaryKey({ columns: [t.messageId, t.categoryId] as const }),
    foreignKey({ name: "fk_EmailMessageCategory_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailMessageCategory_categoryId", columns: [t.categoryId] as const, foreignColumns: [emailCategory.id] as const }).onDelete("cascade"),
  ]);

export const emailRule = pgTable("EmailRule", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    name: text("name").notNull(),
    priority: integer("priority").notNull().default(10),
    isEnabled: boolean("isEnabled").notNull().default(true),
    stopProcessing: boolean("stopProcessing").notNull().default(false),
    conditionsJson: jsonb("conditionsJson").notNull(),
    actionsJson: jsonb("actionsJson").notNull(),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_EmailRule_organizationId_mailboxId_isEnabled_priority").on(t.organizationId, t.mailboxId, t.isEnabled, t.priority),
    foreignKey({ name: "fk_EmailRule_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailRule_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const distributionGroup = pgTable("DistributionGroup", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    description: text("description"),
    isDynamic: boolean("isDynamic").notNull().default(false),
    dynamicFilter: jsonb("dynamicFilter"),
    requireAuth: boolean("requireAuth").notNull().default(true),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    uniqueIndex("uq_DistributionGroup_organizationId_email").on(t.organizationId, t.email),
    index("ix_DistributionGroup_organizationId").on(t.organizationId),
    foreignKey({ name: "fk_DistributionGroup_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const distributionGroupMember = pgTable("DistributionGroupMember", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    groupId: text("groupId").notNull(),
    address: text("address").notNull(),
    role: text("role").notNull().default("MEMBER"),
  }, (t) => [
    uniqueIndex("uq_DistributionGroupMember_groupId_address").on(t.groupId, t.address),
    foreignKey({ name: "fk_DistributionGroupMember_groupId", columns: [t.groupId] as const, foreignColumns: [distributionGroup.id] as const }).onDelete("cascade"),
  ]);

export const calendar = pgTable("Calendar", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    name: text("name").notNull(),
    colorHex: text("colorHex").notNull().default("#0284c7"),
    timezone: text("timezone").notNull().default("UTC"),
    isPrimary: boolean("isPrimary").notNull().default(false),
  }, (t) => [
    index("ix_Calendar_organizationId_mailboxId").on(t.organizationId, t.mailboxId),
    foreignKey({ name: "fk_Calendar_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Calendar_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const calendarEvent = pgTable("CalendarEvent", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    calendarId: text("calendarId").notNull(),
    uidIcs: text("uidIcs").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    location: text("location"),
    roomAddress: text("roomAddress"),
    startAt: timestamp("startAt", { mode: 'date' }).notNull(),
    endAt: timestamp("endAt", { mode: 'date' }).notNull(),
    timezone: text("timezone").notNull().default("UTC"),
    isAllDay: boolean("isAllDay").notNull().default(false),
    recurrenceRule: text("recurrenceRule"),
    showAs: text("showAs").notNull().default("BUSY"),
    reminderMins: integer("reminderMins").notNull().default(15),
    organizerEmail: text("organizerEmail").notNull(),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_CalendarEvent_organizationId_calendarId_startAt_endAt").on(t.organizationId, t.calendarId, t.startAt, t.endAt),
    foreignKey({ name: "fk_CalendarEvent_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_CalendarEvent_calendarId", columns: [t.calendarId] as const, foreignColumns: [calendar.id] as const }).onDelete("cascade"),
  ]);

export const eventAttendee = pgTable("EventAttendee", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    eventId: text("eventId").notNull(),
    email: text("email").notNull(),
    displayName: text("displayName"),
    isResource: boolean("isResource").notNull().default(false),
    responseStatus: text("responseStatus").notNull().default("NEEDS_ACTION"),
  }, (t) => [
    uniqueIndex("uq_EventAttendee_eventId_email").on(t.eventId, t.email),
    foreignKey({ name: "fk_EventAttendee_eventId", columns: [t.eventId] as const, foreignColumns: [calendarEvent.id] as const }).onDelete("cascade"),
  ]);

export const calendarPermission = pgTable("CalendarPermission", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    calendarId: text("calendarId").notNull(),
    userId: text("userId").notNull(),
    accessLevel: text("accessLevel").notNull().default("READ_DETAILS"),
  }, (t) => [
    uniqueIndex("uq_CalendarPermission_calendarId_userId").on(t.calendarId, t.userId),
    foreignKey({ name: "fk_CalendarPermission_calendarId", columns: [t.calendarId] as const, foreignColumns: [calendar.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_CalendarPermission_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const contact = pgTable("Contact", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    firstName: text("firstName").notNull(),
    lastName: text("lastName").notNull(),
    displayName: text("displayName").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    company: text("company"),
    jobTitle: text("jobTitle"),
    department: text("department"),
    isShared: boolean("isShared").notNull().default(false),
    notes: text("notes"),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_Contact_organizationId_mailboxId_displayName").on(t.organizationId, t.mailboxId, t.displayName),
    foreignKey({ name: "fk_Contact_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Contact_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const contactGroup = pgTable("ContactGroup", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    name: text("name").notNull(),
  }, (t) => [
    uniqueIndex("uq_ContactGroup_mailboxId_name").on(t.mailboxId, t.name),
    foreignKey({ name: "fk_ContactGroup_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_ContactGroup_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const contactGroupMembership = pgTable("ContactGroupMembership", {
    contactId: text("contactId").notNull(),
    groupId: text("groupId").notNull(),
  }, (t) => [
    primaryKey({ columns: [t.contactId, t.groupId] as const }),
    foreignKey({ name: "fk_ContactGroupMembership_contactId", columns: [t.contactId] as const, foreignColumns: [contact.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_ContactGroupMembership_groupId", columns: [t.groupId] as const, foreignColumns: [contactGroup.id] as const }).onDelete("cascade"),
  ]);

export const taskList = pgTable("TaskList", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    name: text("name").notNull(),
    isShared: boolean("isShared").notNull().default(false),
  }, (t) => [
    foreignKey({ name: "fk_TaskList_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_TaskList_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const task = pgTable("Task", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    taskListId: text("taskListId").notNull(),
    creatorId: text("creatorId").notNull(),
    assigneeId: text("assigneeId"),
    title: text("title").notNull(),
    description: text("description"),
    priority: text("priority").notNull().default("MEDIUM"),
    status: text("status").notNull().default("NOT_STARTED"),
    dueDate: timestamp("dueDate", { mode: 'date' }),
    reminderAt: timestamp("reminderAt", { mode: 'date' }),
    completedAt: timestamp("completedAt", { mode: 'date' }),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_Task_organizationId_status_dueDate").on(t.organizationId, t.status, t.dueDate),
    foreignKey({ name: "fk_Task_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Task_taskListId", columns: [t.taskListId] as const, foreignColumns: [taskList.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Task_creatorId", columns: [t.creatorId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Task_assigneeId", columns: [t.assigneeId] as const, foreignColumns: [user.id] as const }).onDelete("set null"),
  ]);

export const note = pgTable("Note", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    userId: text("userId").notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    colorHex: text("colorHex").notNull().default("#fef9c3"),
    updatedAt: timestamp("updatedAt", { mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
  }, (t) => [
    index("ix_Note_organizationId_userId").on(t.organizationId, t.userId),
    foreignKey({ name: "fk_Note_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Note_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const transportRule = pgTable("TransportRule", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    priority: integer("priority").notNull().default(10),
    direction: text("direction").notNull().default("ALL"),
    isEnabled: boolean("isEnabled").notNull().default(true),
    conditionsJson: jsonb("conditionsJson").notNull(),
    actionsJson: jsonb("actionsJson").notNull(),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_TransportRule_organizationId_isEnabled_priority").on(t.organizationId, t.isEnabled, t.priority),
    foreignKey({ name: "fk_TransportRule_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const mailDelivery = pgTable("MailDelivery", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId"),
    messageId: text("messageId"),
    internetMessageId: text("internetMessageId").notNull(),
    direction: DeliveryDirectionEnum("direction").notNull(),
    senderAddress: text("senderAddress").notNull(),
    recipientAddress: text("recipientAddress").notNull(),
    remoteMtaHost: text("remoteMtaHost"),
    smtpStatusCode: integer("smtpStatusCode").notNull().default(250),
    status: text("status").notNull().default("DELIVERED"),
    diagnosticText: text("diagnosticText"),
    attemptCount: integer("attemptCount").notNull().default(1),
    processedAt: timestamp("processedAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_MailDelivery_organizationId_status_processedAt").on(t.organizationId, t.status, t.processedAt),
    foreignKey({ name: "fk_MailDelivery_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_MailDelivery_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("set null"),
    foreignKey({ name: "fk_MailDelivery_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("set null"),
  ]);

export const mailQueue = pgTable("MailQueue", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    jobId: text("jobId").notNull().unique(),
    queueName: text("queueName").notNull(),
    payloadJson: jsonb("payloadJson").notNull(),
    status: text("status").notNull().default("WAITING"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("nextAttemptAt", { mode: 'date' }),
    lastError: text("lastError"),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_MailQueue_organizationId_queueName_status").on(t.organizationId, t.queueName, t.status),
    foreignKey({ name: "fk_MailQueue_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const notification = pgTable("Notification", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    userId: text("userId").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    isRead: boolean("isRead").notNull().default(false),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_Notification_organizationId_userId_isRead").on(t.organizationId, t.userId, t.isRead),
    foreignKey({ name: "fk_Notification_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Notification_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const auditLog = pgTable("AuditLog", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    actorUserId: text("actorUserId"),
    action: text("action").notNull(),
    targetType: text("targetType").notNull(),
    targetId: text("targetId").notNull(),
    ipAddress: text("ipAddress"),
    metadataJson: jsonb("metadataJson"),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    index("ix_AuditLog_organizationId_createdAt").on(t.organizationId, t.createdAt),
    index("ix_AuditLog_organizationId_action").on(t.organizationId, t.action),
    foreignKey({ name: "fk_AuditLog_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_AuditLog_actorUserId", columns: [t.actorUserId] as const, foreignColumns: [user.id] as const }).onDelete("set null"),
  ]);

export const retentionPolicy = pgTable("RetentionPolicy", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    retentionDays: integer("retentionDays").notNull(),
    action: text("action").notNull().default("ARCHIVE"),
    isDefault: boolean("isDefault").notNull().default(false),
    createdAt: timestamp("createdAt", { mode: 'date' }).notNull().defaultNow(),
  }, (t) => [
    uniqueIndex("uq_RetentionPolicy_organizationId_name").on(t.organizationId, t.name),
    foreignKey({ name: "fk_RetentionPolicy_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const subscription = pgTable("Subscription", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    plan: TenantPlanEnum("plan").notNull(),
    seatsPurchased: integer("seatsPurchased").notNull(),
    seatsAssigned: integer("seatsAssigned").notNull().default(0),
    status: text("status").notNull().default("ACTIVE"),
    renewsAt: timestamp("renewsAt", { mode: 'date' }).notNull(),
  }, (t) => [
    index("ix_Subscription_organizationId").on(t.organizationId),
    foreignKey({ name: "fk_Subscription_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const systemSetting = pgTable("SystemSetting", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId"),
    key: text("key").notNull(),
    valueJson: jsonb("valueJson").notNull(),
    updatedAt: timestamp("updatedAt", { mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
  }, (t) => [
    uniqueIndex("uq_SystemSetting_organizationId_key").on(t.organizationId, t.key),
    foreignKey({ name: "fk_SystemSetting_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const schema = {
  organization,
  domain,
  domainVerification,
  user,
  userProfile,
  role,
  permission,
  rolePermission,
  userRole,
  session,
  mfaRecoveryCode,
  mailbox,
  mailboxAlias,
  mailboxPermission,
  folder,
  emailThread,
  emailMessage,
  emailRecipient,
  emailAttachment,
  emailFlag,
  emailCategory,
  emailMessageCategory,
  emailRule,
  distributionGroup,
  distributionGroupMember,
  calendar,
  calendarEvent,
  eventAttendee,
  calendarPermission,
  contact,
  contactGroup,
  contactGroupMembership,
  taskList,
  task,
  note,
  transportRule,
  mailDelivery,
  mailQueue,
  notification,
  auditLog,
  retentionPolicy,
  subscription,
  systemSetting
};
