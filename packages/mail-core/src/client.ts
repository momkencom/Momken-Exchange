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
}

export function filterMessagesAdvanced(
  messages: EmailMessageView[],
  filter: AdvancedMailFilter
): EmailMessageView[] {
  const q = (filter.searchQuery ?? '').trim().toLowerCase();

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

    if (q) {
      const hay = `${msg.subject} ${msg.fromName} ${msg.fromAddress} ${msg.snippet} ${msg.internetMessageId} ${msg.categories.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}
