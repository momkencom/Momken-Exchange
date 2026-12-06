import crypto from 'node:crypto';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import type {
  EmailAddressInfo,
  IngestedEmailEnvelope,
  ParsedAttachmentPayload,
} from '../../../packages/types/src/index';
import {
  buildSnippet,
  computeThreadKey,
  evaluateSmtpAuthentication,
  evaluateTransportRules,
  isDangerousAttachment,
  normalizeEmailAddress,
  resolveTenantRecipients,
  sanitizeAttachmentFilename,
  type TenantDomainLookupEntry,
  type TransportRuleDescriptor,
} from '../../../packages/mail-core/src/index';

export interface ParseRawMimeParams {
  rawMime: Buffer | string;
  envelopeFrom: string;
  envelopeTo: string[];
  remoteIp: string;
  heloHost: string;
  tenantDirectory: TenantDomainLookupEntry[];
  transportRules?: TransportRuleDescriptor[];
  requiredOrganizationId?: string;
}

function extractAddressList(field?: AddressObject | AddressObject[]): EmailAddressInfo[] {
  if (!field) return [];
  const objects = Array.isArray(field) ? field : [field];
  const results: EmailAddressInfo[] = [];
  for (const obj of objects) {
    for (const entry of obj.value ?? []) {
      if (entry.address) {
        results.push({
          address: normalizeEmailAddress(entry.address),
          name: entry.name?.trim() || undefined,
        });
      }
    }
  }
  return results;
}

function normalizeHeaders(parsed: ParsedMail): Record<string, string> {
  const result: Record<string, string> = {};
  parsed.headers.forEach((value, key) => {
    const lowerKey = key.toLowerCase();
    if (typeof value === 'string') {
      result[lowerKey] = value;
    } else if (Array.isArray(value)) {
      result[lowerKey] = value.map(String).join(', ');
    } else if (value && typeof value === 'object' && 'text' in value) {
      result[lowerKey] = String((value as { text?: string }).text ?? '');
    } else if (value !== undefined && value !== null) {
      result[lowerKey] = String(value);
    }
  });
  return result;
}

export class MimeIngestionRejectedError extends Error {
  constructor(
    public readonly smtpCode: number,
    message: string
  ) {
    super(message);
    this.name = 'MimeIngestionRejectedError';
  }
}

export async function parseAndPrepareEmailEnvelope(
  params: ParseRawMimeParams
): Promise<IngestedEmailEnvelope> {
  const rawBuffer = Buffer.isBuffer(params.rawMime)
    ? params.rawMime
    : Buffer.from(params.rawMime, 'utf8');

  const resolution = resolveTenantRecipients(
    params.envelopeTo,
    params.tenantDirectory,
    params.requiredOrganizationId
  );

  if (resolution.accepted.length === 0 || !resolution.organizationId) {
    const firstReject = resolution.rejected[0];
    throw new MimeIngestionRejectedError(
      firstReject?.smtpCode ?? 550,
      firstReject?.reason ?? '5.1.1 No valid tenant recipients accepted.'
    );
  }

  const parsed = await simpleParser(rawBuffer);
  const headers = normalizeHeaders(parsed);

  const fromList = extractAddressList(parsed.from);
  const headerFrom: EmailAddressInfo = fromList[0] ?? {
    address: normalizeEmailAddress(params.envelopeFrom),
  };

  const toList = extractAddressList(parsed.to);
  const ccList = extractAddressList(parsed.cc);
  const bccList = extractAddressList(parsed.bcc);
  const replyToList = extractAddressList(parsed.replyTo);

  const references = Array.isArray(parsed.references)
    ? parsed.references.map((r) => r.trim()).filter(Boolean)
    : typeof parsed.references === 'string'
      ? parsed.references.split(/\s+/).filter(Boolean)
      : [];

  const attachments: ParsedAttachmentPayload[] = (parsed.attachments ?? []).map((att) => {
    const cleanName = sanitizeAttachmentFilename(att.filename ?? 'attachment.bin');
    const dangerous = isDangerousAttachment(cleanName);
    const sha256 = crypto.createHash('sha256').update(att.content).digest('hex');
    return {
      filename: cleanName,
      contentType: att.contentType || 'application/octet-stream',
      sizeBytes: att.size ?? att.content.length,
      contentId: att.cid || undefined,
      isInline: att.contentDisposition === 'inline',
      sha256,
      scanStatus: dangerous ? 'QUARANTINED' : 'CLEAN',
      contentBase64: att.content.toString('base64'),
    };
  });

  const hasDangerous = attachments.some((a) => a.scanStatus === 'QUARANTINED');
  const bodyText = (parsed.text ?? '').trim() || '(Empty plain-text body)';
  const bodyHtml =
    typeof parsed.html === 'string' && parsed.html.trim().length > 0
      ? parsed.html
      : `<p>${bodyText.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}</p>`;

  const rawSubject = (parsed.subject ?? '(No Subject)').trim();
  const authSignals = evaluateSmtpAuthentication({
    headers,
    envelopeFrom: params.envelopeFrom,
    headerFromAddress: headerFrom.address,
    hasDangerousAttachment: hasDangerous,
    subject: rawSubject,
    bodyText,
  });

  const ruleOutcome = evaluateTransportRules({
    subject: rawSubject,
    senderAddress: headerFrom.address,
    authSignals,
    direction: 'INBOUND',
    rules: params.transportRules ?? [],
  });

  if (ruleOutcome.rejected) {
    throw new MimeIngestionRejectedError(
      550,
      `5.7.1 ${ruleOutcome.rejectReason ?? 'Blocked by organization transport rule'}`
    );
  }

  const internetMessageId =
    parsed.messageId?.trim() || `<${crypto.randomUUID()}@mx.vanguard-exchange.local>`;

  const rawMimeSha256 = crypto.createHash('sha256').update(rawBuffer).digest('hex');

  return {
    ingestionId: `ing_${crypto.randomUUID()}`,
    receivedAtIso: new Date().toISOString(),
    organizationId: resolution.organizationId,
    targetMailboxIds: Array.from(new Set(resolution.accepted.map((a) => a.mailboxId))),
    targetAddresses: resolution.accepted.map((a) => a.address),
    envelopeFrom: normalizeEmailAddress(params.envelopeFrom),
    envelopeTo: params.envelopeTo.map(normalizeEmailAddress),
    remoteIp: params.remoteIp,
    heloHost: params.heloHost,
    internetMessageId,
    inReplyTo: parsed.inReplyTo?.trim() || undefined,
    references,
    threadKey: computeThreadKey(ruleOutcome.subject, parsed.inReplyTo, references),
    from: headerFrom,
    to: toList.length > 0 ? toList : resolution.accepted.map((a) => ({ address: a.address })),
    cc: ccList,
    bcc: bccList,
    replyTo: replyToList[0],
    subject: ruleOutcome.subject,
    snippet: buildSnippet(bodyText),
    bodyText,
    bodyHtml,
    sizeBytes: rawBuffer.length,
    attachments,
    headers,
    authSignals,
    appliedTransportRules: ruleOutcome.appliedRuleNames,
    targetFolder: ruleOutcome.targetFolder,
    rawMimeSha256,
  };
}
