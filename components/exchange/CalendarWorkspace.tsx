'use client';

import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, Clock, MapPin, Plus, Users } from 'lucide-react';
import type { CalendarEventView, MailboxSummary } from '@/packages/types/src/index';
import { buildUtcWorkWeek, formatUtcFullDateTime, formatUtcTime } from '@/lib/date-format';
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
    attendeeEmails: string[];
  }) => Promise<void>;
  onRespondEvent: (
    eventId: string,
    attendeeEmail: string,
    responseStatus: 'ACCEPTED' | 'TENTATIVE' | 'DECLINED'
  ) => Promise<void>;
}

export function CalendarWorkspace({
  locale,
  organizationId,
  events,
  mailboxes,
  onCreateEvent,
  onRespondEvent,
}: CalendarWorkspaceProps) {
  const t = UI_COPY[locale];
  const [viewMode, setViewMode] = useState<'WEEK' | 'AGENDA' | 'ROOMS'>('WEEK');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState(t.defaultEventLocation);
  const [roomAddress, setRoomAddress] = useState('');
  const [startDate, setStartDate] = useState('2026-12-08T10:00');
  const [endDate, setEndDate] = useState('2026-12-08T11:00');
  const [attendeesRaw, setAttendeesRaw] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const rooms = mailboxes.filter((m) => m.type === 'ROOM' || m.type === 'EQUIPMENT');
  const primaryUserEmail = mailboxes[0]?.primaryAddress ?? '';

  const weekDays = useMemo(() => {
    return buildUtcWorkWeek(events[0]?.startAt, locale).map((day) => ({
      ...day,
      events: events.filter((evt) => evt.startAt.slice(0, 10) === day.isoDate),
    }));
  }, [events, locale]);

  const translateAttendeeStatus = (status: string) => {
    if (status === 'ACCEPTED') return t.rsvpStatusAccepted;
    if (status === 'TENTATIVE') return t.rsvpStatusTentative;
    if (status === 'DECLINED') return t.rsvpStatusDeclined;
    return t.rsvpStatusPending;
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
        startAt: new Date(startDate).toISOString(),
        endAt: new Date(endDate).toISOString(),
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

        {viewMode === 'WEEK' ? (
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            {weekDays.map((day) => (
              <div
                key={day.isoDate}
                className="border border-[#e6e6e6] dark:border-[#2e2e2e] rounded-lg bg-[#fafafa] dark:bg-[#181818] p-2.5 flex flex-col gap-2 min-h-[160px] sm:min-h-[320px]"
              >
                <div className="flex items-baseline justify-between border-b border-[#e6e6e6] dark:border-[#2e2e2e] pb-1.5">
                  <span className="text-xs font-semibold text-[#616161] dark:text-[#adadad]">
                    {day.label}
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-[#242424] dark:text-white">
                    {day.monthLabel} {day.dayNum}
                  </span>
                </div>

                {day.events.length === 0 ? (
                  <p className="text-[11px] text-[#8a8886] dark:text-[#707070] pt-1">
                    {t.noMeetings}
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {day.events.map((evt) => (
                      <div
                        key={evt.id}
                        className="rounded-md bg-[#ebf3fc] dark:bg-[#132b45] border border-[#cfe4fa] dark:border-[#1f446b] p-2 flex flex-col gap-1"
                      >
                        <p dir="auto" className="text-xs font-semibold text-[#0c3b5e] dark:text-[#82c0fa] leading-snug text-start">
                          {evt.title}
                        </p>
                        <p className="text-[11px] tabular-nums text-[#0f6cbd] dark:text-[#62abf5]">
                          {formatUtcTime(evt.startAt, locale)}
                        </p>
                        <p dir="auto" className="text-[11px] text-[#424242] dark:text-[#d6d6d6] truncate text-start">
                          {evt.location}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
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
                      <h3 className="text-sm font-semibold text-[#242424] dark:text-white">
                        {evt.title}
                      </h3>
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

                    {myAttendee && (
                      <div className="flex items-center gap-1.5">
                        {(['ACCEPTED', 'TENTATIVE', 'DECLINED'] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => onRespondEvent(evt.id, myAttendee.email, status)}
                            className={`min-h-[36px] lg:min-h-0 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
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
                      </div>
                    )}
                  </div>

                  {evt.description && (
                    <p className="text-xs text-[#424242] dark:text-[#d6d6d6]">{evt.description}</p>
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
                    <p dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad]">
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

      {/* Schedule New Meeting Form */}
      <div className="lg:col-span-4 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 h-fit shadow-2xs">
        <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3 flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
          <span>{t.newEventTitle}</span>
        </h3>
        <form onSubmit={handleCreate} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
            <span>{t.eventTitleLabel}</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.eventTitlePlaceholder}
              className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
            <span>{t.eventLocationLabel}</span>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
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
