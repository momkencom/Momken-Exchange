'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  Bell,
  Building2,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Command,
  FileText,
  Globe,
  Inbox,
  Mail,
  Moon,
  PenSquare,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  StickyNote,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  AuthSessionSummary,
  CalendarEventView,
  EmailImportance,
  EmailMessageView,
  MailSnoozeRecord,
  MailboxTemplateItem,
  NoteView,
  RecurrenceFrequency,
  SavedSearchFilterView,
  SystemFolderType,
  TaskView,
} from '@/packages/types/src/index';
import type { ExchangeTenantDataset } from '@/lib/exchange-store';
import {
  LOCALE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  UI_COPY,
  type Locale,
} from '@/lib/i18n';
import { MailWorkspace } from './MailWorkspace';
import { ComposeModal } from './ComposeModal';
import { MailboxSettingsModal } from './MailboxSettingsModal';
import { CalendarWorkspace } from './CalendarWorkspace';
import { ContactsWorkspace, TasksWorkspace } from './ContactsAndTasksWorkspace';
import { NotesWorkspace } from './NotesWorkspace';
import { SecuritySessionsModal } from './SecuritySessionsModal';
import {
  AuthSessionControl,
  SignInGateModal,
  type TenantAuthUserItem,
} from './AuthSessionControl';

type UserWorkspaceSection = 'MAIL' | 'CALENDAR' | 'CONTACTS' | 'TASKS' | 'NOTES';

interface TenantOption {
  id: string;
  name: string;
  primaryDomain: string;
  plan: string;
}

interface UserMailShellProps {
  initialOrganizations: TenantOption[];
  initialDataset: ExchangeTenantDataset;
  initialLocale?: Locale;
  initialDarkMode?: boolean;
}

