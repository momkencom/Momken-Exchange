'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Bookmark,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Download,
  FileText,
  Flag,
  Folder,
  FolderOpen,
  FolderPlus,
  Forward,
  HelpCircle,
  Inbox,
  Layers,
  ListFilter,
  MailOpen,
  Paperclip,
  PenSquare,
  Pin,
  Printer,
  Reply,
  ReplyAll,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CustomFolderView,
  EmailImportance,
  EmailMessageView,
  MailSnoozeRecord,
  MailboxSummary,
  SavedSearchFilterView,
  SystemFolderType,
} from '@/packages/types/src/index';
import type { Locale } from '@/lib/i18n';
import { UI_COPY } from '@/lib/i18n';
import { formatUtcShortDateTime } from '@/lib/date-format';
import {
  buildEmlFromMessage,
  filterMessagesAdvanced,
  sanitizeEmailHtml,
} from '@/packages/mail-core/src/client';

interface MailWorkspaceProps {
  locale: Locale;
  mailboxes: MailboxSummary[];
  customFolders: CustomFolderView[];
  messages: EmailMessageView[];
  selectedFolder: SystemFolderType;
  selectedCustomFolder?: string;
  selectedMailboxFilter: string | 'ALL';
  onSelectFolder: (folder: SystemFolderType, customFolderName?: string) => void;
  onSelectMailboxFilter: (mailboxId: string | 'ALL') => void;
  onOpenCompose: (preset?: {
    mode: 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';
    sourceMessage?: EmailMessageView;
    presetSubject?: string;
    presetBody?: string;
  }) => void;
  onOpenMailboxSettings: () => void;
  onCreateCustomFolder: (name: string) => Promise<void>;
  onDeleteCustomFolder: (folderId: string) => Promise<void>;
  onCreateTaskFromEmail: (msg: EmailMessageView) => Promise<void>;
  onQuickReply?: (
    sourceMessage: EmailMessageView,
    replyText: string,
    mode: 'REPLY' | 'REPLY_ALL'
  ) => Promise<void>;
  onDispatchScheduled?: (messageId: string) => Promise<void>;
  onEmptyFolder?: (folder: 'JUNK' | 'DELETED') => Promise<void>;
  snoozedMessages?: MailSnoozeRecord[];
  savedFilters?: SavedSearchFilterView[];
  onSnoozeMessage?: (messageId: string, snoozedUntilIso: string) => Promise<void>;
  onWakeMessage?: (messageId: string) => Promise<void>;
  onSaveSearchFilter?: (payload: {
    name: string;
    query: string;
    folder?: SystemFolderType;
    unreadOnly?: boolean;
    hasAttachments?: boolean;
  }) => Promise<void>;
  onDeleteSavedFilter?: (filterId: string) => Promise<void>;
  onMutateMessages: (
    messageIds: string[],
    action:
      | 'MARK_READ'
      | 'MARK_UNREAD'
      | 'TOGGLE_FLAG'
      | 'MOVE_FOLDER'
      | 'MOVE_CUSTOM_FOLDER'
      | 'ADD_CATEGORY'
      | 'REMOVE_CATEGORY'
      | 'DELETE_PERMANENT',
    extra?: { targetFolder?: SystemFolderType; customFolderName?: string; category?: string }
  ) => Promise<void>;
}

const AVATAR_TONES = [
  'bg-[#0f6cbd] text-white',
  'bg-[#038387] text-white',
  'bg-[#8764b8] text-white',
  'bg-[#ca5010] text-white',
  'bg-[#4f6bed] text-white',
];

const PRESET_CATEGORIES = ['Infrastructure', 'Compliance', 'Security', 'Urgent'];

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function buildSandboxedHtmlDoc(bodyHtml: string): string {
  const safeHtml = sanitizeEmailHtml(bodyHtml);
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:8px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;color:#242424;word-break:break-word;}a{color:#0f6cbd;text-decoration:underline;}blockquote{margin:8px 0;padding-inline-start:12px;border-inline-start:3px solid #d1d1d1;color:#616161;}code,pre{font-family:ui-monospace,monospace;background:#f3f2f1;padding:1px 4px;border-radius:3px;}table{border-collapse:collapse;max-width:100%;}td,th{border:1px solid #e0e0e0;padding:4px 8px;}ul,ol{padding-inline-start:20px;margin:8px 0;}p{margin:0 0 10px 0;}</style></head><body dir="auto">${safeHtml}</body></html>`;
}

