import { z } from 'zod';

export const EmailAddressSchema = z
  .string()
  .trim()
  .min(3)
  .max(320)
  .email('Invalid email address format');

export const ComposeEmailSchema = z
  .object({
    organizationId: z.string().min(1),
    fromMailboxId: z.string().min(1),
    actionMode: z.enum(['SEND', 'DRAFT', 'SCHEDULED']).default('SEND'),
    draftMessageId: z.string().optional(),
    to: z.array(EmailAddressSchema).default([]),
    cc: z.array(EmailAddressSchema).default([]),
    bcc: z.array(EmailAddressSchema).default([]),
    subject: z.string().trim().max(998).default(''),
    bodyText: z.string().max(1_000_000).default(''),
    bodyHtml: z.string().max(2_000_000).optional(),
    importance: z.enum(['LOW', 'NORMAL', 'HIGH']).default('NORMAL'),
    inReplyTo: z.string().max(500).optional(),
    scheduledAt: z.string().max(64).optional(),
    readReceiptRequested: z.boolean().default(false),
    appendSignature: z.boolean().default(true),
    attachments: z
      .array(
        z.object({
          filename: z.string().trim().min(1).max(255),
          contentType: z.string().trim().min(1).max(160),
          sizeBytes: z.number().int().nonnegative().max(10 * 1024 * 1024),
          contentBase64: z.string().max(14_500_000).optional(),
        })
      )
      .max(15)
      .default([]),
  })
  .superRefine((data, ctx) => {
    if (data.actionMode !== 'DRAFT') {
      if (data.to.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'At least one To recipient is required',
          path: ['to'],
        });
      }
      if (!data.subject.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Subject is required',
          path: ['subject'],
        });
      }
      if (!data.bodyText.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Message body cannot be empty',
          path: ['bodyText'],
        });
      }
    }
  });

export const SmtpIngestRequestSchema = z.object({
  organizationId: z.string().min(1),
  envelopeFrom: EmailAddressSchema,
  envelopeTo: z.array(EmailAddressSchema).min(1),
  remoteIp: z.string().min(3).default('198.51.100.42'),
  heloHost: z.string().min(1).default('mail-relay.external-partner.net'),
  rawMime: z.string().min(10, 'Raw RFC 5322 MIME payload is required'),
});

export const CreateMailboxSchema = z.object({
  organizationId: z.string().min(1),
  displayName: z.string().trim().min(2).max(120),
  localPart: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9._-]+$/i, 'Local part may only contain letters, numbers, dots, underscores, or hyphens'),
  domainName: z.string().trim().min(3),
  type: z.enum(['USER', 'SHARED', 'ROOM', 'EQUIPMENT']),
  quotaMb: z.number().int().min(512).max(1024000).default(51200),
});

export const CreateCalendarEventSchema = z.object({
  organizationId: z.string().min(1),
  title: z.string().trim().min(2).max(200),
  location: z.string().trim().max(200).default('Conference Bridge'),
  roomAddress: z.string().optional(),
  startAt: z.string().min(10),
  endAt: z.string().min(10),
  description: z.string().max(2000).optional(),
  showAs: z.enum(['FREE', 'TENTATIVE', 'BUSY', 'OOF']).default('BUSY'),
  recurrence: z.enum(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']).default('NONE'),
  attendeeEmails: z.array(EmailAddressSchema).default([]),
});

export const CreateTaskSchema = z.object({
  organizationId: z.string().min(1),
  title: z.string().trim().min(2).max(240),
  description: z.string().max(1000).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  dueDate: z.string().min(8),
  listName: z.string().trim().min(1).default('Work'),
});

export const CreateNoteSchema = z.object({
  organizationId: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  content: z.string().trim().min(1).max(2000),
  color: z.enum(['YELLOW', 'BLUE', 'GREEN', 'PINK']).default('YELLOW'),
});

export const CreateContactSchema = z.object({
  organizationId: z.string().min(1),
  displayName: z.string().trim().min(2).max(120),
  email: EmailAddressSchema.transform((value) => value.toLowerCase()),
  phone: z.string().trim().max(60).default(''),
  department: z.string().trim().max(80).default('External'),
  jobTitle: z.string().trim().max(80).default('Contact'),
  company: z.string().trim().max(120).default(''),
});

export const CreateTransportRuleSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string().trim().min(3).max(140),
  direction: z.enum(['INBOUND', 'OUTBOUND', 'ALL']),
  priority: z.number().int().min(1).max(1000).default(10),
  conditionSummary: z.string().trim().min(3),
  actionSummary: z.string().trim().min(3),
});

