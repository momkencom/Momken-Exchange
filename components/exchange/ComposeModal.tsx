'use client';

import React, { useState } from 'react';
import { Clock, Paperclip, Save, Send, X } from 'lucide-react';
import type {
  DistributionGroupView,
  EmailImportance,
  EmailMessageView,
  MailboxPreferencesView,
  MailboxSummary,
} from '@/packages/types/src/index';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface ComposeModalProps {
  locale: Locale;
  organizationId: string;
  mailboxes: MailboxSummary[];
  distributionGroups?: DistributionGroupView[];
  mailboxPreferences?: MailboxPreferencesView[];
  mode: 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';
  sourceMessage?: EmailMessageView;
  presetTo?: string;
  onClose: () => void;
  onSend: (payload: {
    organizationId: string;
    fromMailboxId: string;
    actionMode: 'SEND' | 'DRAFT' | 'SCHEDULED';
    draftMessageId?: string;
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    bodyText: string;
    importance: EmailImportance;
    inReplyTo?: string;
    scheduledAt?: string;
    readReceiptRequested: boolean;
    appendSignature: boolean;
    attachments: Array<{ filename: string; contentType: string; sizeBytes: number }>;
  }) => Promise<void>;
}

export function ComposeModal({
  locale,
  organizationId,
  mailboxes,
  distributionGroups = [],
  mailboxPreferences = [],
  mode,
  sourceMessage,
  presetTo,
  onClose,
  onSend,
}: ComposeModalProps) {
  const t = UI_COPY[locale];
  const sendableMailboxes = mailboxes.filter((m) => m.type === 'USER' || m.type === 'SHARED');

  const initialTo =
    presetTo ??
    (mode === 'draft' && sourceMessage
      ? sourceMessage.to.map((r) => r.address).join(', ')
      : mode === 'reply' && sourceMessage
        ? sourceMessage.fromAddress
        : mode === 'replyAll' && sourceMessage
          ? [sourceMessage.fromAddress, ...sourceMessage.cc.map((c) => c.address)].join(', ')
          : '');

  const initialCc =
    mode === 'draft' && sourceMessage ? sourceMessage.cc.map((c) => c.address).join(', ') : '';
  const initialBcc =
    mode === 'draft' && sourceMessage?.bcc ? sourceMessage.bcc.map((c) => c.address).join(', ') : '';

  const initialSubject =
    mode === 'new' || !sourceMessage
      ? ''
      : mode === 'draft'
        ? sourceMessage.subject
        : mode === 'forward'
          ? `Fwd: ${sourceMessage.subject}`
          : sourceMessage.subject.startsWith('Re:')
            ? sourceMessage.subject
            : `Re: ${sourceMessage.subject}`;

  const initialBody =
    mode === 'new' || !sourceMessage
      ? ''
      : mode === 'draft'
        ? sourceMessage.bodyText
        : `\n\n${t.originalMessageDivider}\n${t.originalFrom}: ${sourceMessage.fromName} <${sourceMessage.fromAddress}>\n${t.originalSubject}: ${sourceMessage.subject}\n\n${sourceMessage.bodyText}`;

  const [fromMailboxId, setFromMailboxId] = useState(
    (mode === 'draft' && sourceMessage?.mailboxId) || sendableMailboxes[0]?.id || ''
  );
  const [toRaw, setToRaw] = useState(initialTo);
  const [ccRaw, setCcRaw] = useState(initialCc);
  const [bccRaw, setBccRaw] = useState(initialBcc);
  const [showBcc, setShowBcc] = useState(Boolean(initialBcc));
  const [subject, setSubject] = useState(initialSubject);
  const [bodyText, setBodyText] = useState(initialBody);
  const [importance, setImportance] = useState<EmailImportance>(
    sourceMessage?.importance ?? 'NORMAL'
  );
  const [attachmentName, setAttachmentName] = useState('');
  const [readReceiptRequested, setReadReceiptRequested] = useState(
    sourceMessage?.readReceiptRequested ?? false
  );
  const [appendSignature, setAppendSignature] = useState(true);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('2026-12-06T08:00');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activePrefs = mailboxPreferences.find((p) => p.mailboxId === fromMailboxId);

  const parseList = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const submitMessage = async (actionMode: 'SEND' | 'DRAFT' | 'SCHEDULED') => {
    setError(null);
    const to = parseList(toRaw);
    const cc = parseList(ccRaw);
    const bcc = parseList(bccRaw);

    if (actionMode !== 'DRAFT') {
      if (to.length === 0) {
        setError(t.errRecipientRequired);
        return;
      }
      if (!subject.trim()) {
        setError(t.errSubjectRequired);
        return;
      }
      if (!bodyText.trim()) {
        setError(t.errBodyRequired);
        return;
      }
    }

    setSubmitting(true);
    try {
      await onSend({
        organizationId,
        fromMailboxId,
        actionMode,
        draftMessageId: mode === 'draft' ? sourceMessage?.id : undefined,
        to,
        cc,
        bcc,
        subject: subject.trim(),
        bodyText: bodyText.trim(),
        importance,
        inReplyTo: mode === 'reply' || mode === 'replyAll' ? sourceMessage?.internetMessageId : undefined,
        scheduledAt: actionMode === 'SCHEDULED' ? new Date(scheduledAt).toISOString() : undefined,
        readReceiptRequested,
        appendSignature,
        attachments: attachmentName.trim()
          ? [
              {
                filename: attachmentName.trim(),
                contentType: 'application/pdf',
                sizeBytes: 124800,
              },
            ]
          : [],
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errSendFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitMessage(scheduleEnabled ? 'SCHEDULED' : 'SEND');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-dialog-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-xl flex flex-col overflow-hidden">
        <div className="w-10 h-1.5 bg-[#d1d1d1] dark:bg-[#424242] rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#1b1b1b] shrink-0">
          <h2
            id="compose-dialog-title"
            className="text-base font-semibold text-[#242424] dark:text-[#f5f5f5]"
          >
            {mode === 'new' || mode === 'draft'
              ? t.composeNewTitle
              : mode === 'forward'
                ? t.composeForwardTitle
                : t.composeReplyTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeSettings}
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 sm:p-1.5 rounded-lg text-[#616161] dark:text-[#adadad] hover:bg-[#ededed] dark:hover:bg-[#292929]"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex-1 overflow-y-auto flex flex-col gap-3">
          {error && (
            <div
              role="alert"
              className="px-3 py-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-800 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2 border-b border-[#ededed] dark:border-[#292929]">
            <label className="flex flex-col gap-1 text-xs font-medium text-[#616161] dark:text-[#adadad]">
              <span>{t.fromMailbox}</span>
              <select
                value={fromMailboxId}
                onChange={(e) => setFromMailboxId(e.target.value)}
                className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
              >
                {sendableMailboxes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.primaryAddress})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-[#616161] dark:text-[#adadad]">
              <span>{t.importance}</span>
              <select
                value={importance}
                onChange={(e) => setImportance(e.target.value as EmailImportance)}
                className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
              >
                <option value="NORMAL">{t.importanceNormal}</option>
                <option value="HIGH">{t.importanceHigh}</option>
                <option value="LOW">{t.importanceLow}</option>
              </select>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 py-1 border-b border-[#ededed] dark:border-[#292929]">
            <label
              htmlFor="compose-to-input"
              className="text-xs font-semibold text-[#616161] dark:text-[#adadad] sm:w-20 shrink-0"
            >
              {t.composeTo}
            </label>
            <input
              id="compose-to-input"
              type="text"
              dir="ltr"
              value={toRaw}
              onChange={(e) => setToRaw(e.target.value)}
              placeholder={
                distributionGroups[0]
                  ? `${distributionGroups[0].emailAddress}, elena.rostova@...`
                  : 'elena.rostova@meridian-aero.com'
              }
              className="flex-1 min-h-[44px] sm:min-h-[36px] px-2 py-1.5 bg-transparent text-sm text-[#242424] dark:text-[#f5f5f5] placeholder:text-[#8a8886] focus:outline-none"
            />
            {!showBcc && (
              <button
                type="button"
                onClick={() => setShowBcc(true)}
                className="text-xs font-semibold text-[#0f6cbd] dark:text-[#62abf5] hover:underline self-start sm:self-center shrink-0"
              >
                + {t.showBccBtn}
              </button>
            )}
          </div>

          <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 py-1 border-b border-[#ededed] dark:border-[#292929]">
            <span className="text-xs font-semibold text-[#616161] dark:text-[#adadad] sm:w-20 shrink-0">
              {t.composeCc}
            </span>
            <input
              type="text"
              dir="ltr"
              value={ccRaw}
              onChange={(e) => setCcRaw(e.target.value)}
              placeholder="security@meridian-aero.com"
              className="flex-1 min-h-[44px] sm:min-h-[36px] px-2 py-1.5 bg-transparent text-sm text-[#242424] dark:text-[#f5f5f5] placeholder:text-[#8a8886] focus:outline-none"
            />
          </label>

          {showBcc && (
            <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 py-1 border-b border-[#ededed] dark:border-[#292929]">
              <span className="text-xs font-semibold text-[#616161] dark:text-[#adadad] sm:w-20 shrink-0">
                {t.composeBcc}
              </span>
              <input
                type="text"
                dir="ltr"
                value={bccRaw}
                onChange={(e) => setBccRaw(e.target.value)}
                placeholder="compliance-archive@meridian-aero.com"
                className="flex-1 min-h-[44px] sm:min-h-[36px] px-2 py-1.5 bg-transparent text-sm text-[#242424] dark:text-[#f5f5f5] placeholder:text-[#8a8886] focus:outline-none"
              />
            </label>
          )}

          <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 py-1 border-b border-[#ededed] dark:border-[#292929]">
            <span className="text-xs font-semibold text-[#616161] dark:text-[#adadad] sm:w-20 shrink-0">
              {t.composeSubject}
            </span>
            <input
              type="text"
              dir="auto"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={t.composeSubjectPlaceholder}
              className="flex-1 min-h-[44px] sm:min-h-[36px] px-2 py-1.5 bg-transparent text-sm font-medium text-[#242424] dark:text-[#f5f5f5] placeholder:text-[#8a8886] focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-[#616161] dark:text-[#adadad]">
            <span className="sr-only">{t.composeBodyLabel}</span>
            <textarea
              rows={5}
              dir="auto"
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder={t.composeBodyPlaceholder}
              className="px-3 py-2.5 rounded-md border border-[#e0e0e0] dark:border-[#333333] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#616161] dark:text-[#adadad]">
            <label className="flex items-center gap-2">
              <Paperclip className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
              <span className="shrink-0">{t.attachFileName}</span>
              <input
                type="text"
                dir="ltr"
                value={attachmentName}
                onChange={(e) => setAttachmentName(e.target.value)}
                placeholder="architecture_brief.pdf"
                className="min-h-[36px] flex-1 min-w-0 px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs text-[#242424] dark:text-[#f5f5f5]"
              />
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={readReceiptRequested}
                  onChange={(e) => setReadReceiptRequested(e.target.checked)}
                  className="w-4 h-4 accent-[#0f6cbd]"
                />
                <span>{t.readReceiptLabel}</span>
              </label>

              {activePrefs?.signatureText && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={appendSignature}
                    onChange={(e) => setAppendSignature(e.target.checked)}
                    className="w-4 h-4 accent-[#0f6cbd]"
                  />
                  <span>{t.appendSignatureCheckbox}</span>
                </label>
              )}
            </div>
          </div>

          {/* Schedule Send Row */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#616161] dark:text-[#adadad] pt-1">
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={scheduleEnabled}
                onChange={(e) => setScheduleEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#0f6cbd]"
              />
              <Clock className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.scheduleSendToggle}</span>
            </label>

            {scheduleEnabled && (
              <label className="inline-flex items-center gap-2">
                <span>{t.scheduleDateTimeLabel}:</span>
                <input
                  type="datetime-local"
                  dir="ltr"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="min-h-[34px] px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] font-mono text-xs text-[#242424] dark:text-[#f5f5f5]"
                />
              </label>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-3 border-t border-[#e0e0e0] dark:border-[#2e2e2e] sticky bottom-0 bg-white dark:bg-[#1f1f1f]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[36px] px-4 py-2 sm:py-1.5 rounded-lg sm:rounded-md text-sm sm:text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]"
            >
              {t.discard}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitMessage('DRAFT')}
                className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 sm:py-1.5 rounded-lg sm:rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-semibold text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f5f5f5] dark:hover:bg-[#292929] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t.saveDraftBtn}</span>
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[48px] sm:min-h-[36px] px-5 py-2 sm:py-1.5 rounded-lg sm:rounded-md text-sm sm:text-xs font-semibold bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-60 active:scale-[0.99] transition-transform"
              >
                {scheduleEnabled ? (
                  <Clock className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                ) : (
                  <Send className="w-4 h-4 sm:w-3.5 sm:h-3.5 rtl:-scale-x-100" />
                )}
                <span>
                  {submitting ? t.sending : scheduleEnabled ? t.scheduleSendBtn : t.send}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
