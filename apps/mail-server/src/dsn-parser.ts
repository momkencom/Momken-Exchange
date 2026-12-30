import { simpleParser } from 'mailparser';

export type DsnAction = 'failed' | 'delayed' | 'delivered' | 'relayed' | 'expanded';

export interface DsnRecipientStatus {
  finalRecipient: string;
  originalRecipient?: string;
  action: DsnAction;
  status: string;
  remoteMta?: string;
  diagnosticCode?: string;
}

export interface DeliveryStatusNotification {
  reportingMta?: string;
  originalEnvelopeId?: string;
  originalMessageId?: string;
  recipients: DsnRecipientStatus[];
}

function unfoldFields(block: string): Map<string, string> {
  const fields = new Map<string, string>();
  let currentName: string | undefined;
  for (const line of block.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')) {
    if (/^[ \t]/.test(line) && currentName) {
      fields.set(currentName, `${fields.get(currentName) ?? ''} ${line.trim()}`.trim());
      continue;
    }
    const separator = line.indexOf(':');
    if (separator <= 0) {
      currentName = undefined;
      continue;
    }
    currentName = line.slice(0, separator).trim().toLowerCase();
    fields.set(currentName, line.slice(separator + 1).trim());
  }
  return fields;
}

function recipientValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const separator = value.indexOf(';');
  return (separator >= 0 ? value.slice(separator + 1) : value).trim().toLowerCase() || undefined;
}

function parseRecipientBlock(block: string): DsnRecipientStatus {
  const fields = unfoldFields(block);
  const finalRecipient = recipientValue(fields.get('final-recipient'));
  const action = fields.get('action')?.toLowerCase() as DsnAction | undefined;
  const status = fields.get('status');
  const allowedActions = new Set<DsnAction>(['failed', 'delayed', 'delivered', 'relayed', 'expanded']);

  if (!finalRecipient || !action || !allowedActions.has(action) || !status || !/^[245]\.\d{1,3}\.\d{1,3}$/.test(status)) {
    throw new Error('Malformed delivery-status recipient block: missing required Action or Status, or invalid Final-Recipient.');
  }

  return {
    finalRecipient,
    originalRecipient: recipientValue(fields.get('original-recipient')),
    action,
    status,
    remoteMta: fields.get('remote-mta'),
    diagnosticCode: fields.get('diagnostic-code'),
  };
}

function decodePartBody(body: string, transferEncoding: string | undefined): Buffer {
  const normalized = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n$/, '');
  if (transferEncoding?.toLowerCase() === 'base64') {
    return Buffer.from(normalized.replace(/\s+/g, ''), 'base64');
  }
  if (transferEncoding?.toLowerCase() === 'quoted-printable') {
    const decoded = normalized
      .replace(/=\n/g, '')
      .replace(/=([0-9a-f]{2})/gi, (_match, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(decoded, 'binary');
  }
  return Buffer.from(normalized, 'utf8');
}

function extractReportParts(raw: string, boundary: string): Array<{ contentType: string; body: Buffer }> {
  const escapedBoundary = boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return raw.split(new RegExp(`--${escapedBoundary}(?:--)?[ \\t]*(?:\\r?\\n|$)`))
    .slice(1)
    .map((part) => {
      const normalized = part.replace(/^\r?\n/, '').replace(/\r?\n--?\s*$/, '');
      const separator = normalized.search(/\r?\n\r?\n/);
      if (separator < 0) return null;
      const headersText = normalized.slice(0, separator);
      const bodyText = normalized.slice(separator).replace(/^\r?\n\r?\n/, '');
      const headers = unfoldFields(headersText);
      const contentType = (headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
      return {
        contentType,
        body: decodePartBody(bodyText, headers.get('content-transfer-encoding')),
      };
    })
    .filter((part): part is { contentType: string; body: Buffer } => Boolean(part));
}

/**
 * Parse an RFC 3464 multipart/report. Ordinary mail is ignored (null); a message
 * declaring itself to be a delivery-status report but containing invalid
 * status blocks is rejected so callers cannot silently mark it as delivered.
 */
export async function parseDeliveryStatusNotification(
  rawMime: Buffer | string
): Promise<DeliveryStatusNotification | null> {
  const raw = Buffer.isBuffer(rawMime) ? rawMime.toString('utf8') : rawMime;
  const contentTypeHeader = raw.match(/^content-type:[^\r\n]*(?:\r?\n[ \t]+[^\r\n]*)*/im)?.[0] ?? '';
  if (!/multipart\/report\b/i.test(contentTypeHeader) || !/report-type\s*=\s*["']?delivery-status\b/i.test(contentTypeHeader)) {
    return null;
  }

  const boundary = contentTypeHeader.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundary) {
    throw new Error('Malformed delivery-status report: multipart boundary is missing.');
  }
  const parts = extractReportParts(raw, boundary[1] ?? boundary[2]);
  const statusPart = parts.find((part) => part.contentType === 'message/delivery-status');
  if (!statusPart) {
    throw new Error('Malformed delivery-status report: missing message/delivery-status part.');
  }

  const statusText = statusPart.body.toString('utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = statusText.split(/\n[ \t]*\n/).map((block) => block.trim()).filter(Boolean);
  if (blocks.length < 2) {
    throw new Error('Malformed delivery-status report: missing per-recipient status blocks.');
  }

  const messageFields = unfoldFields(blocks[0]);
  const recipients = blocks.slice(1).map(parseRecipientBlock);
  const originalMessage = parts.find((part) => part.contentType === 'message/rfc822');
  let originalMessageId: string | undefined;
  if (originalMessage) {
    const parsedOriginal = await simpleParser(originalMessage.body);
    originalMessageId = parsedOriginal.messageId || undefined;
  }

  return {
    reportingMta: messageFields.get('reporting-mta'),
    originalEnvelopeId: messageFields.get('original-envelope-id'),
    originalMessageId,
    recipients,
  };
}


export interface DsnDeliveryCandidate {
  id: string;
  recipientAddress: string;
}

export interface CorrelatedDsnRecipient {
  deliveryId: string;
  recipient: DsnRecipientStatus;
}

/**
 * Correlate only on the per-recipient ENVID generated by our outbound queue
 * and a recipient address match. A Message-ID-only match is deliberately not
 * accepted because one message can have multiple independent delivery rows.
 * This function does not authenticate the reporting MTA.
 */
export function correlateDsnRecipients(
  report: DeliveryStatusNotification,
  candidates: DsnDeliveryCandidate[]
): { matched: CorrelatedDsnRecipient[]; unmatched: DsnRecipientStatus[] } {
  if (!report.originalEnvelopeId) {
    return { matched: [], unmatched: [...report.recipients] };
  }

  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const matched: CorrelatedDsnRecipient[] = [];
  const unmatched: DsnRecipientStatus[] = [];

  for (const recipient of report.recipients) {
    const candidate = byId.get(report.originalEnvelopeId);
    const finalAddress = recipient.finalRecipient.trim().toLowerCase();
    const originalAddress = recipient.originalRecipient?.trim().toLowerCase();
    const expectedAddress = candidate?.recipientAddress.trim().toLowerCase();
    if (
      candidate &&
      expectedAddress &&
      (finalAddress === expectedAddress || originalAddress === expectedAddress)
    ) {
      matched.push({ deliveryId: candidate.id, recipient });
    } else {
      unmatched.push(recipient);
    }
  }

  return { matched, unmatched };
}
