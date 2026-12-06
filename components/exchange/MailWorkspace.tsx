'use client';

import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  Flag,
  FolderOpen,
  Forward,
  Inbox,
  MailOpen,
  Paperclip,
  PenSquare,
  Reply,
  ReplyAll,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { EmailMessageView, MailboxSummary, SystemFolderType } from '@/packages/types/src/index';
import type { Locale } from '@/lib/i18n';
import { UI_COPY } from '@/lib/i18n';
import { formatUtcShortDateTime } from '@/lib/date-format';

interface MailWorkspaceProps {
  locale: Locale;
  mailboxes: MailboxSummary[];
  messages: EmailMessageView[];
  selectedFolder: SystemFolderType;
  selectedMailboxFilter: string | 'ALL';
  onSelectFolder: (folder: SystemFolderType) => void;
  onSelectMailboxFilter: (mailboxId: string | 'ALL') => void;
  onOpenCompose: (preset?: {
    mode: 'new' | 'reply' | 'replyAll' | 'forward';
    sourceMessage?: EmailMessageView;
  }) => void;
  onMutateMessages: (
    messageIds: string[],
    action: 'MARK_READ' | 'MARK_UNREAD' | 'TOGGLE_FLAG' | 'MOVE_FOLDER' | 'DELETE_PERMANENT',
    targetFolder?: SystemFolderType
  ) => Promise<void>;
}

const AVATAR_TONES = [
  'bg-[#0f6cbd] text-white',
  'bg-[#038387] text-white',
  'bg-[#8764b8] text-white',
  'bg-[#ca5010] text-white',
  'bg-[#4f6bed] text-white',
];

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

