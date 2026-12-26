export type TenantPlan = 'STANDARD' | 'ENTERPRISE' | 'SOVEREIGN';
export type DomainStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'SUSPENDED';
export type MailboxType = 'USER' | 'SHARED' | 'ROOM' | 'EQUIPMENT';
export type SystemFolderType = 'INBOX' | 'SENT' | 'DRAFTS' | 'DELETED' | 'JUNK' | 'ARCHIVE' | 'OUTBOX' | 'CUSTOM';
export type EmailImportance = 'LOW' | 'NORMAL' | 'HIGH';
export type DeliveryDirection = 'INBOUND' | 'OUTBOUND' | 'INTERNAL';
export type AuthEvalResult = 'pass' | 'fail' | 'softfail' | 'neutral' | 'none';

export interface EmailAddressInfo {
  address: string;
  name?: string;
}

export interface SmtpAuthSignals {
  spf: AuthEvalResult;
  dkim: AuthEvalResult;
  dmarc: AuthEvalResult;
  spamScore: number;
  quarantineRecommended: boolean;
  reasons: string[];
}

export interface ParsedAttachmentPayload {
  filename: string;
  contentType: string;
  sizeBytes: number;
  contentId?: string;
  isInline: boolean;
  sha256: string;
  scanStatus: 'CLEAN' | 'QUARANTINED';
  contentBase64?: string;
}

export interface IngestedEmailEnvelope {
  ingestionId: string;
  receivedAtIso: string;
  organizationId: string;
  targetMailboxIds: string[];
  targetAddresses: string[];
  envelopeFrom: string;
  envelopeTo: string[];
  remoteIp: string;
  heloHost: string;
  internetMessageId: string;
  inReplyTo?: string;
  references: string[];
  threadKey: string;
  from: EmailAddressInfo;
  to: EmailAddressInfo[];
  cc: EmailAddressInfo[];
  bcc: EmailAddressInfo[];
  replyTo?: EmailAddressInfo;
  subject: string;
  snippet: string;
  bodyText: string;
  bodyHtml: string;
  sizeBytes: number;
  attachments: ParsedAttachmentPayload[];
  headers: Record<string, string>;
  authSignals: SmtpAuthSignals;
  appliedTransportRules: string[];
  targetFolder: SystemFolderType;
  rawMimeSha256: string;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  primaryDomain: string;
  plan: TenantPlan;
  enforceMfa: boolean;
  retentionDays: number;
  userCount: number;
  mailboxCount: number;
  storageUsedMb: number;
  storageQuotaMb: number;
}

export interface DomainRecordSummary {
  id: string;
  organizationId: string;
  domainName: string;
  isDefault: boolean;
  status: DomainStatus;
  mxTarget: string;
  spfRecord: string;
  dkimSelector: string;
  dkimPublicKeyPreview: string;
  dmarcPolicy: string;
}

export type MailboxAccessLevel = 'FULL_ACCESS' | 'SEND_AS' | 'SEND_ON_BEHALF' | 'READ_ONLY';

export interface MailboxDelegationEntry {
  userId: string;
  userEmail: string;
  displayName: string;
  accessLevel: MailboxAccessLevel;
}

export interface MailboxSummary {
  id: string;
  organizationId: string;
  ownerUserId?: string;
  type: MailboxType;
  primaryAddress: string;
  displayName: string;
  department?: string;
  title?: string;
  quotaMb: number;
  usedMb: number;
  usedBytes?: number;
  litigationHold: boolean;
  delegates: string[];
  delegations?: MailboxDelegationEntry[];
  aliases: string[];
}

export interface EmailMessageView {
  id: string;
  organizationId: string;
  mailboxId: string;
  folder: SystemFolderType;
  customFolderName?: string;
  threadId: string;
  internetMessageId: string;
  inReplyTo?: string;
  direction: DeliveryDirection;
  fromAddress: string;
  fromName: string;
  to: EmailAddressInfo[];
  cc: EmailAddressInfo[];
  bcc?: EmailAddressInfo[];
  subject: string;
  snippet: string;
  bodyText: string;
  bodyHtml: string;
  importance: EmailImportance;
  isRead: boolean;
  isFlagged: boolean;
  categories: string[];
  scheduledAt?: string;
  readReceiptRequested?: boolean;
  hasAttachments: boolean;
  attachments: Array<{
    id: string;
    filename: string;
    contentType: string;
    sizeBytes: number;
    scanStatus: 'CLEAN' | 'QUARANTINED';
  }>;
  spfResult: AuthEvalResult;
  dkimResult: AuthEvalResult;
  dmarcResult: AuthEvalResult;
  spamScore: number;
  receivedAt: string;
}

