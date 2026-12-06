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
    bodyText: z.string().default(''),
    bodyHtml: z.string().optional(),
    importance: z.enum(['LOW', 'NORMAL', 'HIGH']).default('NORMAL'),
    inReplyTo: z.string().optional(),
    scheduledAt: z.string().optional(),
    readReceiptRequested: z.boolean().default(false),
    appendSignature: z.boolean().default(true),
    attachments: z
      .array(
        z.object({
          filename: z.string().min(1).max(255),
          contentType: z.string().min(1),
          sizeBytes: z.number().int().nonnegative().max(25 * 1024 * 1024),
        })
      )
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