export function UserMailShell({
  initialOrganizations,
  initialDataset,
  initialLocale = 'en',
  initialDarkMode = false,
}: UserMailShellProps) {
  const [organizations] = useState<TenantOption[]>(initialOrganizations);
  const [activeOrgId, setActiveOrgId] = useState(initialDataset.organization.id);
  const [dataset, setDataset] = useState<ExchangeTenantDataset>(initialDataset);
  const [section, setSection] = useState<UserWorkspaceSection>('MAIL');
  const [selectedFolder, setSelectedFolder] = useState<SystemFolderType>('INBOX');
  const [selectedCustomFolder, setSelectedCustomFolder] = useState<string | undefined>(undefined);
  const [selectedMailboxFilter, setSelectedMailboxFilter] = useState<string | 'ALL'>('ALL');
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const [darkMode, setDarkMode] = useState(initialDarkMode);
  const [mobilePrefsOpen, setMobilePrefsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mailboxSettingsOpen, setMailboxSettingsOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<AuthSessionSummary | null>(null);
  const [tenantUsers, setTenantUsers] = useState<TenantAuthUserItem[]>([]);
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [snoozedMessages, setSnoozedMessages] = useState<MailSnoozeRecord[]>([]);
  const [savedFilters, setSavedFilters] = useState<SavedSearchFilterView[]>([]);
  const [undoSendSeconds, setUndoSendSeconds] = useState<number | null>(null);
  const pendingSendRef = useRef<{
    timer: number;
    interval: number;
    payload: Parameters<typeof dispatchSendEmail>[0];
  } | null>(null);
  const [composeState, setComposeState] = useState<{
    open: boolean;
    mode: 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';
    sourceMessage?: EmailMessageView;
    presetTo?: string;
    presetSubject?: string;
    presetBody?: string;
  }>({ open: false, mode: 'new' });
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [customTemplates, setCustomTemplates] = useState<MailboxTemplateItem[]>([]);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const t = UI_COPY[locale];
  const sseFallbacksRef = useRef({
    emailReceived: t.sseEmailReceivedFallback,
    quarantineUpdated: t.sseQuarantineUpdatedFallback,
    calendarUpdated: t.sseCalendarUpdatedFallback,
    taskUpdated: t.sseTaskUpdatedFallback,
    contactUpdated: t.sseContactUpdatedFallback,
  });

  useEffect(() => {
    sseFallbacksRef.current = {
      emailReceived: t.sseEmailReceivedFallback,
      quarantineUpdated: t.sseQuarantineUpdatedFallback,
      calendarUpdated: t.sseCalendarUpdatedFallback,
      taskUpdated: t.sseTaskUpdatedFallback,
      contactUpdated: t.sseContactUpdatedFallback,
    };
  }, [
    t.sseCalendarUpdatedFallback,
    t.sseContactUpdatedFallback,
    t.sseEmailReceivedFallback,
    t.sseQuarantineUpdatedFallback,
    t.sseTaskUpdatedFallback,
  ]);

  const notify = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const html = document.documentElement;
    if (darkMode) {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    document.cookie = `${THEME_STORAGE_KEY}=${darkMode ? 'dark' : 'light'}; path=/; max-age=31536000; SameSite=Lax`;
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
    document.cookie = `${LOCALE_STORAGE_KEY}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
  }, [locale]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        notificationsOpen &&
        notificationsRef.current &&
        !notificationsRef.current.contains(e.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setNotificationsOpen(false);
        setCommandOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [notificationsOpen]);

  const refreshWorkspace = useCallback(
    async (orgId = activeOrgId) => {
      const res = await fetch(
        `/api/exchange/workspace?organizationId=${encodeURIComponent(orgId)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = (await res.json()) as { dataset: ExchangeTenantDataset };
        setDataset(data.dataset);
      }
    },
    [activeOrgId]
  );

  useEffect(() => {
    if (!activeOrgId) return;
    let cancelled = false;
    async function loadAuthAndWorkflow() {
      try {
        const [authRes, wfRes, tplRes] = await Promise.all([
          fetch(`/api/exchange/auth?organizationId=${encodeURIComponent(activeOrgId)}`, {
            cache: 'no-store',
          }),
          fetch(`/api/exchange/mail-workflow?organizationId=${encodeURIComponent(activeOrgId)}`, {
            cache: 'no-store',
          }),
          fetch(`/api/exchange/mailbox-prefs?organizationId=${encodeURIComponent(activeOrgId)}`, {
            cache: 'no-store',
          }),
        ]);
        if (cancelled) return;
        if (authRes.ok) {
          const authData = (await authRes.json()) as {
            session: AuthSessionSummary;
            users: TenantAuthUserItem[];
          };
          setActiveSession(authData.session);
          setTenantUsers(authData.users ?? []);
        }
        if (wfRes.ok) {
          const wfData = (await wfRes.json()) as {
            snoozedMessages?: MailSnoozeRecord[];
            savedFilters?: SavedSearchFilterView[];
          };
          setSnoozedMessages(wfData.snoozedMessages ?? []);
          setSavedFilters(wfData.savedFilters ?? []);
        }
        if (tplRes.ok) {
          const tplData = (await tplRes.json()) as { templates?: MailboxTemplateItem[] };
          setCustomTemplates(tplData.templates ?? []);
        }
      } catch {
        // Ignore transient startup network errors
      }
    }
    void loadAuthAndWorkflow();
    return () => {
      cancelled = true;
    };
  }, [activeOrgId]);

  useEffect(() => {
    if (!activeOrgId) return;

    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectSSE = () => {
      try {
        eventSource = new EventSource(
          `/api/exchange/events?organizationId=${encodeURIComponent(activeOrgId)}`
        );

        eventSource.addEventListener('email_received', (e) => {
          try {
            const data = JSON.parse((e as MessageEvent).data);
            setToastMessage(data.summary || sseFallbacksRef.current.emailReceived);
          } catch {
            setToastMessage(sseFallbacksRef.current.emailReceived);
          }
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('email_updated', () => {
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('email_sent', () => {
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('quarantine_updated', (e) => {
          try {
            const data = JSON.parse((e as MessageEvent).data);
            setToastMessage(data.summary || sseFallbacksRef.current.quarantineUpdated);
          } catch {
            setToastMessage(sseFallbacksRef.current.quarantineUpdated);
          }
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('calendar_updated', (e) => {
          try {
            const data = JSON.parse((e as MessageEvent).data);
            setToastMessage(data.summary || sseFallbacksRef.current.calendarUpdated);
          } catch {
            setToastMessage(sseFallbacksRef.current.calendarUpdated);
          }
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('task_updated', (e) => {
          try {
            const data = JSON.parse((e as MessageEvent).data);
            setToastMessage(data.summary || sseFallbacksRef.current.taskUpdated);
          } catch {
            setToastMessage(sseFallbacksRef.current.taskUpdated);
          }
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('contact_updated', (e) => {
          try {
            const data = JSON.parse((e as MessageEvent).data);
            setToastMessage(data.summary || sseFallbacksRef.current.contactUpdated);
          } catch {
            setToastMessage(sseFallbacksRef.current.contactUpdated);
          }
          refreshWorkspace(activeOrgId);
        });

        eventSource.onerror = () => {
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }
          reconnectTimer = setTimeout(connectSSE, 5000);
        };
      } catch (err) {
        console.error('SSE connection error:', err);
      }
    };

    connectSSE();

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [activeOrgId, refreshWorkspace]);

  const handleSwitchTenant = async (newOrgId: string) => {
    setActiveOrgId(newOrgId);
    setSelectedMailboxFilter('ALL');
    setSelectedFolder('INBOX');
    setSelectedCustomFolder(undefined);
    await refreshWorkspace(newOrgId);
  };

  const dispatchSendEmail = useCallback(
    async (payload: {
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
      attachments: Array<{
        filename: string;
        contentType: string;
        sizeBytes: number;
        contentBase64?: string;
      }>;
    }) => {
      const res = await fetch('/api/exchange/emails', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to send email');
      }
      await refreshWorkspace();
      notify(
        payload.actionMode === 'DRAFT'
          ? t.toastDraftSaved
          : payload.actionMode === 'SCHEDULED'
            ? t.toastScheduled
            : t.toastMailSent
      );
    },
    [notify, refreshWorkspace, t.toastDraftSaved, t.toastMailSent, t.toastScheduled]
  );

  const handleUndoSend = useCallback(() => {
    const pending = pendingSendRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    window.clearInterval(pending.interval);
    pendingSendRef.current = null;
    setUndoSendSeconds(null);
    const p = pending.payload;
    const restoredDraft: EmailMessageView = {
      id: p.draftMessageId ?? `restored-${Date.now()}`,
      organizationId: p.organizationId,
      mailboxId: p.fromMailboxId,
      folder: 'DRAFTS',
      threadId: `draft-${Date.now()}`,
      internetMessageId: `<draft-${Date.now()}@vanguard-exchange.local>`,
      inReplyTo: p.inReplyTo,
      direction: 'OUTBOUND',
      fromAddress: dataset.mailboxes.find((m) => m.id === p.fromMailboxId)?.primaryAddress ?? '',
      fromName: dataset.mailboxes.find((m) => m.id === p.fromMailboxId)?.displayName ?? '',
      to: p.to.map((address) => ({ address, name: address })),
      cc: p.cc.map((address) => ({ address, name: address })),
      bcc: p.bcc.map((address) => ({ address, name: address })),
      subject: p.subject,
      snippet: p.bodyText.slice(0, 120),
      bodyText: p.bodyText,
      bodyHtml: p.bodyHtml ?? '',
      importance: p.importance,
      isRead: true,
      isFlagged: false,
      categories: [],
      readReceiptRequested: p.readReceiptRequested,
      hasAttachments: false,
      attachments: [],
      spfResult: 'none',
      dkimResult: 'none',
      dmarcResult: 'none',
      spamScore: 0,
      receivedAt: new Date().toISOString(),
    };
    setComposeState({ open: true, mode: 'draft', sourceMessage: restoredDraft });
    notify(t.undoSendCancelledNotice);
  }, [dataset.mailboxes, notify, t.undoSendCancelledNotice]);

  useEffect(() => {
    return () => {
      if (pendingSendRef.current) {
        window.clearTimeout(pendingSendRef.current.timer);
        window.clearInterval(pendingSendRef.current.interval);
        pendingSendRef.current = null;
      }
    };
  }, []);

  const handleSendEmail = async (payload: Parameters<typeof dispatchSendEmail>[0]) => {
    if (payload.actionMode !== 'SEND') {
      await dispatchSendEmail(payload);
      return;
    }

    // Flush any previously queued send before queuing a new one
    if (pendingSendRef.current) {
      const prev = pendingSendRef.current;
      window.clearTimeout(prev.timer);
      window.clearInterval(prev.interval);
      pendingSendRef.current = null;
      await dispatchSendEmail(prev.payload);
    }

    setUndoSendSeconds(5);
    const interval = window.setInterval(() => {
      setUndoSendSeconds((secs) => (secs && secs > 1 ? secs - 1 : secs));
    }, 1000);
    const timer = window.setTimeout(() => {
      window.clearInterval(interval);
      const current = pendingSendRef.current;
      pendingSendRef.current = null;
      setUndoSendSeconds(null);
      if (current) {
        void dispatchSendEmail(current.payload).catch((err) => {
          notify(err instanceof Error ? err.message : 'Failed to send email');
        });
      }
    }, 5000);

    pendingSendRef.current = { timer, interval, payload };
  };

  const primaryMailbox = dataset.mailboxes[0];

  const handleQuickReply = async (
    sourceMessage: EmailMessageView,
    replyText: string,
    mode: 'REPLY' | 'REPLY_ALL'
  ) => {
    if (!primaryMailbox) return;
    const ownAddress = primaryMailbox.primaryAddress.toLowerCase();
    const dedupe = (items: string[], exclude: Set<string>) => {
      const seen = new Set<string>(exclude);
      const out: string[] = [];
      for (const raw of items) {
        const trimmed = raw.trim();
        const lower = trimmed.toLowerCase();
        if (!trimmed || seen.has(lower)) continue;
        seen.add(lower);
        out.push(trimmed);
      }
      return out;
    };

    const to =
      mode === 'REPLY_ALL'
        ? dedupe(
            [sourceMessage.fromAddress, ...sourceMessage.to.map((r) => r.address)],
            new Set([ownAddress])
          )
        : [sourceMessage.fromAddress];
    const resolvedTo = to.length > 0 ? to : [sourceMessage.fromAddress];
    const cc =
      mode === 'REPLY_ALL'
        ? dedupe(
            sourceMessage.cc.map((r) => r.address),
            new Set([ownAddress, ...resolvedTo.map((addr) => addr.toLowerCase())])
          )
        : [];

    await handleSendEmail({
      organizationId: activeOrgId,
      fromMailboxId: primaryMailbox.id,
      actionMode: 'SEND',
      to: resolvedTo,
      cc,
      bcc: [],
      subject: sourceMessage.subject.startsWith('Re:')
        ? sourceMessage.subject
        : `Re: ${sourceMessage.subject}`,
      bodyText: replyText,
      importance: 'NORMAL',
      inReplyTo: sourceMessage.internetMessageId,
      readReceiptRequested: false,
      appendSignature: true,
      attachments: [],
    });
    notify(t.toastQuickReplySent);
  };

  const handleDispatchScheduled = async (messageId: string) => {
    await fetch('/api/exchange/emails', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        messageIds: [messageId],
        action: 'DISPATCH_SCHEDULED',
      }),
    });
    await refreshWorkspace();
    notify(t.toastDispatched);
  };

  const handleEmptyFolder = async (folder: 'JUNK' | 'DELETED') => {
    const res = await fetch('/api/exchange/emails', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        action: 'EMPTY_FOLDER',
        targetFolder: folder,
        mailboxId: selectedMailboxFilter,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      notify(data.error ?? 'Operation blocked');
      return;
    }
    await refreshWorkspace();
    notify(t.toastFolderEmptied);
  };

  const handleMutateMessages = async (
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
  ) => {
    const res = await fetch('/api/exchange/emails', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        messageIds,
        action,
        targetFolder: extra?.targetFolder,
        customFolderName: extra?.customFolderName,
        category: extra?.category,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      notify(data.error ?? 'Operation blocked');
      return;
    }
    await refreshWorkspace();
  };

  const handleSnoozeMessage = async (messageId: string, snoozedUntilIso: string) => {
    const res = await fetch('/api/exchange/mail-workflow', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'SNOOZE_MESSAGE',
        organizationId: activeOrgId,
        messageId,
        snoozedUntilIso,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      snoozedMessages?: MailSnoozeRecord[];
    };
    if (!res.ok) {
      notify(data.error ?? 'Failed to snooze message');
      return;
    }
    setSnoozedMessages(data.snoozedMessages ?? []);
    await refreshWorkspace();
    notify(`${t.snoozedNoticePrefix} ${snoozedUntilIso.slice(0, 16).replace('T', ' ')} UTC`);
  };

  const handleWakeMessage = async (messageId: string) => {
    const res = await fetch('/api/exchange/mail-workflow', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'WAKE_SNOOZED',
        organizationId: activeOrgId,
        messageId,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      snoozedMessages?: MailSnoozeRecord[];
    };
    if (!res.ok) {
      notify(data.error ?? 'Failed to wake snoozed message');
      return;
    }
    setSnoozedMessages(data.snoozedMessages ?? []);
    await refreshWorkspace();
    notify(t.wakeMessageBtn);
  };

  const handleSaveSearchFilter = async (payload: {
    name: string;
    query: string;
    folder?: SystemFolderType;
    unreadOnly?: boolean;
    hasAttachments?: boolean;
  }) => {
    const res = await fetch('/api/exchange/mail-workflow', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'SAVE_SEARCH_FILTER',
        organizationId: activeOrgId,
        ...payload,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      savedFilters?: SavedSearchFilterView[];
    };
    if (!res.ok) {
      notify(data.error ?? 'Failed to save filter');
      return;
    }
    setSavedFilters(data.savedFilters ?? []);
  };

  const handleDeleteSavedFilter = async (filterId: string) => {
    const res = await fetch('/api/exchange/mail-workflow', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'DELETE_SEARCH_FILTER',
        organizationId: activeOrgId,
        filterId,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      savedFilters?: SavedSearchFilterView[];
    };
    if (res.ok) {
      setSavedFilters(data.savedFilters ?? []);
    }
  };

  const handleCreateCustomFolder = async (name: string) => {
    if (!primaryMailbox) return;
    await fetch('/api/exchange/mailbox-prefs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'CUSTOM_FOLDER',
        organizationId: activeOrgId,
        mailboxId: primaryMailbox.id,
        name,
      }),
    });
    await refreshWorkspace();
  };

  const handleDeleteCustomFolder = async (folderId: string) => {
    await fetch('/api/exchange/mailbox-prefs', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        kind: 'CUSTOM_FOLDER',
        targetId: folderId,
      }),
    });
    if (selectedFolder === 'CUSTOM') {
      setSelectedFolder('INBOX');
      setSelectedCustomFolder(undefined);
    }
    await refreshWorkspace();
  };

  const handleCreateTaskFromEmail = async (msg: EmailMessageView) => {
    await fetch('/api/exchange/tasks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        title: `Follow up: ${msg.subject}`,
        priority: msg.importance === 'HIGH' ? 'HIGH' : 'MEDIUM',
        dueDate: new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10),
        listName: 'Mail Follow-Ups',
      }),
    });
    await refreshWorkspace();
    notify(t.toastTaskCreated);
    setSection('TASKS');
  };

  const handleCreateEvent = async (payload: {
    organizationId: string;
    title: string;
    location: string;
    roomAddress?: string;
    startAt: string;
    endAt: string;
    showAs: CalendarEventView['showAs'];
    recurrence: RecurrenceFrequency;
    attendeeEmails: string[];
  }) => {
    await fetch('/api/exchange/calendar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await refreshWorkspace();
  };

  const handleRespondEvent = async (
    eventId: string,
    attendeeEmail: string,
    responseStatus: 'ACCEPTED' | 'TENTATIVE' | 'DECLINED'
  ) => {
    await fetch('/api/exchange/calendar', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        eventId,
        attendeeEmail,
        responseStatus,
      }),
    });
    await refreshWorkspace();
  };

  const handleCancelEvent = async (eventId: string) => {
    await fetch('/api/exchange/calendar', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        eventId,
      }),
    });
    await refreshWorkspace();
  };

  const handleCreateContact = async (payload: {
    organizationId: string;
    displayName: string;
    email: string;
    phone: string;
    company: string;
    jobTitle: string;
  }) => {
    const res = await fetch('/api/exchange/contacts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Failed to add contact');
    await refreshWorkspace();
  };

  const handleDeleteContact = async (contactId: string) => {
    await fetch('/api/exchange/contacts', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        contactId,
      }),
    });
    await refreshWorkspace();
  };

  const handleCreateTask = async (payload: {
    organizationId: string;
    title: string;
    priority: TaskView['priority'];
    dueDate: string;
  }) => {
    await fetch('/api/exchange/tasks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await refreshWorkspace();
  };

  const handleToggleTask = async (taskId: string, status: TaskView['status']) => {
    await fetch('/api/exchange/tasks', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        taskId,
        status,
      }),
    });
    await refreshWorkspace();
  };

  const handleDeleteTask = async (taskId: string) => {
    await fetch('/api/exchange/tasks', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        kind: 'TASK',
        targetId: taskId,
      }),
    });
    await refreshWorkspace();
  };

  const handleCreateNote = async (payload: {
    organizationId: string;
    title: string;
    content: string;
    color: NoteView['color'];
  }) => {
    await fetch('/api/exchange/notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await refreshWorkspace();
  };

  const handleUpdateNote = async (payload: {
    organizationId: string;
    noteId: string;
    title?: string;
    content?: string;
    color?: NoteView['color'];
  }) => {
    await fetch('/api/exchange/notes', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await refreshWorkspace();
  };

  const handleDeleteNote = async (noteId: string) => {
    await fetch('/api/exchange/notes', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        kind: 'NOTE',
        targetId: noteId,
      }),
    });
    await refreshWorkspace();
  };

  const userNotifications = dataset.notifications.filter(
    (n) => n.audience === 'USER' || n.audience === 'ALL'
  );
  const unreadNotifCount = userNotifications.filter((n) => !n.isRead).length;

  const handleMarkNotificationsRead = async () => {
    await fetch('/api/exchange/mailbox-prefs', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        kind: 'MARK_NOTIFICATIONS_READ',
        audience: 'USER',
      }),
    });
    await refreshWorkspace();
  };

  const navItems: Array<{
    key: UserWorkspaceSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'MAIL', label: t.navMail, icon: Mail },
    { key: 'CALENDAR', label: t.navCalendar, icon: Calendar },
    { key: 'CONTACTS', label: t.navContacts, icon: Users },
    { key: 'TASKS', label: t.navTasks, icon: CheckSquare },
    { key: 'NOTES', label: t.navNotes, icon: StickyNote },
  ];

  const commandActions = [
    {
      id: 'compose',
      label: t.newMessage,
      icon: PenSquare,
      run: () => setComposeState({ open: true, mode: 'new' }),
    },
    {
      id: 'inbox',
      label: `${t.navMail} · ${t.inbox}`,
      icon: Inbox,
      run: () => {
        setSection('MAIL');
        setSelectedFolder('INBOX');
        setSelectedCustomFolder(undefined);
      },
    },
    {
      id: 'sent',
      label: `${t.navMail} · ${t.sent}`,
      icon: Send,
      run: () => {
        setSection('MAIL');
        setSelectedFolder('SENT');
        setSelectedCustomFolder(undefined);
      },
    },
    {
      id: 'drafts',
      label: `${t.navMail} · ${t.drafts}`,
      icon: FileText,
      run: () => {
        setSection('MAIL');
        setSelectedFolder('DRAFTS');
        setSelectedCustomFolder(undefined);
      },
    },
    {
      id: 'archive',
      label: `${t.navMail} · ${t.archive}`,
      icon: Archive,
      run: () => {
        setSection('MAIL');
        setSelectedFolder('ARCHIVE');
        setSelectedCustomFolder(undefined);
      },
    },
    {
      id: 'calendar',
      label: t.navCalendar,
      icon: Calendar,
      run: () => setSection('CALENDAR'),
    },
    {
      id: 'contacts',
      label: t.navContacts,
      icon: Users,
      run: () => setSection('CONTACTS'),
    },
    {
      id: 'tasks',
      label: t.navTasks,
      icon: CheckSquare,
      run: () => setSection('TASKS'),
    },
    {
      id: 'notes',
      label: t.navNotes,
      icon: StickyNote,
      run: () => setSection('NOTES'),
    },
    {
      id: 'security',
      label: t.mfaSessionsTitle,
      icon: Shield,
      run: () => setSecurityModalOpen(true),
    },
    {
      id: 'settings',
      label: t.mailboxSettingsBtn,
      icon: SlidersHorizontal,
      run: () => setMailboxSettingsOpen(true),
    },
    {
      id: 'theme',
      label: darkMode ? t.lightMode : t.darkMode,
      icon: darkMode ? Sun : Moon,
      run: () => setDarkMode((prev) => !prev),
    },
    {
      id: 'lang',
      label: t.switchLanguage,
      icon: Globe,
      run: () => setLocale((prev) => (prev === 'en' ? 'ar' : 'en')),
    },
  ].filter((cmd) =>
    cmd.label.toLowerCase().includes(commandQuery.trim().toLowerCase())
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f5f5] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5]">
      {/* End-User Outlook Suite Header */}
      <header className="sticky top-0 z-30 h-[52px] md:h-12 bg-[#0f6cbd] dark:bg-[#0b3a63] text-white px-3 md:px-6 flex items-center justify-between gap-2 md:gap-8 shrink-0 shadow-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display text-sm md:text-[15px] font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            <span className="sm:hidden">{t.brandShort}</span>
            <span className="hidden sm:inline">{t.brand}</span>
          </span>
        </div>

        <nav aria-label={t.brand} className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`h-12 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'border-white text-white font-semibold'
                    : 'border-transparent text-white/80 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 md:gap-2 shrink-0 relative" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label={t.commandPaletteTitle}
            className="hidden md:inline-flex px-2.5 py-1.5 rounded-md border border-white/25 bg-white/10 hover:bg-white/15 text-xs font-medium text-white items-center gap-1.5"
          >
            <Command className="w-3.5 h-3.5" />
            <span>{t.commandShortcutLabel}</span>
            <kbd className="font-mono text-[10px] opacity-80">⌘K</kbd>
          </button>

          <button
            type="button"
            onClick={() => setNotificationsOpen((prev) => !prev)}
            aria-label={t.notificationsTitle}
            className="min-h-[40px] md:min-h-0 p-2 md:px-2.5 md:py-1.5 rounded-lg md:rounded-md border border-white/25 bg-white/10 text-white inline-flex items-center gap-1.5 relative"
          >
            <Bell className="w-4 h-4 md:w-3.5 md:h-3.5" />
            {unreadNotifCount > 0 && (
              <span className="text-[11px] font-semibold tabular-nums">
                {unreadNotifCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobilePrefsOpen(true)}
            aria-label={t.accountSettingsTitle}
            className="md:hidden min-h-[40px] px-2.5 py-1.5 rounded-lg border border-white/25 bg-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 max-w-[120px]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span dir="ltr" className="truncate font-mono">
              {dataset.organization.primaryDomain}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setComposeState({ open: true, mode: 'new' })}
            className="min-h-[40px] md:min-h-0 px-3 md:px-3.5 py-1.5 rounded-lg md:rounded-md bg-white text-[#0f6cbd] hover:bg-[#ebf3fc] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
          >
            <PenSquare className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">{t.composeShort}</span>
            <span className="hidden sm:inline">{t.newMessage}</span>
          </button>

          {notificationsOpen && (
            <div
              role="dialog"
              aria-label={t.notificationsTitle}
              className="absolute top-12 end-0 w-72 sm:w-80 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] text-[#242424] dark:text-[#f5f5f5] shadow-xl p-3 z-50"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#ededed] dark:border-[#292929]">
                <span className="text-xs font-semibold">{t.notificationsTitle}</span>
                {unreadNotifCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkNotificationsRead}
                    className="text-[11px] font-semibold text-[#0f6cbd] dark:text-[#62abf5] hover:underline"
                  >
                    {t.markAllReadBtn}
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#ededed] dark:divide-[#292929] max-h-64 overflow-y-auto">
                {userNotifications.length === 0 ? (
                  <p className="py-4 text-xs text-center text-[#616161] dark:text-[#adadad]">
                    {t.noNotifications}
                  </p>
                ) : (
                  userNotifications.slice(0, 6).map((n) => (
                    <div key={n.id} className="py-2 text-xs">
                      <p dir="auto" className={`font-semibold ${n.isRead ? 'text-[#616161] dark:text-[#adadad]' : 'text-[#242424] dark:text-white'}`}>
                        {n.title}
                      </p>
                      <p dir="auto" className="text-[11px] text-[#616161] dark:text-[#adadad] mt-0.5">
                        {n.body}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Desktop User Account & Cross-App Launch Strip */}
      <div className="hidden md:flex border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#1b1b1b] px-6 py-1.5 items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-2 font-medium text-[#424242] dark:text-[#d6d6d6]">
            <Building2 className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>{t.tenantLabel}:</span>
            <select
              dir="ltr"
              aria-label={t.tenantLabel}
              value={activeOrgId}
              onChange={(e) => handleSwitchTenant(e.target.value)}
              className="px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#f5f5f5]"
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.primaryDomain})
                </option>
              ))}
            </select>
          </label>
          <span aria-hidden="true" className="text-[#c7c7c7] dark:text-[#424242]">
            ·
          </span>
          <span dir="ltr" className="font-mono text-[#616161] dark:text-[#adadad]">
            {dataset.mailboxes[0]?.primaryAddress}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <AuthSessionControl
            locale={locale}
            organizationId={activeOrgId}
            session={activeSession}
            users={tenantUsers}
            onSessionUpdated={(nextSession, nextUsers) => {
              setActiveSession(nextSession);
              if (nextUsers) setTenantUsers(nextUsers);
              void refreshWorkspace(activeOrgId);
            }}
            onOpenSignIn={() => setSignInModalOpen(true)}
            onOpenSecurityModal={() => setSecurityModalOpen(true)}
            variant="bar-light"
          />

          <Link
            href="/admin"
            className="px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Shield className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>{t.openAdminPortal}</span>
          </Link>

          <button
            type="button"
            onClick={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
            className="px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>{t.switchLanguage}</span>
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            aria-label={darkMode ? t.lightMode : t.darkMode}
            className="px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {darkMode ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-[#0f6cbd]" />
            )}
            <span>{darkMode ? t.lightMode : t.darkMode}</span>
          </button>
        </div>
      </div>

      {/* Main User Productivity Content */}
      <main className="flex-1 p-3 pb-20 md:p-4 lg:px-6 lg:py-4 max-w-[1600px] w-full mx-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeOrgId}-${section}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="h-full"
          >
            {section === 'MAIL' && (
              <MailWorkspace
                locale={locale}
                mailboxes={dataset.mailboxes}
                customFolders={dataset.customFolders}
                messages={dataset.messages}
                selectedFolder={selectedFolder}
                selectedCustomFolder={selectedCustomFolder}
                selectedMailboxFilter={selectedMailboxFilter}
                onSelectFolder={(folder, customName) => {
                  setSelectedFolder(folder);
                  setSelectedCustomFolder(customName);
                }}
                onSelectMailboxFilter={setSelectedMailboxFilter}
                onOpenCompose={(preset) =>
                  setComposeState({
                    open: true,
                    mode: preset?.mode ?? 'new',
                    sourceMessage: preset?.sourceMessage,
                    presetSubject: preset?.presetSubject,
                    presetBody: preset?.presetBody,
                  })
                }
                onOpenMailboxSettings={() => setMailboxSettingsOpen(true)}
                onCreateCustomFolder={handleCreateCustomFolder}
                onDeleteCustomFolder={handleDeleteCustomFolder}
                onCreateTaskFromEmail={handleCreateTaskFromEmail}
                onQuickReply={handleQuickReply}
                onDispatchScheduled={handleDispatchScheduled}
                onEmptyFolder={handleEmptyFolder}
                snoozedMessages={snoozedMessages}
                savedFilters={savedFilters}
                onSnoozeMessage={handleSnoozeMessage}
                onWakeMessage={handleWakeMessage}
                onSaveSearchFilter={handleSaveSearchFilter}
                onDeleteSavedFilter={handleDeleteSavedFilter}
                onMutateMessages={handleMutateMessages}
              />
            )}

            {section === 'CALENDAR' && (
              <CalendarWorkspace
                locale={locale}
                organizationId={activeOrgId}
                events={dataset.events}
                mailboxes={dataset.mailboxes}
                onCreateEvent={handleCreateEvent}
                onRespondEvent={handleRespondEvent}
                onCancelEvent={handleCancelEvent}
              />
            )}

            {section === 'CONTACTS' && (
              <ContactsWorkspace
                locale={locale}
                organizationId={activeOrgId}
                contacts={dataset.contacts}
                distributionGroups={dataset.distributionGroups}
                onComposeTo={(email) =>
                  setComposeState({
                    open: true,
                    mode: 'new',
                    presetTo: email,
                  })
                }
                onCreateContact={handleCreateContact}
                onDeleteContact={handleDeleteContact}
              />
            )}

            {section === 'TASKS' && (
              <TasksWorkspace
                locale={locale}
                organizationId={activeOrgId}
                tasks={dataset.tasks}
                notes={dataset.notes}
                onCreateTask={handleCreateTask}
                onToggleTask={handleToggleTask}
                onDeleteTask={handleDeleteTask}
                onCreateNote={handleCreateNote}
                onDeleteNote={handleDeleteNote}
              />
            )}

            {section === 'NOTES' && (
              <NotesWorkspace
                locale={locale}
                organizationId={activeOrgId}
                notes={dataset.notes}
                onCreateNote={handleCreateNote}
                onUpdateNote={handleUpdateNote}
                onDeleteNote={handleDeleteNote}
                onSendNoteAsEmail={(note) => {
                  setComposeState({
                    open: true,
                    mode: 'new',
                    presetSubject: note.title,
                    presetBody: note.content,
                  });
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Undo Send Countdown Banner */}
      <AnimatePresence>
        {undoSendSeconds !== null && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="print-hidden fixed bottom-20 md:bottom-5 start-4 z-50 px-4 py-2.5 rounded-lg border border-[#0f6cbd]/40 bg-[#1f1f1f] text-white shadow-xl flex items-center gap-3 text-xs font-medium"
          >
            <span>
              {t.undoSendBannerPrefix}{' '}
              <span className="font-mono font-bold tabular-nums">{undoSendSeconds}s</span>
            </span>
            <button
              type="button"
              onClick={handleUndoSend}
              className="px-2.5 py-1 rounded bg-[#479ef5] hover:bg-[#62abf5] text-[#0b141f] font-semibold"
            >
              {t.undoSendBtn}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-intrusive Toast Feedback */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="print-hidden fixed bottom-20 md:bottom-5 end-4 z-50 px-3.5 py-2.5 rounded-lg border border-[#0f6cbd]/30 bg-white dark:bg-[#1f1f1f] text-[#242424] dark:text-white shadow-lg flex items-center gap-2 text-xs font-medium"
          >
            <CheckCircle2 className="w-4 h-4 text-[#107c10] dark:text-emerald-400 shrink-0" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quick Command Bar Modal (Cmd/Ctrl+K) */}
      {commandOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.commandPaletteTitle}
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setCommandOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-[#e0e0e0] dark:border-[#2e2e2e]">
              <Search className="w-4 h-4 text-[#616161] dark:text-[#adadad]" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder={t.commandPalettePlaceholder}
                className="flex-1 bg-transparent text-sm text-[#242424] dark:text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="p-1 rounded text-[#616161] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#ededed] dark:divide-[#292929]">
              {commandActions.map((cmd) => {
                const Icon = cmd.icon;
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    onClick={() => {
                      cmd.run();
                      setCommandOpen(false);
                      setCommandQuery('');
                    }}
                    className="w-full px-4 py-2.5 flex items-center gap-3 text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-start transition-colors"
                  >
                    <Icon className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                    <span>{cmd.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label={t.brand}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-[60px] bg-white/95 dark:bg-[#1f1f1f]/95 backdrop-blur-md border-t border-[#e0e0e0] dark:border-[#2e2e2e] grid grid-cols-5 items-center px-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSection(item.key)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center rounded-xl transition-colors ${
                active
                  ? 'bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#479ef5] font-semibold'
                  : 'text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-[#f5f5f5]'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="text-[11px] leading-tight mt-0.5 truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Preferences Sheet */}
      {mobilePrefsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.accountSettingsTitle}
          className="fixed inset-0 z-50 md:hidden flex items-end bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full rounded-t-3xl bg-white dark:bg-[#1f1f1f] border-t border-[#e0e0e0] dark:border-[#2e2e2e] p-5 flex flex-col gap-4">
            <div className="w-10 h-1.5 bg-[#d1d1d1] dark:bg-[#424242] rounded-full mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#242424] dark:text-[#f5f5f5]">
                {t.accountSettingsTitle}
              </h3>
              <button
                type="button"
                onClick={() => setMobilePrefsOpen(false)}
                aria-label={t.closeSettings}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#616161] dark:text-[#adadad]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
              <span>{t.tenantLabel}</span>
              <select
                dir="ltr"
                aria-label={t.tenantLabel}
                value={activeOrgId}
                onChange={async (e) => {
                  await handleSwitchTenant(e.target.value);
                  setMobilePrefsOpen(false);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.primaryDomain})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-xs font-medium inline-flex items-center justify-center gap-2"
              >
                <Globe className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.switchLanguage}</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((prev) => !prev)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-xs font-medium inline-flex items-center justify-center gap-2"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-[#0f6cbd]" />
                )}
                <span>{darkMode ? t.lightMode : t.darkMode}</span>
              </button>
            </div>

            <Link
              href="/admin"
              onClick={() => setMobilePrefsOpen(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#0f6cbd]/30 bg-[#ebf3fc] dark:bg-[#132b45] text-xs font-semibold text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center justify-center gap-2"
            >
              <Shield className="w-4 h-4" />
              <span>{t.openAdminPortal}</span>
            </Link>
          </div>
        </div>
      )}

      {composeState.open && (
        <ComposeModal
          locale={locale}
          organizationId={activeOrgId}
          mailboxes={dataset.mailboxes}
          activeSession={activeSession}
          contacts={dataset.contacts}
          distributionGroups={dataset.distributionGroups}
          mailboxPreferences={dataset.mailboxPreferences}
          customTemplates={customTemplates}
          mode={composeState.mode}
          sourceMessage={composeState.sourceMessage}
          presetTo={composeState.presetTo}
          presetSubject={composeState.presetSubject}
          presetBody={composeState.presetBody}
          onClose={() => setComposeState({ open: false, mode: 'new' })}
          onSend={handleSendEmail}
        />
      )}

      {mailboxSettingsOpen && primaryMailbox && (
        <MailboxSettingsModal
          locale={locale}
          organizationId={activeOrgId}
          mailbox={primaryMailbox}
          preferences={dataset.mailboxPreferences.find((p) => p.mailboxId === primaryMailbox.id)}
          rules={dataset.mailboxRules}
          customFolders={dataset.customFolders}
          onClose={() => setMailboxSettingsOpen(false)}
          onRefreshWorkspace={() => refreshWorkspace(activeOrgId)}
          onTemplatesChanged={(tpls) => setCustomTemplates(tpls)}
        />
      )}

      <SignInGateModal
        locale={locale}
        organizationId={activeOrgId}
        open={
          signInModalOpen ||
          Boolean(activeSession?.enforceLoginGate && !activeSession.authenticated)
        }
        requiredByGate={Boolean(activeSession?.enforceLoginGate && !activeSession.authenticated)}
        defaultEmail={tenantUsers[0]?.email ?? primaryMailbox?.primaryAddress ?? ''}
        onClose={() => setSignInModalOpen(false)}
        onSignedIn={(nextSession, nextUsers) => {
          setActiveSession(nextSession);
          if (nextUsers) setTenantUsers(nextUsers);
          void refreshWorkspace(activeOrgId);
        }}
      />

      <SecuritySessionsModal
        open={securityModalOpen}
        locale={locale}
        organizationId={activeOrgId}
        session={activeSession}
        onClose={() => setSecurityModalOpen(false)}
        onRefreshAuth={async () => {
          void refreshWorkspace(activeOrgId);
        }}
      />
    </div>
  );
}
