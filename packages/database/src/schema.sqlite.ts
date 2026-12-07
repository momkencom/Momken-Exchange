import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, real, blob, customType, index, uniqueIndex, foreignKey, primaryKey } from 'drizzle-orm/sqlite-core';
const sqliteTimestamp = customType<{ data: Date; driverData: string }>({ dataType: () => 'text', toDriver: (value) => value.toISOString(), fromDriver: (value) => new Date(value) });

export const organization = sqliteTable("Organization", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    primaryDomain: text("primaryDomain").notNull().unique(),
    plan: text("plan", { enum: ["STANDARD", "ENTERPRISE", "SOVEREIGN"] }).notNull().default("ENTERPRISE"),
    status: text("status", { enum: ["ACTIVE", "SUSPENDED", "PENDING_DELETION"] }).notNull().default("ACTIVE"),
    defaultQuotaMb: integer("defaultQuotaMb").notNull().default(51200),
    maxUsers: integer("maxUsers").notNull().default(5000),
    enforceMfa: integer("enforceMfa", { mode: 'boolean' }).notNull().default(false),
    passwordMinLength: integer("passwordMinLength").notNull().default(12),
    retentionDays: integer("retentionDays").notNull().default(2555),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: sqliteTimestamp("updatedAt").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
    deletedAt: sqliteTimestamp("deletedAt"),
  }, (t) => [
    index("ix_Organization_status_deletedAt").on(t.status, t.deletedAt),
  ]);

