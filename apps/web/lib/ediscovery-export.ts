import crypto from 'node:crypto';

export interface EDiscoveryExportMessage {
  id: string;
  internetMessageId: string;
  inReplyTo?: string | null;
  threadId: string;
  mailboxAddress: string;
  mailboxDisplayName: string;
  litigationHold: boolean;
  folder: string;
  fromAddress: string;
  fromName?: string | null;
  toAddresses: string[];
  ccAddresses: string[];
  subject: string;
  bodyText: string;
  bodyHtml?: string | null;
  receivedAt: Date | string;
  spfResult: string;
  dkimResult: string;
  dmarcResult: string;
  attachments: Array<{
    filename: string;
    contentType: string;
    sizeBytes: number;
  }>;
}

export function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function encodeMimeHeader(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (!clean) return '';
  if (/^[\x20-\x7e]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

export function sanitizeArchiveFilename(raw: string, fallback = 'message'): string {
  const cleaned = raw
    .replace(/\.\.+/g, '-')
    .replace(/[\r\n\0/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

function wrapBase64(input: string): string {
  const b64 = Buffer.from(input, 'utf8').toString('base64');
  return b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

function formatAddressHeader(address: string, name?: string | null): string {
  const cleanAddr = sanitizeHeaderValue(address);
  const cleanName = name ? sanitizeHeaderValue(name) : '';
  if (!cleanName || cleanName.toLowerCase() === cleanAddr.toLowerCase()) {
    return `<${cleanAddr}>`;
  }
  return `${encodeMimeHeader(cleanName)} <${cleanAddr}>`;
}

function formatUtcRfc2822Date(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return new Date().toUTCString();
  }
  return date.toUTCString();
}

function formatMboxAsctime(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  const d = Number.isNaN(date.getTime()) ? new Date() : date;
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayName = days[d.getUTCDay()];
  const monthName = months[d.getUTCMonth()];
  const dayNum = String(d.getUTCDate()).padStart(2, ' ');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dayName} ${monthName} ${dayNum} ${hh}:${mm}:${ss} ${yyyy}`;
}

export function formatMessageAsEml(msg: EDiscoveryExportMessage): string {
  const boundary = `----=_Vanguard_${crypto.createHash('sha1').update(msg.id).digest('hex').slice(0, 18)}`;
  const msgId = sanitizeHeaderValue(msg.internetMessageId || `<${msg.id}@vanguard-exchange.local>`);
  const domain = msg.mailboxAddress.split('@')[1] || 'vanguard-exchange.local';

  const headers: string[] = [
    `Date: ${formatUtcRfc2822Date(msg.receivedAt)}`,
    `From: ${formatAddressHeader(msg.fromAddress, msg.fromName)}`,
    `To: ${msg.toAddresses.length > 0 ? msg.toAddresses.map((a) => `<${sanitizeHeaderValue(a)}>`).join(', ') : `<${sanitizeHeaderValue(msg.mailboxAddress)}>`}`,
  ];

  if (msg.ccAddresses.length > 0) {
    headers.push(`Cc: ${msg.ccAddresses.map((a) => `<${sanitizeHeaderValue(a)}>`).join(', ')}`);
  }

  headers.push(
    `Subject: ${encodeMimeHeader(msg.subject || '(No Subject)')}`,
    `Message-ID: ${msgId}`,
    ...(msg.inReplyTo ? [`In-Reply-To: ${sanitizeHeaderValue(msg.inReplyTo)}`] : []),
    `Thread-Index: ${sanitizeHeaderValue(msg.threadId)}`,
    `Authentication-Results: ${sanitizeHeaderValue(domain)}; spf=${sanitizeHeaderValue(msg.spfResult)}; dkim=${sanitizeHeaderValue(msg.dkimResult)}; dmarc=${sanitizeHeaderValue(msg.dmarcResult)}`,
    `X-Vanguard-Mailbox: ${sanitizeHeaderValue(msg.mailboxAddress)}`,
    `X-Vanguard-Folder: ${sanitizeHeaderValue(msg.folder)}`,
    `X-Vanguard-Litigation-Hold: ${msg.litigationHold ? 'true' : 'false'}`
  );

  if (msg.attachments.length > 0) {
    headers.push(
      `X-Vanguard-Attachments: ${msg.attachments
        .map((a) => `${sanitizeHeaderValue(a.filename)} (${a.contentType}, ${a.sizeBytes}B)`)
        .join('; ')}`
    );
  }

  headers.push('MIME-Version: 1.0');

  const plainBody = msg.bodyText || '';
  const htmlBody = msg.bodyHtml?.trim();

  if (htmlBody) {
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    const parts = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="utf-8"',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(plainBody),
      `--${boundary}`,
      'Content-Type: text/html; charset="utf-8"',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(htmlBody),
      `--${boundary}--`,
    ];
    return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}\r\n`;
  }

  headers.push('Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: base64');
  return `${headers.join('\r\n')}\r\n\r\n${wrapBase64(plainBody)}\r\n`;
}

function escapeMboxFromLines(rawRfc822: string): string {
  // RFC 4155 mboxrd quoting: prepend '>' to any line starting with zero or more '>' followed by 'From '
  return rawRfc822
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => (/^>*From /.test(line) ? `>${line}` : line))
    .join('\n');
}

export function formatMessagesAsMbox(messages: EDiscoveryExportMessage[]): string {
  if (messages.length === 0) return '';
  return messages
    .map((msg) => {
      const envelopeFrom = sanitizeHeaderValue(msg.fromAddress).replace(/\s+/g, '') || 'MAILER-DAEMON';
      const separator = `From ${envelopeFrom} ${formatMboxAsctime(msg.receivedAt)}`;
      const escapedBody = escapeMboxFromLines(formatMessageAsEml(msg)).trimEnd();
      return `${separator}\n${escapedBody}\n`;
    })
    .join('\n');
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getUTCFullYear());
  const dosTime =
    ((date.getUTCHours() & 0x1f) << 11) |
    ((date.getUTCMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getUTCSeconds() / 2)) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getUTCMonth() + 1) & 0x0f) << 5) |
    (date.getUTCDate() & 0x1f);
  return { dosTime, dosDate };
}

export function buildZipArchive(entries: Array<{ name: string; content: string | Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  const now = new Date();
  const { dosTime, dosDate } = toDosTimeDate(now);

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.isBuffer(entry.content)
      ? entry.content
      : Buffer.from(entry.content, 'utf8');
    const crc = computeCrc32(dataBuf);

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed 2.0
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(0, 8); // compression method: store
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, dataBuf);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(0, 10); // store
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, eocd]);
}
