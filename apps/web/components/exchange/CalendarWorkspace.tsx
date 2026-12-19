'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
  Plus,
  Repeat,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  CalendarEventView,
  MailboxSummary,
  RecurrenceFrequency,
} from '@/packages/types/src/index';
import { buildUtcWorkWeek, formatUtcFullDateTime, formatUtcTime } from '@/lib/date-format';
import {
  checkCalendarFreeBusyConflicts,
  expandCalendarOccurrencesForWeek,
  generateIcsEvent,
  parseIcsEvents,
} from '@/packages/mail-core/src/client';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface CalendarWorkspaceProps {
  locale: Locale;
  organizationId: string;
  events: CalendarEventView[];
  mailboxes: MailboxSummary[];
  onCreateEvent: (payload: {
    organizationId: string;
    title: string;
    location: string;
    roomAddress?: string;
    startAt: string;
    endAt: string;
    showAs: CalendarEventView['showAs'];
    recurrence: RecurrenceFrequency;
    attendeeEmails: string[];
  }) => Promise<void>;
  onRespondEvent: (
    eventId: string,
    attendeeEmail: string,
    responseStatus: 'ACCEPTED' | 'TENTATIVE' | 'DECLINED'
  ) => Promise<void>;
  onCancelEvent: (eventId: string) => Promise<void>;
}