export const CreateCustomFolderSchema = z.object({
  organizationId: z.string().min(1),
  mailboxId: z.string().min(1),
  name: z.string().trim().min(2).max(60),
  parentFolderId: z.string().optional(),
});

export const CreatePersonalRuleSchema = z.object({
  organizationId: z.string().min(1),
  mailboxId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  matchFromContains: z.string().trim().optional(),
  matchSubjectContains: z.string().trim().optional(),
  moveToFolder: z.enum(['INBOX', 'ARCHIVE', 'JUNK', 'DELETED', 'CUSTOM']).optional(),
  moveToCustomFolder: z.string().trim().optional(),
  addCategory: z.string().trim().optional(),
  markAsRead: z.boolean().default(false),
});

export const UpdateMailboxPrefsSchema = z.object({
  organizationId: z.string().min(1),
  mailboxId: z.string().min(1),
  signatureText: z.string().max(1500),
  autoAppendSignature: z.boolean(),
  oofEnabled: z.boolean(),
  oofSubject: z.string().max(200),
  oofMessage: z.string().max(2000),
});

export const CreateDistributionGroupSchema = z.object({
  organizationId: z.string().min(1),
  displayName: z.string().trim().min(2).max(120),
  localPart: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9._-]+$/i),
  domainName: z.string().trim().min(3),
  description: z.string().trim().max(240).optional(),
  members: z.array(EmailAddressSchema).min(1, 'At least one group member is required'),
  allowExternalSenders: z.boolean().default(false),
});

export const AddDomainSchema = z.object({
  organizationId: z.string().min(1),
  domainName: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, 'Invalid domain name format'),
});

export type ComposeEmailInput = z.infer<typeof ComposeEmailSchema>;
export type SmtpIngestRequestInput = z.infer<typeof SmtpIngestRequestSchema>;
export type CreateMailboxInput = z.infer<typeof CreateMailboxSchema>;
export type CreateCalendarEventInput = z.infer<typeof CreateCalendarEventSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type CreateTransportRuleInput = z.infer<typeof CreateTransportRuleSchema>;


export const AuthLoginSchema = z.object({
  organizationSlug: z.string().trim().min(2).max(100).regex(/^[a-z0-9-]+$/i),
  email: EmailAddressSchema.transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(1024),
  totpCode: z.string().regex(/^\d{6}$/).optional(),
  recoveryCode: z.string().regex(/^[A-Fa-f0-9]{4}(?:-[A-Fa-f0-9]{4}){7}$/).optional(),
}).refine((data) => !(data.totpCode && data.recoveryCode), {
  message: 'Provide a TOTP code or a recovery code, not both.',
  path: ['totpCode'],
});

export const MfaCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});

export const DisableMfaSchema = z.object({
  password: z.string().min(1).max(1024),
  totpCode: z.string().regex(/^\d{6}$/).optional(),
  recoveryCode: z.string().regex(/^[A-Fa-f0-9]{4}-?[A-Fa-f0-9]{8}$/).optional(),
}).refine((data) => Boolean(data.totpCode) !== Boolean(data.recoveryCode), {
  message: 'Provide exactly one MFA verification code.',
});

export type AuthLoginInput = z.infer<typeof AuthLoginSchema>;
export type MfaCodeInput = z.infer<typeof MfaCodeSchema>;
export type DisableMfaInput = z.infer<typeof DisableMfaSchema>;

export const CreateDraftSchema = z.object({
  to: z.array(EmailAddressSchema).max(100).default([]),
  cc: z.array(EmailAddressSchema).max(100).default([]),
  bcc: z.array(EmailAddressSchema).max(100).default([]),
  subject: z.string().trim().max(998).default(''),
  bodyText: z.string().max(1_000_000).default(''),
  importance: z.enum(['LOW', 'NORMAL', 'HIGH']).default('NORMAL'),
});

export const UpdateMessageSchema = z.object({
  isRead: z.boolean().optional(),
  flagged: z.boolean().optional(),
}).refine((value) => value.isRead !== undefined || value.flagged !== undefined, {
  message: 'At least one message property must be updated.',
});
export type CreateDraftInput = z.infer<typeof CreateDraftSchema>;
export type UpdateMessageInput = z.infer<typeof UpdateMessageSchema>;

const SystemFolderEnum = z.enum([
  'INBOX',
  'SENT',
  'DRAFTS',
  'DELETED',
  'JUNK',
  'ARCHIVE',
  'OUTBOX',
  'CUSTOM',
]);

export const QuarantineQuerySchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
});

