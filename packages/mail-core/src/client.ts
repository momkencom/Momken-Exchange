import type {
  CalendarEventView,
  ContactView,
  DomainRecordSummary,
  EmailImportance,
  EmailMessageView,
  RecurrenceFrequency,
  SystemFolderType,
} from '../../types/src/index';

export function normalizeEmailAddress(raw: string): string {
  return raw.trim().toLowerCase();
}

export interface FreeBusyConflict {
  attendeeEmail: string;
  conflictingEventId: string;
  conflictingEventTitle: string;
  startAt: string;
  endAt: string;
}

export function checkCalendarFreeBusyConflicts(params: {
  startAt: string;
  endAt: string;
  attendeeEmails: string[];
  roomAddress?: string;
  existingEvents: CalendarEventView[];
  excludeEventId?: string;
}): FreeBusyConflict[] {
  const reqStart = Date.parse(params.startAt);
  const reqEnd = Date.parse(params.endAt);
  if (Number.isNaN(reqStart) || Number.isNaN(reqEnd) || reqEnd <= reqStart) {
    return [];
  }

  const checkTargets = new Set(
    [...params.attendeeEmails, ...(params.roomAddress ? [params.roomAddress] : [])]
      .map((e) => normalizeEmailAddress(e))
      .filter(Boolean)
  );
  if (checkTargets.size === 0) return [];

  const conflicts: FreeBusyConflict[] = [];
  for (const evt of params.existingEvents) {
    if (params.excludeEventId && evt.id === params.excludeEventId) continue;
    if (evt.showAs === 'FREE') continue;

    const evtStart = Date.parse(evt.startAt);
    const evtEnd = Date.parse(evt.endAt);
    if (Number.isNaN(evtStart) || Number.isNaN(evtEnd)) continue;

    const overlaps = reqStart < evtEnd && reqEnd > evtStart;
    if (!overlaps) continue;

    for (const att of evt.attendees) {
      if (att.responseStatus === 'DECLINED') continue;
      const addr = normalizeEmailAddress(att.email);
      if (checkTargets.has(addr)) {
        conflicts.push({
          attendeeEmail: addr,
          conflictingEventId: evt.id,
          conflictingEventTitle: evt.title,
          startAt: evt.startAt,
          endAt: evt.endAt,
        });
      }
    }
  }

  return conflicts;
}

function formatIcsUtcStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '20261207T090000Z';
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function generateIcsEvent(event: CalendarEventView): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Vanguard Exchange//Enterprise Calendar 1.0//EN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@vanguard-exchange.local`,
    `DTSTAMP:${formatIcsUtcStamp(event.startAt)}`,
    `DTSTART:${formatIcsUtcStamp(event.startAt)}`,
    `DTEND:${formatIcsUtcStamp(event.endAt)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `LOCATION:${escapeIcsText(event.location)}`,
    `ORGANIZER:mailto:${event.organizerEmail}`,
  ];

  if (event.description) {
    lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  }
  if (event.recurrence && event.recurrence !== 'NONE') {
    lines.push(`RRULE:FREQ=${event.recurrence};COUNT=10`);
  }
  for (const att of event.attendees) {
    lines.push(`ATTENDEE;CN=${escapeIcsText(att.displayName)}:mailto:${att.email}`);
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

export interface AdvancedMailFilter {
  folder: SystemFolderType;
  customFolderName?: string;
  mailboxId: string | 'ALL';
  listFilter: 'ALL' | 'UNREAD' | 'FLAGGED';
  searchQuery?: string;
  hasAttachmentsOnly?: boolean;
  importance?: EmailImportance | 'ALL';
  category?: string | 'ALL';
  beforeDate?: string;
  afterDate?: string;
}

export interface ParsedSearchQuery {
  freeText: string;
  from?: string;
  to?: string;
  subject?: string;
  hasAttachment?: boolean;
  isUnread?: boolean;
  isRead?: boolean;
  isFlagged?: boolean;
  importance?: EmailImportance;
  category?: string;
  beforeDate?: number;
  afterDate?: number;
}

export function parseEmailSearchQuery(query: string): ParsedSearchQuery {
  const result: ParsedSearchQuery = { freeText: '' };
  const tokens = query.trim().split(/\s+/);
  const freeTextTokens: string[] = [];

  for (const token of tokens) {
    if (!token) continue;
    const lower = token.toLowerCase();

    if (lower.startsWith('from:')) {
      result.from = token.slice(5).trim().toLowerCase();
    } else if (lower.startsWith('to:')) {
      result.to = token.slice(3).trim().toLowerCase();
    } else if (lower.startsWith('subject:')) {
      result.subject = token.slice(8).trim().toLowerCase();
    } else if (lower === 'has:attachment' || lower === 'has:attachments') {
      result.hasAttachment = true;
    } else if (lower === 'is:unread') {
      result.isUnread = true;
    } else if (lower === 'is:read') {
      result.isRead = true;
    } else if (lower === 'is:flagged') {
      result.isFlagged = true;
    } else if (lower.startsWith('importance:')) {
      const imp = token.slice(11).toUpperCase();
      if (imp === 'HIGH' || imp === 'LOW' || imp === 'NORMAL') {
        result.importance = imp as EmailImportance;
      }
    } else if (lower.startsWith('category:')) {
      result.category = token.slice(9).trim().toLowerCase();
    } else if (lower.startsWith('before:')) {
      const ts = Date.parse(token.slice(7));
      if (!Number.isNaN(ts)) result.beforeDate = ts;
    } else if (lower.startsWith('after:')) {
      const ts = Date.parse(token.slice(6));
      if (!Number.isNaN(ts)) result.afterDate = ts;
    } else {
      freeTextTokens.push(token);
    }
  }

  result.freeText = freeTextTokens.join(' ').trim().toLowerCase();
  return result;
}

export function filterMessagesAdvanced(
  messages: EmailMessageView[],
  filter: AdvancedMailFilter
): EmailMessageView[] {
  const q = (filter.searchQuery ?? '').trim();

  return messages.filter((msg) => {
    if (filter.customFolderName) {
      if (msg.folder !== 'CUSTOM' || msg.customFolderName !== filter.customFolderName) return false;
    } else if (msg.folder !== filter.folder) {
      return false;
    }

    if (filter.mailboxId !== 'ALL' && msg.mailboxId !== filter.mailboxId) return false;
    if (filter.listFilter === 'UNREAD' && msg.isRead) return false;
    if (filter.listFilter === 'FLAGGED' && !msg.isFlagged) return false;
    if (filter.hasAttachmentsOnly && !msg.hasAttachments) return false;
    if (filter.importance && filter.importance !== 'ALL' && msg.importance !== filter.importance) {
      return false;
    }
    if (filter.category && filter.category !== 'ALL' && !msg.categories.includes(filter.category)) {
      return false;
    }

    if (filter.beforeDate) {
      const limit = Date.parse(filter.beforeDate);
      const msgTs = Date.parse(msg.receivedAt);
      if (!Number.isNaN(limit) && !Number.isNaN(msgTs) && msgTs >= limit) return false;
    }

    if (filter.afterDate) {
      const limit = Date.parse(filter.afterDate);
      const msgTs = Date.parse(msg.receivedAt);
      if (!Number.isNaN(limit) && !Number.isNaN(msgTs) && msgTs <= limit) return false;
    }

    if (q) {
      const parsed = parseEmailSearchQuery(q);

      if (parsed.from) {
        const fromMatches =
          msg.fromAddress.toLowerCase().includes(parsed.from) ||
          msg.fromName.toLowerCase().includes(parsed.from);
        if (!fromMatches) return false;
      }

      if (parsed.to) {
        const toMatches = msg.to.some(
          (r) =>
            r.address.toLowerCase().includes(parsed.to!) ||
            (r.name ?? '').toLowerCase().includes(parsed.to!)
        );
        if (!toMatches) return false;
      }

      if (parsed.subject) {
        if (!msg.subject.toLowerCase().includes(parsed.subject)) return false;
      }

      if (parsed.hasAttachment !== undefined) {
        if (msg.hasAttachments !== parsed.hasAttachment) return false;
      }

      if (parsed.isUnread !== undefined) {
        if (msg.isRead === parsed.isUnread) return false;
      }

      if (parsed.isRead !== undefined) {
        if (msg.isRead !== parsed.isRead) return false;
      }

      if (parsed.isFlagged !== undefined) {
        if (msg.isFlagged !== parsed.isFlagged) return false;
      }

      if (parsed.importance) {
        if (msg.importance !== parsed.importance) return false;
      }

      if (parsed.category) {
        const hasCategory = msg.categories.some((c) =>
          c.toLowerCase().includes(parsed.category!)
        );
        if (!hasCategory) return false;
      }

      if (parsed.beforeDate) {
        const msgTs = Date.parse(msg.receivedAt);
        if (!Number.isNaN(msgTs) && msgTs >= parsed.beforeDate) return false;
      }

      if (parsed.afterDate) {
        const msgTs = Date.parse(msg.receivedAt);
        if (!Number.isNaN(msgTs) && msgTs <= parsed.afterDate) return false;
      }

      if (parsed.freeText) {
        const hay = `${msg.subject} ${msg.fromName} ${msg.fromAddress} ${msg.snippet} ${msg.bodyText} ${msg.internetMessageId} ${msg.categories.join(' ')}`.toLowerCase();
        if (!hay.includes(parsed.freeText)) return false;
      }
    }

    return true;
  });
}

// ============================================================================
// SAFE EMAIL HTML SANITIZER (Strict Allowlist — Zero Script/Handler Execution)
// ============================================================================

const ALLOWED_HTML_TAGS = new Set([
  'p',
  'br',
  'div',
  'span',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'blockquote',
  'pre',
  'code',
  'ul',
  'ol',
  'li',
  'a',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'img',
]);

const DROP_WITH_CONTENT_TAGS =
  /<\s*(script|style|iframe|object|embed|svg|math|form|noscript|template|head|title)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const VOID_HTML_TAGS = new Set(['br', 'hr', 'img']);

function sanitizeImageSrc(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    // Allow inline raster images up to ~2.8MB base64 length (~2MB binary)
    if (trimmed.length <= 2_900_000) {
      return trimmed;
    }
    return null;
  }
  if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeHref(raw: string): string | null {
  const decoded = raw
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .trim();
  const compact = decoded.replace(/[\u0000-\u0020]+/g, '');
  if (/^(https?:|mailto:)/i.test(compact)) {
    return decoded;
  }
  return null;
}

export function sanitizeEmailHtml(html: string): string {
  if (!html) return '';
  let output = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(DROP_WITH_CONTENT_TAGS, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|meta|link|base|input|button|textarea|select)\b[^>]*\/?>/gi, '');

  output = output.replace(/<(\/?)([a-z0-9-]+)([^>]*)>/gi, (_, closing: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_HTML_TAGS.has(tag)) {
      return '';
    }
    if (closing) {
      return VOID_HTML_TAGS.has(tag) ? '' : `</${tag}>`;
    }
    if (VOID_HTML_TAGS.has(tag)) {
      if (tag === 'img' && !closing) {
        const srcMatch =
          rawAttrs.match(/\bsrc\s*=\s*"([^"]*)"/i) ??
          rawAttrs.match(/\bsrc\s*=\s*'([^']*)'/i) ??
          rawAttrs.match(/\bsrc\s*=\s*([^\s"'=<>`]+)/i);
        const safeSrc = srcMatch ? sanitizeImageSrc(srcMatch[1]) : null;
        if (!safeSrc) return '';
        const altMatch =
          rawAttrs.match(/\balt\s*=\s*"([^"]*)"/i) ??
          rawAttrs.match(/\balt\s*=\s*'([^']*)'/i);
        const safeAlt = altMatch ? escapeHtmlAttr(altMatch[1].slice(0, 140)) : 'Inline image';
        return `<img src="${escapeHtmlAttr(safeSrc)}" alt="${safeAlt}" style="max-width:100%;height:auto;border-radius:8px;margin:6px 0;" />`;
      }
      return closing ? '' : `<${tag}>`;
    }
    const safeAttrs: string[] = [];
    if (tag === 'a') {
      const hrefMatch =
        rawAttrs.match(/\bhref\s*=\s*"([^"]*)"/i) ??
        rawAttrs.match(/\bhref\s*=\s*'([^']*)'/i) ??
        rawAttrs.match(/\bhref\s*=\s*([^\s"'=<>`]+)/i);
      const safeHref = hrefMatch ? sanitizeHref(hrefMatch[1]) : null;
      if (safeHref) {
        safeAttrs.push(`href="${escapeHtmlAttr(safeHref)}"`);
        safeAttrs.push('target="_blank"');
        safeAttrs.push('rel="noopener noreferrer"');
      }
    }
    const dirMatch = rawAttrs.match(/\bdir\s*=\s*["']?(ltr|rtl|auto)["']?/i);
    if (dirMatch) {
      safeAttrs.push(`dir="${dirMatch[1].toLowerCase()}"`);
    }
    if (tag === 'th' || tag === 'td') {
      const colspan = rawAttrs.match(/\bcolspan\s*=\s*["']?(\d{1,2})["']?/i);
      const rowspan = rawAttrs.match(/\browspan\s*=\s*["']?(\d{1,2})["']?/i);
      if (colspan) safeAttrs.push(`colspan="${colspan[1]}"`);
      if (rowspan) safeAttrs.push(`rowspan="${rowspan[1]}"`);
    }
    return safeAttrs.length > 0 ? `<${tag} ${safeAttrs.join(' ')}>` : `<${tag}>`;
  });

  return output.trim();
}

// ============================================================================
// RFC 5322 .EML MESSAGE EXPORTER
// ============================================================================

function formatAddressHeader(addr: { name?: string; address: string }): string {
  const safeAddr = addr.address.replace(/[\r\n<>]/g, '').trim();
  const safeName = (addr.name ?? '').replace(/[\r\n"]/g, '').trim();
  return safeName && safeName !== safeAddr ? `"${safeName}" <${safeAddr}>` : safeAddr;
}

export function buildEmlFromMessage(msg: EmailMessageView): string {
  const dateHeader = (() => {
    const d = new Date(msg.receivedAt);
    return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
  })();

  const headers = [
    `From: ${formatAddressHeader({ name: msg.fromName, address: msg.fromAddress })}`,
    `To: ${msg.to.map(formatAddressHeader).join(', ')}`,
    ...(msg.cc.length > 0 ? [`Cc: ${msg.cc.map(formatAddressHeader).join(', ')}`] : []),
    `Subject: ${msg.subject.replace(/[\r\n]+/g, ' ')}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${msg.internetMessageId.replace(/[\r\n]+/g, '')}`,
    ...(msg.inReplyTo ? [`In-Reply-To: ${msg.inReplyTo.replace(/[\r\n]+/g, '')}`] : []),
    `Authentication-Results: spf=${msg.spfResult}; dkim=${msg.dkimResult}; dmarc=${msg.dmarcResult}`,
    'MIME-Version: 1.0',
  ];

  const cleanHtml = msg.bodyHtml ? sanitizeEmailHtml(msg.bodyHtml) : '';
  if (cleanHtml) {
    const boundary = `----=_Vanguard_${msg.id.replace(/[^a-z0-9]/gi, '').slice(0, 16) || 'part'}`;
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    return [
      ...headers,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="utf-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      msg.bodyText || '',
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset="utf-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      cleanHtml,
      '',
      `--${boundary}--`,
      '',
    ].join('\r\n');
  }

  headers.push('Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: 8bit');
  return [...headers, '', msg.bodyText || '', ''].join('\r\n');
}

// ============================================================================
// RFC 5545 .ICS CALENDAR PARSER
// ============================================================================

export interface ParsedIcsEvent {
  title: string;
  description?: string;
  location: string;
  startAt: string;
  endAt: string;
  recurrence: RecurrenceFrequency;
  attendeeEmails: string[];
}

function unfoldRfcLines(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseIcsDateToIso(rawVal: string): string | null {
  const val = rawVal.trim();
  const dateOnly = val.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}T09:00:00.000Z`;
  }
  const dt = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (dt) {
    const iso = `${dt[1]}-${dt[2]}-${dt[3]}T${dt[4]}:${dt[5]}:${dt[6]}.000Z`;
    return Number.isNaN(Date.parse(iso)) ? null : iso;
  }
  const fallback = Date.parse(val);
  return Number.isNaN(fallback) ? null : new Date(fallback).toISOString();
}

export function parseIcsEvents(icsText: string, maxEvents = 50): ParsedIcsEvent[] {
  const lines = unfoldRfcLines(icsText);
  const events: ParsedIcsEvent[] = [];
  let current: {
    title?: string;
    description?: string;
    location?: string;
    startAt?: string;
    endAt?: string;
    recurrence: RecurrenceFrequency;
    attendeeEmails: string[];
  } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.toUpperCase() === 'BEGIN:VEVENT') {
      current = { recurrence: 'NONE', attendeeEmails: [] };
      continue;
    }
    if (trimmed.toUpperCase() === 'END:VEVENT') {
      if (current && current.title && current.startAt) {
        const endAt =
          current.endAt && Date.parse(current.endAt) > Date.parse(current.startAt)
            ? current.endAt
            : new Date(Date.parse(current.startAt) + 60 * 60 * 1000).toISOString();
        events.push({
          title: current.title.slice(0, 200),
          description: current.description?.slice(0, 2000),
          location: (current.location || 'Virtual / TBD').slice(0, 200),
          startAt: current.startAt,
          endAt,
          recurrence: current.recurrence,
          attendeeEmails: Array.from(new Set(current.attendeeEmails)).slice(0, 50),
        });
        if (events.length >= maxEvents) break;
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const keyPart = line.slice(0, colonIdx).toUpperCase();
    const key = keyPart.split(';')[0];
    const value = line.slice(colonIdx + 1).trim();

    if (key === 'SUMMARY') {
      current.title = unescapeIcsText(value);
    } else if (key === 'DESCRIPTION') {
      current.description = unescapeIcsText(value);
    } else if (key === 'LOCATION') {
      current.location = unescapeIcsText(value);
    } else if (key === 'DTSTART') {
      current.startAt = parseIcsDateToIso(value) ?? undefined;
    } else if (key === 'DTEND') {
      current.endAt = parseIcsDateToIso(value) ?? undefined;
    } else if (key === 'RRULE') {
      const freq = value.match(/FREQ=(DAILY|WEEKLY|MONTHLY)/i)?.[1]?.toUpperCase();
      if (freq === 'DAILY' || freq === 'WEEKLY' || freq === 'MONTHLY') {
        current.recurrence = freq;
      }
    } else if (key === 'ATTENDEE') {
      const email = value.replace(/^mailto:/i, '').trim().toLowerCase();
      if (email.includes('@')) {
        current.attendeeEmails.push(email);
      }
    }
  }

  return events;
}

// ============================================================================
// vCARD 3.0 / 4.0 SERIALIZER & PARSER (.VCF)
// ============================================================================

export interface ParsedVCard {
  displayName: string;
  email: string;
  phone: string;
  company: string;
  jobTitle: string;
  department: string;
}

function escapeVCardText(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

export function generateVCard(contact: ContactView): string {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVCardText(contact.displayName)}`,
    `N:${escapeVCardText(contact.displayName)};;;;`,
    `EMAIL;TYPE=INTERNET:${contact.email.replace(/[\r\n]/g, '')}`,
  ];
  if (contact.phone) {
    lines.push(`TEL;TYPE=WORK,VOICE:${contact.phone.replace(/[\r\n]/g, '')}`);
  }
  if (contact.company || contact.department) {
    lines.push(
      `ORG:${escapeVCardText(contact.company || '')};${escapeVCardText(contact.department || '')}`
    );
  }
  if (contact.jobTitle) {
    lines.push(`TITLE:${escapeVCardText(contact.jobTitle)}`);
  }
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function generateVCardBundle(contacts: ContactView[]): string {
  return contacts.map(generateVCard).join('\r\n') + (contacts.length > 0 ? '\r\n' : '');
}

export function parseVCards(vcfText: string, maxCards = 100): ParsedVCard[] {
  const lines = unfoldRfcLines(vcfText);
  const cards: ParsedVCard[] = [];
  let current: Partial<ParsedVCard> | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.toUpperCase() === 'BEGIN:VCARD') {
      current = {};
      continue;
    }
    if (trimmed.toUpperCase() === 'END:VCARD') {
      if (current && current.email && current.email.includes('@')) {
        const email = current.email.trim().toLowerCase();
        cards.push({
          displayName: (current.displayName || email.split('@')[0] || email).slice(0, 140),
          email: email.slice(0, 200),
          phone: (current.phone || '').slice(0, 60),
          company: (current.company || '').slice(0, 140),
          jobTitle: (current.jobTitle || '').slice(0, 140),
          department: (current.department || '').slice(0, 140),
        });
        if (cards.length >= maxCards) break;
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).split(';')[0].toUpperCase();
    const rawVal = line.slice(colonIdx + 1).trim();

    if (key === 'FN') {
      current.displayName = unescapeIcsText(rawVal);
    } else if (key === 'EMAIL' && !current.email) {
      current.email = rawVal.replace(/^mailto:/i, '').trim();
    } else if (key === 'TEL' && !current.phone) {
      current.phone = rawVal;
    } else if (key === 'TITLE') {
      current.jobTitle = unescapeIcsText(rawVal);
    } else if (key === 'ORG') {
      const parts = rawVal.split(';').map((p) => unescapeIcsText(p));
      current.company = parts[0] || '';
      current.department = parts[1] || '';
    }
  }

  return cards;
}

// ============================================================================
// DOMAIN DNS ZONE & CSV EXPORTERS
// ============================================================================

export function generateDomainBindZone(domain: DomainRecordSummary): string {
  const origin = domain.domainName.replace(/\.$/, '');
  const dkimValue = domain.dkimPublicKeyPreview?.startsWith('v=DKIM1')
    ? domain.dkimPublicKeyPreview
    : `v=DKIM1; k=rsa; p=${domain.dkimPublicKeyPreview || '<generate-dkim-key>'}`;
  return [
    `$ORIGIN ${origin}.`,
    `$TTL 3600`,
    `${origin}. IN MX 10 ${domain.mxTarget.replace(/\.$/, '')}.`,
    `${origin}. IN TXT "${domain.spfRecord.replace(/"/g, '\\"')}"`,
    `${domain.dkimSelector}._domainkey.${origin}. IN TXT "${dkimValue.replace(/"/g, '\\"')}"`,
    `_dmarc.${origin}. IN TXT "${domain.dmarcPolicy.replace(/"/g, '\\"')}"`,
    '',
  ].join('\n');
}

export function generateDomainDnsCsv(domain: DomainRecordSummary): string {
  const origin = domain.domainName.replace(/\.$/, '');
  const dkimValue = domain.dkimPublicKeyPreview?.startsWith('v=DKIM1')
    ? domain.dkimPublicKeyPreview
    : `v=DKIM1; k=rsa; p=${domain.dkimPublicKeyPreview || '<generate-dkim-key>'}`;
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [
    ['Type', 'Host', 'Priority', 'TTL', 'Value'],
    ['MX', origin, '10', '3600', domain.mxTarget],
    ['TXT', origin, '', '3600', domain.spfRecord],
    ['TXT', `${domain.dkimSelector}._domainkey.${origin}`, '', '3600', dkimValue],
    ['TXT', `_dmarc.${origin}`, '', '3600', domain.dmarcPolicy],
  ];
  return rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

// ============================================================================
// SAFE CSV FORMULA-NEUTRALIZING CELL ESCAPER
// ============================================================================

export function escapeCsvCell(value: unknown): string {
  const str = value == null ? '' : String(value);
  const sanitized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

// ============================================================================
// CALENDAR RECURRING EVENT EXPANSION FOR WEEKLY VIEWS
// ============================================================================

export interface CalendarOccurrenceView {
  occurrenceId: string;
  sourceEventId: string;
  event: CalendarEventView;
  startAt: string;
  endAt: string;
  isRecurringInstance: boolean;
}

export function expandCalendarOccurrencesForWeek(
  events: CalendarEventView[],
  weekStartInput: Date | string
): CalendarOccurrenceView[] {
  const weekStart = new Date(weekStartInput);
  if (Number.isNaN(weekStart.getTime())) return [];
  weekStart.setUTCHours(0, 0, 0, 0);
  const weekEndMs = weekStart.getTime() + 7 * 24 * 60 * 60 * 1000;
  const weekStartMs = weekStart.getTime();

  const occurrences: CalendarOccurrenceView[] = [];

  for (const evt of events) {
    const baseStart = new Date(evt.startAt);
    const baseEnd = new Date(evt.endAt);
    if (Number.isNaN(baseStart.getTime()) || Number.isNaN(baseEnd.getTime())) continue;
    const durationMs = Math.max(15 * 60 * 1000, baseEnd.getTime() - baseStart.getTime());
    const rec = evt.recurrence ?? 'NONE';

    if (rec === 'NONE') {
      if (baseEnd.getTime() > weekStartMs && baseStart.getTime() < weekEndMs) {
        occurrences.push({
          occurrenceId: evt.id,
          sourceEventId: evt.id,
          event: evt,
          startAt: evt.startAt,
          endAt: evt.endAt,
          isRecurringInstance: false,
        });
      }
      continue;
    }

    const cursor = new Date(baseStart.getTime());
    let guard = 0;
    while (cursor.getTime() < weekEndMs && guard < 400) {
      guard += 1;
      const occStartMs = cursor.getTime();
      const occEndMs = occStartMs + durationMs;
      if (occEndMs > weekStartMs && occStartMs < weekEndMs) {
        occurrences.push({
          occurrenceId: `${evt.id}__${cursor.toISOString().slice(0, 10)}`,
          sourceEventId: evt.id,
          event: evt,
          startAt: cursor.toISOString(),
          endAt: new Date(occEndMs).toISOString(),
          isRecurringInstance: occStartMs !== baseStart.getTime(),
        });
      }

      if (rec === 'DAILY') {
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      } else if (rec === 'WEEKLY') {
        cursor.setUTCDate(cursor.getUTCDate() + 7);
      } else if (rec === 'MONTHLY') {
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      } else {
        break;
      }
    }
  }

  occurrences.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  return occurrences;
}

// ============================================================================
// MULTI-EVENT RFC 5545 .ICS CALENDAR SUBSCRIPTION FEED BUILDER
// ============================================================================

export function buildIcsCalendarFeed(
  calendarName: string,
  events: CalendarEventView[]
): string {
  const safeCalName = escapeIcsText(calendarName || 'Vanguard Exchange Calendar');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Vanguard Exchange//Enterprise Calendar Feed 1.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${safeCalName}`,
  ];

  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@vanguard-exchange.local`,
      `DTSTAMP:${formatIcsUtcStamp(event.startAt)}`,
      `DTSTART:${formatIcsUtcStamp(event.startAt)}`,
      `DTEND:${formatIcsUtcStamp(event.endAt)}`,
      `SUMMARY:${escapeIcsText(event.title)}`,
      `LOCATION:${escapeIcsText(event.location || 'TBD')}`,
      `ORGANIZER:mailto:${event.organizerEmail}`
    );
    if (event.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
    }
    if (event.recurrence && event.recurrence !== 'NONE') {
      lines.push(`RRULE:FREQ=${event.recurrence};COUNT=24`);
    }
    for (const att of event.attendees) {
      lines.push(`ATTENDEE;CN=${escapeIcsText(att.displayName)}:mailto:${att.email}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

// ============================================================================
// XXE-SAFE DMARC RUA AGGREGATE XML REPORT PARSER
// ============================================================================

export interface ParsedDmarcRuaRecord {
  sourceIp: string;
  count: number;
  disposition: 'none' | 'quarantine' | 'reject';
  dkim: 'pass' | 'fail' | 'none';
  spf: 'pass' | 'fail' | 'none';
  headerFrom: string;
  envelopeFrom?: string;
}

export interface ParsedDmarcRuaReport {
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
  records: ParsedDmarcRuaRecord[];
}

function extractXmlTagText(xmlFragment: string, tagName: string): string {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = xmlFragment.match(re);
  if (!match) return '';
  return match[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

export function parseDmarcRuaXml(rawXml: string): ParsedDmarcRuaReport {
  if (!rawXml || typeof rawXml !== 'string') {
    throw new Error('DMARC XML payload is empty.');
  }
  if (rawXml.length > 2_000_000) {
    throw new Error('DMARC XML payload exceeds 2 MB safety limit.');
  }
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(rawXml)) {
    throw new Error('XML DOCTYPE and ENTITY declarations are prohibited for security.');
  }

  const metadataBlock = extractXmlTagText(rawXml, 'report_metadata');
  const policyBlock = extractXmlTagText(rawXml, 'policy_published');
  if (!metadataBlock || !policyBlock) {
    throw new Error('Invalid DMARC RUA XML: missing report_metadata or policy_published block.');
  }

  const orgName = extractXmlTagText(metadataBlock, 'org_name') || 'Unknown Reporter';
  const email = extractXmlTagText(metadataBlock, 'email') || 'dmarc-noreply@reporter.example';
  const reportId = extractXmlTagText(metadataBlock, 'report_id') || `rua-${Date.now()}`;
  const beginEpoch = Number(extractXmlTagText(metadataBlock, 'begin')) || Math.floor(Date.now() / 1000) - 86400;
  const endEpoch = Number(extractXmlTagText(metadataBlock, 'end')) || Math.floor(Date.now() / 1000);

  const domain = (extractXmlTagText(policyBlock, 'domain') || 'unknown.local').toLowerCase();
  const rawP = extractXmlTagText(policyBlock, 'p').toLowerCase();
  const policyP: 'none' | 'quarantine' | 'reject' =
    rawP === 'reject' || rawP === 'quarantine' ? rawP : 'none';
  const adkim = extractXmlTagText(policyBlock, 'adkim') || 'r';
  const aspf = extractXmlTagText(policyBlock, 'aspf') || 'r';
  const pct = Math.max(0, Math.min(100, Number(extractXmlTagText(policyBlock, 'pct')) || 100));

  const recordMatches = rawXml.matchAll(/<record\b[^>]*>([\s\S]*?)<\/record>/gi);
  const records: ParsedDmarcRuaRecord[] = [];

  for (const m of recordMatches) {
    const recXml = m[1];
    const rowBlock = extractXmlTagText(recXml, 'row');
    const policyEval = extractXmlTagText(rowBlock || recXml, 'policy_evaluated');
    const identifiers = extractXmlTagText(recXml, 'identifiers');

    const sourceIp = extractXmlTagText(rowBlock || recXml, 'source_ip') || '0.0.0.0';
    const count = Math.max(0, Math.trunc(Number(extractXmlTagText(rowBlock || recXml, 'count')) || 0));
    const rawDisp = extractXmlTagText(policyEval, 'disposition').toLowerCase();
    const disposition: ParsedDmarcRuaRecord['disposition'] =
      rawDisp === 'reject' || rawDisp === 'quarantine' ? rawDisp : 'none';
    const rawDkim = extractXmlTagText(policyEval, 'dkim').toLowerCase();
    const dkim: ParsedDmarcRuaRecord['dkim'] =
      rawDkim === 'pass' ? 'pass' : rawDkim === 'fail' ? 'fail' : 'none';
    const rawSpf = extractXmlTagText(policyEval, 'spf').toLowerCase();
    const spf: ParsedDmarcRuaRecord['spf'] =
      rawSpf === 'pass' ? 'pass' : rawSpf === 'fail' ? 'fail' : 'none';
    const headerFrom = (extractXmlTagText(identifiers, 'header_from') || domain).toLowerCase();
    const envelopeFrom = extractXmlTagText(identifiers, 'envelope_from').toLowerCase() || undefined;

    if (records.length < 500) {
      records.push({
        sourceIp,
        count,
        disposition,
        dkim,
        spf,
        headerFrom,
        envelopeFrom,
      });
    }
  }

  if (records.length === 0) {
    throw new Error('Invalid DMARC RUA XML: no <record> entries found.');
  }

  let totalMessages = 0;
  let alignedPassedMessages = 0;
  let failedMessages = 0;
  for (const rec of records) {
    totalMessages += rec.count;
    if (rec.dkim === 'pass' || rec.spf === 'pass') {
      alignedPassedMessages += rec.count;
    } else {
      failedMessages += rec.count;
    }
  }

  return {
    reportId,
    orgName,
    email,
    domain,
    policyP,
    adkim,
    aspf,
    pct,
    dateBeginIso: new Date(beginEpoch * 1000).toISOString(),
    dateEndIso: new Date(endEpoch * 1000).toISOString(),
    totalMessages,
    alignedPassedMessages,
    failedMessages,
    records,
  };
}