export function CalendarWorkspace({
  locale,
  organizationId,
  events,
  mailboxes,
  onCreateEvent,
  onRespondEvent,
  onCancelEvent,
}: CalendarWorkspaceProps) {
  const t = UI_COPY[locale];
  const [viewMode, setViewMode] = useState<'WEEK' | 'AGENDA' | 'ROOMS'>('WEEK');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState(t.defaultEventLocation);
  const [roomAddress, setRoomAddress] = useState('');
  const [startDate, setStartDate] = useState('2026-12-08T10:00');
  const [endDate, setEndDate] = useState('2026-12-08T11:00');
  const [showAs, setShowAs] = useState<CalendarEventView['showAs']>('BUSY');
  const [recurrence, setRecurrence] = useState<RecurrenceFrequency>('NONE');
  const [attendeesRaw, setAttendeesRaw] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(events[0]?.id ?? null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const icsInputRef = useRef<HTMLInputElement>(null);

  const handleImportIcs = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_048_576) {
      setImportNotice('ICS file exceeds 1 MB limit.');
      return;
    }
    const text = await file.text();
    const parsed = parseIcsEvents(text, 25);
    if (parsed.length === 0) {
      setImportNotice(t.importIcsEmptyNotice);
      return;
    }
    let count = 0;
    for (const evt of parsed) {
      await onCreateEvent({
        organizationId,
        title: evt.title,
        location: evt.location,
        startAt: evt.startAt,
        endAt: evt.endAt,
        showAs: 'BUSY',
        recurrence: evt.recurrence,
        attendeeEmails: evt.attendeeEmails,
      });
      count += 1;
    }
    setImportNotice(`${t.importIcsSuccessPrefix} ${count}`);
  };

  const rooms = mailboxes.filter((m) => m.type === 'ROOM' || m.type === 'EQUIPMENT');
  const primaryUserEmail = mailboxes[0]?.primaryAddress ?? '';

  const weekDays = useMemo(() => {
    const baseIso = events[0]?.startAt ?? new Date().toISOString();
    const baseTs = Date.parse(baseIso);
    const shiftedAnchor = Number.isNaN(baseTs)
      ? new Date().toISOString()
      : new Date(baseTs + weekOffset * 7 * 86_400_000).toISOString();
    const builtDays = buildUtcWorkWeek(shiftedAnchor, locale);
    const weekStartIso = `${builtDays[0].isoDate}T00:00:00.000Z`;
    const expanded = expandCalendarOccurrencesForWeek(events, weekStartIso);
    return builtDays.map((day) => ({
      ...day,
      events: expanded.filter((evt) => evt.startAt.slice(0, 10) === day.isoDate),
    }));
  }, [events, locale, weekOffset]);

  const selectedWeekEvent = useMemo(() => {
    return events.find((e) => e.id === selectedEventId) ?? null;
  }, [events, selectedEventId]);

  const liveConflicts = useMemo(() => {
    const attendeeList = attendeesRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (primaryUserEmail && !attendeeList.includes(primaryUserEmail)) {
      attendeeList.push(primaryUserEmail);
    }
    const startIso = startDate ? `${startDate}:00.000Z` : '';
    const endIso = endDate ? `${endDate}:00.000Z` : '';
    return checkCalendarFreeBusyConflicts({
      startAt: startIso,
      endAt: endIso,
      attendeeEmails: attendeeList,
      roomAddress: roomAddress || undefined,
      existingEvents: events,
    });
  }, [startDate, endDate, attendeesRaw, roomAddress, events, primaryUserEmail]);

  const translateAttendeeStatus = (status: string) => {
    if (status === 'ACCEPTED') return t.rsvpStatusAccepted;
    if (status === 'TENTATIVE') return t.rsvpStatusTentative;
    if (status === 'DECLINED') return t.rsvpStatusDeclined;
    return t.rsvpStatusPending;
  };

  const handleDownloadIcs = (evt: CalendarEventView) => {
    const ics = generateIcsEvent(evt);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${evt.id}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handlePrefillDay = (isoDate: string) => {
    setStartDate(`${isoDate}T10:00`);
    setEndDate(`${isoDate}T11:00`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onCreateEvent({
        organizationId,
        title: title.trim(),
        location: location.trim() || t.defaultEventLocation,
        roomAddress: roomAddress || undefined,
        startAt: `${startDate}:00.000Z`,
        endAt: `${endDate}:00.000Z`,
        showAs,
        recurrence,
        attendeeEmails: attendeesRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setTitle('');
      setAttendeesRaw('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-8 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e] pb-2">
          <div>
            <h2 className="text-base font-semibold text-[#242424] dark:text-white">
              {t.calendarTitle}
            </h2>
            <p className="text-xs text-[#616161] dark:text-[#adadad]">
              {t.calendarSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={icsInputRef}
              type="file"
              accept=".ics,text/calendar"
              onChange={(e) => void handleImportIcs(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => icsInputRef.current?.click()}
              className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.importIcsBtn}</span>
            </button>
            <div className="flex items-center gap-4">
              {(
                [
                  { id: 'WEEK', label: t.workWeekTab },
                  { id: 'AGENDA', label: `${t.agendaTab} (${events.length})` },
                  { id: 'ROOMS', label: `${t.roomsTab} (${rooms.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`min-h-[38px] lg:min-h-[32px] pb-1 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                    viewMode === tab.id
                      ? 'border-[#0f6cbd] dark:border-[#479ef5] text-[#0f6cbd] dark:text-[#62abf5]'
                      : 'border-transparent text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {importNotice && (
          <div
            role="status"
            className="px-3 py-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2"
          >
            <span>{importNotice}</span>
            <button
              type="button"
              onClick={() => setImportNotice(null)}
              className="text-xs font-semibold underline"
            >
              OK
            </button>
          </div>
        )}

        {viewMode === 'WEEK' ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w - 1)}
                  className="min-h-[32px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-xs font-medium inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                  <span>{t.prevWeekBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWeekOffset(0)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md border text-xs font-semibold ${
                    weekOffset === 0
                      ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                      : 'border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[#424242] dark:text-[#d6d6d6]'
                  }`}
                >
                  {t.todayWeekBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w + 1)}
                  className="min-h-[32px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-xs font-medium inline-flex items-center gap-1"
                >
                  <span>{t.nextWeekBtn}</span>
                  <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              </div>
              <span className="text-xs font-mono text-[#616161] dark:text-[#adadad]">
                {weekDays[0]?.isoDate} – {weekDays[weekDays.length - 1]?.isoDate}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
              {weekDays.map((day) => (
                <div
                  key={day.isoDate}
                  className="border border-[#e6e6e6] dark:border-[#2e2e2e] rounded-lg bg-[#fafafa] dark:bg-[#181818] p-2.5 flex flex-col gap-2 min-h-[160px] sm:min-h-[290px]"
                >
                  <button
                    type="button"
                    onClick={() => handlePrefillDay(day.isoDate)}
                    title={day.isoDate}
                    className="w-full flex items-baseline justify-between border-b border-[#e6e6e6] dark:border-[#2e2e2e] pb-1.5 text-start hover:text-[#0f6cbd] dark:hover:text-[#62abf5] transition-colors"
                  >
                    <span className="text-xs font-semibold text-[#616161] dark:text-[#adadad]">
                      {day.label}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-[#242424] dark:text-white">
                      {day.monthLabel} {day.dayNum}
                    </span>
                  </button>

                  {day.events.length === 0 ? (
                    <p className="text-[11px] text-[#8a8886] dark:text-[#707070] pt-1">
                      {t.noMeetings}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {day.events.map((evt) => {
                        const isSelected = selectedWeekEvent?.id === evt.sourceEventId;
                        return (
                          <button
                            key={evt.occurrenceId}
                            type="button"
                            onClick={() => setSelectedEventId(evt.sourceEventId)}
                            aria-pressed={isSelected}
                            className={`w-full text-start rounded-md p-2 flex flex-col gap-1 border transition-colors ${
                              isSelected
                                ? 'bg-[#cfe4fa] dark:bg-[#1a3a5c] border-[#0f6cbd] dark:border-[#479ef5]'
                                : 'bg-[#ebf3fc] dark:bg-[#132b45] border-[#cfe4fa] dark:border-[#1f446b] hover:border-[#0f6cbd]/60'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1 w-full">
                              <p
                                dir="auto"
                                className="text-xs font-semibold text-[#0c3b5e] dark:text-[#82c0fa] leading-snug text-start"
                              >
                                {evt.event.title}
                              </p>
                              {evt.isRecurringInstance && (
                                <Repeat
                                  aria-label={t.recurringBadge}
                                  className="w-3 h-3 text-[#0f6cbd] dark:text-[#62abf5] shrink-0 mt-0.5"
                                />
                              )}
                            </div>
                            <p className="text-[11px] tabular-nums text-[#0f6cbd] dark:text-[#62abf5]">
                              {formatUtcTime(evt.startAt, locale)}
                            </p>
                            <p
                              dir="auto"
                              className="text-[11px] text-[#424242] dark:text-[#d6d6d6] truncate text-start w-full"
                            >
                              {evt.event.location}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {selectedWeekEvent && (
              <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#181818] p-3.5 flex flex-col gap-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 dir="auto" className="text-sm font-semibold text-[#242424] dark:text-white">
                        {selectedWeekEvent.title}
                      </h3>
                      {selectedWeekEvent.recurrence && selectedWeekEvent.recurrence !== 'NONE' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#0f6cbd] dark:text-[#62abf5] font-medium">
                          <Repeat className="w-3 h-3" />
                          <span>{selectedWeekEvent.recurrence}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#616161] dark:text-[#adadad] mt-1">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                        {formatUtcFullDateTime(selectedWeekEvent.startAt, locale)} –{' '}
                        {formatUtcTime(selectedWeekEvent.endAt, locale)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {selectedWeekEvent.location}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const myAttendee = selectedWeekEvent.attendees.find(
                        (a) => a.email.toLowerCase() === primaryUserEmail.toLowerCase()
                      );
                      if (!myAttendee) return null;
                      return (['ACCEPTED', 'TENTATIVE', 'DECLINED'] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() =>
                            onRespondEvent(selectedWeekEvent.id, myAttendee.email, status)
                          }
                          className={`min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            myAttendee.responseStatus === status
                              ? 'bg-[#0f6cbd] border-[#0f6cbd] text-white dark:bg-[#479ef5] dark:border-[#479ef5] dark:text-[#0b141f]'
                              : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]'
                          }`}
                        >
                          {status === 'ACCEPTED'
                            ? t.rsvpAccept
                            : status === 'TENTATIVE'
                              ? t.rsvpTentative
                              : t.rsvpDecline}
                        </button>
                      ));
                    })()}

                    <button
                      type="button"
                      onClick={() => handleDownloadIcs(selectedWeekEvent)}
                      className="min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-medium border border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>{t.exportIcsBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const targetId = selectedWeekEvent.id;
                        setSelectedEventId(null);
                        await onCancelEvent(targetId);
                      }}
                      className="min-h-[32px] px-2 py-1 rounded-md text-[11px] font-medium border border-rose-200 dark:border-rose-900 text-[#c50f1f] dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t.cancelMeetingBtn}</span>
                    </button>
                  </div>
                </div>

                {selectedWeekEvent.attendees.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#616161] dark:text-[#adadad]">
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {selectedWeekEvent.attendees
                        .map((a) => `${a.displayName} (${translateAttendeeStatus(a.responseStatus)})`)
                        .join(' · ')}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : viewMode === 'AGENDA' ? (
          <div className="divide-y divide-[#ededed] dark:divide-[#2e2e2e]">
            {events.map((evt) => {
              const myAttendee = evt.attendees.find(
                (a) => a.email.toLowerCase() === primaryUserEmail.toLowerCase()
              );
              return (
                <div key={evt.id} className="py-4 flex flex-col gap-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 dir="auto" className="text-sm font-semibold text-[#242424] dark:text-white">
                          {evt.title}
                        </h3>
                        {evt.recurrence && evt.recurrence !== 'NONE' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#0f6cbd] dark:text-[#62abf5] font-medium">
                            <Repeat className="w-3 h-3" />
                            <span>{evt.recurrence}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#616161] dark:text-[#adadad] mt-1">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                          {formatUtcFullDateTime(evt.startAt, locale)} – {formatUtcTime(evt.endAt, locale)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {evt.location}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {myAttendee &&
                        (['ACCEPTED', 'TENTATIVE', 'DECLINED'] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => onRespondEvent(evt.id, myAttendee.email, status)}
                            className={`min-h-[34px] lg:min-h-0 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                              myAttendee.responseStatus === status
                                ? 'bg-[#0f6cbd] border-[#0f6cbd] text-white dark:bg-[#479ef5] dark:border-[#479ef5] dark:text-[#0b141f]'
                                : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]'
                            }`}
                          >
                            {status === 'ACCEPTED'
                              ? t.rsvpAccept
                              : status === 'TENTATIVE'
                                ? t.rsvpTentative
                                : t.rsvpDecline}
                          </button>
                        ))}

                      <button
                        type="button"
                        onClick={() => handleDownloadIcs(evt)}
                        className="min-h-[34px] lg:min-h-0 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        <span>{t.exportIcsBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onCancelEvent(evt.id)}
                        aria-label={`${t.cancelMeetingBtn} ${evt.title}`}
                        className="min-h-[34px] lg:min-h-0 px-2 py-1 rounded-md text-[11px] font-medium border border-rose-200 dark:border-rose-900 text-[#c50f1f] dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{t.cancelMeetingBtn}</span>
                      </button>
                    </div>
                  </div>

                  {evt.description && (
                    <p dir="auto" className="text-xs text-[#424242] dark:text-[#d6d6d6]">
                      {evt.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#616161] dark:text-[#adadad]">
                    <Users className="w-3.5 h-3.5" />
                    <span>
                      {evt.attendees
                        .map((a) => `${a.displayName} (${translateAttendeeStatus(a.responseStatus)})`)
                        .join(' · ')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-[#ededed] dark:divide-[#2e2e2e]">
            {rooms.length === 0 ? (
              <p className="py-6 text-sm text-[#616161] dark:text-[#adadad]">
                {t.noRoomsProvisioned}
              </p>
            ) : (
              rooms.map((r) => (
                <div key={r.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#242424] dark:text-white">
                      {r.displayName}
                    </p>
                    <p dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] text-start">
                      {r.primaryAddress} · {r.title}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#107c10] dark:text-emerald-400">
                    {t.autoAcceptActive}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Schedule New Meeting Form + Live Free/Busy Strip */}
      <div className="lg:col-span-4 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 h-fit shadow-2xs">
        <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3 flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
          <span>{t.newEventTitle}</span>
        </h3>

        {/* Live Free/Busy Check Status */}
        <div
          className={`mb-3 px-3 py-2 rounded-md border text-xs flex items-start gap-2 ${
            liveConflicts.length > 0
              ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
              : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {liveConflicts.length > 0 ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            {liveConflicts.length === 0 ? (
              <span>{t.freeBusyClear}</span>
            ) : (
              <div>
                <p className="font-semibold">{t.freeBusyConflictTitle}</p>
                {liveConflicts.slice(0, 2).map((c) => (
                  <p key={`${c.attendeeEmail}-${c.conflictingEventId}`} className="text-[11px] truncate">
                    <span dir="ltr" className="font-mono">{c.attendeeEmail}</span> · {c.conflictingEventTitle}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handleCreate} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
            <span>{t.eventTitleLabel}</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.eventTitlePlaceholder}
              className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
            <span>{t.eventLocationLabel}</span>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
            />
          </label>
          {rooms.length > 0 && (
            <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
              <span>{t.bookRoomLabel}</span>
              <select
                value={roomAddress}
                onChange={(e) => setRoomAddress(e.target.value)}
                className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
              >
                <option value="">{t.noneOption}</option>
                {rooms.map((rm) => (
                  <option key={rm.id} value={rm.primaryAddress}>
                    {rm.displayName}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="grid grid-cols-1 gap-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
              <span>{t.startLabel}</span>
              <input
                type="datetime-local"
                dir="ltr"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[44px] lg:min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
              <span>{t.endLabel}</span>
              <input
                type="datetime-local"
                dir="ltr"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[44px] lg:min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5]"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
              <span>{t.showAsLabel}</span>
              <select
                value={showAs}
                onChange={(e) => setShowAs(e.target.value as CalendarEventView['showAs'])}
                className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              >
                <option value="BUSY">{t.showAsBusy}</option>
                <option value="TENTATIVE">{t.showAsTentative}</option>
                <option value="FREE">{t.showAsFree}</option>
                <option value="OOF">{t.showAsOof}</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
              <span>{t.recurrenceLabel}</span>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as RecurrenceFrequency)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              >
                <option value="NONE">{t.recurrenceNone}</option>
                <option value="DAILY">{t.recurrenceDaily}</option>
                <option value="WEEKLY">{t.recurrenceWeekly}</option>
                <option value="MONTHLY">{t.recurrenceMonthly}</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
            <span>{t.inviteAttendeesLabel}</span>
            <input
              type="text"
              dir="ltr"
              value={attendeesRaw}
              onChange={(e) => setAttendeesRaw(e.target.value)}
              placeholder="elena.rostova@meridian-aero.com"
              className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="mt-1 min-h-[44px] lg:min-h-[36px] py-2 px-4 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{submitting ? t.schedulingEvent : t.saveAndSendInvite}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