export function MailWorkspace({
  locale,
  mailboxes,
  customFolders,
  messages,
  selectedFolder,
  selectedCustomFolder,
  selectedMailboxFilter,
  onSelectFolder,
  onSelectMailboxFilter,
  onOpenCompose,
  onOpenMailboxSettings,
  onCreateCustomFolder,
  onDeleteCustomFolder,
  onCreateTaskFromEmail,
  onQuickReply,
  onDispatchScheduled,
  onEmptyFolder,
  snoozedMessages = [],
  savedFilters = [],
  onSnoozeMessage,
  onWakeMessage,
  onSaveSearchFilter,
  onDeleteSavedFilter,
  onMutateMessages,
}: MailWorkspaceProps) {
  const t = UI_COPY[locale];
  const [searchQuery, setSearchQuery] = useState('');
  const [listFilter, setListFilter] = useState<'ALL' | 'UNREAD' | 'FLAGGED'>('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [hasAttachmentsOnly, setHasAttachmentsOnly] = useState(false);
  const [importanceFilter, setImportanceFilter] = useState<EmailImportance | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [conversationView, setConversationView] = useState(true);

  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(
    messages.find((m) => m.folder === 'INBOX')?.id ?? messages[0]?.id ?? null
  );
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [mobilePane, setMobilePane] = useState<'LIST' | 'DETAIL'>('LIST');
  const [mobileFoldersOpen, setMobileFoldersOpen] = useState(false);
  const [foldersExpanded, setFoldersExpanded] = useState(true);
  const [customFoldersExpanded, setCustomFoldersExpanded] = useState(true);
  const [sharedExpanded, setSharedExpanded] = useState(true);
  const [newFolderName, setNewFolderName] = useState('');
  const [categoryInput, setCategoryInput] = useState('');

  const [showHeadersInspector, setShowHeadersInspector] = useState(false);
  const [renderMode, setRenderMode] = useState<'TEXT' | 'HTML'>('TEXT');
  const [quickReplyText, setQuickReplyText] = useState('');
  const [sendingQuickReply, setSendingQuickReply] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [confirmEmptyPending, setConfirmEmptyPending] = useState(false);
  const [expandedThreadIds, setExpandedThreadIds] = useState<Record<string, boolean>>({});
  const [snoozeMenuOpen, setSnoozeMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [saveFilterOpen, setSaveFilterOpen] = useState(false);
  const [savedFilterName, setSavedFilterName] = useState('');
  const [aiBriefByThread, setAiBriefByThread] = useState<
    Record<
      string,
      {
        summary: string;
        keyPoints: string[];
        actionItems: Array<{ owner: string; task: string; dueHint?: string }>;
        urgency: 'LOW' | 'NORMAL' | 'HIGH';
        suggestedReplyIntent: string;
        messageCount: number;
      }
    >
  >({});
  const [aiBriefOpen, setAiBriefOpen] = useState(false);
  const [aiBriefLoading, setAiBriefLoading] = useState(false);
  const [aiDraftingTone, setAiDraftingTone] = useState<'PROFESSIONAL' | 'CONCISE' | 'FRIENDLY' | 'EXECUTIVE' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const buildSnoozeIso = (preset: 'LATER' | 'TOMORROW' | 'NEXT_WEEK') => {
    const now = new Date();
    if (preset === 'LATER') {
      return new Date(now.getTime() + 3 * 3600_000).toISOString();
    }
    if (preset === 'TOMORROW') {
      const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 9, 0, 0));
      return tomorrow.toISOString();
    }
    const day = now.getUTCDay();
    const daysUntilMonday = (8 - day) % 7 || 7;
    const nextMon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilMonday, 9, 0, 0));
    return nextMon.toISOString();
  };

  const handleDownloadEml = (msg: EmailMessageView) => {
    const eml = buildEmlFromMessage(msg);
    const blob = new Blob([eml], { type: 'message/rfc822;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = msg.subject.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 48) || msg.id;
    link.download = `${safeName}.eml`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const folderItems: Array<{
    key: SystemFolderType;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'INBOX', label: t.inbox, icon: Inbox },
    { key: 'SENT', label: t.sent, icon: Send },
    { key: 'DRAFTS', label: t.drafts, icon: FileText },
    { key: 'OUTBOX', label: t.outbox, icon: Clock },
    { key: 'ARCHIVE', label: t.archive, icon: Archive },
    { key: 'JUNK', label: t.junk, icon: ShieldAlert },
    { key: 'DELETED', label: t.deleted, icon: Trash2 },
  ];

  const allCategories = useMemo(() => {
    const set = new Set<string>(PRESET_CATEGORIES);
    for (const m of messages) {
      for (const c of m.categories) set.add(c);
    }
    return Array.from(set);
  }, [messages]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, { total: number; unread: number }> = {
      INBOX: { total: 0, unread: 0 },
      SENT: { total: 0, unread: 0 },
      DRAFTS: { total: 0, unread: 0 },
      OUTBOX: { total: 0, unread: 0 },
      ARCHIVE: { total: 0, unread: 0 },
      JUNK: { total: 0, unread: 0 },
      DELETED: { total: 0, unread: 0 },
    };
    const customCounts: Record<string, number> = {};

    for (const msg of messages) {
      if (selectedMailboxFilter !== 'ALL' && msg.mailboxId !== selectedMailboxFilter) continue;
      if (msg.folder === 'CUSTOM' && msg.customFolderName) {
        customCounts[msg.customFolderName] = (customCounts[msg.customFolderName] ?? 0) + 1;
      } else {
        if (!counts[msg.folder]) counts[msg.folder] = { total: 0, unread: 0 };
        counts[msg.folder].total += 1;
        if (!msg.isRead) counts[msg.folder].unread += 1;
      }
    }
    return { system: counts, custom: customCounts };
  }, [messages, selectedMailboxFilter]);

  const [beforeDate, setBeforeDate] = useState('');
  const [afterDate, setAfterDate] = useState('');
  const [quickReplyMode, setQuickReplyMode] = useState<'REPLY' | 'REPLY_ALL'>('REPLY');

  const handleTogglePin = async (msg: EmailMessageView) => {
    const isPinned = msg.categories.includes('Pinned');
    if (isPinned) {
      await onMutateMessages([msg.id], 'REMOVE_CATEGORY', { category: 'Pinned' });
    } else {
      await onMutateMessages([msg.id], 'ADD_CATEGORY', { category: 'Pinned' });
    }
  };

  const filteredMessages = useMemo(() => {
    return filterMessagesAdvanced(messages, {
      folder: selectedFolder,
      customFolderName: selectedCustomFolder,
      mailboxId: selectedMailboxFilter,
      listFilter,
      searchQuery,
      hasAttachmentsOnly,
      importance: importanceFilter,
      category: categoryFilter,
      beforeDate: beforeDate || undefined,
      afterDate: afterDate || undefined,
    });
  }, [
    messages,
    selectedFolder,
    selectedCustomFolder,
    selectedMailboxFilter,
    listFilter,
    searchQuery,
    hasAttachmentsOnly,
    importanceFilter,
    categoryFilter,
    beforeDate,
    afterDate,
  ]);

  const displayRows = useMemo(() => {
    if (!conversationView) {
      const rows = filteredMessages.map((msg) => ({
        lead: msg,
        threadMessages: [msg],
      }));
      return rows.sort((a, b) => {
        const aPinned = a.lead.categories.includes('Pinned') ? 1 : 0;
        const bPinned = b.lead.categories.includes('Pinned') ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        return Date.parse(b.lead.receivedAt) - Date.parse(a.lead.receivedAt);
      });
    }
    const grouped = new Map<string, EmailMessageView[]>();
    for (const msg of filteredMessages) {
      const list = grouped.get(msg.threadId) ?? [];
      list.push(msg);
      grouped.set(msg.threadId, list);
    }
    const rows = Array.from(grouped.values()).map((items) => {
      const sorted = [...items].sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
      return {
        lead: sorted[0],
        threadMessages: sorted.reverse(),
      };
    });
    return rows.sort((a, b) => {
      const aPinned = a.lead.categories.includes('Pinned') ? 1 : 0;
      const bPinned = b.lead.categories.includes('Pinned') ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return Date.parse(b.lead.receivedAt) - Date.parse(a.lead.receivedAt);
    });
  }, [filteredMessages, conversationView]);

  const activeMessage = useMemo(() => {
    const found = filteredMessages.find((m) => m.id === selectedMessageId);
    return found ?? displayRows[0]?.lead ?? null;
  }, [filteredMessages, selectedMessageId, displayRows]);

  const activeThreadMessages = useMemo(() => {
    if (!activeMessage) return [];
    if (!conversationView) return [activeMessage];
    const items = messages.filter(
      (m) =>
        m.threadId === activeMessage.threadId &&
        (selectedMailboxFilter === 'ALL' || m.mailboxId === selectedMailboxFilter)
    );
    return items.sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt));
  }, [activeMessage, conversationView, messages, selectedMailboxFilter]);

  // Keyboard shortcuts for fast Inbox triage (j/k navigate, r reply, e archive, / search, c compose)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isInput || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'c') {
        e.preventDefault();
        onOpenCompose({ mode: 'new' });
      } else if (e.key === 'j' && displayRows.length > 0) {
        e.preventDefault();
        const currentIdx = displayRows.findIndex(
          (row) => row.lead.id === activeMessage?.id || row.lead.threadId === activeMessage?.threadId
        );
        const nextRow = displayRows[Math.min(displayRows.length - 1, currentIdx + 1)];
        if (nextRow) {
          setSelectedMessageId(nextRow.lead.id);
        }
      } else if (e.key === 'k' && displayRows.length > 0) {
        e.preventDefault();
        const currentIdx = displayRows.findIndex(
          (row) => row.lead.id === activeMessage?.id || row.lead.threadId === activeMessage?.threadId
        );
        const prevRow = displayRows[Math.max(0, currentIdx - 1)];
        if (prevRow) {
          setSelectedMessageId(prevRow.lead.id);
        }
      } else if (e.key === 'r' && activeMessage) {
        e.preventDefault();
        onOpenCompose({ mode: 'reply', sourceMessage: activeMessage });
      } else if (e.key === 'e' && activeMessage) {
        e.preventDefault();
        void onMutateMessages([activeMessage.id], 'MOVE_FOLDER', { targetFolder: 'ARCHIVE' });
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShortcutsOpen(false);
        setSnoozeMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMessage, displayRows, onMutateMessages, onOpenCompose]);

  const activeFolderLabel = selectedCustomFolder
    ? selectedCustomFolder
    : (folderItems.find((f) => f.key === selectedFolder)?.label ?? t.inbox);

  const ribbonTargetIds =
    checkedIds.length > 0 ? checkedIds : activeMessage ? [activeMessage.id] : [];

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    hasAttachmentsOnly ||
    importanceFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    listFilter !== 'ALL';

  const allRowIds = displayRows.map((r) => r.lead.id);
  const allRowsChecked =
    allRowIds.length > 0 && allRowIds.every((id) => checkedIds.includes(id));

  const handleToggleSelectAll = () => {
    if (allRowsChecked) {
      setCheckedIds([]);
    } else {
      setCheckedIds(allRowIds);
    }
  };

  const handleSelectMessage = async (msg: EmailMessageView) => {
    setSelectedMessageId(msg.id);
    setMobilePane('DETAIL');
    if (!msg.isRead) {
      await onMutateMessages([msg.id], 'MARK_READ');
    }
  };

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const formatShortTime = (iso: string) => formatUtcShortDateTime(iso, locale);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} ${t.unitByte}`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${t.unitKb}`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} ${t.unitMb}`;
  };

  const handleAddCustomFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await onCreateCustomFolder(newFolderName.trim());
    setNewFolderName('');
  };

  const handleDownloadAttachment = async (
    att: EmailMessageView['attachments'][number],
    msg: EmailMessageView
  ) => {
    setAttachmentError(null);
    if (att.scanStatus === 'QUARANTINED') {
      setAttachmentError(t.attachmentQuarantinedError);
      return;
    }
    try {
      const url = `/api/exchange/attachments/${encodeURIComponent(att.id)}?organizationId=${encodeURIComponent(msg.organizationId)}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (res.status === 403) {
        setAttachmentError(t.attachmentQuarantinedError);
        return;
      }
      if (!res.ok) {
        setAttachmentError(t.attachmentDownloadFailed);
        return;
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = att.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setAttachmentError(t.attachmentDownloadFailed);
    }
  };

  const handleSendQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMessage || !quickReplyText.trim() || !onQuickReply) return;
    setSendingQuickReply(true);
    try {
      await onQuickReply(activeMessage, quickReplyText.trim(), quickReplyMode);
      setQuickReplyText('');
    } finally {
      setSendingQuickReply(false);
    }
  };

  const activeThreadAiBrief = activeMessage ? aiBriefByThread[activeMessage.threadId] ?? null : null;

  const handleSummarizeActiveThread = async () => {
    if (!activeMessage) return;
    setAiError(null);
    setAiBriefOpen(true);
    if (aiBriefByThread[activeMessage.threadId]) {
      return;
    }
    setAiBriefLoading(true);
    try {
      const res = await fetch('/api/exchange/ai/mail-assist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: activeMessage.organizationId,
          action: 'SUMMARIZE_THREAD',
          messageId: activeMessage.id,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error ?? 'Failed to summarize email thread');
        return;
      }
      if (data.summary) {
        setAiBriefByThread((prev) => ({
          ...prev,
          [activeMessage.threadId]: {
            ...data.summary,
            messageCount: data.messageCount ?? 1,
          },
        }));
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to summarize email thread');
    } finally {
      setAiBriefLoading(false);
    }
  };

  const handleDraftReplyWithAi = async (
    tone: 'PROFESSIONAL' | 'CONCISE' | 'FRIENDLY' | 'EXECUTIVE',
    openInComposer = false
  ) => {
    if (!activeMessage) return;
    setAiError(null);
    setAiDraftingTone(tone);
    try {
      const ownMailbox = mailboxes.find((m) => m.id === activeMessage.mailboxId);
      const res = await fetch('/api/exchange/ai/mail-assist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: activeMessage.organizationId,
          action: 'DRAFT_REPLY',
          messageId: activeMessage.id,
          locale,
          tone,
          replyMode: quickReplyMode === 'REPLY_ALL' ? 'REPLY_ALL' : 'REPLY',
          senderName: ownMailbox?.displayName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error ?? 'Failed to draft reply');
        return;
      }
      const draftedBody = data.draft?.bodyText ?? '';
      if (!draftedBody) return;
      if (openInComposer) {
        onOpenCompose({
          mode: quickReplyMode === 'REPLY_ALL' ? 'replyAll' : 'reply',
          sourceMessage: activeMessage,
          presetSubject: data.draft?.subject,
          presetBody: `${draftedBody}\n\n${t.originalMessageDivider}\n${t.originalFrom}: ${activeMessage.fromName} <${activeMessage.fromAddress}>\n${t.originalSubject}: ${activeMessage.subject}\n\n${activeMessage.bodyText}`,
        });
      } else {
        setQuickReplyText(draftedBody);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to draft reply');
    } finally {
      setAiDraftingTone(null);
    }
  };

  const quickReplyRecipientSummary = useMemo(() => {
    if (!activeMessage) return '';
    if (quickReplyMode === 'REPLY') {
      return activeMessage.fromAddress;
    }
    const ownMailbox = mailboxes.find((m) => m.id === activeMessage.mailboxId);
    const ownAddr = ownMailbox?.primaryAddress.toLowerCase();
    const seen = new Set<string>();
    const list: string[] = [];
    for (const addr of [
      activeMessage.fromAddress,
      ...activeMessage.to.map((r) => r.address),
      ...activeMessage.cc.map((r) => r.address),
    ]) {
      const norm = addr.trim().toLowerCase();
      if (!norm || seen.has(norm) || (ownAddr && norm === ownAddr && list.length > 0)) continue;
      seen.add(norm);
      list.push(addr.trim());
    }
    return list.join(', ');
  }, [activeMessage, mailboxes, quickReplyMode]);

  const renderFolderListContent = (onPicked?: () => void) => (
    <div className="flex flex-col gap-3">
      <div>
        <button
          type="button"
          onClick={() => setFoldersExpanded((prev) => !prev)}
          className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-[#424242] dark:text-[#d6d6d6] hover:text-[#242424] dark:hover:text-white"
        >
          {foldersExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0 rtl:rotate-180" />
          )}
          <span>{t.folders}</span>
        </button>

        {foldersExpanded && (
          <nav aria-label="Mail folders" className="flex flex-col gap-0.5 mt-1">
            {folderItems.map((item) => {
              const Icon = item.icon;
              const active = !selectedCustomFolder && selectedFolder === item.key;
              const unread = folderCounts.system[item.key]?.unread ?? 0;
              const total = folderCounts.system[item.key]?.total ?? 0;
              const badgeCount =
                item.key === 'DRAFTS' || item.key === 'OUTBOX' ? total : unread;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onSelectFolder(item.key, undefined);
                    setCheckedIds([]);
                    setConfirmEmptyPending(false);
                    setMobilePane('LIST');
                    onPicked?.();
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[40px] lg:min-h-[32px] flex items-center justify-between px-3 py-1.5 rounded-md text-[13px] transition-colors ${
                    active
                      ? 'bg-[#cfe4fa] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] font-semibold'
                      : 'text-[#424242] dark:text-[#d6d6d6] hover:bg-[#e6e6e6]/70 dark:hover:bg-[#292929]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span className="text-xs font-mono tabular-nums text-[#0f6cbd] dark:text-[#62abf5] font-semibold">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Custom Folders Section */}
      <div className="border-t border-[#e0e0e0] dark:border-[#2e2e2e] pt-2.5">
        <button
          type="button"
          onClick={() => setCustomFoldersExpanded((prev) => !prev)}
          className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-[#424242] dark:text-[#d6d6d6] hover:text-[#242424] dark:hover:text-white"
        >
          {customFoldersExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0 rtl:rotate-180" />
          )}
          <span className="truncate">{t.customFoldersHeading}</span>
        </button>

        {customFoldersExpanded && (
          <div className="flex flex-col gap-1 mt-1">
            {customFolders.map((cf) => {
              const active = selectedFolder === 'CUSTOM' && selectedCustomFolder === cf.name;
              const count = folderCounts.custom[cf.name] ?? 0;
              return (
                <div key={cf.id} className="flex items-center gap-1 group">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectFolder('CUSTOM', cf.name);
                      setCheckedIds([]);
                      setConfirmEmptyPending(false);
                      setMobilePane('LIST');
                      onPicked?.();
                    }}
                    className={`flex-1 min-w-0 min-h-[36px] lg:min-h-[30px] flex items-center justify-between px-3 py-1 rounded-md text-xs transition-colors ${
                      active
                        ? 'bg-[#cfe4fa] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] font-semibold'
                        : 'text-[#424242] dark:text-[#d6d6d6] hover:bg-[#e6e6e6]/70 dark:hover:bg-[#292929]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Folder className="w-3.5 h-3.5 shrink-0" />
                      <span dir="auto" className="truncate">
                        {cf.name}
                      </span>
                    </span>
                    {count > 0 && <span className="text-[11px] tabular-nums">{count}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCustomFolder(cf.id)}
                    aria-label={`${t.deleteAction} ${cf.name}`}
                    className="p-1.5 rounded text-[#8a8886] hover:text-[#c50f1f] opacity-80 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}

            <form onSubmit={handleAddCustomFolder} className="flex items-center gap-1 px-1 pt-1">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder={t.newFolderPlaceholder}
                aria-label={t.newFolderPlaceholder}
                className="flex-1 min-w-0 min-h-[32px] px-2 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] text-xs"
              />
              <button
                type="submit"
                aria-label={t.createFolderBtn}
                className="min-h-[32px] px-2 rounded bg-[#0f6cbd] text-white text-xs font-semibold hover:bg-[#115ea3] inline-flex items-center justify-center shrink-0"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Shared Mailboxes Filter */}
      <div className="border-t border-[#e0e0e0] dark:border-[#2e2e2e] pt-2.5">
        <button
          type="button"
          onClick={() => setSharedExpanded((prev) => !prev)}
          className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-[#424242] dark:text-[#d6d6d6] hover:text-[#242424] dark:hover:text-white"
        >
          {sharedExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0 rtl:rotate-180" />
          )}
          <span className="truncate">{t.sharedMailboxes}</span>
        </button>

        {sharedExpanded && (
          <div className="flex flex-col gap-0.5 mt-1">
            <button
              type="button"
              onClick={() => {
                onSelectMailboxFilter('ALL');
                onPicked?.();
              }}
              className={`min-h-[36px] lg:min-h-[30px] text-start px-3 py-1 rounded-md text-xs transition-colors truncate ${
                selectedMailboxFilter === 'ALL'
                  ? 'bg-[#e6e6e6] dark:bg-[#292929] text-[#242424] dark:text-white font-semibold'
                  : 'text-[#616161] dark:text-[#adadad] hover:bg-[#e6e6e6]/60 dark:hover:bg-[#292929]'
              }`}
            >
              {t.allTenantMailboxes}
            </button>
            {mailboxes
              .filter((m) => m.type !== 'ROOM')
              .map((mbx) => (
                <button
                  key={mbx.id}
                  type="button"
                  onClick={() => {
                    onSelectMailboxFilter(mbx.id);
                    onPicked?.();
                  }}
                  className={`min-h-[36px] lg:min-h-[30px] text-start px-3 py-1 rounded-md text-xs transition-colors truncate ${
                    selectedMailboxFilter === mbx.id
                      ? 'bg-[#e6e6e6] dark:bg-[#292929] text-[#242424] dark:text-white font-semibold'
                      : 'text-[#616161] dark:text-[#adadad] hover:bg-[#e6e6e6]/60 dark:hover:bg-[#292929]'
                  }`}
                >
                  {mbx.displayName}
                </button>
              ))}
            </div>
        )}
      </div>

      {(() => {
        const quotaMailbox =
          selectedMailboxFilter !== 'ALL'
            ? mailboxes.find((m) => m.id === selectedMailboxFilter) ?? mailboxes[0]
            : mailboxes.find((m) => m.type === 'USER') ?? mailboxes[0];
        if (!quotaMailbox) return null;
        const quotaPct = Math.min(
          100,
          Math.round((quotaMailbox.usedMb / Math.max(1, quotaMailbox.quotaMb)) * 100)
        );
        return (
          <div className="border-t border-[#e0e0e0] dark:border-[#2e2e2e] pt-2.5 mt-auto px-1 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
              <span>{t.mailboxStorageUsedLabel}</span>
              <span className="font-mono tabular-nums">{quotaPct}%</span>
            </div>
            <div className="h-1.5 w-full bg-[#e0e0e0] dark:bg-[#333333] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${quotaPct >= 90 ? 'bg-rose-600' : quotaPct >= 75 ? 'bg-amber-500' : 'bg-[#0f6cbd] dark:bg-[#479ef5]'}`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
            <p className="text-[10px] font-mono text-[#8a8886] tabular-nums truncate">
              {quotaMailbox.usedMb} MB / {quotaMailbox.quotaMb} MB
            </p>
          </div>
        );
      })()}
    </div>
  );

  return (
    <div className="flex flex-col h-full min-h-[calc(100vh-148px)] lg:min-h-[680px] border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg overflow-hidden bg-white dark:bg-[#1f1f1f] shadow-2xs">
      {/* Desktop Outlook Fluent Command Ribbon */}
      <div
        role="toolbar"
        aria-label="Outlook mail command ribbon"
        className="hidden lg:flex items-center justify-between gap-2 px-3 py-2 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f]"
      >
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenCompose({ mode: 'new' })}
            className="px-3 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:hover:bg-[#62abf5] text-white dark:text-[#0b141f] text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <PenSquare className="w-3.5 h-3.5 shrink-0" />
            <span>{t.newMessage}</span>
          </button>

          <span aria-hidden="true" className="h-5 w-px bg-[#e0e0e0] dark:bg-[#2e2e2e] mx-1" />

          <button
            type="button"
            disabled={ribbonTargetIds.length === 0}
            onClick={async () => {
              if (ribbonTargetIds.length === 0) return;
              await onMutateMessages(
                ribbonTargetIds,
                selectedFolder === 'DELETED' ? 'DELETE_PERMANENT' : 'MOVE_FOLDER',
                { targetFolder: 'DELETED' }
              );
              setCheckedIds([]);
            }}
            className="px-2 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] hover:text-[#c50f1f] disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.deleteMsg}</span>
          </button>

          <button
            type="button"
            disabled={ribbonTargetIds.length === 0}
            onClick={async () => {
              if (ribbonTargetIds.length === 0) return;
              await onMutateMessages(ribbonTargetIds, 'MOVE_FOLDER', { targetFolder: 'ARCHIVE' });
              setCheckedIds([]);
            }}
            className="px-2 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <Archive className="w-3.5 h-3.5 text-[#107c10] dark:text-emerald-400" />
            <span>{t.moveToArchive}</span>
          </button>

          <button
            type="button"
            disabled={ribbonTargetIds.length === 0}
            onClick={async () => {
              if (ribbonTargetIds.length === 0) return;
              await onMutateMessages(ribbonTargetIds, 'MOVE_FOLDER', { targetFolder: 'JUNK' });
              setCheckedIds([]);
            }}
            className="px-2 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-[#ca5010] dark:text-amber-400" />
            <span>{t.moveToJunk}</span>
          </button>

          <button
            type="button"
            disabled={ribbonTargetIds.length === 0}
            onClick={async () => {
              if (ribbonTargetIds.length === 0) return;
              const markAction =
                activeMessage && !activeMessage.isRead && checkedIds.length === 0
                  ? 'MARK_READ'
                  : 'MARK_UNREAD';
              await onMutateMessages(ribbonTargetIds, markAction);
            }}
            className="px-2 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <MailOpen className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>
              {activeMessage && !activeMessage.isRead && checkedIds.length === 0
                ? t.markRead
                : t.markUnread}
            </span>
          </button>

          <button
            type="button"
            disabled={ribbonTargetIds.length === 0}
            onClick={async () => {
              if (ribbonTargetIds.length === 0) return;
              await onMutateMessages(ribbonTargetIds, 'TOGGLE_FLAG');
            }}
            className="px-2 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <Flag className="w-3.5 h-3.5 text-[#ca5010] dark:text-amber-400" />
            <span>{activeMessage?.isFlagged ? t.unflagMsg : t.flagMsg}</span>
          </button>

          {customFolders.length > 0 && ribbonTargetIds.length > 0 && (
            <select
              aria-label={t.moveToCustomFolder}
              value=""
              onChange={async (e) => {
                if (!e.target.value) return;
                await onMutateMessages(ribbonTargetIds, 'MOVE_CUSTOM_FOLDER', {
                  customFolderName: e.target.value,
                });
                setCheckedIds([]);
              }}
              className="px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-xs font-medium"
            >
              <option value="">{t.moveToCustomFolder}...</option>
              {customFolders.map((cf) => (
                <option key={cf.id} value={cf.name}>
                  {cf.name}
                </option>
              ))}
            </select>
          )}

          {(selectedFolder === 'JUNK' || selectedFolder === 'DELETED') &&
            displayRows.length > 0 &&
            onEmptyFolder && (
              <>
                <span aria-hidden="true" className="h-5 w-px bg-[#e0e0e0] dark:bg-[#2e2e2e] mx-1" />
                {!confirmEmptyPending ? (
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyPending(true)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#c50f1f] hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.emptyFolderBtn}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      await onEmptyFolder(selectedFolder);
                      setConfirmEmptyPending(false);
                      setCheckedIds([]);
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-[#c50f1f] text-white text-xs font-semibold hover:bg-rose-700 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.confirmEmptyFolderBtn}</span>
                  </button>
                )}
              </>
            )}

          <span aria-hidden="true" className="h-5 w-px bg-[#e0e0e0] dark:bg-[#2e2e2e] mx-1" />

          <button
            type="button"
            onClick={() => setConversationView((prev) => !prev)}
            aria-pressed={conversationView}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium border inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
              conversationView
                ? 'border-[#0f6cbd]/40 bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                : 'border-transparent text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t.conversationThreadsToggle}</span>
          </button>

          <button
            type="button"
            onClick={onOpenMailboxSettings}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>{t.mailboxSettingsBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label={t.shortcutsTitle}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>{t.shortcutsBtn}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs tabular-nums text-[#616161] dark:text-[#adadad] shrink-0">
          {checkedIds.length > 0 ? (
            <>
              <span className="font-semibold text-[#0f6cbd] dark:text-[#62abf5]">
                {checkedIds.length} {t.selectedCountSuffix}
              </span>
              <button
                type="button"
                onClick={() => setCheckedIds([])}
                className="text-xs underline hover:text-[#242424] dark:hover:text-white"
              >
                {t.clearSelection}
              </button>
            </>
          ) : (
            <span>
              {activeFolderLabel} · {displayRows.length}
            </span>
          )}
        </div>
      </div>

      {/* 3-Pane Outlook Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0">
        {/* Pane 1: Desktop Folders & Mailboxes Column */}
        <aside
          aria-label={t.folders}
          className="hidden lg:flex lg:col-span-3 xl:col-span-2 border-e border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#f3f2f1] dark:bg-[#1b1b1b] p-2.5 flex-col gap-3 overflow-y-auto"
        >
          {renderFolderListContent()}
        </aside>

        {/* Pane 2: Message List Column */}
        <section
          aria-label={t.inbox}
          className={`${
            mobilePane === 'LIST' ? 'flex' : 'hidden lg:flex'
          } print-hidden lg:col-span-4 xl:col-span-4 lg:border-e border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex-col`}
        >
          <div className="px-3.5 pt-3 pb-0 border-b border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-col gap-2">
            {/* Mobile Folder & Settings Row */}
            <div className="flex lg:hidden items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMobileFoldersOpen(true)}
                aria-label={t.chooseFolder}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm font-semibold text-[#242424] dark:text-white inline-flex items-center gap-2 min-w-0"
              >
                <FolderOpen className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                <span className="truncate">{activeFolderLabel}</span>
              </button>

              <button
                type="button"
                onClick={onOpenMailboxSettings}
                aria-label={t.mailboxSettingsBtn}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-medium text-[#242424] dark:text-white inline-flex items-center gap-1.5 shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#0f6cbd]" />
                <span>{t.mailboxSettingsBtn}</span>
              </button>
            </div>

            <div className="hidden lg:flex items-center justify-between pt-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={allRowsChecked}
                  onChange={handleToggleSelectAll}
                  aria-label={t.selectAllLabel}
                  title={t.selectAllLabel}
                  className="w-3.5 h-3.5 rounded border-[#8a8886] accent-[#0f6cbd] cursor-pointer"
                />
                <h2 className="text-sm font-semibold text-[#242424] dark:text-white truncate">
                  {activeFolderLabel}
                </h2>
              </div>
              {(folderCounts.system[selectedFolder]?.unread ?? 0) > 0 && !selectedCustomFolder && (
                <span className="text-xs tabular-nums text-[#0f6cbd] dark:text-[#62abf5] font-semibold">
                  {folderCounts.system[selectedFolder].unread} {t.unreadCountSuffix}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#616161] dark:text-[#adadad] absolute top-3 lg:top-2.5 start-3 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  aria-label={t.searchPlaceholder}
                  className="w-full min-h-[44px] lg:min-h-[34px] ps-9 pe-3 py-2 lg:py-1 text-sm rounded-lg lg:rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5] placeholder:text-[#707070] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowFilters((prev) => !prev)}
                aria-expanded={showFilters}
                aria-label={t.filtersToggle}
                className={`min-h-[44px] lg:min-h-[34px] px-2.5 rounded-lg lg:rounded-md border text-xs font-medium inline-flex items-center gap-1 shrink-0 ${
                  showFilters || hasAttachmentsOnly || importanceFilter !== 'ALL' || categoryFilter !== 'ALL'
                    ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                    : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#616161] dark:text-[#adadad]'
                }`}
              >
                <ListFilter className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.filtersToggle}</span>
              </button>
            </div>

            {/* Quick Operator Helper Chips */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[11px]">
              <span className="text-[#8a8886] shrink-0 text-[10px] uppercase font-semibold">
                {t.searchFilterLabel}
              </span>
              {[
                { label: t.chipHasAttachments, query: 'has:attachment' },
                { label: t.chipUnread, query: 'is:unread' },
                { label: t.chipFlagged, query: 'is:flagged' },
                { label: t.chipPinned, query: 'category:Pinned' },
                { label: t.chipHighPriority, query: 'importance:high' },
              ].map((chip) => {
                const isActive = searchQuery.includes(chip.query);
                return (
                  <button
                    key={chip.query}
                    type="button"
                    onClick={() => {
                      if (isActive) {
                        setSearchQuery((prev) => prev.replace(chip.query, '').trim());
                      } else {
                        setSearchQuery((prev) => (prev ? `${prev} ${chip.query}` : chip.query));
                      }
                    }}
                    className={`px-2 py-0.5 rounded-full border shrink-0 font-medium transition-colors cursor-pointer text-[10.5px] ${
                      isActive
                        ? 'bg-[#0f6cbd] text-white border-[#0f6cbd]'
                        : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#616161] dark:text-[#adadad] hover:border-[#0f6cbd]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {showFilters && (
              <div className="flex flex-col gap-1.5 pb-1 text-xs">
                <div className="grid grid-cols-3 gap-1.5">
                  <label className="flex items-center gap-1.5 px-2 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] cursor-pointer truncate">
                    <input
                      type="checkbox"
                      checked={hasAttachmentsOnly}
                      onChange={(e) => setHasAttachmentsOnly(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#0f6cbd]"
                    />
                    <span className="truncate">{t.hasAttachmentsFilter}</span>
                  </label>

                  <select
                    aria-label={t.importance}
                    value={importanceFilter}
                    onChange={(e) => setImportanceFilter(e.target.value as EmailImportance | 'ALL')}
                    className="px-2 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  >
                    <option value="ALL">{t.allPrioritiesOption}</option>
                    <option value="HIGH">{t.importanceHigh}</option>
                    <option value="NORMAL">{t.importanceNormal}</option>
                    <option value="LOW">{t.importanceLow}</option>
                  </select>

                  <select
                    aria-label={t.addCategoryAction}
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="px-2 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  >
                    <option value="ALL">{t.allCategoriesOption}</option>
                    {allCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414]">
                    <span className="text-[#8a8886] shrink-0">{t.dateAfterLabel}</span>
                    <input
                      type="date"
                      value={afterDate}
                      onChange={(e) => setAfterDate(e.target.value)}
                      className="w-full bg-transparent text-xs text-[#242424] dark:text-[#f5f5f5] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414]">
                    <span className="text-[#8a8886] shrink-0">{t.dateBeforeLabel}</span>
                    <input
                      type="date"
                      value={beforeDate}
                      onChange={(e) => setBeforeDate(e.target.value)}
                      className="w-full bg-transparent text-xs text-[#242424] dark:text-[#f5f5f5] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Saved Search Filters Strip */}
            {(savedFilters.length > 0 || (onSaveSearchFilter && hasActiveFilters)) && (
              <div className="flex flex-wrap items-center gap-1.5 pb-1 text-[11px]">
                {savedFilters.length > 0 && (
                  <span className="text-[#8a8886] text-[10px] uppercase font-semibold inline-flex items-center gap-1">
                    <Bookmark className="w-3 h-3" />
                    <span>{t.savedFiltersLabel}</span>
                  </span>
                )}
                {savedFilters.map((flt) => (
                  <span
                    key={flt.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[#242424] dark:text-[#e0e0e0]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery(flt.query);
                        setHasAttachmentsOnly(Boolean(flt.hasAttachments));
                        setListFilter(flt.unreadOnly ? 'UNREAD' : 'ALL');
                        if (flt.folder) {
                          onSelectFolder(flt.folder, undefined);
                        }
                      }}
                      className="font-medium hover:text-[#0f6cbd] dark:hover:text-[#62abf5]"
                    >
                      {flt.name}
                    </button>
                    {onDeleteSavedFilter && (
                      <button
                        type="button"
                        onClick={() => void onDeleteSavedFilter(flt.id)}
                        aria-label={`${t.deleteAction} ${flt.name}`}
                        className="text-[#8a8886] hover:text-[#c50f1f]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
                {onSaveSearchFilter && hasActiveFilters && !saveFilterOpen && (
                  <button
                    type="button"
                    onClick={() => setSaveFilterOpen(true)}
                    className="px-2 py-0.5 rounded-full border border-dashed border-[#0f6cbd] text-[#0f6cbd] dark:text-[#62abf5] font-semibold inline-flex items-center gap-1"
                  >
                    <Bookmark className="w-3 h-3" />
                    <span>{t.saveSearchBtn}</span>
                  </button>
                )}
                {saveFilterOpen && onSaveSearchFilter && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!savedFilterName.trim()) return;
                      await onSaveSearchFilter({
                        name: savedFilterName.trim(),
                        query: searchQuery.trim(),
                        folder: selectedFolder === 'CUSTOM' ? undefined : selectedFolder,
                        unreadOnly: listFilter === 'UNREAD',
                        hasAttachments: hasAttachmentsOnly,
                      });
                      setSavedFilterName('');
                      setSaveFilterOpen(false);
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      type="text"
                      required
                      value={savedFilterName}
                      onChange={(e) => setSavedFilterName(e.target.value)}
                      placeholder={t.savedFilterNamePlaceholder}
                      className="w-28 px-2 py-0.5 rounded border border-[#0f6cbd] bg-white dark:bg-[#141414] text-[11px]"
                    />
                    <button
                      type="submit"
                      className="px-2 py-0.5 rounded bg-[#0f6cbd] text-white font-semibold text-[10.5px]"
                    >
                      {t.addBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSaveFilterOpen(false)}
                      className="text-[#616161] px-1"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </form>
                )}
              </div>
            )}

            {(Boolean(searchQuery.trim()) ||
              Boolean(afterDate) ||
              Boolean(beforeDate) ||
              hasAttachmentsOnly ||
              importanceFilter !== 'ALL' ||
              categoryFilter !== 'ALL') && (
              <div className="flex items-center justify-between text-[11px] text-[#0f6cbd] dark:text-[#62abf5] bg-[#ebf3fc] dark:bg-[#132b45] px-2.5 py-1 rounded">
                <span>
                  {t.searchMatchCountPrefix} {filteredMessages.length} {t.searchMatchCountSuffix}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setAfterDate('');
                    setBeforeDate('');
                    setHasAttachmentsOnly(false);
                    setImportanceFilter('ALL');
                    setCategoryFilter('ALL');
                  }}
                  className="font-semibold underline cursor-pointer"
                >
                  {t.searchClearAllBtn}
                </button>
              </div>
            )}

            {/* Outlook Underline Segmented Filter Tabs */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-4">
                {(
                  [
                    { id: 'ALL', label: t.allMessages },
                    { id: 'UNREAD', label: t.unreadOnly },
                    { id: 'FLAGGED', label: t.flaggedOnly },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setListFilter(tab.id)}
                    className={`min-h-[36px] lg:min-h-[30px] pb-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                      listFilter === tab.id
                        ? 'border-[#0f6cbd] dark:border-[#479ef5] text-[#0f6cbd] dark:text-[#62abf5]'
                        : 'border-transparent text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setHasAttachmentsOnly(false);
                    setImportanceFilter('ALL');
                    setCategoryFilter('ALL');
                    setListFilter('ALL');
                  }}
                  className="pb-1.5 text-[11px] font-medium text-[#0f6cbd] dark:text-[#62abf5] hover:underline"
                >
                  {t.clearFiltersBtn}
                </button>
              )}

              {checkedIds.length > 0 && (
                <div className="flex lg:hidden items-center gap-1 pb-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await onMutateMessages(checkedIds, 'MOVE_FOLDER', { targetFolder: 'ARCHIVE' });
                      setCheckedIds([]);
                    }}
                    aria-label="Archive selected messages"
                    className="min-w-[40px] min-h-[40px] p-2 rounded-md text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] flex items-center justify-center"
                  >
                    <Archive className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onMutateMessages(checkedIds, 'MOVE_FOLDER', { targetFolder: 'DELETED' });
                      setCheckedIds([]);
                    }}
                    aria-label="Delete selected messages"
                    className="min-w-[40px] min-h-[40px] p-2 rounded-md text-[#c50f1f] hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#ededed] dark:divide-[#292929]">
            {displayRows.length === 0 ? (
              <div className="p-8 text-center flex flex-col items-center gap-2">
                <MailOpen className="w-8 h-8 text-[#bdbdbd] dark:text-[#525252]" />
                <p className="text-sm font-semibold text-[#242424] dark:text-[#e0e0e0]">
                  {t.emptyFolderTitle}
                </p>
                <p className="text-xs text-[#616161] dark:text-[#adadad] max-w-xs">
                  {t.emptyFolderBody}
                </p>
              </div>
            ) : (
              displayRows.map(({ lead: msg, threadMessages }) => {
                const isSelected = activeMessage?.id === msg.id || activeMessage?.threadId === msg.threadId;
                const isChecked = checkedIds.includes(msg.id);
                const threadCount = threadMessages.length;
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 p-3.5 lg:px-3.5 lg:py-3 transition-colors ${
                      isSelected
                        ? 'bg-[#ebf3fc] dark:bg-[#132b45]'
                        : 'hover:bg-[#f5f5f5] dark:hover:bg-[#262626]'
                    }`}
                  >
                    <div className="flex flex-col items-center gap-1.5 pt-0.5 shrink-0">
                      <label className="min-w-[32px] min-h-[32px] lg:min-w-[28px] lg:min-h-[28px] flex items-center justify-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleCheck(msg.id)}
                          aria-label={`Select message ${msg.subject}`}
                          className="w-4 h-4 rounded border-[#8a8886] accent-[#0f6cbd]"
                        />
                      </label>
                      <span
                        aria-hidden="true"
                        className={`hidden sm:flex w-7 h-7 rounded-full items-center justify-center text-[11px] font-semibold ${getAvatarTone(
                          msg.fromAddress
                        )}`}
                      >
                        {getInitials(msg.fromName)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectMessage(msg)}
                      className="flex-1 min-w-0 min-h-[56px] text-start flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span
                          className={`text-[13px] truncate ${
                            !msg.isRead
                              ? 'font-bold text-[#242424] dark:text-white'
                              : 'font-medium text-[#424242] dark:text-[#d6d6d6]'
                          }`}
                        >
                          {msg.fromName}
                        </span>
                        <span
                          className={`text-[11px] tabular-nums shrink-0 inline-flex items-center gap-1 ${
                            !msg.isRead
                              ? 'text-[#0f6cbd] dark:text-[#62abf5] font-semibold'
                              : 'text-[#616161] dark:text-[#adadad]'
                          }`}
                        >
                          {formatShortTime(msg.receivedAt)}
                          <ChevronRight className="w-3.5 h-3.5 lg:hidden text-[#8a8886] rtl:rotate-180" />
                        </span>
                      </div>

                      <span
                        dir="auto"
                        className={`text-xs truncate w-full text-start ${
                          !msg.isRead
                            ? 'font-semibold text-[#0f6cbd] dark:text-[#62abf5]'
                            : 'text-[#424242] dark:text-[#d6d6d6]'
                        }`}
                      >
                        {msg.subject}
                      </span>

                      <p dir="auto" className="text-xs text-[#616161] dark:text-[#adadad] line-clamp-2 mt-0.5 text-start w-full">
                        {msg.snippet}
                      </p>

                      {/* Clean typographic metadata strip */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#616161] dark:text-[#adadad] pt-1">
                        {!msg.isRead && (
                          <span className="text-[#0f6cbd] dark:text-[#62abf5] font-semibold">
                            {t.unreadBadge}
                          </span>
                        )}
                        {conversationView && threadCount > 1 && (
                          <span className="font-mono font-semibold tabular-nums text-[#424242] dark:text-[#d6d6d6]">
                            {threadCount} {t.threadRepliesCountSuffix}
                          </span>
                        )}
                        {msg.hasAttachments && (
                          <span className="inline-flex items-center gap-0.5 tabular-nums">
                            <Paperclip className="w-3 h-3" />
                            {msg.attachments.length}
                          </span>
                        )}
                        {msg.importance === 'HIGH' && (
                          <span className="text-[#c50f1f] dark:text-rose-400 font-semibold">
                            {t.highImportance}
                          </span>
                        )}
                        {msg.categories.includes('Pinned') && (
                          <span className="text-[#0f6cbd] dark:text-[#479ef5] font-semibold inline-flex items-center gap-0.5">
                            <Pin className="w-2.5 h-2.5" /> {t.pinnedBadgeLabel}
                          </span>
                        )}
                        {msg.categories.filter((c) => c !== 'Pinned').slice(0, 2).map((cat) => (
                          <span
                            key={cat}
                            className="text-[#0f6cbd] dark:text-[#62abf5] font-medium"
                          >
                            · {cat}
                          </span>
                        ))}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTogglePin(msg)}
                      aria-label={`${msg.categories.includes('Pinned') ? t.unpinMessageTitle : t.pinMessageTitle}: ${msg.subject}`}
                      title={msg.categories.includes('Pinned') ? t.unpinMessageTitle : t.pinMessageTitle}
                      className={`min-w-[44px] min-h-[44px] lg:min-w-[28px] lg:min-h-[28px] flex items-center justify-center p-2 lg:p-1 rounded-md hover:bg-[#e6e6e6] dark:hover:bg-[#333333] cursor-pointer ${
                        msg.categories.includes('Pinned')
                          ? 'text-[#0f6cbd] dark:text-[#479ef5]'
                          : 'text-[#8a8886] dark:text-[#707070]'
                      }`}
                    >
                      <Pin className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onMutateMessages([msg.id], 'TOGGLE_FLAG')}
                      aria-label={`Flag '${msg.subject}'`}
                      className={`min-w-[44px] min-h-[44px] lg:min-w-[28px] lg:min-h-[28px] flex items-center justify-center p-2 lg:p-1 rounded-md hover:bg-[#e6e6e6] dark:hover:bg-[#333333] cursor-pointer ${
                        msg.isFlagged
                          ? 'text-[#c50f1f] dark:text-[#f87171]'
                          : 'text-[#8a8886] dark:text-[#707070]'
                      }`}
                    >
                      <Flag className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Pane 3: Outlook Reading Pane */}
        <section
          aria-label="Reading pane"
          className={`${
            mobilePane === 'DETAIL' ? 'flex' : 'hidden lg:flex'
          } print-area lg:col-span-5 xl:col-span-6 flex-col bg-[#faf9f8] dark:bg-[#141414]`}
        >
          {!activeMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center gap-3">
              <CheckSquare className="w-9 h-9 text-[#bdbdbd] dark:text-[#525252]" />
              <p className="text-sm font-medium text-[#616161] dark:text-[#adadad] max-w-sm">
                {t.selectMessagePrompt}
              </p>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              {/* Mobile Back Bar */}
              <div className="flex lg:hidden items-center justify-between px-3 py-2 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f]">
                <button
                  type="button"
                  onClick={() => setMobilePane('LIST')}
                  className="min-h-[44px] px-2.5 py-2 rounded-lg text-sm font-semibold text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                  <span>
                    {t.backToFolderPrefix} {activeFolderLabel}
                  </span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onMutateMessages([activeMessage.id], 'MOVE_FOLDER', {
                        targetFolder: 'ARCHIVE',
                      }).then(() => setMobilePane('LIST'))
                    }
                    aria-label={t.moveToArchive}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]"
                  >
                    <Archive className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onMutateMessages(
                        [activeMessage.id],
                        activeMessage.folder === 'DELETED' ? 'DELETE_PERMANENT' : 'MOVE_FOLDER',
                        { targetFolder: 'DELETED' }
                      ).then(() => setMobilePane('LIST'))
                    }
                    aria-label={t.deleteMsg}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#c50f1f] hover:bg-rose-50 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Conversation Subject Strip */}
              <div className="px-4 lg:px-6 pt-4 pb-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 dir="auto" className="text-base lg:text-lg font-semibold text-[#242424] dark:text-white leading-snug text-start">
                    {activeMessage.subject}
                  </h2>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeMessage.folder === 'DRAFTS' && (
                      <button
                        type="button"
                        onClick={() => onOpenCompose({ mode: 'draft', sourceMessage: activeMessage })}
                        className="px-2.5 py-1 rounded-md bg-[#0f6cbd] text-white text-xs font-semibold hover:bg-[#115ea3] inline-flex items-center gap-1"
                      >
                        <PenSquare className="w-3.5 h-3.5" />
                        <span>{t.resumeDraft}</span>
                      </button>
                    )}

                    {activeMessage.folder === 'OUTBOX' && onDispatchScheduled && (
                      <button
                        type="button"
                        onClick={() => onDispatchScheduled(activeMessage.id)}
                        className="px-2.5 py-1 rounded-md bg-[#0f6cbd] text-white text-xs font-semibold hover:bg-[#115ea3] inline-flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5 rtl:-scale-x-100" />
                        <span>{t.sendNowBtn}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setRenderMode((prev) => (prev === 'TEXT' ? 'HTML' : 'TEXT'))
                      }
                      className={`px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1 ${
                        renderMode === 'HTML'
                          ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                          : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]'
                      }`}
                    >
                      <span>{renderMode === 'HTML' ? t.viewPlainTextBtn : t.viewFormattedBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowHeadersInspector((prev) => !prev)}
                      aria-expanded={showHeadersInspector}
                      className={`px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1 ${
                        showHeadersInspector
                          ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                          : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>{showHeadersInspector ? t.hideHeadersBtn : t.inspectHeadersBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadEml(activeMessage)}
                      className="print-hidden px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                      <span>{t.downloadEmlBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="print-hidden px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                      <span>{t.printEmailBtn}</span>
                    </button>

                    {activeThreadMessages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allExpanded = activeThreadMessages.every(
                            (m, i) => i === activeThreadMessages.length - 1 || expandedThreadIds[m.id]
                          );
                          const next: Record<string, boolean> = {};
                          for (const m of activeThreadMessages) {
                            next[m.id] = !allExpanded;
                          }
                          setExpandedThreadIds(next);
                        }}
                        className="print-hidden px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                        <span>
                          {activeThreadMessages.every(
                            (m, i) => i === activeThreadMessages.length - 1 || expandedThreadIds[m.id]
                          )
                            ? t.collapseAllThreadBtn
                            : t.expandAllThreadBtn}
                        </span>
                      </button>
                    )}

                      <button
                        type="button"
                        onClick={() => void handleSummarizeActiveThread()}
                        disabled={aiBriefLoading}
                        className={`print-hidden px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-60 ${
                          aiBriefOpen && activeThreadAiBrief
                            ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                            : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]'
                        }`}
                      >
                        <Sparkles className={`w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] ${aiBriefLoading ? 'animate-pulse' : ''}`} />
                        <span>{aiBriefLoading ? t.aiSummarizingBtn : t.aiSummarizeBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onCreateTaskFromEmail(activeMessage)}
                        className="print-hidden px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1"
                      >
                        <CheckSquare className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                        <span>{t.createTaskFromEmail}</span>
                      </button>

                      {onSnoozeMessage && !activeMessage.categories.includes('Snoozed') && (
                        <div className="relative print-hidden">
                          <button
                            type="button"
                            onClick={() => setSnoozeMenuOpen((prev) => !prev)}
                            className="px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1"
                          >
                            <Clock className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                            <span>{t.snoozeBtn}</span>
                          </button>
                          {snoozeMenuOpen && (
                            <div className="absolute top-8 end-0 z-30 w-48 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] shadow-lg py-1 text-xs">
                              {(
                                [
                                  { id: 'LATER', label: t.snoozeLaterToday },
                                  { id: 'TOMORROW', label: t.snoozeTomorrow },
                                  { id: 'NEXT_WEEK', label: t.snoozeNextWeek },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={async () => {
                                    setSnoozeMenuOpen(false);
                                    await onSnoozeMessage(activeMessage.id, buildSnoozeIso(opt.id));
                                  }}
                                  className="w-full px-3 py-1.5 text-start hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-[#242424] dark:text-[#e0e0e0]"
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {onWakeMessage &&
                        (activeMessage.categories.includes('Snoozed') ||
                          snoozedMessages.some((s) => s.messageId === activeMessage.id)) && (
                          <button
                            type="button"
                            onClick={() => void onWakeMessage(activeMessage.id)}
                            className="print-hidden px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>{t.wakeMessageBtn}</span>
                          </button>
                        )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#616161] dark:text-[#adadad] mt-1.5">
                  <span className="inline-flex items-center gap-1 font-medium">
                    {activeMessage.dmarcResult === 'pass' ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#107c10] dark:text-emerald-400" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 text-[#c50f1f] dark:text-rose-400" />
                    )}
                    <span dir="ltr">
                      SPF: {activeMessage.spfResult} · DKIM: {activeMessage.dkimResult} · DMARC:{' '}
                      {activeMessage.dmarcResult}
                    </span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {t.spamScoreLabel}: {activeMessage.spamScore.toFixed(1)}
                  </span>
                  {activeMessage.scheduledAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#0f6cbd] dark:text-[#62abf5] font-medium tabular-nums">
                        {t.scheduledLabel}: {formatShortTime(activeMessage.scheduledAt)}
                      </span>
                    </>
                  )}
                  {activeMessage.readReceiptRequested && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        {t.readReceiptBadge}
                      </span>
                    </>
                  )}
                </div>

                {showHeadersInspector && (
                  <div
                    dir="ltr"
                    className="mt-3 p-3 rounded-md border border-[#e0e0e0] dark:border-[#333333] bg-[#fafafa] dark:bg-[#141414] font-mono text-[11px] text-[#424242] dark:text-[#d6d6d6] flex flex-col gap-1 text-start"
                  >
                    <div>
                      <span className="text-[#616161] dark:text-[#adadad]">{t.messageIdLabel}: </span>
                      <span>{activeMessage.internetMessageId}</span>
                    </div>
                    <div>
                      <span className="text-[#616161] dark:text-[#adadad]">{t.threadIdLabel}: </span>
                      <span>{activeMessage.threadId}</span>
                      {activeMessage.inReplyTo && (
                        <span> · In-Reply-To: {activeMessage.inReplyTo}</span>
                      )}
                    </div>
                    <div>
                      <span className="text-[#616161] dark:text-[#adadad]">{t.directionLabel}: </span>
                      <span>
                        {activeMessage.direction} · Folder={activeMessage.folder} · Authentication-Results: spf={activeMessage.spfResult}; dkim={activeMessage.dkimResult}; dmarc={activeMessage.dmarcResult}
                      </span>
                    </div>
                  </div>
                )}

                {/* Categories Management Row */}
                <div className="flex flex-wrap items-center gap-2 mt-2.5 text-[11px]">
                  {activeMessage.categories.map((cat) => (
                    <span
                      key={cat}
                      className="inline-flex items-center gap-1 text-[#0f6cbd] dark:text-[#62abf5] font-medium"
                    >
                      <span>#{cat}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onMutateMessages([activeMessage.id], 'REMOVE_CATEGORY', { category: cat })
                        }
                        aria-label={`${t.deleteAction} ${cat}`}
                        className="hover:text-[#c50f1f]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!categoryInput.trim()) return;
                      await onMutateMessages([activeMessage.id], 'ADD_CATEGORY', {
                        category: categoryInput.trim(),
                      });
                      setCategoryInput('');
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <Tag className="w-3 h-3 text-[#616161]" />
                    <input
                      type="text"
                      value={categoryInput}
                      onChange={(e) => setCategoryInput(e.target.value)}
                      placeholder={`+ ${t.addCategoryAction}`}
                      aria-label={t.addCategoryAction}
                      className="w-24 px-1.5 py-0.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[11px]"
                    />
                  </form>
                </div>
              </div>

              {/* Conversation Thread Cards Stack */}
              <div className="flex-1 overflow-y-auto p-3 lg:p-5 flex flex-col gap-3">
                {(aiBriefOpen || aiError) && (
                  <div className="print-hidden rounded-lg border border-[#0f6cbd]/35 dark:border-[#479ef5]/35 bg-[#ebf3fc]/60 dark:bg-[#132b45]/45 p-3.5 flex flex-col gap-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-semibold text-[#0f6cbd] dark:text-[#62abf5]">
                        <Sparkles className="w-4 h-4 shrink-0" />
                        <span>{t.aiBriefTitle}</span>
                        {activeThreadAiBrief && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                              activeThreadAiBrief.urgency === 'HIGH'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                : activeThreadAiBrief.urgency === 'LOW'
                                  ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  : 'bg-white/80 text-[#0f6cbd] dark:bg-[#1f1f1f] dark:text-[#62abf5]'
                            }`}
                          >
                            {activeThreadAiBrief.urgency}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAiBriefOpen(false);
                          setAiError(null);
                        }}
                        aria-label={t.aiCloseBriefLabel}
                        className="p-1 rounded text-[#616161] dark:text-[#adadad] hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {aiBriefLoading && (
                      <p className="text-[#424242] dark:text-[#d6d6d6] animate-pulse">
                        {t.aiSummarizingBtn}
                      </p>
                    )}

                    {aiError && (
                      <p className="text-[#c50f1f] dark:text-rose-300 font-medium">{aiError}</p>
                    )}

                    {activeThreadAiBrief && !aiBriefLoading && (
                      <>
                        <p dir="auto" className="text-[13px] leading-relaxed text-[#242424] dark:text-[#f5f5f5]">
                          {activeThreadAiBrief.summary}
                        </p>

                        {activeThreadAiBrief.keyPoints.length > 0 && (
                          <div className="flex flex-col gap-1">
                            <span className="font-semibold text-[#424242] dark:text-[#d6d6d6]">
                              {t.aiKeyPointsLabel}:
                            </span>
                            <ul className="list-disc ps-5 space-y-0.5 text-[#424242] dark:text-[#d6d6d6]">
                              {activeThreadAiBrief.keyPoints.map((pt, i) => (
                                <li key={i} dir="auto">
                                  {pt}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {activeThreadAiBrief.actionItems.length > 0 && (
                          <div className="flex flex-col gap-1.5">
                            <span className="font-semibold text-[#424242] dark:text-[#d6d6d6]">
                              {t.aiActionItemsLabel}:
                            </span>
                            <div className="flex flex-col gap-1">
                              {activeThreadAiBrief.actionItems.map((item, i) => (
                                <div
                                  key={i}
                                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-white/90 dark:bg-[#1f1f1f] border border-[#d1d1d1]/70 dark:border-[#2e2e2e]"
                                >
                                  <div className="min-w-0">
                                    <span dir="auto" className="font-medium text-[#242424] dark:text-white">
                                      {item.task}
                                    </span>
                                    <span className="text-[11px] text-[#616161] dark:text-[#adadad] ms-2">
                                      ({item.owner}
                                      {item.dueHint ? ` · ${item.dueHint}` : ''})
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onCreateTaskFromEmail({
                                        ...activeMessage,
                                        subject: item.task,
                                      })
                                    }
                                    className="px-2 py-0.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] text-[10.5px] font-semibold text-[#0f6cbd] dark:text-[#62abf5] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] shrink-0"
                                  >
                                    {t.aiAddTaskBtn}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {activeThreadAiBrief.suggestedReplyIntent && (
                          <p dir="auto" className="text-[11.5px] text-[#424242] dark:text-[#d6d6d6]">
                            <span className="font-semibold">{t.aiSuggestedIntentLabel}: </span>
                            {activeThreadAiBrief.suggestedReplyIntent}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#0f6cbd]/20">
                          <span className="text-[11px] font-semibold text-[#424242] dark:text-[#d6d6d6] me-1">
                            {t.aiDraftReplyLabel}:
                          </span>
                          {(
                            [
                              { id: 'PROFESSIONAL', label: t.aiToneProfessional },
                              { id: 'CONCISE', label: t.aiToneConcise },
                              { id: 'FRIENDLY', label: t.aiToneFriendly },
                              { id: 'EXECUTIVE', label: t.aiToneExecutive },
                            ] as const
                          ).map((tone) => (
                            <button
                              key={tone.id}
                              type="button"
                              disabled={Boolean(aiDraftingTone)}
                              onClick={() => void handleDraftReplyWithAi(tone.id, false)}
                              className="px-2.5 py-1 rounded-md border border-[#0f6cbd]/40 bg-white dark:bg-[#1f1f1f] hover:bg-[#0f6cbd] hover:text-white text-[11px] font-semibold text-[#0f6cbd] dark:text-[#62abf5] transition-colors disabled:opacity-50"
                            >
                              {aiDraftingTone === tone.id ? t.aiGeneratingDraftBtn : tone.label}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {activeThreadMessages.map((threadMsg, idx) => {
                  const isLast = idx === activeThreadMessages.length - 1;
                  const isExpanded = isLast || Boolean(expandedThreadIds[threadMsg.id]);
                  if (!isExpanded) {
                    return (
                      <button
                        key={threadMsg.id}
                        type="button"
                        onClick={() =>
                          setExpandedThreadIds((prev) => ({ ...prev, [threadMsg.id]: true }))
                        }
                        className="w-full text-start rounded-lg border border-[#e6e6e6] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] hover:bg-[#f5f5f5] dark:hover:bg-[#262626] px-4 py-3 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-semibold shrink-0 ${getAvatarTone(
                              threadMsg.fromAddress
                            )}`}
                          >
                            {getInitials(threadMsg.fromName)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#242424] dark:text-white truncate">
                              {threadMsg.fromName}
                            </p>
                            <p dir="auto" className="text-xs text-[#616161] dark:text-[#adadad] truncate">
                              {threadMsg.snippet}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] tabular-nums text-[#616161] dark:text-[#adadad] shrink-0">
                          {formatShortTime(threadMsg.receivedAt)}
                        </span>
                      </button>
                    );
                  }
                  return (
                    <article
                      key={threadMsg.id}
                      className="rounded-lg border border-[#e6e6e6] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs p-4 lg:p-6 flex flex-col gap-4"
                    >
                      <div
                        className={`flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#ededed] dark:border-[#292929] ${
                          !isLast ? 'cursor-pointer' : ''
                        }`}
                        onClick={() => {
                          if (!isLast) {
                            setExpandedThreadIds((prev) => ({ ...prev, [threadMsg.id]: false }));
                          }
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${getAvatarTone(
                              threadMsg.fromAddress
                            )}`}
                          >
                            {getInitials(threadMsg.fromName)}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-sm">
                              <span className="font-semibold text-[#242424] dark:text-white">
                                {threadMsg.fromName}
                              </span>
                              <span dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] truncate">
                                &lt;{threadMsg.fromAddress}&gt;
                              </span>
                            </div>
                            <div className="text-xs text-[#616161] dark:text-[#adadad] truncate mt-0.5">
                              {t.toLabel}:{' '}
                              <span dir="ltr" className="font-mono">
                                {threadMsg.to.map((r) => r.address).join(', ')}
                              </span>
                              {threadMsg.cc.length > 0 && (
                                <>
                                  {' '}
                                  · {t.ccLabel}:{' '}
                                  <span dir="ltr" className="font-mono">
                                    {threadMsg.cc.map((r) => r.address).join(', ')}
                                  </span>
                                </>
                              )}
                              {threadMsg.bcc && threadMsg.bcc.length > 0 && (
                                <>
                                  {' '}
                                  · {t.bccLabel}:{' '}
                                  <span dir="ltr" className="font-mono">
                                    {threadMsg.bcc.map((r) => r.address).join(', ')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className="text-xs tabular-nums text-[#616161] dark:text-[#adadad]">
                            {formatShortTime(threadMsg.receivedAt)}
                          </span>
                          {isLast && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenCompose({ mode: 'reply', sourceMessage: threadMsg })
                                }
                                aria-label={t.reply}
                                className="min-h-[34px] lg:min-h-0 px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f5f5f5] dark:hover:bg-[#292929] inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Reply className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                                <span>{t.reply}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenCompose({ mode: 'replyAll', sourceMessage: threadMsg })
                                }
                                aria-label={t.replyAll}
                                className="min-h-[34px] lg:min-h-0 px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f5f5f5] dark:hover:bg-[#292929] inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <ReplyAll className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                                <span>{t.replyAll}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenCompose({ mode: 'forward', sourceMessage: threadMsg })
                                }
                                aria-label={t.forward}
                                className="min-h-[34px] lg:min-h-0 px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f5f5f5] dark:hover:bg-[#292929] inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Forward className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                                <span>{t.forward}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {threadMsg.attachments.length > 0 && (
                        <div className="flex flex-col gap-2">
                          {attachmentError && (
                            <div
                              role="alert"
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200"
                            >
                              <span>{attachmentError}</span>
                              <button
                                type="button"
                                onClick={() => setAttachmentError(null)}
                                aria-label={t.quarantineDismissBtn}
                                className="p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-900/50"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {threadMsg.attachments.map((att) => (
                              <div
                                key={att.id}
                                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-md border border-[#e0e0e0] dark:border-[#333333] bg-[#fafafa] dark:bg-[#262626]"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Paperclip className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                                  <div className="min-w-0">
                                    <p dir="ltr" className="text-xs font-medium text-[#242424] dark:text-[#f5f5f5] truncate text-start">
                                      {att.filename}
                                    </p>
                                    <p className="text-[11px] tabular-nums text-[#616161] dark:text-[#adadad]">
                                      {formatBytes(att.sizeBytes)} ·{' '}
                                      {att.scanStatus === 'CLEAN'
                                        ? t.cleanScanStatus
                                        : t.quarantinedScanStatus}
                                    </p>
                                  </div>
                                </div>
                                {att.scanStatus === 'CLEAN' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDownloadAttachment(att, threadMsg)}
                                    aria-label={`${t.downloadAttachmentLabel} ${att.filename}`}
                                    className="px-2 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-white dark:hover:bg-[#1f1f1f] text-[11px] font-medium text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center gap-1 shrink-0"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>{t.downloadAttachmentLabel}</span>
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {renderMode === 'HTML' && threadMsg.bodyHtml ? (
                        <iframe
                          title={`Message HTML preview ${threadMsg.id}`}
                          sandbox=""
                          srcDoc={buildSandboxedHtmlDoc(threadMsg.bodyHtml)}
                          className="w-full min-h-[160px] rounded border border-[#ededed] bg-white p-2"
                        />
                      ) : (
                        <div
                          dir="auto"
                          className="text-[15px] leading-[1.6] text-[#242424] dark:text-[#e5e5e5] whitespace-pre-wrap max-w-[70ch] text-start"
                        >
                          {threadMsg.bodyText}
                        </div>
                      )}
                    </article>
                  );
                })}

                {/* Inline Quick Reply Box */}
                {onQuickReply && activeMessage.folder !== 'DRAFTS' && (
                  <form
                    onSubmit={handleSendQuickReply}
                    className="print-hidden rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-3 flex flex-col gap-2 shadow-2xs"
                  >
                    {/* Reply / Reply All mode switch + Canned Quick Responses */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="inline-flex items-center rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] overflow-hidden shrink-0">
                        <button
                          type="button"
                          aria-pressed={quickReplyMode === 'REPLY'}
                          onClick={() => setQuickReplyMode('REPLY')}
                          className={`px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                            quickReplyMode === 'REPLY'
                              ? 'bg-[#0f6cbd] text-white'
                              : 'bg-[#fafafa] dark:bg-[#141414] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#ededed] dark:hover:bg-[#292929]'
                          }`}
                        >
                          <Reply className="w-3 h-3" />
                          <span>{t.quickReplyModeReply}</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={quickReplyMode === 'REPLY_ALL'}
                          onClick={() => setQuickReplyMode('REPLY_ALL')}
                          className={`px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 border-s border-[#d1d1d1] dark:border-[#3d3d3d] transition-colors ${
                            quickReplyMode === 'REPLY_ALL'
                              ? 'bg-[#0f6cbd] text-white'
                              : 'bg-[#fafafa] dark:bg-[#141414] text-[#424242] dark:text-[#d6d6d6] hover:bg-[#ededed] dark:hover:bg-[#292929]'
                          }`}
                        >
                          <ReplyAll className="w-3 h-3" />
                          <span>{t.quickReplyModeReplyAll}</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0">
                        <span className="text-[#8a8886] shrink-0 text-[10px] uppercase font-semibold">
                          {t.quickLabel}
                        </span>
                        {[
                          t.cannedConfirmed,
                          t.cannedReviewing,
                          t.cannedLookingInto,
                          t.cannedReceived,
                        ].map((canned) => (
                          <button
                            key={canned}
                            type="button"
                            onClick={() => setQuickReplyText(canned)}
                            className="px-2 py-0.5 rounded-full border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-[#616161] dark:text-[#adadad] shrink-0 cursor-pointer text-[10.5px]"
                          >
                            &ldquo;{canned}&rdquo;
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={Boolean(aiDraftingTone)}
                          onClick={() => void handleDraftReplyWithAi('PROFESSIONAL', false)}
                          className="px-2.5 py-0.5 rounded-md border border-[#0f6cbd]/40 bg-[#ebf3fc] dark:bg-[#132b45] hover:bg-[#d0e8fc] text-[#0f6cbd] dark:text-[#62abf5] shrink-0 cursor-pointer text-[10.5px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>
                            {aiDraftingTone ? t.aiGeneratingDraftBtn : t.aiGenerateDraftBtn}
                          </span>
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      dir="auto"
                      value={quickReplyText}
                      onChange={(e) => setQuickReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          void handleSendQuickReply(e);
                        }
                      }}
                      placeholder={t.quickReplyPlaceholder}
                      className="w-full px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd]"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] min-w-0">
                        <span dir="ltr" className="font-mono text-[#616161] dark:text-[#adadad] truncate">
                          {quickReplyMode === 'REPLY_ALL' ? t.quickReplyModeReplyAll : t.quickReplyModeReply}: {quickReplyRecipientSummary}
                        </span>
                        <span className="text-[#8a8886] shrink-0">·</span>
                        <span className="text-[10px] text-[#8a8886] shrink-0 hidden sm:inline">
                          {t.ctrlEnterHint}
                        </span>
                      </div>
                      <button
                        type="submit"
                        disabled={sendingQuickReply || !quickReplyText.trim()}
                        className="px-3 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5 rtl:-scale-x-100" />
                        <span>{sendingQuickReply ? t.sending : t.sendQuickReplyBtn}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Mobile Folders & Custom Folders Bottom Sheet */}
      {mobileFoldersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.foldersAndMailboxes}
          className="fixed inset-0 z-50 lg:hidden flex items-end bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full max-h-[82vh] rounded-t-3xl bg-white dark:bg-[#1f1f1f] border-t border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-col overflow-hidden">
            <div className="w-10 h-1.5 bg-[#d1d1d1] dark:bg-[#424242] rounded-full mx-auto my-3 shrink-0" />
            <div className="flex items-center justify-between px-5 pb-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e]">
              <h3 className="text-base font-semibold text-[#242424] dark:text-[#f5f5f5]">
                {t.foldersAndMailboxes}
              </h3>
              <button
                type="button"
                onClick={() => setMobileFoldersOpen(false)}
                aria-label={t.closeSettings}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#616161] dark:text-[#adadad] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex flex-col gap-4">
              {renderFolderListContent(() => setMobileFoldersOpen(false))}
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Modal (?) */}
      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.shortcutsTitle}
          onClick={() => setShortcutsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#1b1b1b] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <h3 className="text-sm font-semibold text-[#242424] dark:text-white">
                  {t.shortcutsTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label={t.closeSettings}
                className="p-1 rounded text-[#616161] hover:bg-[#ededed] dark:hover:bg-[#292929]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-2.5 text-xs">
              {(
                [
                  ['J / K', 'Next / Previous conversation'],
                  ['C', t.newMessage],
                  ['R', t.reply],
                  ['E', t.moveToArchive],
                  ['/', t.searchPlaceholder],
                  ['⌘K / Ctrl+K', t.commandPaletteTitle],
                  ['?', t.shortcutsTitle],
                ] as const
              ).map(([keyLabel, actionLabel]) => (
                <div
                  key={keyLabel}
                  className="flex items-center justify-between gap-3 py-1 border-b border-[#ededed] dark:border-[#292929] last:border-b-0"
                >
                  <span className="text-[#424242] dark:text-[#d6d6d6]">{actionLabel}</span>
                  <kbd
                    dir="ltr"
                    className="px-2 py-0.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] font-mono text-[11px] font-semibold text-[#242424] dark:text-white"
                  >
                    {keyLabel}
                  </kbd>
                </div>
              ))}
              <p className="text-[11px] text-[#616161] dark:text-[#adadad] pt-2">
                {t.shortcutsHint}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