export type RecurrenceFrequency = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface CalendarEventView {
  id: string;
  organizationId: string;
  title: string;
  description?: string;
  location: string;
  roomAddress?: string;
  startAt: string;
  endAt: string;
  organizerEmail: string;
  showAs: 'FREE' | 'TENTATIVE' | 'BUSY' | 'OOF';
  recurrence?: RecurrenceFrequency;
  attendees: Array<{
    email: string;
    displayName: string;
    isResource?: boolean;
    responseStatus: 'ACCEPTED' | 'TENTATIVE' | 'DECLINED' | 'NEEDS_ACTION';
  }>;
}

export interface ContactView {
  id: string;
  organizationId: string;
  displayName: string;
  email: string;
  phone: string;
  department: string;
  jobTitle: string;
  company: string;
  isDirectoryUser: boolean;
}

export interface DistributionGroupView {
  id: string;
  organizationId: string;
  displayName: string;
  emailAddress: string;
  description?: string;
  members: string[];
  allowExternalSenders: boolean;
}

export interface CustomFolderView {
  id: string;
  organizationId: string;
  mailboxId: string;
  name: string;
  parentFolderId?: string;
}

export interface EmailRuleView {
  id: string;
  organizationId: string;
  mailboxId: string;
  name: string;
  isEnabled: boolean;
  matchFromContains?: string;
  matchSubjectContains?: string;
  moveToFolder?: SystemFolderType;
  moveToCustomFolder?: string;
  addCategory?: string;
  markAsRead?: boolean;
}

export interface MailboxPreferencesView {
  mailboxId: string;
  organizationId: string;
  signatureText: string;
  autoAppendSignature: boolean;
  oofEnabled: boolean;
  oofSubject: string;
  oofMessage: string;
}

export interface NoteView {
  id: string;
  organizationId: string;
  title: string;
  content: string;
  color: 'YELLOW' | 'BLUE' | 'GREEN' | 'PINK';
  updatedAt: string;
}

export type RbacRole = 'ORG_ADMIN' | 'SECURITY_AUDITOR' | 'HELPDESK' | 'USER';

export type UserStatus = 'ACTIVE' | 'INVITED' | 'SUSPENDED' | 'LOCKED';

export interface RbacAssignmentView {
  id: string;
  organizationId: string;
  userEmail: string;
  displayName: string;
  role: RbacRole;
  assignedAt: string;
  status?: UserStatus;
  mfaEnabled?: boolean;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
}

