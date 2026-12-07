CREATE TABLE `AuditLog` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`actorUserId` text,
	`action` text NOT NULL,
	`targetType` text NOT NULL,
	`targetId` text NOT NULL,
	`ipAddress` text,
	`metadataJson` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actorUserId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ix_AuditLog_organizationId_createdAt` ON `AuditLog` (`organizationId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `ix_AuditLog_organizationId_action` ON `AuditLog` (`organizationId`,`action`);--> statement-breakpoint
CREATE TABLE `Calendar` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`name` text NOT NULL,
	`colorHex` text DEFAULT '#0284c7' NOT NULL,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`isPrimary` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_Calendar_organizationId_mailboxId` ON `Calendar` (`organizationId`,`mailboxId`);--> statement-breakpoint
CREATE TABLE `CalendarEvent` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`calendarId` text NOT NULL,
	`uidIcs` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`location` text,
	`roomAddress` text,
	`startAt` text NOT NULL,
	`endAt` text NOT NULL,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`isAllDay` integer DEFAULT false NOT NULL,
	`recurrenceRule` text,
	`showAs` text DEFAULT 'BUSY' NOT NULL,
	`reminderMins` integer DEFAULT 15 NOT NULL,
	`organizerEmail` text NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`calendarId`) REFERENCES `Calendar`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_CalendarEvent_organizationId_calendarId_startAt_endAt` ON `CalendarEvent` (`organizationId`,`calendarId`,`startAt`,`endAt`);--> statement-breakpoint
