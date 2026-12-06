import { z } from 'zod';

export const EmailAddressSchema = z
  .string()
  .trim()
  .min(3)
  .max(320)
  .email('Invalid email address format');

export const ComposeEmailSchema = z.object({
  organizationId: z.string().min(1),
  fromMailboxId: z.string().min(1),
  to: z.array(EmailAddressSchema).min(1, 'At least one To recipient is required'),
  cc: z.array(EmailAddressSchema).default([]),
  bcc: z.array(EmailAddressSchema).default([]),
  subject: z.string().trim().min(1, 'Subject is required').max(998),
  bodyText: z.string().min(1, 'Message body cannot be empty'),
  bodyHtml: z.string().optional(),
  importance: z.enum(['LOW', 'NORMAL', 'HIGH']).default('NORMAL'),
  inReplyTo: z.string().optional(),
  attachments: z
    .array(
      z.object({
        filename: z.string().min(1).max(255),
        contentType: z.string().min(1),
        sizeBytes: z.number().int().nonnegative().max(25 * 1024 * 1024),
      })
    )
    .default([]),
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
  attendeeEmails: z.array(EmailAddressSchema).default([]),
});

export const CreateTaskSchema = z.object({
  organizationId: z.string().min(1),
  title: z.string().trim().min(2).max(240),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  dueDate: z.string().min(8),
  listName: z.string().trim().min(1).default('Work'),
});

export const CreateTransportRuleSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string().trim().min(3).max(140),
  direction: z.enum(['INBOUND', 'OUTBOUND', 'ALL']),
  priority: z.number().int().min(1).max(1000).default(10),
  conditionSummary: z.string().trim().min(3),
  actionSummary: z.string().trim().min(3),
});

export type ComposeEmailInput = z.infer<typeof ComposeEmailSchema>;
export type SmtpIngestRequestInput = z.infer<typeof SmtpIngestRequestSchema>;
export type CreateMailboxInput = z.infer<typeof CreateMailboxSchema>;
export type CreateCalendarEventInput = z.infer<typeof CreateCalendarEventSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type CreateTransportRuleInput = z.infer<typeof CreateTransportRuleSchema>;
