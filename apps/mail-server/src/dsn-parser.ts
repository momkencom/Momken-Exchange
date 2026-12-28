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

  const parsed = await simpleParser(Buffer.from(raw, 'utf8'));
  const statusPart = parsed.attachments.find(
    (attachment) => attachment.contentType.toLowerCase() === 'message/delivery-status'
  );
  if (!statusPart) {
    throw new Error('Malformed delivery-status report: missing message/delivery-status part.');
  }

  const statusText = statusPart.content.toString('utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = statusText.split(/\n[ \t]*\n/).map((block) => block.trim()).filter(Boolean);
  if (blocks.length < 2) {
    throw new Error('Malformed delivery-status report: missing per-recipient status blocks.');
  }

  const messageFields = unfoldFields(blocks[0]);
  const recipients = blocks.slice(1).map(parseRecipientBlock);
  const originalMessage = parsed.attachments.find(
    (attachment) => attachment.contentType.toLowerCase() === 'message/rfc822'
  );
  let originalMessageId: string | undefined;
  if (originalMessage) {
    const original = await simpleParser(originalMessage.content);
    originalMessageId = original.messageId || undefined;
  }

  return {
    reportingMta: messageFields.get('reporting-mta'),
    originalEnvelopeId: messageFields.get('original-envelope-id'),
    originalMessageId,
    recipients,
  };
}