export interface NotificationView {
  id: string;
  organizationId: string;
  audience: 'USER' | 'ADMIN' | 'ALL';
  category: 'MAIL' | 'CALENDAR' | 'SECURITY' | 'ADMIN';
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface TaskView {
  id: string;
  organizationId: string;
  title: string;
  description?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  dueDate: string;
  assigneeEmail: string;
  listName: string;
}

export interface TransportRuleView {
  id: string;
  organizationId: string;
  name: string;
  priority: number;
  direction: 'INBOUND' | 'OUTBOUND' | 'ALL';
  isEnabled: boolean;
  conditionSummary: string;
  actionSummary: string;
}

export interface AuditLogView {
  id: string;
  organizationId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  ipAddress: string;
  createdAt: string;
  details: string;
}

export type DkimEvaluationStatus = 'SIGNED' | 'PASS' | 'FAIL' | 'NONE' | 'SOFTFAIL';

export interface MailDeliveryView {
  id: string;
  organizationId: string;
  messageId?: string;
  internetMessageId: string;
  direction: DeliveryDirection;
  senderAddress: string;
  recipientAddress: string;
  smtpStatusCode: number;
  status: 'DELIVERED' | 'ACCEPTED_BY_MTA' | 'SENDING' | 'QUARANTINED' | 'REJECTED' | 'BOUNCED' | 'QUEUED';
  diagnosticText: string;
  processedAt: string;
  subject?: string;
  relayHost?: string;
  relayPort?: number;
  tlsVersion?: string;
  tlsCipher?: string;
  dkimStatus?: DkimEvaluationStatus;
  dkimSelector?: string;
  dkimDomain?: string;
  dkimSignatureHeader?: string;
  dkimKeyLengthBits?: number;
  dkimCanonicalization?: string;
  dkimAlgorithm?: string;
  authResultsHeader?: string;
  latencyMs?: number;
  heloHost?: string;
  clientIp?: string;
  smtpTranscript?: string[];
  rawMimePreview?: string;
}

export interface NestDomainModuleSpec {
  moduleName: string;
  domainBoundary: string;
  ownsModels: string[];
  publishedEvents: string[];
  consumedDependencies: string[];
  keyEndpoints: string[];
  tenantIsolationRule: string;
}

export interface ApiKeyRecord {
  id: string;
  organizationId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  createdAt: string;
  expiresAt?: string;
  lastUsedAt?: string;
  createdBy: string;
}

export interface SetupPrerequisiteCheck {
  id: string;
  name: string;
  status: 'READY' | 'WARNING' | 'FAILED';
  details: string;
  required: boolean;
}

export interface SetupStateSummary {
  isSetupCompleted: boolean;
  completedAt?: string;
  primaryTenantId: string;
  primaryDomain: string;
  activeMailboxCount: number;
  checks: SetupPrerequisiteCheck[];
  defaultAdminEmail: string;
  deploymentOptions: {
    composeReady: boolean;
    coolifyReady: boolean;
    mcpReady: boolean;
  };
}

export interface SetupBootstrapInput {
  organizationName: string;
  primaryDomain: string;
  adminDisplayName: string;
  adminEmail: string;
  adminPassword?: string;
  plan?: TenantPlan;
  enableLitigationHold?: boolean;
  smtpRelayHost?: string;
  smtpRelayPort?: number;
  dkimSelector?: string;
  dmarcPolicy?: 'none' | 'quarantine' | 'reject';
  generateMasterApiKey?: boolean;
}

export type RetentionAction = 'ARCHIVE' | 'PERMANENT_DELETE' | 'LEGAL_HOLD';

export interface RetentionPolicyView {
  id: string;
  organizationId: string;
  name: string;
  retentionDays: number;
  action: RetentionAction;
  isDefault: boolean;
  createdAt: string;
}

export interface AuthSessionSummary {
  authenticated: boolean;
  enforceLoginGate: boolean;
  userId: string | null;
  organizationId: string;
  email: string | null;
  displayName: string | null;
  role: RbacRole | null;
  mfaEnabled?: boolean;
  mailboxIds: string[];
  delegatedMailboxes: Array<{
    mailboxId: string;
    primaryAddress: string;
    displayName: string;
    accessLevel: MailboxAccessLevel;
  }>;
  authMode: 'SESSION_COOKIE' | 'INSTANT_PERSONA' | 'ANONYMOUS';
}

export interface SavedSearchFilterView {
  id: string;
  name: string;
  query: string;
  folder?: SystemFolderType;
  unreadOnly?: boolean;
  hasAttachments?: boolean;
  createdAt: string;
}

export interface MailSnoozeRecord {
  messageId: string;
  snoozedUntilIso: string;
  previousFolder: SystemFolderType;
  createdAt: string;
}

export interface UserSessionItem {
  id: string;
  userId: string;
  userEmail: string;
  userAgent: string;
  ipAddress: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface MfaStatusSummary {
  mfaEnabled: boolean;
  unusedRecoveryCodesCount: number;
  lastTotpStep: number | null;
}

export interface MailboxTemplateItem {
  id: string;
  mailboxId: string;
  name: string;
  subject: string;
  bodyText: string;
  bodyHtml?: string;
  updatedAt: string;
}

export interface DmarcRuaReportRecordItem {
  sourceIp: string;
  count: number;
  disposition: 'none' | 'quarantine' | 'reject';
  dkim: 'pass' | 'fail' | 'none';
  spf: 'pass' | 'fail' | 'none';
  headerFrom: string;
  envelopeFrom?: string;
}

export interface DmarcRuaReportView {
  id: string;
  organizationId: string;
  reportId: string;
  orgName: string;
  email: string;
  domain: string;
  policyP: 'none' | 'quarantine' | 'reject';
  adkim: string;
  aspf: string;
  pct: number;
  dateBeginIso: string;
  dateEndIso: string;
  totalMessages: number;
  alignedPassedMessages: number;
  failedMessages: number;
  uploadedAt: string;
  records: DmarcRuaReportRecordItem[];
}

export type CalendarPermissionLevel = 'FREE_BUSY' | 'READ_DETAILS' | 'EDITOR' | 'DELEGATE';

export interface CalendarShareEntry {
  id: string;
  calendarId: string;
  userId: string;
  userEmail: string;
  displayName: string;
  accessLevel: CalendarPermissionLevel;
}

export interface CalendarFeedInfo {
  calendarId: string;
  calendarName: string;
  enabled: boolean;
  tokenPreview: string | null;
  feedPath: string | null;
  updatedAt: string | null;
}




export interface SmimeSignatureSummary {
  signed: boolean;
  signerEmail?: string;
  keyFingerprint?: string;
  signatureAlgorithm?: string;
  verified: boolean;
  signatureTimestampIso: string;
}

export interface ThreatIntelligenceFeedItem {
  id: string;
  indicator: string;
  indicatorType: 'IP' | 'DOMAIN' | 'SENDER_EMAIL' | 'ATTACHMENT_HASH';
  threatType: 'SPAMBOT' | 'PHISHING' | 'MALWARE' | 'COMMAND_AND_CONTROL';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidenceScore: number; // 0 - 100
  sourceFeed: string;
  firstSeenIso: string;
  lastActiveIso: string;
  description: string;
}

export interface DomainReputationSummary {
  domainName: string;
  reputationScore: number; // 0 - 100
  outboundDeliveredCount: number;
  outboundBouncedCount: number;
  spamComplaintRate: number; // 0.0 - 1.0
  blocklistHitsCount: number;
  tlsHandshakeSuccessRate: number; // 0.0 - 1.0
  dnssecActive: boolean;
  lastEvaluatedIso: string;
}