export const QuarantineActionSchema = z
  .object({
    organizationId: z.string().trim().min(1).max(128),
    messageId: z.string().trim().min(1).max(128).optional(),
    messageIds: z.array(z.string().trim().min(1).max(128)).max(100).optional(),
    action: z.enum(['RELEASE', 'REJECT']),
    targetFolder: SystemFolderEnum.optional(),
    reason: z.string().trim().max(500).optional(),
    actorEmail: z.string().trim().max(320).optional(),
  })
  .refine(
    (data) => Boolean(data.messageId) || (Array.isArray(data.messageIds) && data.messageIds.length > 0),
    {
      message: 'Provide messageId or at least one id in messageIds',
      path: ['messageIds'],
    }
  );

export const PatchEmailsSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  messageIds: z.array(z.string().trim().min(1).max(128)).max(200).optional(),
  action: z.enum([
    'MARK_READ',
    'MARK_UNREAD',
    'TOGGLE_FLAG',
    'MOVE_FOLDER',
    'MOVE_CUSTOM_FOLDER',
    'ADD_CATEGORY',
    'REMOVE_CATEGORY',
    'DELETE_PERMANENT',
    'DISPATCH_SCHEDULED',
    'EMPTY_FOLDER',
  ]),
  targetFolder: SystemFolderEnum.optional(),
  customFolderName: z.string().trim().max(80).optional(),
  category: z.string().trim().max(60).optional(),
  mailboxId: z.string().trim().max(128).optional(),
});

export const PatchCalendarEventSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  eventId: z.string().trim().min(1).max(128),
  attendeeEmail: EmailAddressSchema,
  responseStatus: z.enum(['ACCEPTED', 'TENTATIVE', 'DECLINED']),
});

export const DeleteCalendarEventSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  eventId: z.string().trim().min(1).max(128),
});

export const PatchContactSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  contactId: z.string().trim().min(1).max(128),
  displayName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(60).optional(),
  department: z.string().trim().max(80).optional(),
  jobTitle: z.string().trim().max(80).optional(),
  company: z.string().trim().max(120).optional(),
});

export const DeleteContactSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  contactId: z.string().trim().min(1).max(128),
});

export const PatchTaskOrNoteSchema = z
  .object({
    organizationId: z.string().trim().min(1).max(128),
    kind: z.enum(['TASK', 'NOTE']).optional(),
    taskId: z.string().trim().min(1).max(128).optional(),
    status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']).optional(),
    noteId: z.string().trim().min(1).max(128).optional(),
    title: z.string().trim().min(1).max(120).optional(),
    color: z.enum(['YELLOW', 'BLUE', 'GREEN', 'PINK']).optional(),
    content: z.string().max(2000).optional(),
  })
  .refine(
    (data) =>
      data.kind === 'NOTE'
        ? Boolean(data.noteId) &&
          (data.color !== undefined || data.content !== undefined || data.title !== undefined)
        : Boolean(data.taskId),
    {
      message: 'Valid taskId or noteId is required',
    }
  );

export const DeleteTaskOrNoteSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  kind: z.enum(['TASK', 'NOTE']).optional(),
  targetId: z.string().trim().min(1).max(128),
});

export const TransmissionsQuerySchema = z.object({
  organizationId: z.string().trim().min(1).max(128).optional(),
  query: z.string().trim().max(200).default(''),
  direction: z.enum(['ALL', 'OUTBOUND', 'INBOUND', 'INTERNAL']).default('ALL'),
  status: z.enum(['ALL', 'DELIVERED', 'QUEUED', 'QUARANTINED', 'REJECTED']).default('ALL'),
  dkimStatus: z.enum(['ALL', 'SIGNED', 'PASS', 'FAIL', 'SOFTFAIL', 'NONE']).default('ALL'),
  domain: z.string().trim().max(255).default('ALL'),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const TransmissionsTestSchema = z.object({
  organizationId: z.string().trim().min(1).max(128).optional(),
  fromAddress: EmailAddressSchema.optional(),
  recipientAddress: EmailAddressSchema,
  subject: z.string().trim().max(998).optional(),
  bodyText: z.string().max(100_000).optional(),
  scenario: z
    .enum(['STANDARD', 'DKIM_KEY_ROTATE', 'TLS_HANDSHAKE', 'BOUNCE_SIM'])
    .default('STANDARD'),
});

export const TransmissionsActionSchema = z
  .object({
    organizationId: z.string().trim().min(1).max(128),
    action: z.enum(['RETRY_DELIVERY', 'FLUSH_QUEUE']),
    deliveryId: z.string().trim().min(1).max(128).optional(),
  })
  .refine((data) => (data.action === 'RETRY_DELIVERY' ? Boolean(data.deliveryId) : true), {
    message: 'deliveryId is required for RETRY_DELIVERY',
    path: ['deliveryId'],
  });

export const PatchAdminEntitySchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  kind: z.enum([
    'TOGGLE_RULE',
    'TOGGLE_HOLD',
    'MAILBOX_ADD_DELEGATE',
    'MAILBOX_REMOVE_DELEGATE',
    'MAILBOX_ADD_ALIAS',
    'MAILBOX_REMOVE_ALIAS',
    'MAILBOX_UPDATE_QUOTA',
    'GROUP_ADD_MEMBER',
    'GROUP_REMOVE_MEMBER',
    'DOMAIN_VERIFY',
    'DOMAIN_ROTATE_DKIM',
    'DOMAIN_SET_DMARC',
    'ORG_POLICY',
    'RBAC_ASSIGN',
  ]),
  targetId: z.string().trim().min(1).max(128),
  value: z.string().trim().max(320).optional(),
  accessLevel: z.enum(['FULL_ACCESS', 'SEND_AS', 'SEND_ON_BEHALF', 'READ_ONLY']).optional(),
  enforceMfa: z.boolean().optional(),
  retentionDays: z.number().int().min(30).max(3650).optional(),
  quotaMb: z.number().int().min(64).max(1024000).optional(),
  plan: z.enum(['STANDARD', 'ENTERPRISE', 'SOVEREIGN']).optional(),
  role: z.enum(['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER']).optional(),
});