CREATE TABLE `CalendarPermission` (
	`id` text PRIMARY KEY NOT NULL,
	`calendarId` text NOT NULL,
	`userId` text NOT NULL,
	`accessLevel` text DEFAULT 'READ_DETAILS' NOT NULL,
	FOREIGN KEY (`calendarId`) REFERENCES `Calendar`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_CalendarPermission_calendarId_userId` ON `CalendarPermission` (`calendarId`,`userId`);--> statement-breakpoint
CREATE TABLE `Contact` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`firstName` text NOT NULL,
	`lastName` text NOT NULL,
	`displayName` text NOT NULL,
	`email` text NOT NULL,
	`phone` text,
	`company` text,
	`jobTitle` text,
	`department` text,
	`isShared` integer DEFAULT false NOT NULL,
	`notes` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_Contact_organizationId_mailboxId_displayName` ON `Contact` (`organizationId`,`mailboxId`,`displayName`);--> statement-breakpoint
CREATE TABLE `ContactGroup` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_ContactGroup_mailboxId_name` ON `ContactGroup` (`mailboxId`,`name`);--> statement-breakpoint
CREATE TABLE `ContactGroupMembership` (
	`contactId` text NOT NULL,
	`groupId` text NOT NULL,
	PRIMARY KEY(`contactId`, `groupId`),
	FOREIGN KEY (`contactId`) REFERENCES `Contact`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`groupId`) REFERENCES `ContactGroup`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `DistributionGroup` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`description` text,
	`isDynamic` integer DEFAULT false NOT NULL,
	`dynamicFilter` text,
	`requireAuth` integer DEFAULT true NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_DistributionGroup_organizationId_email` ON `DistributionGroup` (`organizationId`,`email`);--> statement-breakpoint
CREATE INDEX `ix_DistributionGroup_organizationId` ON `DistributionGroup` (`organizationId`);--> statement-breakpoint
CREATE TABLE `DistributionGroupMember` (
	`id` text PRIMARY KEY NOT NULL,
	`groupId` text NOT NULL,
	`address` text NOT NULL,
	`role` text DEFAULT 'MEMBER' NOT NULL,
	FOREIGN KEY (`groupId`) REFERENCES `DistributionGroup`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_DistributionGroupMember_groupId_address` ON `DistributionGroupMember` (`groupId`,`address`);--> statement-breakpoint
CREATE TABLE `Domain` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`domainName` text NOT NULL,
	`isDefault` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'PENDING_VERIFICATION' NOT NULL,
	`mxTarget` text DEFAULT 'mx1.vanguard-exchange.local' NOT NULL,
	`spfRecord` text,
	`dkimSelector` text DEFAULT 'vg2026' NOT NULL,
	`dkimPublicKey` text,
	`dkimPrivateKeyEnc` text,
	`dmarcPolicy` text DEFAULT 'v=DMARC1; p=quarantine; rua=mailto:dmarc@vanguard-exchange.local' NOT NULL,
	`verifiedAt` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `Domain_domainName_unique` ON `Domain` (`domainName`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_Domain_organizationId_domainName` ON `Domain` (`organizationId`,`domainName`);--> statement-breakpoint
CREATE INDEX `ix_Domain_organizationId_status` ON `Domain` (`organizationId`,`status`);--> statement-breakpoint
CREATE TABLE `DomainVerification` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`domainId` text NOT NULL,
	`recordType` text NOT NULL,
	`host` text NOT NULL,
	`expectedValue` text NOT NULL,
	`observedValue` text,
	`isVerified` integer DEFAULT false NOT NULL,
	`checkedAt` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`domainId`) REFERENCES `Domain`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_DomainVerification_organizationId_domainId` ON `DomainVerification` (`organizationId`,`domainId`);--> statement-breakpoint
CREATE TABLE `EmailAttachment` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`messageId` text NOT NULL,
	`filename` text NOT NULL,
	`contentType` text NOT NULL,
	`sizeBytes` integer NOT NULL,
	`contentId` text,
	`isInline` integer DEFAULT false NOT NULL,
	`s3Bucket` text NOT NULL,
	`s3ObjectKey` text NOT NULL,
	`sha256` text NOT NULL,
	`scanStatus` text DEFAULT 'CLEAN' NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`messageId`) REFERENCES `EmailMessage`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_EmailAttachment_organizationId_messageId` ON `EmailAttachment` (`organizationId`,`messageId`);--> statement-breakpoint
CREATE TABLE `EmailCategory` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`name` text NOT NULL,
	`colorHex` text NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_EmailCategory_organizationId_name` ON `EmailCategory` (`organizationId`,`name`);--> statement-breakpoint
CREATE TABLE `EmailFlag` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`messageId` text NOT NULL,
	`userId` text NOT NULL,
	`status` text DEFAULT 'FLAGGED' NOT NULL,
	`dueDate` text,
	`reminderAt` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`messageId`) REFERENCES `EmailMessage`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_EmailFlag_messageId_userId` ON `EmailFlag` (`messageId`,`userId`);--> statement-breakpoint
CREATE TABLE `EmailMessage` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`folderId` text NOT NULL,
	`threadId` text,
	`internetMessageId` text NOT NULL,
	`inReplyTo` text,
	`referencesHeader` text DEFAULT '[]' NOT NULL,
	`direction` text DEFAULT 'INBOUND' NOT NULL,
	`fromAddress` text NOT NULL,
	`fromName` text,
	`replyToAddress` text,
	`subject` text NOT NULL,
	`snippet` text,
	`bodyText` text,
	`bodyHtml` text,
	`rawS3Key` text,
	`sizeBytes` integer DEFAULT 0 NOT NULL,
	`importance` text DEFAULT 'NORMAL' NOT NULL,
	`isRead` integer DEFAULT false NOT NULL,
	`isDraft` integer DEFAULT false NOT NULL,
	`isFlagged` integer DEFAULT false NOT NULL,
	`hasAttachments` integer DEFAULT false NOT NULL,
	`spfResult` text,
	`dkimResult` text,
	`dmarcResult` text,
	`spamScore` real DEFAULT 0 NOT NULL,
	`scheduledSendAt` text,
	`sentAt` text,
	`receivedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`deletedAt` text,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`folderId`) REFERENCES `Folder`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`threadId`) REFERENCES `EmailThread`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_EmailMessage_organizationId_mailboxId_internetMessageId` ON `EmailMessage` (`organizationId`,`mailboxId`,`internetMessageId`);--> statement-breakpoint
CREATE INDEX `ix_EmailMessage_organizationId_mailboxId_folderId_received` ON `EmailMessage` (`organizationId`,`mailboxId`,`folderId`,`receivedAt`);--> statement-breakpoint
CREATE INDEX `ix_EmailMessage_organizationId_mailboxId_isRead` ON `EmailMessage` (`organizationId`,`mailboxId`,`isRead`);--> statement-breakpoint
CREATE INDEX `ix_EmailMessage_threadId` ON `EmailMessage` (`threadId`);--> statement-breakpoint
CREATE TABLE `EmailMessageCategory` (
	`messageId` text NOT NULL,
	`categoryId` text NOT NULL,
	PRIMARY KEY(`messageId`, `categoryId`),
	FOREIGN KEY (`messageId`) REFERENCES `EmailMessage`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`categoryId`) REFERENCES `EmailCategory`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `EmailRecipient` (
	`id` text PRIMARY KEY NOT NULL,
	`messageId` text NOT NULL,
	`type` text NOT NULL,
	`address` text NOT NULL,
	`displayName` text,
	FOREIGN KEY (`messageId`) REFERENCES `EmailMessage`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_EmailRecipient_messageId_type` ON `EmailRecipient` (`messageId`,`type`);--> statement-breakpoint
CREATE INDEX `ix_EmailRecipient_address` ON `EmailRecipient` (`address`);--> statement-breakpoint
CREATE TABLE `EmailRule` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`name` text NOT NULL,
	`priority` integer DEFAULT 10 NOT NULL,
	`isEnabled` integer DEFAULT true NOT NULL,
	`stopProcessing` integer DEFAULT false NOT NULL,
	`conditionsJson` text NOT NULL,
	`actionsJson` text NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_EmailRule_organizationId_mailboxId_isEnabled_priority` ON `EmailRule` (`organizationId`,`mailboxId`,`isEnabled`,`priority`);--> statement-breakpoint
CREATE TABLE `EmailThread` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`subject` text NOT NULL,
	`normalizedSubj` text NOT NULL,
	`lastMessageAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`messageCount` integer DEFAULT 1 NOT NULL,
	`unreadCount` integer DEFAULT 0 NOT NULL,
	`hasAttachments` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_EmailThread_organizationId_mailboxId_lastMessageAt` ON `EmailThread` (`organizationId`,`mailboxId`,`lastMessageAt`);--> statement-breakpoint
CREATE TABLE `EventAttendee` (
	`id` text PRIMARY KEY NOT NULL,
	`eventId` text NOT NULL,
	`email` text NOT NULL,
	`displayName` text,
	`isResource` integer DEFAULT false NOT NULL,
	`responseStatus` text DEFAULT 'NEEDS_ACTION' NOT NULL,
	FOREIGN KEY (`eventId`) REFERENCES `CalendarEvent`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_EventAttendee_eventId_email` ON `EventAttendee` (`eventId`,`email`);--> statement-breakpoint
CREATE TABLE `Folder` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`parentId` text,
	`name` text NOT NULL,
	`systemType` text DEFAULT 'CUSTOM' NOT NULL,
	`sortOrder` integer DEFAULT 100 NOT NULL,
	`unreadCount` integer DEFAULT 0 NOT NULL,
	`totalCount` integer DEFAULT 0 NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parentId`) REFERENCES `Folder`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_Folder_mailboxId_parentId_name` ON `Folder` (`mailboxId`,`parentId`,`name`);--> statement-breakpoint
CREATE INDEX `ix_Folder_organizationId_mailboxId_systemType` ON `Folder` (`organizationId`,`mailboxId`,`systemType`);--> statement-breakpoint
CREATE TABLE `MailDelivery` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text,
	`messageId` text,
	`internetMessageId` text NOT NULL,
	`direction` text NOT NULL,
	`senderAddress` text NOT NULL,
	`recipientAddress` text NOT NULL,
	`remoteMtaHost` text,
	`smtpStatusCode` integer DEFAULT 250 NOT NULL,
	`status` text DEFAULT 'DELIVERED' NOT NULL,
	`diagnosticText` text,
	`attemptCount` integer DEFAULT 1 NOT NULL,
	`processedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`messageId`) REFERENCES `EmailMessage`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ix_MailDelivery_organizationId_status_processedAt` ON `MailDelivery` (`organizationId`,`status`,`processedAt`);--> statement-breakpoint
CREATE TABLE `MailQueue` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`jobId` text NOT NULL,
	`queueName` text NOT NULL,
	`payloadJson` text NOT NULL,
	`status` text DEFAULT 'WAITING' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`nextAttemptAt` text,
	`lastError` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `MailQueue_jobId_unique` ON `MailQueue` (`jobId`);--> statement-breakpoint
CREATE INDEX `ix_MailQueue_organizationId_queueName_status` ON `MailQueue` (`organizationId`,`queueName`,`status`);--> statement-breakpoint
CREATE TABLE `Mailbox` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`ownerUserId` text,
	`type` text DEFAULT 'USER' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`primaryAddress` text NOT NULL,
	`displayName` text NOT NULL,
	`quotaMb` integer DEFAULT 51200 NOT NULL,
	`usedBytes` integer DEFAULT 0 NOT NULL,
	`autoReplyEnabled` integer DEFAULT false NOT NULL,
	`autoReplySubject` text,
	`autoReplyBody` text,
	`signatureHtml` text,
	`litigationHold` integer DEFAULT false NOT NULL,
	`roomCapacity` integer,
	`roomLocation` text,
	`equipmentAssetTag` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`deletedAt` text,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ownerUserId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_Mailbox_organizationId_primaryAddress` ON `Mailbox` (`organizationId`,`primaryAddress`);--> statement-breakpoint
CREATE INDEX `ix_Mailbox_organizationId_type_status_deletedAt` ON `Mailbox` (`organizationId`,`type`,`status`,`deletedAt`);--> statement-breakpoint
CREATE TABLE `MailboxAlias` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`address` text NOT NULL,
	`isPrimary` integer DEFAULT false NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_MailboxAlias_organizationId_address` ON `MailboxAlias` (`organizationId`,`address`);--> statement-breakpoint
CREATE INDEX `ix_MailboxAlias_mailboxId` ON `MailboxAlias` (`mailboxId`);--> statement-breakpoint
CREATE TABLE `MailboxPermission` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`userId` text NOT NULL,
	`accessLevel` text NOT NULL,
	`grantedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_MailboxPermission_mailboxId_userId_accessLevel` ON `MailboxPermission` (`mailboxId`,`userId`,`accessLevel`);--> statement-breakpoint
CREATE INDEX `ix_MailboxPermission_organizationId_userId` ON `MailboxPermission` (`organizationId`,`userId`);--> statement-breakpoint
CREATE TABLE `MfaRecoveryCode` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`codeHash` text NOT NULL,
	`usedAt` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `MfaRecoveryCode_codeHash_unique` ON `MfaRecoveryCode` (`codeHash`);--> statement-breakpoint
CREATE INDEX `ix_MfaRecoveryCode_userId_usedAt` ON `MfaRecoveryCode` (`userId`,`usedAt`);--> statement-breakpoint
CREATE TABLE `Note` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`userId` text NOT NULL,
	`title` text NOT NULL,
	`content` text NOT NULL,
	`colorHex` text DEFAULT '#fef9c3' NOT NULL,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_Note_organizationId_userId` ON `Note` (`organizationId`,`userId`);--> statement-breakpoint
CREATE TABLE `Notification` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`userId` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`isRead` integer DEFAULT false NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_Notification_organizationId_userId_isRead` ON `Notification` (`organizationId`,`userId`,`isRead`);--> statement-breakpoint
CREATE TABLE `Organization` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`primaryDomain` text NOT NULL,
	`plan` text DEFAULT 'ENTERPRISE' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`defaultQuotaMb` integer DEFAULT 51200 NOT NULL,
	`maxUsers` integer DEFAULT 5000 NOT NULL,
	`enforceMfa` integer DEFAULT false NOT NULL,
	`passwordMinLength` integer DEFAULT 12 NOT NULL,
	`retentionDays` integer DEFAULT 2555 NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`deletedAt` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `Organization_slug_unique` ON `Organization` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `Organization_primaryDomain_unique` ON `Organization` (`primaryDomain`);--> statement-breakpoint
CREATE INDEX `ix_Organization_status_deletedAt` ON `Organization` (`status`,`deletedAt`);--> statement-breakpoint
CREATE TABLE `Permission` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`resource` text NOT NULL,
	`action` text NOT NULL,
	`description` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `Permission_code_unique` ON `Permission` (`code`);--> statement-breakpoint
CREATE TABLE `RetentionPolicy` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`name` text NOT NULL,
	`retentionDays` integer NOT NULL,
	`action` text DEFAULT 'ARCHIVE' NOT NULL,
	`isDefault` integer DEFAULT false NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_RetentionPolicy_organizationId_name` ON `RetentionPolicy` (`organizationId`,`name`);--> statement-breakpoint
CREATE TABLE `Role` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`isSystem` integer DEFAULT false NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_Role_organizationId_name` ON `Role` (`organizationId`,`name`);--> statement-breakpoint
CREATE TABLE `RolePermission` (
	`roleId` text NOT NULL,
	`permissionId` text NOT NULL,
	PRIMARY KEY(`roleId`, `permissionId`),
	FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`permissionId`) REFERENCES `Permission`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `Session` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`userId` text NOT NULL,
	`refreshTokenHash` text NOT NULL,
	`userAgent` text,
	`ipAddress` text,
	`expiresAt` text NOT NULL,
	`revokedAt` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `Session_refreshTokenHash_unique` ON `Session` (`refreshTokenHash`);--> statement-breakpoint
CREATE INDEX `ix_Session_organizationId_userId_revokedAt` ON `Session` (`organizationId`,`userId`,`revokedAt`);--> statement-breakpoint
CREATE TABLE `Subscription` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`plan` text NOT NULL,
	`seatsPurchased` integer NOT NULL,
	`seatsAssigned` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`renewsAt` text NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_Subscription_organizationId` ON `Subscription` (`organizationId`);--> statement-breakpoint
CREATE TABLE `SystemSetting` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text,
	`key` text NOT NULL,
	`valueJson` text NOT NULL,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_SystemSetting_organizationId_key` ON `SystemSetting` (`organizationId`,`key`);--> statement-breakpoint
CREATE TABLE `Task` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`taskListId` text NOT NULL,
	`creatorId` text NOT NULL,
	`assigneeId` text,
	`title` text NOT NULL,
	`description` text,
	`priority` text DEFAULT 'MEDIUM' NOT NULL,
	`status` text DEFAULT 'NOT_STARTED' NOT NULL,
	`dueDate` text,
	`reminderAt` text,
	`completedAt` text,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`taskListId`) REFERENCES `TaskList`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creatorId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assigneeId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ix_Task_organizationId_status_dueDate` ON `Task` (`organizationId`,`status`,`dueDate`);--> statement-breakpoint
CREATE TABLE `TaskList` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`mailboxId` text NOT NULL,
	`name` text NOT NULL,
	`isShared` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mailboxId`) REFERENCES `Mailbox`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `TransportRule` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`name` text NOT NULL,
	`priority` integer DEFAULT 10 NOT NULL,
	`direction` text DEFAULT 'ALL' NOT NULL,
	`isEnabled` integer DEFAULT true NOT NULL,
	`conditionsJson` text NOT NULL,
	`actionsJson` text NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_TransportRule_organizationId_isEnabled_priority` ON `TransportRule` (`organizationId`,`isEnabled`,`priority`);--> statement-breakpoint
CREATE TABLE `User` (
	`id` text PRIMARY KEY NOT NULL,
	`organizationId` text NOT NULL,
	`email` text NOT NULL,
	`username` text NOT NULL,
	`passwordHash` text NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`mfaEnabled` integer DEFAULT false NOT NULL,
	`mfaSecretEnc` text,
	`mfaLastTotpStep` integer,
	`failedLoginAttempts` integer DEFAULT 0 NOT NULL,
	`lockedUntil` text,
	`lastLoginAt` text,
	`lastLoginIp` text,
	`preferredLocale` text DEFAULT 'en' NOT NULL,
	`preferredTheme` text DEFAULT 'light' NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`deletedAt` text,
	FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_User_organizationId_email` ON `User` (`organizationId`,`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_User_organizationId_username` ON `User` (`organizationId`,`username`);--> statement-breakpoint
CREATE INDEX `ix_User_organizationId_status_deletedAt` ON `User` (`organizationId`,`status`,`deletedAt`);--> statement-breakpoint
CREATE TABLE `UserProfile` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`firstName` text NOT NULL,
	`lastName` text NOT NULL,
	`displayName` text NOT NULL,
	`title` text,
	`department` text,
	`team` text,
	`officeLocation` text,
	`phone` text,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`avatarUrl` text,
	`managerId` text,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `UserProfile_userId_unique` ON `UserProfile` (`userId`);--> statement-breakpoint
CREATE TABLE `UserRole` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`roleId` text NOT NULL,
	`assignedAt` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_UserRole_userId_roleId` ON `UserRole` (`userId`,`roleId`);