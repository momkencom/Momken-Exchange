'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Clock,
  FilePlus2,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Paperclip,
  RemoveFormatting,
  Save,
  Send,
  Sparkles,
  Trash2,
  Underline,
  Upload,
  X,
} from 'lucide-react';
import type {
  AuthSessionSummary,
  ContactView,
  DistributionGroupView,
  EmailImportance,
  EmailMessageView,
  MailboxPreferencesView,
  MailboxSummary,
  MailboxTemplateItem,
} from '@/packages/types/src/index';
import { UI_COPY, type Locale } from '@/lib/i18n';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_INLINE_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_INLINE_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
]);
const MAX_ATTACHMENTS = 15;

interface ComposeAttachmentDraft {
  filename: string;
  contentType: string;
  sizeBytes: number;
  contentBase64?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function plainTextToHtml(text: string): string {
  return escapeHtml(text).replace(/\r\n|\r|\n/g, '<br>');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function validateHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface ComposeModalProps {
  locale: Locale;
  organizationId: string;
  mailboxes: MailboxSummary[];
  activeSession?: AuthSessionSummary | null;
  contacts?: ContactView[];
  distributionGroups?: DistributionGroupView[];
  mailboxPreferences?: MailboxPreferencesView[];
  customTemplates?: MailboxTemplateItem[];
  mode: 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';
  sourceMessage?: EmailMessageView;
  presetTo?: string;
  presetSubject?: string;
  presetBody?: string;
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
    bodyHtml?: string;
    importance: EmailImportance;
    inReplyTo?: string;
    scheduledAt?: string;
    readReceiptRequested: boolean;
    appendSignature: boolean;
    attachments: ComposeAttachmentDraft[];
  }) => Promise<void>;
}

