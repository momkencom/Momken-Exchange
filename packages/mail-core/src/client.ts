import type {
  CalendarEventView,
  EmailImportance,
  EmailMessageView,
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
        const toMatches = msg.toRecipients.some(
          (r) =>
            r.address.toLowerCase().includes(parsed.to!) ||
            r.displayName.toLowerCase().includes(parsed.to!)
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

