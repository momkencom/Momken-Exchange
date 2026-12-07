CREATE TYPE "public"."DeliveryDirection" AS ENUM('INBOUND', 'OUTBOUND', 'INTERNAL');--> statement-breakpoint
CREATE TYPE "public"."DomainStatus" AS ENUM('PENDING_VERIFICATION', 'VERIFIED', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."EmailImportance" AS ENUM('LOW', 'NORMAL', 'HIGH');--> statement-breakpoint
CREATE TYPE "public"."MailboxAccessLevel" AS ENUM('FULL_ACCESS', 'SEND_AS', 'SEND_ON_BEHALF', 'READ_ONLY');--> statement-breakpoint
CREATE TYPE "public"."MailboxStatus" AS ENUM('ACTIVE', 'ARCHIVED', 'LITIGATION_HOLD', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."MailboxType" AS ENUM('USER', 'SHARED', 'ROOM', 'EQUIPMENT');--> statement-breakpoint
CREATE TYPE "public"."RecipientType" AS ENUM('TO', 'CC', 'BCC');--> statement-breakpoint
CREATE TYPE "public"."SystemFolderType" AS ENUM('INBOX', 'SENT', 'DRAFTS', 'DELETED', 'JUNK', 'ARCHIVE', 'OUTBOX', 'CUSTOM');--> statement-breakpoint
CREATE TYPE "public"."TenantPlan" AS ENUM('STANDARD', 'ENTERPRISE', 'SOVEREIGN');--> statement-breakpoint
CREATE TYPE "public"."TenantStatus" AS ENUM('ACTIVE', 'SUSPENDED', 'PENDING_DELETION');--> statement-breakpoint
CREATE TYPE "public"."UserStatus" AS ENUM('ACTIVE', 'INVITED', 'SUSPENDED', 'LOCKED');--> statement-breakpoint
CREATE TABLE "AuditLog" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"actorUserId" text,
	"action" text NOT NULL,
	"targetType" text NOT NULL,
	"targetId" text NOT NULL,
	"ipAddress" text,
	"metadataJson" jsonb,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Calendar" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"name" text NOT NULL,
	"colorHex" text DEFAULT '#0284c7' NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"isPrimary" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CalendarEvent" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"calendarId" text NOT NULL,
	"uidIcs" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"location" text,
	"roomAddress" text,
	"startAt" timestamp NOT NULL,
	"endAt" timestamp NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"isAllDay" boolean DEFAULT false NOT NULL,
	"recurrenceRule" text,
	"showAs" text DEFAULT 'BUSY' NOT NULL,
	"reminderMins" integer DEFAULT 15 NOT NULL,
	"organizerEmail" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CalendarPermission" (
	"id" text PRIMARY KEY NOT NULL,
	"calendarId" text NOT NULL,
	"userId" text NOT NULL,
	"accessLevel" text DEFAULT 'READ_DETAILS' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Contact" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"firstName" text NOT NULL,
	"lastName" text NOT NULL,
	"displayName" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"company" text,
	"jobTitle" text,
	"department" text,
	"isShared" boolean DEFAULT false NOT NULL,
	"notes" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ContactGroup" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ContactGroupMembership" (
	"contactId" text NOT NULL,
	"groupId" text NOT NULL,
	CONSTRAINT "ContactGroupMembership_contactId_groupId_pk" PRIMARY KEY("contactId","groupId")
);
--> statement-breakpoint
CREATE TABLE "DistributionGroup" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"description" text,
	"isDynamic" boolean DEFAULT false NOT NULL,
	"dynamicFilter" jsonb,
	"requireAuth" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "DistributionGroupMember" (
	"id" text PRIMARY KEY NOT NULL,
	"groupId" text NOT NULL,
	"address" text NOT NULL,
	"role" text DEFAULT 'MEMBER' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Domain" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"domainName" text NOT NULL,
	"isDefault" boolean DEFAULT false NOT NULL,
	"status" "DomainStatus" DEFAULT 'PENDING_VERIFICATION' NOT NULL,
	"mxTarget" text DEFAULT 'mx1.vanguard-exchange.local' NOT NULL,
	"spfRecord" text,
	"dkimSelector" text DEFAULT 'vg2026' NOT NULL,
	"dkimPublicKey" text,
	"dkimPrivateKeyEnc" text,
	"dmarcPolicy" text DEFAULT 'v=DMARC1; p=quarantine; rua=mailto:dmarc@vanguard-exchange.local' NOT NULL,
	"verifiedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "Domain_domainName_unique" UNIQUE("domainName")
);
--> statement-breakpoint
CREATE TABLE "DomainVerification" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"domainId" text NOT NULL,
	"recordType" text NOT NULL,
	"host" text NOT NULL,
	"expectedValue" text NOT NULL,
	"observedValue" text,
	"isVerified" boolean DEFAULT false NOT NULL,
	"checkedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "EmailAttachment" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"messageId" text NOT NULL,
	"filename" text NOT NULL,
	"contentType" text NOT NULL,
	"sizeBytes" integer NOT NULL,
	"contentId" text,
	"isInline" boolean DEFAULT false NOT NULL,
	"s3Bucket" text NOT NULL,
	"s3ObjectKey" text NOT NULL,
	"sha256" text NOT NULL,
	"scanStatus" text DEFAULT 'CLEAN' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "EmailCategory" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"name" text NOT NULL,
	"colorHex" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "EmailFlag" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"messageId" text NOT NULL,
	"userId" text NOT NULL,
	"status" text DEFAULT 'FLAGGED' NOT NULL,
	"dueDate" timestamp,
	"reminderAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "EmailMessage" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"folderId" text NOT NULL,
	"threadId" text,
	"internetMessageId" text NOT NULL,
	"inReplyTo" text,
	"referencesHeader" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"direction" "DeliveryDirection" DEFAULT 'INBOUND' NOT NULL,
	"fromAddress" text NOT NULL,
	"fromName" text,
	"replyToAddress" text,
	"subject" text NOT NULL,
	"snippet" text,
	"bodyText" text,
	"bodyHtml" text,
	"rawS3Key" text,
	"sizeBytes" integer DEFAULT 0 NOT NULL,
	"importance" "EmailImportance" DEFAULT 'NORMAL' NOT NULL,
	"isRead" boolean DEFAULT false NOT NULL,
	"isDraft" boolean DEFAULT false NOT NULL,
	"isFlagged" boolean DEFAULT false NOT NULL,
	"hasAttachments" boolean DEFAULT false NOT NULL,
	"spfResult" text,
	"dkimResult" text,
	"dmarcResult" text,
	"spamScore" real DEFAULT 0 NOT NULL,
	"scheduledSendAt" timestamp,
	"sentAt" timestamp,
	"receivedAt" timestamp DEFAULT now() NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp
);
--> statement-breakpoint
CREATE TABLE "EmailMessageCategory" (
	"messageId" text NOT NULL,
	"categoryId" text NOT NULL,
	CONSTRAINT "EmailMessageCategory_messageId_categoryId_pk" PRIMARY KEY("messageId","categoryId")
);
--> statement-breakpoint
CREATE TABLE "EmailRecipient" (
	"id" text PRIMARY KEY NOT NULL,
	"messageId" text NOT NULL,
	"type" "RecipientType" NOT NULL,
	"address" text NOT NULL,
	"displayName" text
);
--> statement-breakpoint
CREATE TABLE "EmailRule" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"name" text NOT NULL,
	"priority" integer DEFAULT 10 NOT NULL,
	"isEnabled" boolean DEFAULT true NOT NULL,
	"stopProcessing" boolean DEFAULT false NOT NULL,
	"conditionsJson" jsonb NOT NULL,
	"actionsJson" jsonb NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "EmailThread" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"subject" text NOT NULL,
	"normalizedSubj" text NOT NULL,
	"lastMessageAt" timestamp DEFAULT now() NOT NULL,
	"messageCount" integer DEFAULT 1 NOT NULL,
	"unreadCount" integer DEFAULT 0 NOT NULL,
	"hasAttachments" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "EventAttendee" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"email" text NOT NULL,
	"displayName" text,
	"isResource" boolean DEFAULT false NOT NULL,
	"responseStatus" text DEFAULT 'NEEDS_ACTION' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Folder" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"parentId" text,
	"name" text NOT NULL,
	"systemType" "SystemFolderType" DEFAULT 'CUSTOM' NOT NULL,
	"sortOrder" integer DEFAULT 100 NOT NULL,
	"unreadCount" integer DEFAULT 0 NOT NULL,
	"totalCount" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "MailDelivery" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text,
	"messageId" text,
	"internetMessageId" text NOT NULL,
	"direction" "DeliveryDirection" NOT NULL,
	"senderAddress" text NOT NULL,
	"recipientAddress" text NOT NULL,
	"remoteMtaHost" text,
	"smtpStatusCode" integer DEFAULT 250 NOT NULL,
	"status" text DEFAULT 'DELIVERED' NOT NULL,
	"diagnosticText" text,
	"attemptCount" integer DEFAULT 1 NOT NULL,
	"processedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "MailQueue" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"jobId" text NOT NULL,
	"queueName" text NOT NULL,
	"payloadJson" jsonb NOT NULL,
	"status" text DEFAULT 'WAITING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"nextAttemptAt" timestamp,
	"lastError" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "MailQueue_jobId_unique" UNIQUE("jobId")
);
--> statement-breakpoint
CREATE TABLE "Mailbox" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"ownerUserId" text,
	"type" "MailboxType" DEFAULT 'USER' NOT NULL,
	"status" "MailboxStatus" DEFAULT 'ACTIVE' NOT NULL,
	"primaryAddress" text NOT NULL,
	"displayName" text NOT NULL,
	"quotaMb" integer DEFAULT 51200 NOT NULL,
	"usedBytes" bigint DEFAULT 0 NOT NULL,
	"autoReplyEnabled" boolean DEFAULT false NOT NULL,
	"autoReplySubject" text,
	"autoReplyBody" text,
	"signatureHtml" text,
	"litigationHold" boolean DEFAULT false NOT NULL,
	"roomCapacity" integer,
	"roomLocation" text,
	"equipmentAssetTag" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp
);
--> statement-breakpoint
CREATE TABLE "MailboxAlias" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"address" text NOT NULL,
	"isPrimary" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "MailboxPermission" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"userId" text NOT NULL,
	"accessLevel" "MailboxAccessLevel" NOT NULL,
	"grantedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "MfaRecoveryCode" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"codeHash" text NOT NULL,
	"usedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "MfaRecoveryCode_codeHash_unique" UNIQUE("codeHash")
);
--> statement-breakpoint
CREATE TABLE "Note" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"userId" text NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"colorHex" text DEFAULT '#fef9c3' NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Notification" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"userId" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"isRead" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Organization" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"primaryDomain" text NOT NULL,
	"plan" "TenantPlan" DEFAULT 'ENTERPRISE' NOT NULL,
	"status" "TenantStatus" DEFAULT 'ACTIVE' NOT NULL,
	"defaultQuotaMb" integer DEFAULT 51200 NOT NULL,
	"maxUsers" integer DEFAULT 5000 NOT NULL,
	"enforceMfa" boolean DEFAULT false NOT NULL,
	"passwordMinLength" integer DEFAULT 12 NOT NULL,
	"retentionDays" integer DEFAULT 2555 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	CONSTRAINT "Organization_slug_unique" UNIQUE("slug"),
	CONSTRAINT "Organization_primaryDomain_unique" UNIQUE("primaryDomain")
);
--> statement-breakpoint
CREATE TABLE "Permission" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"resource" text NOT NULL,
	"action" text NOT NULL,
	"description" text,
	CONSTRAINT "Permission_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "RetentionPolicy" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"name" text NOT NULL,
	"retentionDays" integer NOT NULL,
	"action" text DEFAULT 'ARCHIVE' NOT NULL,
	"isDefault" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Role" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"isSystem" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "RolePermission" (
	"roleId" text NOT NULL,
	"permissionId" text NOT NULL,
	CONSTRAINT "RolePermission_roleId_permissionId_pk" PRIMARY KEY("roleId","permissionId")
);
--> statement-breakpoint
CREATE TABLE "Session" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"userId" text NOT NULL,
	"refreshTokenHash" text NOT NULL,
	"userAgent" text,
	"ipAddress" text,
	"expiresAt" timestamp NOT NULL,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "Session_refreshTokenHash_unique" UNIQUE("refreshTokenHash")
);
--> statement-breakpoint
CREATE TABLE "Subscription" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"plan" "TenantPlan" NOT NULL,
	"seatsPurchased" integer NOT NULL,
	"seatsAssigned" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"renewsAt" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "SystemSetting" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text,
	"key" text NOT NULL,
	"valueJson" jsonb NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Task" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"taskListId" text NOT NULL,
	"creatorId" text NOT NULL,
	"assigneeId" text,
	"title" text NOT NULL,
	"description" text,
	"priority" text DEFAULT 'MEDIUM' NOT NULL,
	"status" text DEFAULT 'NOT_STARTED' NOT NULL,
	"dueDate" timestamp,
	"reminderAt" timestamp,
	"completedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "TaskList" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"mailboxId" text NOT NULL,
	"name" text NOT NULL,
	"isShared" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "TransportRule" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"name" text NOT NULL,
	"priority" integer DEFAULT 10 NOT NULL,
	"direction" text DEFAULT 'ALL' NOT NULL,
	"isEnabled" boolean DEFAULT true NOT NULL,
	"conditionsJson" jsonb NOT NULL,
	"actionsJson" jsonb NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "User" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" text NOT NULL,
	"email" text NOT NULL,
	"username" text NOT NULL,
	"passwordHash" text NOT NULL,
	"status" "UserStatus" DEFAULT 'ACTIVE' NOT NULL,
	"mfaEnabled" boolean DEFAULT false NOT NULL,
	"mfaSecretEnc" text,
	"mfaLastTotpStep" integer,
	"failedLoginAttempts" integer DEFAULT 0 NOT NULL,
	"lockedUntil" timestamp,
	"lastLoginAt" timestamp,
	"lastLoginIp" text,
	"preferredLocale" text DEFAULT 'en' NOT NULL,
	"preferredTheme" text DEFAULT 'light' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp
);
--> statement-breakpoint
CREATE TABLE "UserProfile" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"firstName" text NOT NULL,
	"lastName" text NOT NULL,
	"displayName" text NOT NULL,
	"title" text,
	"department" text,
	"team" text,
	"officeLocation" text,
	"phone" text,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"avatarUrl" text,
	"managerId" text,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "UserProfile_userId_unique" UNIQUE("userId")
);
--> statement-breakpoint
CREATE TABLE "UserRole" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"roleId" text NOT NULL,
	"assignedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "AuditLog" ADD CONSTRAINT "fk_AuditLog_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "AuditLog" ADD CONSTRAINT "fk_AuditLog_actorUserId" FOREIGN KEY ("actorUserId") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Calendar" ADD CONSTRAINT "fk_Calendar_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Calendar" ADD CONSTRAINT "fk_Calendar_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "fk_CalendarEvent_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "fk_CalendarEvent_calendarId" FOREIGN KEY ("calendarId") REFERENCES "public"."Calendar"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "CalendarPermission" ADD CONSTRAINT "fk_CalendarPermission_calendarId" FOREIGN KEY ("calendarId") REFERENCES "public"."Calendar"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "CalendarPermission" ADD CONSTRAINT "fk_CalendarPermission_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Contact" ADD CONSTRAINT "fk_Contact_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Contact" ADD CONSTRAINT "fk_Contact_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ContactGroup" ADD CONSTRAINT "fk_ContactGroup_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ContactGroup" ADD CONSTRAINT "fk_ContactGroup_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ContactGroupMembership" ADD CONSTRAINT "fk_ContactGroupMembership_contactId" FOREIGN KEY ("contactId") REFERENCES "public"."Contact"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ContactGroupMembership" ADD CONSTRAINT "fk_ContactGroupMembership_groupId" FOREIGN KEY ("groupId") REFERENCES "public"."ContactGroup"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "DistributionGroup" ADD CONSTRAINT "fk_DistributionGroup_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "DistributionGroupMember" ADD CONSTRAINT "fk_DistributionGroupMember_groupId" FOREIGN KEY ("groupId") REFERENCES "public"."DistributionGroup"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Domain" ADD CONSTRAINT "fk_Domain_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "DomainVerification" ADD CONSTRAINT "fk_DomainVerification_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "DomainVerification" ADD CONSTRAINT "fk_DomainVerification_domainId" FOREIGN KEY ("domainId") REFERENCES "public"."Domain"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailAttachment" ADD CONSTRAINT "fk_EmailAttachment_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailAttachment" ADD CONSTRAINT "fk_EmailAttachment_messageId" FOREIGN KEY ("messageId") REFERENCES "public"."EmailMessage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailCategory" ADD CONSTRAINT "fk_EmailCategory_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailFlag" ADD CONSTRAINT "fk_EmailFlag_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailFlag" ADD CONSTRAINT "fk_EmailFlag_messageId" FOREIGN KEY ("messageId") REFERENCES "public"."EmailMessage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailFlag" ADD CONSTRAINT "fk_EmailFlag_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailMessage" ADD CONSTRAINT "fk_EmailMessage_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailMessage" ADD CONSTRAINT "fk_EmailMessage_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailMessage" ADD CONSTRAINT "fk_EmailMessage_folderId" FOREIGN KEY ("folderId") REFERENCES "public"."Folder"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailMessage" ADD CONSTRAINT "fk_EmailMessage_threadId" FOREIGN KEY ("threadId") REFERENCES "public"."EmailThread"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailMessageCategory" ADD CONSTRAINT "fk_EmailMessageCategory_messageId" FOREIGN KEY ("messageId") REFERENCES "public"."EmailMessage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailMessageCategory" ADD CONSTRAINT "fk_EmailMessageCategory_categoryId" FOREIGN KEY ("categoryId") REFERENCES "public"."EmailCategory"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailRecipient" ADD CONSTRAINT "fk_EmailRecipient_messageId" FOREIGN KEY ("messageId") REFERENCES "public"."EmailMessage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailRule" ADD CONSTRAINT "fk_EmailRule_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailRule" ADD CONSTRAINT "fk_EmailRule_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailThread" ADD CONSTRAINT "fk_EmailThread_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EmailThread" ADD CONSTRAINT "fk_EmailThread_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EventAttendee" ADD CONSTRAINT "fk_EventAttendee_eventId" FOREIGN KEY ("eventId") REFERENCES "public"."CalendarEvent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Folder" ADD CONSTRAINT "fk_Folder_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Folder" ADD CONSTRAINT "fk_Folder_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Folder" ADD CONSTRAINT "fk_Folder_parentId" FOREIGN KEY ("parentId") REFERENCES "public"."Folder"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailDelivery" ADD CONSTRAINT "fk_MailDelivery_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailDelivery" ADD CONSTRAINT "fk_MailDelivery_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailDelivery" ADD CONSTRAINT "fk_MailDelivery_messageId" FOREIGN KEY ("messageId") REFERENCES "public"."EmailMessage"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailQueue" ADD CONSTRAINT "fk_MailQueue_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Mailbox" ADD CONSTRAINT "fk_Mailbox_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Mailbox" ADD CONSTRAINT "fk_Mailbox_ownerUserId" FOREIGN KEY ("ownerUserId") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailboxAlias" ADD CONSTRAINT "fk_MailboxAlias_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailboxAlias" ADD CONSTRAINT "fk_MailboxAlias_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailboxPermission" ADD CONSTRAINT "fk_MailboxPermission_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailboxPermission" ADD CONSTRAINT "fk_MailboxPermission_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MailboxPermission" ADD CONSTRAINT "fk_MailboxPermission_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MfaRecoveryCode" ADD CONSTRAINT "fk_MfaRecoveryCode_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Note" ADD CONSTRAINT "fk_Note_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Note" ADD CONSTRAINT "fk_Note_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Notification" ADD CONSTRAINT "fk_Notification_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Notification" ADD CONSTRAINT "fk_Notification_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "RetentionPolicy" ADD CONSTRAINT "fk_RetentionPolicy_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Role" ADD CONSTRAINT "fk_Role_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "RolePermission" ADD CONSTRAINT "fk_RolePermission_roleId" FOREIGN KEY ("roleId") REFERENCES "public"."Role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "RolePermission" ADD CONSTRAINT "fk_RolePermission_permissionId" FOREIGN KEY ("permissionId") REFERENCES "public"."Permission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Session" ADD CONSTRAINT "fk_Session_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Session" ADD CONSTRAINT "fk_Session_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Subscription" ADD CONSTRAINT "fk_Subscription_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "SystemSetting" ADD CONSTRAINT "fk_SystemSetting_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Task" ADD CONSTRAINT "fk_Task_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Task" ADD CONSTRAINT "fk_Task_taskListId" FOREIGN KEY ("taskListId") REFERENCES "public"."TaskList"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Task" ADD CONSTRAINT "fk_Task_creatorId" FOREIGN KEY ("creatorId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Task" ADD CONSTRAINT "fk_Task_assigneeId" FOREIGN KEY ("assigneeId") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "TaskList" ADD CONSTRAINT "fk_TaskList_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "TaskList" ADD CONSTRAINT "fk_TaskList_mailboxId" FOREIGN KEY ("mailboxId") REFERENCES "public"."Mailbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "TransportRule" ADD CONSTRAINT "fk_TransportRule_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "fk_User_organizationId" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "UserProfile" ADD CONSTRAINT "fk_UserProfile_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "UserRole" ADD CONSTRAINT "fk_UserRole_userId" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "UserRole" ADD CONSTRAINT "fk_UserRole_roleId" FOREIGN KEY ("roleId") REFERENCES "public"."Role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_AuditLog_organizationId_createdAt" ON "AuditLog" USING btree ("organizationId","createdAt");--> statement-breakpoint
CREATE INDEX "ix_AuditLog_organizationId_action" ON "AuditLog" USING btree ("organizationId","action");--> statement-breakpoint
CREATE INDEX "ix_Calendar_organizationId_mailboxId" ON "Calendar" USING btree ("organizationId","mailboxId");--> statement-breakpoint
CREATE INDEX "ix_CalendarEvent_organizationId_calendarId_startAt_endAt" ON "CalendarEvent" USING btree ("organizationId","calendarId","startAt","endAt");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_CalendarPermission_calendarId_userId" ON "CalendarPermission" USING btree ("calendarId","userId");--> statement-breakpoint
CREATE INDEX "ix_Contact_organizationId_mailboxId_displayName" ON "Contact" USING btree ("organizationId","mailboxId","displayName");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_ContactGroup_mailboxId_name" ON "ContactGroup" USING btree ("mailboxId","name");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_DistributionGroup_organizationId_email" ON "DistributionGroup" USING btree ("organizationId","email");--> statement-breakpoint
CREATE INDEX "ix_DistributionGroup_organizationId" ON "DistributionGroup" USING btree ("organizationId");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_DistributionGroupMember_groupId_address" ON "DistributionGroupMember" USING btree ("groupId","address");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_Domain_organizationId_domainName" ON "Domain" USING btree ("organizationId","domainName");--> statement-breakpoint
CREATE INDEX "ix_Domain_organizationId_status" ON "Domain" USING btree ("organizationId","status");--> statement-breakpoint
CREATE INDEX "ix_DomainVerification_organizationId_domainId" ON "DomainVerification" USING btree ("organizationId","domainId");--> statement-breakpoint
CREATE INDEX "ix_EmailAttachment_organizationId_messageId" ON "EmailAttachment" USING btree ("organizationId","messageId");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_EmailCategory_organizationId_name" ON "EmailCategory" USING btree ("organizationId","name");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_EmailFlag_messageId_userId" ON "EmailFlag" USING btree ("messageId","userId");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_EmailMessage_organizationId_mailboxId_internetMessageId" ON "EmailMessage" USING btree ("organizationId","mailboxId","internetMessageId");--> statement-breakpoint
CREATE INDEX "ix_EmailMessage_organizationId_mailboxId_folderId_received" ON "EmailMessage" USING btree ("organizationId","mailboxId","folderId","receivedAt");--> statement-breakpoint
CREATE INDEX "ix_EmailMessage_organizationId_mailboxId_isRead" ON "EmailMessage" USING btree ("organizationId","mailboxId","isRead");--> statement-breakpoint
CREATE INDEX "ix_EmailMessage_threadId" ON "EmailMessage" USING btree ("threadId");--> statement-breakpoint
CREATE INDEX "ix_EmailRecipient_messageId_type" ON "EmailRecipient" USING btree ("messageId","type");--> statement-breakpoint
CREATE INDEX "ix_EmailRecipient_address" ON "EmailRecipient" USING btree ("address");--> statement-breakpoint
CREATE INDEX "ix_EmailRule_organizationId_mailboxId_isEnabled_priority" ON "EmailRule" USING btree ("organizationId","mailboxId","isEnabled","priority");--> statement-breakpoint
CREATE INDEX "ix_EmailThread_organizationId_mailboxId_lastMessageAt" ON "EmailThread" USING btree ("organizationId","mailboxId","lastMessageAt");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_EventAttendee_eventId_email" ON "EventAttendee" USING btree ("eventId","email");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_Folder_mailboxId_parentId_name" ON "Folder" USING btree ("mailboxId","parentId","name");--> statement-breakpoint
CREATE INDEX "ix_Folder_organizationId_mailboxId_systemType" ON "Folder" USING btree ("organizationId","mailboxId","systemType");--> statement-breakpoint
CREATE INDEX "ix_MailDelivery_organizationId_status_processedAt" ON "MailDelivery" USING btree ("organizationId","status","processedAt");--> statement-breakpoint
CREATE INDEX "ix_MailQueue_organizationId_queueName_status" ON "MailQueue" USING btree ("organizationId","queueName","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_Mailbox_organizationId_primaryAddress" ON "Mailbox" USING btree ("organizationId","primaryAddress");--> statement-breakpoint
CREATE INDEX "ix_Mailbox_organizationId_type_status_deletedAt" ON "Mailbox" USING btree ("organizationId","type","status","deletedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_MailboxAlias_organizationId_address" ON "MailboxAlias" USING btree ("organizationId","address");--> statement-breakpoint
CREATE INDEX "ix_MailboxAlias_mailboxId" ON "MailboxAlias" USING btree ("mailboxId");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_MailboxPermission_mailboxId_userId_accessLevel" ON "MailboxPermission" USING btree ("mailboxId","userId","accessLevel");--> statement-breakpoint
CREATE INDEX "ix_MailboxPermission_organizationId_userId" ON "MailboxPermission" USING btree ("organizationId","userId");--> statement-breakpoint
CREATE INDEX "ix_MfaRecoveryCode_userId_usedAt" ON "MfaRecoveryCode" USING btree ("userId","usedAt");--> statement-breakpoint
CREATE INDEX "ix_Note_organizationId_userId" ON "Note" USING btree ("organizationId","userId");--> statement-breakpoint
CREATE INDEX "ix_Notification_organizationId_userId_isRead" ON "Notification" USING btree ("organizationId","userId","isRead");--> statement-breakpoint
CREATE INDEX "ix_Organization_status_deletedAt" ON "Organization" USING btree ("status","deletedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_RetentionPolicy_organizationId_name" ON "RetentionPolicy" USING btree ("organizationId","name");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_Role_organizationId_name" ON "Role" USING btree ("organizationId","name");--> statement-breakpoint
CREATE INDEX "ix_Session_organizationId_userId_revokedAt" ON "Session" USING btree ("organizationId","userId","revokedAt");--> statement-breakpoint
CREATE INDEX "ix_Subscription_organizationId" ON "Subscription" USING btree ("organizationId");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_SystemSetting_organizationId_key" ON "SystemSetting" USING btree ("organizationId","key");--> statement-breakpoint
CREATE INDEX "ix_Task_organizationId_status_dueDate" ON "Task" USING btree ("organizationId","status","dueDate");--> statement-breakpoint
CREATE INDEX "ix_TransportRule_organizationId_isEnabled_priority" ON "TransportRule" USING btree ("organizationId","isEnabled","priority");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_User_organizationId_email" ON "User" USING btree ("organizationId","email");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_User_organizationId_username" ON "User" USING btree ("organizationId","username");--> statement-breakpoint
CREATE INDEX "ix_User_organizationId_status_deletedAt" ON "User" USING btree ("organizationId","status","deletedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_UserRole_userId_roleId" ON "UserRole" USING btree ("userId","roleId");