function getTomorrow9am(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const y = tomorrow.getUTCFullYear();
  const m = String(tomorrow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(tomorrow.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}T09:00`;
}

function getNextMonday9am(): string {
  const d = new Date();
  const dayOfWeek = d.getUTCDay();
  const daysUntilNextMon = ((8 - dayOfWeek) % 7) || 7;
  const target = new Date(d.getTime() + daysUntilNextMon * 24 * 60 * 60 * 1000);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const day = String(target.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}T09:00`;
}

function getDefaultScheduleValue(): string {
  return getTomorrow9am();
}

export function ComposeModal({
  locale,
  organizationId,
  mailboxes,
  activeSession = null,
  contacts = [],
  distributionGroups = [],
  mailboxPreferences = [],
  customTemplates = [],
  mode,
  sourceMessage,
  presetTo,
  presetSubject,
  presetBody,
  onClose,
  onSend,
}: ComposeModalProps) {
  const t = UI_COPY[locale];
  const allSendableMailboxes = mailboxes.filter((m) => m.type === 'USER' || m.type === 'SHARED');
  const sendableMailboxes = useMemo(() => {
    if (!activeSession || activeSession.role === 'ORG_ADMIN' || !activeSession.userId) {
      return allSendableMailboxes;
    }
    const filtered = allSendableMailboxes.filter((m) => {
      if (activeSession.mailboxIds.includes(m.id) || m.ownerUserId === activeSession.userId) {
        return true;
      }
      return activeSession.delegatedMailboxes.some(
        (d) => d.mailboxId === m.id && d.accessLevel !== 'READ_ONLY'
      );
    });
    return filtered.length > 0 ? filtered : allSendableMailboxes;
  }, [activeSession, allSendableMailboxes]);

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
    presetSubject ??
    (mode === 'new' || !sourceMessage
      ? ''
      : mode === 'draft'
        ? sourceMessage.subject
        : mode === 'forward'
          ? `Fwd: ${sourceMessage.subject}`
          : sourceMessage.subject.startsWith('Re:')
            ? sourceMessage.subject
            : `Re: ${sourceMessage.subject}`);

  const initialBody =
    presetBody ??
    (mode === 'new' || !sourceMessage
      ? ''
      : mode === 'draft'
        ? sourceMessage.bodyText
        : `\n\n${t.originalMessageDivider}\n${t.originalFrom}: ${sourceMessage.fromName} <${sourceMessage.fromAddress}>\n${t.originalSubject}: ${sourceMessage.subject}\n\n${sourceMessage.bodyText}`);

  const [fromMailboxId, setFromMailboxId] = useState(
    (mode === 'draft' && sourceMessage?.mailboxId) || sendableMailboxes[0]?.id || ''
  );
  const [toRaw, setToRaw] = useState(initialTo);
  const [ccRaw, setCcRaw] = useState(initialCc);
  const [bccRaw, setBccRaw] = useState(initialBcc);
  const [showBcc, setShowBcc] = useState(Boolean(initialBcc));
  const [subject, setSubject] = useState(initialSubject);
  const [bodyText, setBodyText] = useState(initialBody);
  const [bodyHtml, setBodyHtml] = useState(() => (initialBody ? plainTextToHtml(initialBody) : ''));
  const [importance, setImportance] = useState<EmailImportance>(
    sourceMessage?.importance ?? 'NORMAL'
  );
  const [attachments, setAttachments] = useState<ComposeAttachmentDraft[]>(
    mode === 'draft' && sourceMessage?.attachments?.length
      ? sourceMessage.attachments.map((att) => ({
          filename: att.filename,
          contentType: att.contentType,
          sizeBytes: att.sizeBytes,
        }))
      : []
  );
  const [readingFiles, setReadingFiles] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('https://');
  const [readReceiptRequested, setReadReceiptRequested] = useState(
    sourceMessage?.readReceiptRequested ?? false
  );
  const [appendSignature, setAppendSignature] = useState(true);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledAt, setScheduledAt] = useState(getDefaultScheduleValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiTone, setAiTone] = useState<'PROFESSIONAL' | 'CONCISE' | 'FRIENDLY' | 'EXECUTIVE'>('PROFESSIONAL');
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiDrafting, setAiDrafting] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const inlineImageInputRef = useRef<HTMLInputElement>(null);
  const editorInitializedRef = useRef(false);
  const savedRangeRef = useRef<Range | null>(null);

  useEffect(() => {
    if (editorInitializedRef.current || !editorRef.current) return;
    editorInitializedRef.current = true;
    editorRef.current.innerHTML = initialBody ? plainTextToHtml(initialBody) : '';
  }, [initialBody]);

  const activePrefs = mailboxPreferences.find((p) => p.mailboxId === fromMailboxId);

  const suggestedRecipients = useMemo(() => {
    const map = new Map<string, string>();
    for (const grp of distributionGroups) {
      map.set(grp.emailAddress, grp.displayName);
    }
    for (const mbx of mailboxes) {
      if (mbx.type !== 'ROOM') {
        map.set(mbx.primaryAddress, mbx.displayName);
      }
    }
    for (const c of contacts) {
      map.set(c.email, c.displayName);
    }
    return Array.from(map.entries()).map(([address, label]) => ({ address, label }));
  }, [contacts, distributionGroups, mailboxes]);

  const parseList = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const appendRecipient = (address: string) => {
    const existing = parseList(toRaw);
    if (!existing.some((x) => x.toLowerCase() === address.toLowerCase())) {
      setToRaw(existing.length > 0 ? `${existing.join(', ')}, ${address}` : address);
    }
  };

  const syncEditorContent = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    setBodyText(el.innerText ?? '');
    setBodyHtml(el.innerHTML ?? '');
  }, []);

  const execFormat = useCallback(
    (command: string, value?: string) => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      document.execCommand(command, false, value);
      syncEditorContent();
    },
    [syncEditorContent]
  );

  const openLinkPopover = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      savedRangeRef.current = selection.getRangeAt(0).cloneRange();
    } else {
      savedRangeRef.current = null;
    }
    setLinkUrlInput('https://');
    setLinkPopoverOpen(true);
  };

  const handleApplyLink = () => {
    const safeUrl = validateHttpUrl(linkUrlInput);
    if (!safeUrl) {
      setError('https:// / http:// URL required');
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const selection = window.getSelection();
    if (savedRangeRef.current && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRangeRef.current);
    }
    const selectedText = selection?.toString().trim();
    const anchor = document.createElement('a');
    anchor.href = safeUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = selectedText || safeUrl;
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        range.deleteContents();
        range.insertNode(anchor);
        range.setStartAfter(anchor);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      } else {
        el.appendChild(anchor);
      }
    } else {
      el.appendChild(anchor);
    }
    setLinkPopoverOpen(false);
    savedRangeRef.current = null;
    syncEditorContent();
  };

  const attachFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    setReadingFiles(true);
    try {
      const remaining = Math.max(0, MAX_ATTACHMENTS - attachments.length);
      const selected = files.slice(0, remaining);
      const readDrafts: ComposeAttachmentDraft[] = [];
      for (const file of selected) {
        if (file.size > MAX_ATTACHMENT_BYTES) {
          setError(`${t.attachmentFileTooLarge} (${file.name})`);
          continue;
        }
        const buffer = await file.arrayBuffer();
        readDrafts.push({
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          contentBase64: arrayBufferToBase64(buffer),
        });
      }
      if (readDrafts.length > 0) {
        setAttachments((prev) => [...prev, ...readDrafts]);
      }
    } finally {
      setReadingFiles(false);
    }
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    await attachFiles(files);
  };

  const insertInlineImageFile = async (file: File) => {
    setError(null);
    const mime = file.type.toLowerCase();
    if (!ALLOWED_INLINE_IMAGE_TYPES.has(mime)) {
      setError(t.inlineImageBlocked);
      return;
    }
    if (file.size > MAX_INLINE_IMAGE_BYTES) {
      setError(t.inlineImageTooLarge);
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });
    if (!dataUrl.startsWith('data:image/')) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const img = document.createElement('img');
    img.src = dataUrl;
    img.alt = file.name || 'inline-image';
    img.style.maxWidth = '100%';
    img.style.height = 'auto';
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        range.deleteContents();
        range.insertNode(img);
        range.setStartAfter(img);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      } else {
        el.appendChild(img);
      }
    } else {
      el.appendChild(img);
    }
    syncEditorContent();
  };

  const handleInlineImageInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await insertInlineImageFile(file);
  };

  const handleEditorPaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    const imageFile = files.find((f) => f.type.startsWith('image/'));
    if (imageFile) {
      e.preventDefault();
      await insertInlineImageFile(imageFile);
    }
  };

  const handleFormDrop = async (e: React.DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      await attachFiles(files);
    }
  };

  const applyTemplate = (templateId: string) => {
    let nextSubject = '';
    let nextBody = '';
    if (templateId.startsWith('CUSTOM:')) {
      const customId = templateId.slice('CUSTOM:'.length);
      const custom = customTemplates.find((ct) => ct.id === customId);
      if (custom) {
        nextSubject = custom.subject;
        nextBody = custom.bodyText;
      }
    } else if (templateId === 'MAINTENANCE') {
      nextSubject = 'Scheduled SMTP Relay & TLS Maintenance Window';
      nextBody =
        'Team,\n\nWe will perform a rolling update on our inbound/outbound SMTP transport gateways during the upcoming maintenance window. No mail loss is expected; queued messages will deliver automatically.';
      setImportance('HIGH');
    } else if (templateId === 'SECURITY') {
      nextSubject = 'DMARC Policy Enforcement & DKIM Key Alignment Update';
      nextBody =
        'Colleagues,\n\nAll outbound domains now enforce DKIM signing and DMARC p=reject alignment. Please verify third-party senders before onboarding new external relays.';
      setImportance('NORMAL');
    } else {
      return;
    }
    if (nextSubject) setSubject(nextSubject);
    const nextHtml = plainTextToHtml(nextBody);
    setBodyText(nextBody);
    setBodyHtml(nextHtml);
    if (editorRef.current) {
      editorRef.current.innerHTML = nextHtml;
    }
  };

  const handleGenerateAiDraft = async () => {
    setError(null);
    setAiDrafting(true);
    try {
      const fromMailbox = sendableMailboxes.find((m) => m.id === fromMailboxId);
      const res = await fetch('/api/exchange/ai/mail-assist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          action: 'DRAFT_REPLY',
          messageId: sourceMessage?.id,
          locale,
          tone: aiTone,
          replyMode: mode === 'replyAll' ? 'REPLY_ALL' : mode === 'reply' ? 'REPLY' : 'NEW',
          instruction: aiInstruction.trim() || undefined,
          draftSubject: subject.trim() || undefined,
          draftRecipients: toRaw.trim() || undefined,
          senderName: fromMailbox?.displayName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t.errSendFailed);
        return;
      }
      const draftedBody = (data.draft?.bodyText ?? '').trim();
      const draftedSubject = (data.draft?.subject ?? '').trim();
      if (draftedSubject && !subject.trim()) {
        setSubject(draftedSubject);
      }
      if (draftedBody) {
        const quoted =
          (mode === 'reply' || mode === 'replyAll' || mode === 'forward') && sourceMessage
            ? `\n\n${t.originalMessageDivider}\n${t.originalFrom}: ${sourceMessage.fromName} <${sourceMessage.fromAddress}>\n${t.originalSubject}: ${sourceMessage.subject}\n\n${sourceMessage.bodyText}`
            : '';
        const combined = `${draftedBody}${quoted}`;
        const nextHtml = plainTextToHtml(combined);
        setBodyText(combined);
        setBodyHtml(nextHtml);
        if (editorRef.current) {
          editorRef.current.innerHTML = nextHtml;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errSendFailed);
    } finally {
      setAiDrafting(false);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} ${t.unitByte}`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${t.unitKb}`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} ${t.unitMb}`;
  };

  const submitMessage = useCallback(
    async (actionMode: 'SEND' | 'DRAFT' | 'SCHEDULED') => {
      setError(null);
      const to = parseList(toRaw);
      const cc = parseList(ccRaw);
      const bcc = parseList(bccRaw);
      const currentText = (editorRef.current?.innerText ?? bodyText).trim();
      const currentHtml = (editorRef.current?.innerHTML ?? bodyHtml).trim();
      const hasRichMarkup = /<(?:b|strong|i|em|u|ul|ol|li|a\s|img\s)/i.test(currentHtml);

      if (actionMode !== 'DRAFT') {
        if (to.length === 0) {
          setError(t.errRecipientRequired);
          return;
        }
        if (!subject.trim()) {
          setError(t.errSubjectRequired);
          return;
        }
        if (!currentText) {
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
          bodyText: currentText,
          bodyHtml: hasRichMarkup ? currentHtml : undefined,
          importance,
          inReplyTo:
            mode === 'reply' || mode === 'replyAll' ? sourceMessage?.internetMessageId : undefined,
          scheduledAt: actionMode === 'SCHEDULED' ? new Date(scheduledAt).toISOString() : undefined,
          readReceiptRequested,
          appendSignature,
          attachments,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : t.errSendFailed);
      } finally {
        setSubmitting(false);
      }
    },
    [
      appendSignature,
      attachments,
      bccRaw,
      bodyHtml,
      bodyText,
      ccRaw,
      fromMailboxId,
      importance,
      mode,
      onClose,
      onSend,
      organizationId,
      readReceiptRequested,
      scheduledAt,
      sourceMessage?.id,
      sourceMessage?.internetMessageId,
      subject,
      t.errBodyRequired,
      t.errRecipientRequired,
      t.errSendFailed,
      t.errSubjectRequired,
      toRaw,
    ]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (linkPopoverOpen) {
          setLinkPopoverOpen(false);
          return;
        }
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void submitMessage(scheduleEnabled ? 'SCHEDULED' : 'SEND');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [linkPopoverOpen, onClose, scheduleEnabled, submitMessage]);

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
          <div className="flex items-center gap-3 min-w-0">
            <h2
              id="compose-dialog-title"
              className="text-base font-semibold text-[#242424] dark:text-[#f5f5f5] truncate"
            >
              {mode === 'new' || mode === 'draft'
                ? t.composeNewTitle
                : mode === 'forward'
                  ? t.composeForwardTitle
                  : t.composeReplyTitle}
            </h2>
            {mode === 'new' && (
              <select
                aria-label={t.templatesLabel}
                defaultValue=""
                onChange={(e) => applyTemplate(e.target.value)}
                className="hidden sm:inline-block px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[11px] font-medium text-[#424242] dark:text-[#d6d6d6]"
              >
                <option value="">{t.templatesLabel}: {t.templateNone}</option>
                <optgroup label="System">
                  <option value="MAINTENANCE">{t.templateMaintenance}</option>
                  <option value="SECURITY">{t.templateSecurityNotice}</option>
                </optgroup>
                {customTemplates.length > 0 && (
                  <optgroup label={t.customTemplatesHeading}>
                    {customTemplates.map((ct) => (
                      <option key={ct.id} value={`CUSTOM:${ct.id}`}>
                        {ct.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeSettings}
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 sm:p-1.5 rounded-lg text-[#616161] dark:text-[#adadad] hover:bg-[#ededed] dark:hover:bg-[#292929]"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDraggingFiles) setIsDraggingFiles(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDraggingFiles(false);
            }
          }}
          onDrop={(e) => void handleFormDrop(e)}
          className={`p-5 flex-1 overflow-y-auto flex flex-col gap-3 transition-colors ${
            isDraggingFiles ? 'bg-[#ebf3fc]/60 dark:bg-[#132b45]/40' : ''
          }`}
        >
          {isDraggingFiles && (
            <div className="px-3 py-2.5 rounded-lg border-2 border-dashed border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-xs font-semibold text-[#0f6cbd] dark:text-[#62abf5] flex items-center justify-center gap-2">
              <Upload className="w-4 h-4" />
              <span>{t.dropFilesHint}</span>
            </div>
          )}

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
                {sendableMailboxes.map((m) => {
                  const delegation = activeSession?.delegatedMailboxes.find(
                    (d) => d.mailboxId === m.id
                  );
                  const isOwned =
                    !activeSession ||
                    activeSession.mailboxIds.includes(m.id) ||
                    m.ownerUserId === activeSession.userId;
                  const delegateSuffix =
                    !isOwned && delegation
                      ? ` · ${delegation.accessLevel === 'SEND_ON_BEHALF' ? t.sendOnBehalfLabel : t.sendAsLabel}`
                      : '';
                  return (
                    <option key={m.id} value={m.id}>
                      {m.displayName} ({m.primaryAddress}){delegateSuffix}
                    </option>
                  );
                })}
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

          <div className="flex flex-col gap-1.5 py-1 border-b border-[#ededed] dark:border-[#292929]">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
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
                list="compose-recipient-suggestions"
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
            {suggestedRecipients.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 sm:ps-23 pb-1">
                {suggestedRecipients.slice(0, 4).map((item) => (
                  <button
                    key={item.address}
                    type="button"
                    onClick={() => appendRecipient(item.address)}
                    className="px-2 py-0.5 rounded border border-[#e0e0e0] dark:border-[#333333] bg-[#fafafa] dark:bg-[#141414] hover:border-[#0f6cbd] text-[11px] text-[#424242] dark:text-[#d6d6d6] truncate max-w-[200px]"
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
            )}
            <datalist id="compose-recipient-suggestions">
              {suggestedRecipients.map((item) => (
                <option key={item.address} value={item.address}>
                  {item.label}
                </option>
              ))}
            </datalist>
          </div>

          <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 py-1 border-b border-[#ededed] dark:border-[#292929]">
            <span className="text-xs font-semibold text-[#616161] dark:text-[#adadad] sm:w-20 shrink-0">
              {t.composeCc}
            </span>
            <input
              type="text"
              dir="ltr"
              list="compose-recipient-suggestions"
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
                list="compose-recipient-suggestions"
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

          {/* Gemini Smart Drafting Bar */}
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-md border border-[#0f6cbd]/25 bg-[#ebf3fc]/55 dark:bg-[#132b45]/45 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-[#0f6cbd] dark:text-[#62abf5] shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.aiComposeBarLabel}</span>
            </span>
            <input
              type="text"
              dir="auto"
              value={aiInstruction}
              onChange={(e) => setAiInstruction(e.target.value)}
              placeholder={t.aiInstructionPlaceholder}
              aria-label={t.aiInstructionPlaceholder}
              className="flex-1 min-w-[160px] min-h-[30px] px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs"
            />
            <select
              aria-label={t.aiDraftReplyLabel}
              value={aiTone}
              onChange={(e) =>
                setAiTone(e.target.value as 'PROFESSIONAL' | 'CONCISE' | 'FRIENDLY' | 'EXECUTIVE')
              }
              className="min-h-[30px] px-2 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs"
            >
              <option value="PROFESSIONAL">{t.aiToneProfessional}</option>
              <option value="CONCISE">{t.aiToneConcise}</option>
              <option value="FRIENDLY">{t.aiToneFriendly}</option>
              <option value="EXECUTIVE">{t.aiToneExecutive}</option>
            </select>
            <button
              type="button"
              disabled={aiDrafting}
              onClick={() => void handleGenerateAiDraft()}
              className="min-h-[30px] px-3 py-1 rounded bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60"
            >
              <Sparkles className={`w-3 h-3 ${aiDrafting ? 'animate-pulse' : ''}`} />
              <span>{aiDrafting ? t.aiGeneratingDraftBtn : t.aiGenerateDraftBtn}</span>
            </button>
          </div>

          {/* Rich-Text Formatting Toolbar + Editor */}
          <div className="flex flex-col rounded-md border border-[#e0e0e0] dark:border-[#333333] bg-[#fafafa] dark:bg-[#141414] overflow-hidden focus-within:border-[#0f6cbd] dark:focus-within:border-[#479ef5]">
            <div
              role="toolbar"
              aria-label={t.composeBodyLabel}
              className="flex flex-wrap items-center gap-1 px-2 py-1.5 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#f3f2f1] dark:bg-[#1b1b1b]"
            >
              <button
                type="button"
                onClick={() => execFormat('bold')}
                title={t.toolbarBold}
                aria-label={t.toolbarBold}
                className="p-1.5 rounded hover:bg-[#e0e0e0] dark:hover:bg-[#2e2e2e] text-[#424242] dark:text-[#d6d6d6]"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => execFormat('italic')}
                title={t.toolbarItalic}
                aria-label={t.toolbarItalic}
                className="p-1.5 rounded hover:bg-[#e0e0e0] dark:hover:bg-[#2e2e2e] text-[#424242] dark:text-[#d6d6d6]"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => execFormat('underline')}
                title={t.toolbarUnderline}
                aria-label={t.toolbarUnderline}
                className="p-1.5 rounded hover:bg-[#e0e0e0] dark:hover:bg-[#2e2e2e] text-[#424242] dark:text-[#d6d6d6]"
              >
                <Underline className="w-3.5 h-3.5" />
              </button>
              <span aria-hidden="true" className="w-px h-4 bg-[#d1d1d1] dark:bg-[#3d3d3d] mx-1" />
              <button
                type="button"
                onClick={() => execFormat('insertUnorderedList')}
                title={t.toolbarBulletList}
                aria-label={t.toolbarBulletList}
                className="p-1.5 rounded hover:bg-[#e0e0e0] dark:hover:bg-[#2e2e2e] text-[#424242] dark:text-[#d6d6d6]"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => execFormat('insertOrderedList')}
                title={t.toolbarNumberedList}
                aria-label={t.toolbarNumberedList}
                className="p-1.5 rounded hover:bg-[#e0e0e0] dark:hover:bg-[#2e2e2e] text-[#424242] dark:text-[#d6d6d6]"
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
              <span aria-hidden="true" className="w-px h-4 bg-[#d1d1d1] dark:bg-[#3d3d3d] mx-1" />
              <button
                type="button"
                onClick={openLinkPopover}
                title={t.toolbarLink}
                aria-label={t.toolbarLink}
                className="p-1.5 rounded hover:bg-[#e0e0e0] dark:hover:bg-[#2e2e2e] text-[#424242] dark:text-[#d6d6d6]"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
              <input
                ref={inlineImageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                onChange={(e) => void handleInlineImageInput(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => inlineImageInputRef.current?.click()}
                title={t.insertInlineImageBtn}
                aria-label={t.insertInlineImageBtn}
                className="p-1.5 rounded hover:bg-[#e0e0e0] dark:hover:bg-[#2e2e2e] text-[#424242] dark:text-[#d6d6d6]"
              >
                <ImageIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => execFormat('removeFormat')}
                title={t.toolbarClearFormat}
                aria-label={t.toolbarClearFormat}
                className="p-1.5 rounded hover:bg-[#e0e0e0] dark:hover:bg-[#2e2e2e] text-[#424242] dark:text-[#d6d6d6]"
              >
                <RemoveFormatting className="w-3.5 h-3.5" />
              </button>
            </div>

            {linkPopoverOpen && (
              <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#ebf3fc] dark:bg-[#132b45] text-xs">
                <input
                  type="url"
                  dir="ltr"
                  value={linkUrlInput}
                  onChange={(e) => setLinkUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyLink();
                    }
                  }}
                  placeholder={t.toolbarLinkUrlPlaceholder}
                  aria-label={t.toolbarLinkUrlPlaceholder}
                  className="flex-1 min-w-[180px] min-h-[30px] px-2 py-1 rounded border border-[#0f6cbd]/40 bg-white dark:bg-[#1f1f1f] text-xs text-[#242424] dark:text-[#f5f5f5]"
                />
                <button
                  type="button"
                  onClick={handleApplyLink}
                  className="min-h-[30px] px-2.5 rounded bg-[#0f6cbd] text-white font-semibold hover:bg-[#115ea3]"
                >
                  {t.toolbarLinkApplyBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setLinkPopoverOpen(false)}
                  className="min-h-[30px] px-2.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6] hover:bg-white dark:hover:bg-[#242424]"
                >
                  {t.toolbarLinkCancelBtn}
                </button>
              </div>
            )}

            <div className="relative">
              {!bodyText.trim() && (
                <span className="pointer-events-none absolute top-2.5 start-3 text-sm text-[#8a8886]">
                  {t.composeBodyPlaceholder}
                </span>
              )}
              <div
                ref={editorRef}
                role="textbox"
                aria-multiline="true"
                aria-label={t.composeBodyLabel}
                contentEditable
                suppressContentEditableWarning
                dir="auto"
                onInput={syncEditorContent}
                onPaste={(e) => void handleEditorPaste(e)}
                className="min-h-[150px] max-h-[320px] overflow-y-auto px-3 py-2.5 text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5 [&_a]:text-[#0f6cbd] dark:[&_a]:text-[#62abf5] [&_a]:underline [&_img]:max-w-full [&_img]:rounded"
              />
            </div>
          </div>

          {/* Real Multi-Attachment Picker */}
          <div className="flex flex-col gap-2 text-xs text-[#616161] dark:text-[#adadad]">
            <div className="flex flex-wrap items-center gap-2">
              <label className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] inline-flex items-center gap-1.5 cursor-pointer">
                <FilePlus2 className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{readingFiles ? t.sending : t.addFilesBtn}</span>
                <input
                  type="file"
                  multiple
                  disabled={readingFiles || attachments.length >= MAX_ATTACHMENTS}
                  onChange={handleFileInput}
                  className="sr-only"
                />
              </label>
              <span className="text-[11px] text-[#8a8886]">
                {attachments.length}/{MAX_ATTACHMENTS} · {t.dropFilesHint}
              </span>
            </div>

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {attachments.map((att, idx) => (
                  <div
                    key={`${att.filename}-${idx}`}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-[#e0e0e0] dark:border-[#333333] bg-[#fafafa] dark:bg-[#141414] text-xs text-[#242424] dark:text-[#f5f5f5]"
                  >
                    <Paperclip className="w-3 h-3 text-[#0f6cbd] dark:text-[#479ef5]" />
                    <span dir="ltr" className="font-mono">
                      {att.filename}
                    </span>
                    <span className="text-[11px] tabular-nums text-[#616161] dark:text-[#adadad]">
                      {formatSize(att.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      aria-label={`${t.deleteAction} ${att.filename}`}
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-[#616161] hover:text-[#c50f1f]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#616161] dark:text-[#adadad] pt-1">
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

            {activePrefs?.signatureText && appendSignature && (
              <div className="w-full text-[11px] text-[#616161] dark:text-[#adadad] bg-[#fafafa] dark:bg-[#141414] px-2.5 py-1 rounded border border-dashed border-[#d1d1d1] dark:border-[#3d3d3d] flex items-center justify-between gap-2">
                <span className="truncate font-mono">
                  {t.composeSignaturePreviewLabel} {activePrefs.signatureText}
                </span>
                <span className="text-[10px] text-[#0f6cbd] dark:text-[#62abf5] font-semibold shrink-0">
                  {t.composeSignatureWillAppend}
                </span>
              </div>
            )}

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
              <div className="flex flex-wrap items-center gap-2">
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
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setScheduledAt(getTomorrow9am())}
                    className="px-2 py-1 rounded text-[11px] font-medium border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#fafafa] dark:hover:bg-[#2e2e2e]"
                  >
                    {t.schedulePresetTomorrowBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setScheduledAt(getNextMonday9am())}
                    className="px-2 py-1 rounded text-[11px] font-medium border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#fafafa] dark:hover:bg-[#2e2e2e]"
                  >
                    {t.schedulePresetNextMonBtn}
                  </button>
                </div>
              </div>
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
              <span className="text-[10px] text-[#8a8886] hidden sm:inline">{t.ctrlEnterHint}</span>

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