export function MailWorkspace({
  locale,
  mailboxes,
  messages,
  selectedFolder,
  selectedMailboxFilter,
  onSelectFolder,
  onSelectMailboxFilter,
  onOpenCompose,
  onMutateMessages,
}: MailWorkspaceProps) {
  const t = UI_COPY[locale];
  const [searchQuery, setSearchQuery] = useState('');
  const [listFilter, setListFilter] = useState<'ALL' | 'UNREAD' | 'FLAGGED'>('ALL');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(
    messages.find((m) => m.folder === 'INBOX')?.id ?? messages[0]?.id ?? null
  );
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [mobilePane, setMobilePane] = useState<'LIST' | 'DETAIL'>('LIST');
  const [mobileFoldersOpen, setMobileFoldersOpen] = useState(false);
  const [foldersExpanded, setFoldersExpanded] = useState(true);
  const [sharedExpanded, setSharedExpanded] = useState(true);

  const folderItems: Array<{
    key: SystemFolderType;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'INBOX', label: t.inbox, icon: Inbox },
    { key: 'SENT', label: t.sent, icon: Send },
    { key: 'DRAFTS', label: t.drafts, icon: FileText },
    { key: 'ARCHIVE', label: t.archive, icon: Archive },
    { key: 'JUNK', label: t.junk, icon: ShieldAlert },
    { key: 'DELETED', label: t.deleted, icon: Trash2 },
  ];

  const folderCounts = useMemo(() => {
    const counts: Record<string, { total: number; unread: number }> = {
      INBOX: { total: 0, unread: 0 },
      SENT: { total: 0, unread: 0 },
      DRAFTS: { total: 0, unread: 0 },
      ARCHIVE: { total: 0, unread: 0 },
      JUNK: { total: 0, unread: 0 },
      DELETED: { total: 0, unread: 0 },
    };
    for (const msg of messages) {
      if (selectedMailboxFilter !== 'ALL' && msg.mailboxId !== selectedMailboxFilter) continue;
      if (!counts[msg.folder]) counts[msg.folder] = { total: 0, unread: 0 };
      counts[msg.folder].total += 1;
      if (!msg.isRead) counts[msg.folder].unread += 1;
    }
    return counts;
  }, [messages, selectedMailboxFilter]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((msg) => {
      if (msg.folder !== selectedFolder) return false;
      if (selectedMailboxFilter !== 'ALL' && msg.mailboxId !== selectedMailboxFilter) return false;
      if (listFilter === 'UNREAD' && msg.isRead) return false;
      if (listFilter === 'FLAGGED' && !msg.isFlagged) return false;
      if (q) {
        const hay = `${msg.subject} ${msg.fromName} ${msg.fromAddress} ${msg.snippet} ${msg.internetMessageId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [messages, selectedFolder, selectedMailboxFilter, listFilter, searchQuery]);

  const activeMessage = useMemo(() => {
    const found = filteredMessages.find((m) => m.id === selectedMessageId);
    return found ?? filteredMessages[0] ?? null;
  }, [filteredMessages, selectedMessageId]);

  const activeFolderLabel =
    folderItems.find((f) => f.key === selectedFolder)?.label ?? t.inbox;

  const ribbonTargetIds =
    checkedIds.length > 0 ? checkedIds : activeMessage ? [activeMessage.id] : [];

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
              const active = selectedFolder === item.key;
              const unread = folderCounts[item.key]?.unread ?? 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onSelectFolder(item.key);
                    setCheckedIds([]);
                    setMobilePane('LIST');
                    onPicked?.();
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[42px] lg:min-h-[34px] flex items-center justify-between px-3 py-1.5 rounded-md text-[13px] transition-colors ${
                    active
                      ? 'bg-[#cfe4fa] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] font-semibold'
                      : 'text-[#424242] dark:text-[#d6d6d6] hover:bg-[#e6e6e6]/70 dark:hover:bg-[#292929]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {unread > 0 && (
                    <span className="text-xs font-mono tabular-nums text-[#0f6cbd] dark:text-[#62abf5] font-semibold">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>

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
              className={`min-h-[40px] lg:min-h-[32px] text-start px-3 py-1.5 rounded-md text-xs transition-colors truncate ${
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
                  className={`min-h-[40px] lg:min-h-[32px] text-start px-3 py-1.5 rounded-md text-xs transition-colors truncate ${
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
    </div>
  );

  return (
    <div className="flex flex-col h-full min-h-[calc(100vh-148px)] lg:min-h-[680px] border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg overflow-hidden bg-white dark:bg-[#1f1f1f] shadow-2xs">
      {/* Desktop Outlook Fluent Command Ribbon */}
      <div
        role="toolbar"
        aria-label="Outlook mail command ribbon"
        className="hidden lg:flex items-center justify-between gap-3 px-3 py-2 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f]"
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenCompose({ mode: 'new' })}
            className="px-3.5 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:hover:bg-[#62abf5] text-white dark:text-[#0b141f] text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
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
                'DELETED'
              );
              setCheckedIds([]);
            }}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] hover:text-[#c50f1f] dark:hover:text-[#f87171] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.deleteMsg}</span>
          </button>

          <button
            type="button"
            disabled={ribbonTargetIds.length === 0}
            onClick={async () => {
              if (ribbonTargetIds.length === 0) return;
              await onMutateMessages(ribbonTargetIds, 'MOVE_FOLDER', 'ARCHIVE');
              setCheckedIds([]);
            }}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Archive className="w-3.5 h-3.5 text-[#107c10] dark:text-emerald-400" />
            <span>{t.moveToArchive}</span>
          </button>

          <button
            type="button"
            disabled={ribbonTargetIds.length === 0}
            onClick={async () => {
              if (ribbonTargetIds.length === 0) return;
              await onMutateMessages(ribbonTargetIds, 'MOVE_FOLDER', 'JUNK');
              setCheckedIds([]);
            }}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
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
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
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
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Flag className="w-3.5 h-3.5 text-[#ca5010] dark:text-amber-400" />
            <span>{activeMessage?.isFlagged ? t.unflagMsg : t.flagMsg}</span>
          </button>

          {activeMessage && (
            <>
              <span aria-hidden="true" className="h-5 w-px bg-[#e0e0e0] dark:bg-[#2e2e2e] mx-1" />
              <button
                type="button"
                onClick={() => onOpenCompose({ mode: 'reply', sourceMessage: activeMessage })}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Reply className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.reply}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCompose({ mode: 'replyAll', sourceMessage: activeMessage })}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <ReplyAll className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.replyAll}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCompose({ mode: 'forward', sourceMessage: activeMessage })}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Forward className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.forward}</span>
              </button>
            </>
          )}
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
              {activeFolderLabel} · {filteredMessages.length}
            </span>
          )}
        </div>
      </div>

      {/* 3-Pane Outlook Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0">
        {/* Pane 1: Desktop Folders & Mailboxes Column */}
        <aside
          aria-label={t.folders}
          className="hidden lg:flex lg:col-span-3 xl:col-span-2 border-e border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#f3f2f1] dark:bg-[#1b1b1b] p-2.5 flex-col gap-3"
        >
          {renderFolderListContent()}
        </aside>

        {/* Pane 2: Message List Column */}
        <section
          aria-label={t.inbox}
          className={`${
            mobilePane === 'LIST' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-4 xl:col-span-4 lg:border-e border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex-col`}
        >
          <div className="px-3.5 pt-3 pb-0 border-b border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-col gap-2.5">
            {/* Mobile Folder Selector Row */}
            <div className="flex lg:hidden items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMobileFoldersOpen(true)}
                aria-label={t.chooseFolder}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm font-semibold text-[#242424] dark:text-white inline-flex items-center gap-2"
              >
                <FolderOpen className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{activeFolderLabel}</span>
                {(folderCounts[selectedFolder]?.unread ?? 0) > 0 && (
                  <span className="text-xs font-mono tabular-nums text-[#0f6cbd] dark:text-[#62abf5]">
                    ({folderCounts[selectedFolder].unread})
                  </span>
                )}
              </button>

              <span className="text-xs tabular-nums text-[#616161] dark:text-[#adadad]">
                {filteredMessages.length} {t.msgsCountSuffix}
              </span>
            </div>

            <div className="hidden lg:flex items-center justify-between pt-0.5">
              <h2 className="text-sm font-semibold text-[#242424] dark:text-white">
                {activeFolderLabel}
              </h2>
              {(folderCounts[selectedFolder]?.unread ?? 0) > 0 && (
                <span className="text-xs tabular-nums text-[#0f6cbd] dark:text-[#62abf5] font-semibold">
                  {folderCounts[selectedFolder].unread} {t.unreadCountSuffix}
                </span>
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#616161] dark:text-[#adadad] absolute top-3 lg:top-2.5 start-3 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="w-full min-h-[44px] lg:min-h-[36px] ps-9 pe-3 py-2 lg:py-1.5 text-sm rounded-lg lg:rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5] placeholder:text-[#707070] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5] focus:ring-1 focus:ring-[#0f6cbd] dark:focus:ring-[#479ef5]"
              />
            </div>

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
                    className={`min-h-[38px] lg:min-h-[32px] pb-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                      listFilter === tab.id
                        ? 'border-[#0f6cbd] dark:border-[#479ef5] text-[#0f6cbd] dark:text-[#62abf5]'
                        : 'border-transparent text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {checkedIds.length > 0 && (
                <div className="flex lg:hidden items-center gap-1 pb-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await onMutateMessages(checkedIds, 'MOVE_FOLDER', 'ARCHIVE');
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
                      await onMutateMessages(checkedIds, 'MOVE_FOLDER', 'DELETED');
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
            {filteredMessages.length === 0 ? (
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
              filteredMessages.map((msg) => {
                const isSelected = activeMessage?.id === msg.id;
                const isChecked = checkedIds.includes(msg.id);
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

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#616161] dark:text-[#adadad] pt-1">
                        {!msg.isRead && (
                          <>
                            <span className="text-[#0f6cbd] dark:text-[#62abf5] font-semibold">
                              {t.unreadBadge}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {msg.hasAttachments && (
                          <>
                            <span className="inline-flex items-center gap-1">
                              <Paperclip className="w-3 h-3" />
                              {msg.attachments.length}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {msg.importance === 'HIGH' && (
                          <>
                            <span className="text-[#c50f1f] dark:text-rose-400 font-semibold">
                              {t.highImportance}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span dir="ltr" className="font-mono">
                          DMARC:{msg.dmarcResult}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onMutateMessages([msg.id], 'TOGGLE_FLAG')}
                      aria-label={`Flag '${msg.subject}'`}
                      className={`min-w-[44px] min-h-[44px] lg:min-w-[28px] lg:min-h-[28px] flex items-center justify-center p-2 lg:p-1 rounded-md hover:bg-[#e6e6e6] dark:hover:bg-[#333333] ${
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
          } lg:col-span-5 xl:col-span-6 flex-col bg-[#faf9f8] dark:bg-[#141414]`}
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
                    onClick={() => onMutateMessages([activeMessage.id], 'MOVE_FOLDER', 'ARCHIVE').then(() => setMobilePane('LIST'))}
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
                        'DELETED'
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
                <h2 dir="auto" className="text-base lg:text-lg font-semibold text-[#242424] dark:text-white leading-snug text-start">
                  {activeMessage.subject}
                </h2>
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
                </div>
              </div>

              {/* Outlook Elevated Message Card Surface */}
              <div className="flex-1 overflow-y-auto p-3 lg:p-5">
                <article className="rounded-lg border border-[#e6e6e6] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs p-4 lg:p-6 flex flex-col gap-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#ededed] dark:border-[#292929]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${getAvatarTone(
                          activeMessage.fromAddress
                        )}`}
                      >
                        {getInitials(activeMessage.fromName)}
                      </div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm">
                          <span className="font-semibold text-[#242424] dark:text-white">
                            {activeMessage.fromName}
                          </span>
                          <span dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] truncate">
                            &lt;{activeMessage.fromAddress}&gt;
                          </span>
                        </div>
                        <div className="text-xs text-[#616161] dark:text-[#adadad] truncate mt-0.5">
                          {t.toLabel}:{' '}
                          <span dir="ltr" className="font-mono">
                            {activeMessage.to.map((r) => r.address).join(', ')}
                          </span>
                          {activeMessage.cc.length > 0 && (
                            <>
                              {' '}
                              · {t.ccLabel}:{' '}
                              <span dir="ltr" className="font-mono">
                                {activeMessage.cc.map((r) => r.address).join(', ')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="text-xs tabular-nums text-[#616161] dark:text-[#adadad]">
                        {formatShortTime(activeMessage.receivedAt)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCompose({ mode: 'reply', sourceMessage: activeMessage })
                          }
                          aria-label={t.reply}
                          className="min-h-[36px] lg:min-h-0 px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f5f5f5] dark:hover:bg-[#292929] inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Reply className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                          <span>{t.reply}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCompose({ mode: 'replyAll', sourceMessage: activeMessage })
                          }
                          aria-label={t.replyAll}
                          className="min-h-[36px] lg:min-h-0 px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f5f5f5] dark:hover:bg-[#292929] inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <ReplyAll className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                          <span>{t.replyAll}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCompose({ mode: 'forward', sourceMessage: activeMessage })
                          }
                          aria-label={t.forward}
                          className="min-h-[36px] lg:min-h-0 px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f5f5f5] dark:hover:bg-[#292929] inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Forward className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                          <span>{t.forward}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {activeMessage.attachments.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeMessage.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-md border border-[#e0e0e0] dark:border-[#333333] bg-[#fafafa] dark:bg-[#262626]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Paperclip className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                            <span className="text-xs font-medium text-[#242424] dark:text-[#f5f5f5] truncate">
                              {att.filename}
                            </span>
                          </div>
                          <span className="text-[11px] tabular-nums text-[#616161] dark:text-[#adadad] shrink-0">
                            {formatBytes(att.sizeBytes)} ·{' '}
                            {att.scanStatus === 'CLEAN' ? t.cleanScanStatus : t.quarantinedScanStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div dir="auto" className="text-[15px] leading-[1.6] text-[#242424] dark:text-[#e5e5e5] whitespace-pre-wrap max-w-[70ch] text-start">
                    {activeMessage.bodyText}
                  </div>

                  {/* Quick Reply Footer Strip */}
                  <div className="pt-4 border-t border-[#ededed] dark:border-[#292929] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenCompose({ mode: 'reply', sourceMessage: activeMessage })}
                      className="min-h-[40px] lg:min-h-[34px] px-3.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-xs font-semibold text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>{t.reply}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCompose({ mode: 'forward', sourceMessage: activeMessage })
                      }
                      className="min-h-[40px] lg:min-h-[34px] px-3.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-xs font-medium text-[#424242] dark:text-[#d6d6d6] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Forward className="w-3.5 h-3.5" />
                      <span>{t.forward}</span>
                    </button>
                  </div>
                </article>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Mobile Folders & Shared Mailboxes Bottom Sheet */}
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

    </div>
  );
}