export const AuthRouteActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('LOGIN'),
    organizationId: z.string().trim().min(1).max(128),
    email: EmailAddressSchema.transform((v) => v.toLowerCase()),
    password: z.string().min(1).max(1024),
  }),
  z.object({
    action: z.literal('VERIFY_MFA_CHALLENGE'),
    organizationId: z.string().trim().min(1).max(128),
    mfaToken: z.string().trim().min(10).max(4096),
    code: z.string().trim().min(6).max(32),
  }),
  z.object({
    action: z.literal('MFA_BEGIN_SETUP'),
    organizationId: z.string().trim().min(1).max(128),
  }),
  z.object({
    action: z.literal('MFA_CONFIRM_SETUP'),
    organizationId: z.string().trim().min(1).max(128),
    setupToken: z.string().trim().min(10).max(4096),
    totpCode: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit authenticator code'),
  }),
  z.object({
    action: z.literal('MFA_DISABLE'),
    organizationId: z.string().trim().min(1).max(128),
    code: z.string().trim().min(6).max(32).optional(),
    password: z.string().max(1024).optional(),
  }),
  z.object({
    action: z.literal('MFA_REGENERATE_CODES'),
    organizationId: z.string().trim().min(1).max(128),
    totpCode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code'),
  }),
  z.object({
    action: z.literal('LIST_SESSIONS'),
    organizationId: z.string().trim().min(1).max(128),
    userId: z.string().trim().min(1).max(128).optional(),
  }),
  z.object({
    action: z.literal('REVOKE_SESSION'),
    organizationId: z.string().trim().min(1).max(128),
    sessionId: z.string().trim().min(1).max(128),
  }),
  z.object({
    action: z.literal('REVOKE_OTHER_SESSIONS'),
    organizationId: z.string().trim().min(1).max(128),
  }),
  z.object({
    action: z.literal('SET_USER_STATUS'),
    organizationId: z.string().trim().min(1).max(128),
    targetUserId: z.string().trim().min(1).max(128),
    lifecycleAction: z.enum(['SUSPEND', 'ACTIVATE', 'UNLOCK', 'RESET_MFA']),
  }),
  z.object({
    action: z.literal('SWITCH_PERSONA'),
    organizationId: z.string().trim().min(1).max(128),
    userEmail: EmailAddressSchema.transform((v) => v.toLowerCase()),
  }),
  z.object({
    action: z.literal('SET_PASSWORD'),
    organizationId: z.string().trim().min(1).max(128),
    userEmail: EmailAddressSchema.transform((v) => v.toLowerCase()),
    newPassword: z.string().min(8).max(1024),
  }),
  z.object({
    action: z.literal('LOGOUT'),
    organizationId: z.string().trim().min(1).max(128).optional(),
  }),
  z.object({
    action: z.literal('SET_LOGIN_GATE'),
    organizationId: z.string().trim().min(1).max(128),
    enforceLoginGate: z.boolean(),
  }),
]);

export const RetentionPolicyCreateSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(2).max(120),
  retentionDays: z.coerce.number().int().min(1).max(3650),
  action: z.enum(['ARCHIVE', 'PERMANENT_DELETE', 'LEGAL_HOLD']),
  isDefault: z.boolean().default(false),
});