export const domain = sqliteTable("Domain", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    domainName: text("domainName").notNull().unique(),
    isDefault: integer("isDefault", { mode: 'boolean' }).notNull().default(false),
    status: text("status", { enum: ["PENDING_VERIFICATION", "VERIFIED", "SUSPENDED"] }).notNull().default("PENDING_VERIFICATION"),
    mxTarget: text("mxTarget").notNull().default("mx1.vanguard-exchange.local"),
    spfRecord: text("spfRecord"),
    dkimSelector: text("dkimSelector").notNull().default("vg2026"),
    dkimPublicKey: text("dkimPublicKey"),
    dkimPrivateKeyEnc: text("dkimPrivateKeyEnc"),
    dmarcPolicy: text("dmarcPolicy").notNull().default("v=DMARC1; p=quarantine; rua=mailto:dmarc@vanguard-exchange.local"),
    verifiedAt: sqliteTimestamp("verifiedAt"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: sqliteTimestamp("updatedAt").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
  }, (t) => [
    uniqueIndex("uq_Domain_organizationId_domainName").on(t.organizationId, t.domainName),
    index("ix_Domain_organizationId_status").on(t.organizationId, t.status),
    foreignKey({ name: "fk_Domain_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const domainVerification = sqliteTable("DomainVerification", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    domainId: text("domainId").notNull(),
    recordType: text("recordType").notNull(),
    host: text("host").notNull(),
    expectedValue: text("expectedValue").notNull(),
    observedValue: text("observedValue"),
    isVerified: integer("isVerified", { mode: 'boolean' }).notNull().default(false),
    checkedAt: sqliteTimestamp("checkedAt"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_DomainVerification_organizationId_domainId").on(t.organizationId, t.domainId),
    foreignKey({ name: "fk_DomainVerification_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_DomainVerification_domainId", columns: [t.domainId] as const, foreignColumns: [domain.id] as const }).onDelete("cascade"),
  ]);

export const user = sqliteTable("User", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    email: text("email").notNull(),
    username: text("username").notNull(),
    passwordHash: text("passwordHash").notNull(),
    status: text("status", { enum: ["ACTIVE", "INVITED", "SUSPENDED", "LOCKED"] }).notNull().default("ACTIVE"),
    mfaEnabled: integer("mfaEnabled", { mode: 'boolean' }).notNull().default(false),
    mfaSecretEnc: text("mfaSecretEnc"),
    mfaLastTotpStep: integer("mfaLastTotpStep"),
    failedLoginAttempts: integer("failedLoginAttempts").notNull().default(0),
    lockedUntil: sqliteTimestamp("lockedUntil"),
    lastLoginAt: sqliteTimestamp("lastLoginAt"),
    lastLoginIp: text("lastLoginIp"),
    preferredLocale: text("preferredLocale").notNull().default("en"),
    preferredTheme: text("preferredTheme").notNull().default("light"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: sqliteTimestamp("updatedAt").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
    deletedAt: sqliteTimestamp("deletedAt"),
  }, (t) => [
    uniqueIndex("uq_User_organizationId_email").on(t.organizationId, t.email),
    uniqueIndex("uq_User_organizationId_username").on(t.organizationId, t.username),
    index("ix_User_organizationId_status_deletedAt").on(t.organizationId, t.status, t.deletedAt),
    foreignKey({ name: "fk_User_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const userProfile = sqliteTable("UserProfile", {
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
    updatedAt: sqliteTimestamp("updatedAt").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
  }, (t) => [
    foreignKey({ name: "fk_UserProfile_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const role = sqliteTable("Role", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isSystem: integer("isSystem", { mode: 'boolean' }).notNull().default(false),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    uniqueIndex("uq_Role_organizationId_name").on(t.organizationId, t.name),
    foreignKey({ name: "fk_Role_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const permission = sqliteTable("Permission", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    code: text("code").notNull().unique(),
    resource: text("resource").notNull(),
    action: text("action").notNull(),
    description: text("description"),
  }, (t) => [
  ]);

export const rolePermission = sqliteTable("RolePermission", {
    roleId: text("roleId").notNull(),
    permissionId: text("permissionId").notNull(),
  }, (t) => [
    primaryKey({ columns: [t.roleId, t.permissionId] as const }),
    foreignKey({ name: "fk_RolePermission_roleId", columns: [t.roleId] as const, foreignColumns: [role.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_RolePermission_permissionId", columns: [t.permissionId] as const, foreignColumns: [permission.id] as const }).onDelete("cascade"),
  ]);

export const userRole = sqliteTable("UserRole", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    userId: text("userId").notNull(),
    roleId: text("roleId").notNull(),
    assignedAt: sqliteTimestamp("assignedAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    uniqueIndex("uq_UserRole_userId_roleId").on(t.userId, t.roleId),
    foreignKey({ name: "fk_UserRole_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_UserRole_roleId", columns: [t.roleId] as const, foreignColumns: [role.id] as const }).onDelete("cascade"),
  ]);

export const session = sqliteTable("Session", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    userId: text("userId").notNull(),
    refreshTokenHash: text("refreshTokenHash").notNull().unique(),
    userAgent: text("userAgent"),
    ipAddress: text("ipAddress"),
    expiresAt: sqliteTimestamp("expiresAt").notNull(),
    revokedAt: sqliteTimestamp("revokedAt"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_Session_organizationId_userId_revokedAt").on(t.organizationId, t.userId, t.revokedAt),
    foreignKey({ name: "fk_Session_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Session_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const mfaRecoveryCode = sqliteTable("MfaRecoveryCode", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    userId: text("userId").notNull(),
    codeHash: text("codeHash").notNull().unique(),
    usedAt: sqliteTimestamp("usedAt"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_MfaRecoveryCode_userId_usedAt").on(t.userId, t.usedAt),
    foreignKey({ name: "fk_MfaRecoveryCode_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const mailbox = sqliteTable("Mailbox", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    ownerUserId: text("ownerUserId"),
    type: text("type", { enum: ["USER", "SHARED", "ROOM", "EQUIPMENT"] }).notNull().default("USER"),
    status: text("status", { enum: ["ACTIVE", "ARCHIVED", "LITIGATION_HOLD", "SUSPENDED"] }).notNull().default("ACTIVE"),
    primaryAddress: text("primaryAddress").notNull(),
    displayName: text("displayName").notNull(),
    quotaMb: integer("quotaMb").notNull().default(51200),
    usedBytes: integer("usedBytes").notNull().default(sql`0`),
    autoReplyEnabled: integer("autoReplyEnabled", { mode: 'boolean' }).notNull().default(false),
    autoReplySubject: text("autoReplySubject"),
    autoReplyBody: text("autoReplyBody"),
    signatureHtml: text("signatureHtml"),
    litigationHold: integer("litigationHold", { mode: 'boolean' }).notNull().default(false),
    roomCapacity: integer("roomCapacity"),
    roomLocation: text("roomLocation"),
    equipmentAssetTag: text("equipmentAssetTag"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: sqliteTimestamp("updatedAt").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
    deletedAt: sqliteTimestamp("deletedAt"),
  }, (t) => [
    uniqueIndex("uq_Mailbox_organizationId_primaryAddress").on(t.organizationId, t.primaryAddress),
    index("ix_Mailbox_organizationId_type_status_deletedAt").on(t.organizationId, t.type, t.status, t.deletedAt),
    foreignKey({ name: "fk_Mailbox_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Mailbox_ownerUserId", columns: [t.ownerUserId] as const, foreignColumns: [user.id] as const }).onDelete("set null"),
  ]);

export const mailboxAlias = sqliteTable("MailboxAlias", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    address: text("address").notNull(),
    isPrimary: integer("isPrimary", { mode: 'boolean' }).notNull().default(false),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    uniqueIndex("uq_MailboxAlias_organizationId_address").on(t.organizationId, t.address),
    index("ix_MailboxAlias_mailboxId").on(t.mailboxId),
    foreignKey({ name: "fk_MailboxAlias_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_MailboxAlias_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const mailboxPermission = sqliteTable("MailboxPermission", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    userId: text("userId").notNull(),
    accessLevel: text("accessLevel", { enum: ["FULL_ACCESS", "SEND_AS", "SEND_ON_BEHALF", "READ_ONLY"] }).notNull(),
    grantedAt: sqliteTimestamp("grantedAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    uniqueIndex("uq_MailboxPermission_mailboxId_userId_accessLevel").on(t.mailboxId, t.userId, t.accessLevel),
    index("ix_MailboxPermission_organizationId_userId").on(t.organizationId, t.userId),
    foreignKey({ name: "fk_MailboxPermission_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_MailboxPermission_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_MailboxPermission_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const folder = sqliteTable("Folder", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    parentId: text("parentId"),
    name: text("name").notNull(),
    systemType: text("systemType", { enum: ["INBOX", "SENT", "DRAFTS", "DELETED", "JUNK", "ARCHIVE", "OUTBOX", "CUSTOM"] }).notNull().default("CUSTOM"),
    sortOrder: integer("sortOrder").notNull().default(100),
    unreadCount: integer("unreadCount").notNull().default(0),
    totalCount: integer("totalCount").notNull().default(0),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: sqliteTimestamp("updatedAt").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
  }, (t) => [
    uniqueIndex("uq_Folder_mailboxId_parentId_name").on(t.mailboxId, t.parentId, t.name),
    index("ix_Folder_organizationId_mailboxId_systemType").on(t.organizationId, t.mailboxId, t.systemType),
    foreignKey({ name: "fk_Folder_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Folder_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Folder_parentId", columns: [t.parentId] as const, foreignColumns: [t.id] as const }).onDelete("set null"),
  ]);

export const emailThread = sqliteTable("EmailThread", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    subject: text("subject").notNull(),
    normalizedSubj: text("normalizedSubj").notNull(),
    lastMessageAt: sqliteTimestamp("lastMessageAt").notNull().default(sql`CURRENT_TIMESTAMP`),
    messageCount: integer("messageCount").notNull().default(1),
    unreadCount: integer("unreadCount").notNull().default(0),
    hasAttachments: integer("hasAttachments", { mode: 'boolean' }).notNull().default(false),
  }, (t) => [
    index("ix_EmailThread_organizationId_mailboxId_lastMessageAt").on(t.organizationId, t.mailboxId, t.lastMessageAt),
    foreignKey({ name: "fk_EmailThread_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailThread_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const emailMessage = sqliteTable("EmailMessage", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    folderId: text("folderId").notNull(),
    threadId: text("threadId"),
    internetMessageId: text("internetMessageId").notNull(),
    inReplyTo: text("inReplyTo"),
    referencesHeader: text("referencesHeader", { mode: 'json' }).notNull().default([]),
    direction: text("direction", { enum: ["INBOUND", "OUTBOUND", "INTERNAL"] }).notNull().default("INBOUND"),
    fromAddress: text("fromAddress").notNull(),
    fromName: text("fromName"),
    replyToAddress: text("replyToAddress"),
    subject: text("subject").notNull(),
    snippet: text("snippet"),
    bodyText: text("bodyText"),
    bodyHtml: text("bodyHtml"),
    rawS3Key: text("rawS3Key"),
    sizeBytes: integer("sizeBytes").notNull().default(0),
    importance: text("importance", { enum: ["LOW", "NORMAL", "HIGH"] }).notNull().default("NORMAL"),
    isRead: integer("isRead", { mode: 'boolean' }).notNull().default(false),
    isDraft: integer("isDraft", { mode: 'boolean' }).notNull().default(false),
    isFlagged: integer("isFlagged", { mode: 'boolean' }).notNull().default(false),
    hasAttachments: integer("hasAttachments", { mode: 'boolean' }).notNull().default(false),
    spfResult: text("spfResult"),
    dkimResult: text("dkimResult"),
    dmarcResult: text("dmarcResult"),
    spamScore: real("spamScore").notNull().default(0),
    scheduledSendAt: sqliteTimestamp("scheduledSendAt"),
    sentAt: sqliteTimestamp("sentAt"),
    receivedAt: sqliteTimestamp("receivedAt").notNull().default(sql`CURRENT_TIMESTAMP`),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
    deletedAt: sqliteTimestamp("deletedAt"),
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

export const emailRecipient = sqliteTable("EmailRecipient", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    messageId: text("messageId").notNull(),
    type: text("type", { enum: ["TO", "CC", "BCC"] }).notNull(),
    address: text("address").notNull(),
    displayName: text("displayName"),
  }, (t) => [
    index("ix_EmailRecipient_messageId_type").on(t.messageId, t.type),
    index("ix_EmailRecipient_address").on(t.address),
    foreignKey({ name: "fk_EmailRecipient_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("cascade"),
  ]);

export const emailAttachment = sqliteTable("EmailAttachment", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    messageId: text("messageId").notNull(),
    filename: text("filename").notNull(),
    contentType: text("contentType").notNull(),
    sizeBytes: integer("sizeBytes").notNull(),
    contentId: text("contentId"),
    isInline: integer("isInline", { mode: 'boolean' }).notNull().default(false),
    s3Bucket: text("s3Bucket").notNull(),
    s3ObjectKey: text("s3ObjectKey").notNull(),
    sha256: text("sha256").notNull(),
    scanStatus: text("scanStatus").notNull().default("CLEAN"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_EmailAttachment_organizationId_messageId").on(t.organizationId, t.messageId),
    foreignKey({ name: "fk_EmailAttachment_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailAttachment_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("cascade"),
  ]);

export const emailFlag = sqliteTable("EmailFlag", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    messageId: text("messageId").notNull(),
    userId: text("userId").notNull(),
    status: text("status").notNull().default("FLAGGED"),
    dueDate: sqliteTimestamp("dueDate"),
    reminderAt: sqliteTimestamp("reminderAt"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    uniqueIndex("uq_EmailFlag_messageId_userId").on(t.messageId, t.userId),
    foreignKey({ name: "fk_EmailFlag_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailFlag_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailFlag_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const emailCategory = sqliteTable("EmailCategory", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    colorHex: text("colorHex").notNull(),
  }, (t) => [
    uniqueIndex("uq_EmailCategory_organizationId_name").on(t.organizationId, t.name),
    foreignKey({ name: "fk_EmailCategory_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const emailMessageCategory = sqliteTable("EmailMessageCategory", {
    messageId: text("messageId").notNull(),
    categoryId: text("categoryId").notNull(),
  }, (t) => [
    primaryKey({ columns: [t.messageId, t.categoryId] as const }),
    foreignKey({ name: "fk_EmailMessageCategory_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailMessageCategory_categoryId", columns: [t.categoryId] as const, foreignColumns: [emailCategory.id] as const }).onDelete("cascade"),
  ]);

export const emailRule = sqliteTable("EmailRule", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    name: text("name").notNull(),
    priority: integer("priority").notNull().default(10),
    isEnabled: integer("isEnabled", { mode: 'boolean' }).notNull().default(true),
    stopProcessing: integer("stopProcessing", { mode: 'boolean' }).notNull().default(false),
    conditionsJson: text("conditionsJson", { mode: 'json' }).notNull(),
    actionsJson: text("actionsJson", { mode: 'json' }).notNull(),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_EmailRule_organizationId_mailboxId_isEnabled_priority").on(t.organizationId, t.mailboxId, t.isEnabled, t.priority),
    foreignKey({ name: "fk_EmailRule_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_EmailRule_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const distributionGroup = sqliteTable("DistributionGroup", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    description: text("description"),
    isDynamic: integer("isDynamic", { mode: 'boolean' }).notNull().default(false),
    dynamicFilter: text("dynamicFilter", { mode: 'json' }),
    requireAuth: integer("requireAuth", { mode: 'boolean' }).notNull().default(true),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    uniqueIndex("uq_DistributionGroup_organizationId_email").on(t.organizationId, t.email),
    index("ix_DistributionGroup_organizationId").on(t.organizationId),
    foreignKey({ name: "fk_DistributionGroup_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const distributionGroupMember = sqliteTable("DistributionGroupMember", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    groupId: text("groupId").notNull(),
    address: text("address").notNull(),
    role: text("role").notNull().default("MEMBER"),
  }, (t) => [
    uniqueIndex("uq_DistributionGroupMember_groupId_address").on(t.groupId, t.address),
    foreignKey({ name: "fk_DistributionGroupMember_groupId", columns: [t.groupId] as const, foreignColumns: [distributionGroup.id] as const }).onDelete("cascade"),
  ]);

export const calendar = sqliteTable("Calendar", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    name: text("name").notNull(),
    colorHex: text("colorHex").notNull().default("#0284c7"),
    timezone: text("timezone").notNull().default("UTC"),
    isPrimary: integer("isPrimary", { mode: 'boolean' }).notNull().default(false),
  }, (t) => [
    index("ix_Calendar_organizationId_mailboxId").on(t.organizationId, t.mailboxId),
    foreignKey({ name: "fk_Calendar_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Calendar_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const calendarEvent = sqliteTable("CalendarEvent", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    calendarId: text("calendarId").notNull(),
    uidIcs: text("uidIcs").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    location: text("location"),
    roomAddress: text("roomAddress"),
    startAt: sqliteTimestamp("startAt").notNull(),
    endAt: sqliteTimestamp("endAt").notNull(),
    timezone: text("timezone").notNull().default("UTC"),
    isAllDay: integer("isAllDay", { mode: 'boolean' }).notNull().default(false),
    recurrenceRule: text("recurrenceRule"),
    showAs: text("showAs").notNull().default("BUSY"),
    reminderMins: integer("reminderMins").notNull().default(15),
    organizerEmail: text("organizerEmail").notNull(),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_CalendarEvent_organizationId_calendarId_startAt_endAt").on(t.organizationId, t.calendarId, t.startAt, t.endAt),
    foreignKey({ name: "fk_CalendarEvent_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_CalendarEvent_calendarId", columns: [t.calendarId] as const, foreignColumns: [calendar.id] as const }).onDelete("cascade"),
  ]);

export const eventAttendee = sqliteTable("EventAttendee", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    eventId: text("eventId").notNull(),
    email: text("email").notNull(),
    displayName: text("displayName"),
    isResource: integer("isResource", { mode: 'boolean' }).notNull().default(false),
    responseStatus: text("responseStatus").notNull().default("NEEDS_ACTION"),
  }, (t) => [
    uniqueIndex("uq_EventAttendee_eventId_email").on(t.eventId, t.email),
    foreignKey({ name: "fk_EventAttendee_eventId", columns: [t.eventId] as const, foreignColumns: [calendarEvent.id] as const }).onDelete("cascade"),
  ]);

export const calendarPermission = sqliteTable("CalendarPermission", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    calendarId: text("calendarId").notNull(),
    userId: text("userId").notNull(),
    accessLevel: text("accessLevel").notNull().default("READ_DETAILS"),
  }, (t) => [
    uniqueIndex("uq_CalendarPermission_calendarId_userId").on(t.calendarId, t.userId),
    foreignKey({ name: "fk_CalendarPermission_calendarId", columns: [t.calendarId] as const, foreignColumns: [calendar.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_CalendarPermission_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const contact = sqliteTable("Contact", {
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
    isShared: integer("isShared", { mode: 'boolean' }).notNull().default(false),
    notes: text("notes"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_Contact_organizationId_mailboxId_displayName").on(t.organizationId, t.mailboxId, t.displayName),
    foreignKey({ name: "fk_Contact_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Contact_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const contactGroup = sqliteTable("ContactGroup", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    name: text("name").notNull(),
  }, (t) => [
    uniqueIndex("uq_ContactGroup_mailboxId_name").on(t.mailboxId, t.name),
    foreignKey({ name: "fk_ContactGroup_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_ContactGroup_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const contactGroupMembership = sqliteTable("ContactGroupMembership", {
    contactId: text("contactId").notNull(),
    groupId: text("groupId").notNull(),
  }, (t) => [
    primaryKey({ columns: [t.contactId, t.groupId] as const }),
    foreignKey({ name: "fk_ContactGroupMembership_contactId", columns: [t.contactId] as const, foreignColumns: [contact.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_ContactGroupMembership_groupId", columns: [t.groupId] as const, foreignColumns: [contactGroup.id] as const }).onDelete("cascade"),
  ]);

export const taskList = sqliteTable("TaskList", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId").notNull(),
    name: text("name").notNull(),
    isShared: integer("isShared", { mode: 'boolean' }).notNull().default(false),
  }, (t) => [
    foreignKey({ name: "fk_TaskList_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_TaskList_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("cascade"),
  ]);

export const task = sqliteTable("Task", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    taskListId: text("taskListId").notNull(),
    creatorId: text("creatorId").notNull(),
    assigneeId: text("assigneeId"),
    title: text("title").notNull(),
    description: text("description"),
    priority: text("priority").notNull().default("MEDIUM"),
    status: text("status").notNull().default("NOT_STARTED"),
    dueDate: sqliteTimestamp("dueDate"),
    reminderAt: sqliteTimestamp("reminderAt"),
    completedAt: sqliteTimestamp("completedAt"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_Task_organizationId_status_dueDate").on(t.organizationId, t.status, t.dueDate),
    foreignKey({ name: "fk_Task_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Task_taskListId", columns: [t.taskListId] as const, foreignColumns: [taskList.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Task_creatorId", columns: [t.creatorId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Task_assigneeId", columns: [t.assigneeId] as const, foreignColumns: [user.id] as const }).onDelete("set null"),
  ]);

export const note = sqliteTable("Note", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    userId: text("userId").notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    colorHex: text("colorHex").notNull().default("#fef9c3"),
    updatedAt: sqliteTimestamp("updatedAt").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
  }, (t) => [
    index("ix_Note_organizationId_userId").on(t.organizationId, t.userId),
    foreignKey({ name: "fk_Note_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Note_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const transportRule = sqliteTable("TransportRule", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    priority: integer("priority").notNull().default(10),
    direction: text("direction").notNull().default("ALL"),
    isEnabled: integer("isEnabled", { mode: 'boolean' }).notNull().default(true),
    conditionsJson: text("conditionsJson", { mode: 'json' }).notNull(),
    actionsJson: text("actionsJson", { mode: 'json' }).notNull(),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_TransportRule_organizationId_isEnabled_priority").on(t.organizationId, t.isEnabled, t.priority),
    foreignKey({ name: "fk_TransportRule_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const mailDelivery = sqliteTable("MailDelivery", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    mailboxId: text("mailboxId"),
    messageId: text("messageId"),
    internetMessageId: text("internetMessageId").notNull(),
    direction: text("direction", { enum: ["INBOUND", "OUTBOUND", "INTERNAL"] }).notNull(),
    senderAddress: text("senderAddress").notNull(),
    recipientAddress: text("recipientAddress").notNull(),
    remoteMtaHost: text("remoteMtaHost"),
    smtpStatusCode: integer("smtpStatusCode").notNull().default(250),
    status: text("status").notNull().default("DELIVERED"),
    diagnosticText: text("diagnosticText"),
    attemptCount: integer("attemptCount").notNull().default(1),
    processedAt: sqliteTimestamp("processedAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_MailDelivery_organizationId_status_processedAt").on(t.organizationId, t.status, t.processedAt),
    foreignKey({ name: "fk_MailDelivery_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_MailDelivery_mailboxId", columns: [t.mailboxId] as const, foreignColumns: [mailbox.id] as const }).onDelete("set null"),
    foreignKey({ name: "fk_MailDelivery_messageId", columns: [t.messageId] as const, foreignColumns: [emailMessage.id] as const }).onDelete("set null"),
  ]);

export const mailQueue = sqliteTable("MailQueue", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    jobId: text("jobId").notNull().unique(),
    queueName: text("queueName").notNull(),
    payloadJson: text("payloadJson", { mode: 'json' }).notNull(),
    status: text("status").notNull().default("WAITING"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: sqliteTimestamp("nextAttemptAt"),
    lastError: text("lastError"),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_MailQueue_organizationId_queueName_status").on(t.organizationId, t.queueName, t.status),
    foreignKey({ name: "fk_MailQueue_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const notification = sqliteTable("Notification", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    userId: text("userId").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    isRead: integer("isRead", { mode: 'boolean' }).notNull().default(false),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_Notification_organizationId_userId_isRead").on(t.organizationId, t.userId, t.isRead),
    foreignKey({ name: "fk_Notification_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_Notification_userId", columns: [t.userId] as const, foreignColumns: [user.id] as const }).onDelete("cascade"),
  ]);

export const auditLog = sqliteTable("AuditLog", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    actorUserId: text("actorUserId"),
    action: text("action").notNull(),
    targetType: text("targetType").notNull(),
    targetId: text("targetId").notNull(),
    ipAddress: text("ipAddress"),
    metadataJson: text("metadataJson", { mode: 'json' }),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    index("ix_AuditLog_organizationId_createdAt").on(t.organizationId, t.createdAt),
    index("ix_AuditLog_organizationId_action").on(t.organizationId, t.action),
    foreignKey({ name: "fk_AuditLog_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
    foreignKey({ name: "fk_AuditLog_actorUserId", columns: [t.actorUserId] as const, foreignColumns: [user.id] as const }).onDelete("set null"),
  ]);

export const retentionPolicy = sqliteTable("RetentionPolicy", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    name: text("name").notNull(),
    retentionDays: integer("retentionDays").notNull(),
    action: text("action").notNull().default("ARCHIVE"),
    isDefault: integer("isDefault", { mode: 'boolean' }).notNull().default(false),
    createdAt: sqliteTimestamp("createdAt").notNull().default(sql`CURRENT_TIMESTAMP`),
  }, (t) => [
    uniqueIndex("uq_RetentionPolicy_organizationId_name").on(t.organizationId, t.name),
    foreignKey({ name: "fk_RetentionPolicy_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const subscription = sqliteTable("Subscription", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId").notNull(),
    plan: text("plan", { enum: ["STANDARD", "ENTERPRISE", "SOVEREIGN"] }).notNull(),
    seatsPurchased: integer("seatsPurchased").notNull(),
    seatsAssigned: integer("seatsAssigned").notNull().default(0),
    status: text("status").notNull().default("ACTIVE"),
    renewsAt: sqliteTimestamp("renewsAt").notNull(),
  }, (t) => [
    index("ix_Subscription_organizationId").on(t.organizationId),
    foreignKey({ name: "fk_Subscription_organizationId", columns: [t.organizationId] as const, foreignColumns: [organization.id] as const }).onDelete("cascade"),
  ]);

export const systemSetting = sqliteTable("SystemSetting", {
    id: text("id").primaryKey().$defaultFn(() => randomUUID()),
    organizationId: text("organizationId"),
    key: text("key").notNull(),
    valueJson: text("valueJson", { mode: 'json' }).notNull(),
    updatedAt: sqliteTimestamp("updatedAt").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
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