export const RetentionSweepSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  policyId: z.string().trim().min(1).max(128),
  dryRun: z.boolean().default(true),
});

export const EDiscoverySearchSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  query: z.string().trim().max(300).default(''),
  sender: z.string().trim().max(200).optional(),
  mailboxId: z.string().trim().max(128).optional(),
  folder: SystemFolderEnum.optional(),
  startDate: z.string().trim().max(40).optional(),
  endDate: z.string().trim().max(40).optional(),
  holdOnly: z.boolean().default(false),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  exportFormat: z.enum(['JSON', 'MBOX', 'EML', 'EML_ZIP']).default('JSON'),
  messageIds: z.array(z.string().trim().min(1).max(128)).max(250).optional(),
});

export const MailAssistRequestSchema = z
  .object({
    organizationId: z.string().trim().min(1).max(128),
    action: z.enum(['SUMMARIZE_THREAD', 'DRAFT_REPLY']),
    messageId: z.string().trim().min(1).max(128).optional(),
    locale: z.enum(['en', 'ar']).default('en'),
    tone: z.enum(['PROFESSIONAL', 'CONCISE', 'FRIENDLY', 'EXECUTIVE']).default('PROFESSIONAL'),
    replyMode: z.enum(['REPLY', 'REPLY_ALL', 'NEW']).default('REPLY'),
    instruction: z.string().trim().max(600).optional(),
    draftSubject: z.string().trim().max(300).optional(),
    draftRecipients: z.string().trim().max(400).optional(),
    senderName: z.string().trim().max(120).optional(),
  })
  .refine((data) => (data.action === 'SUMMARIZE_THREAD' ? Boolean(data.messageId) : true), {
    message: 'messageId is required for SUMMARIZE_THREAD',
    path: ['messageId'],
  });

export const TransportRuleSimulateSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  direction: z.enum(['INBOUND', 'OUTBOUND']),
  envelopeFrom: EmailAddressSchema.transform((v) => v.toLowerCase()),
  subject: z.string().trim().max(998),
  attachmentNames: z.array(z.string().trim().max(255)).max(20).default([]),
  spfResult: z.enum(['pass', 'fail', 'softfail', 'neutral', 'none']).default('pass'),
  dkimResult: z.enum(['pass', 'fail', 'softfail', 'neutral', 'none']).default('pass'),
  dmarcResult: z.enum(['pass', 'fail', 'softfail', 'neutral', 'none']).default('pass'),
});

export const MailWorkflowActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('SNOOZE_MESSAGE'),
    organizationId: z.string().trim().min(1).max(128),
    messageId: z.string().trim().min(1).max(128),
    snoozedUntilIso: z.string().min(10).max(64),
  }),
  z.object({
    action: z.literal('WAKE_SNOOZED'),
    organizationId: z.string().trim().min(1).max(128),
    messageId: z.string().trim().min(1).max(128).optional(),
  }),
  z.object({
    action: z.literal('SAVE_SEARCH_FILTER'),
    organizationId: z.string().trim().min(1).max(128),
    name: z.string().trim().min(1).max(80),
    query: z.string().trim().max(300).default(''),
    folder: SystemFolderEnum.optional(),
    unreadOnly: z.boolean().optional(),
    hasAttachments: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('DELETE_SEARCH_FILTER'),
    organizationId: z.string().trim().min(1).max(128),
    filterId: z.string().trim().min(1).max(128),
  }),
]);

export const MailboxTemplateUpsertSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  mailboxId: z.string().trim().min(1).max(128),
  kind: z.literal('MAILBOX_TEMPLATE'),
  templateId: z.string().trim().max(128).optional(),
  name: z.string().trim().min(1).max(100),
  subject: z.string().trim().max(400).default(''),
  bodyText: z.string().trim().min(1).max(50000),
  bodyHtml: z.string().max(100000).optional(),
});

export const DmarcRuaUploadSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  xmlContent: z.string().max(2_000_000).optional(),
  useSamplePreset: z.boolean().optional(),
  sampleDomain: z.string().trim().max(255).optional(),
});

export const CalendarSharePermissionSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  calendarId: z.string().trim().max(128).optional(),
  targetEmail: EmailAddressSchema.transform((v) => v.toLowerCase()),
  accessLevel: z.enum(['FREE_BUSY', 'READ_DETAILS', 'EDITOR', 'DELEGATE']),
});

export const CalendarFeedTokenSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  calendarId: z.string().trim().max(128).optional(),
  action: z.enum(['ENABLE', 'ROTATE', 'REVOKE']),
});




