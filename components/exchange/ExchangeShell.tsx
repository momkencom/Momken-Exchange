'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckSquare,
  Globe,
  Mail,
  Moon,
  PenSquare,
  Server,
  Shield,
  SlidersHorizontal,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  EmailImportance,
  EmailMessageView,
  NestDomainModuleSpec,
  SystemFolderType,
  TaskView,
} from '@/packages/types/src/index';
import type { ExchangeTenantDataset } from '@/lib/exchange-store';
import { UI_COPY, type Locale } from '@/lib/i18n';
import { MailWorkspace } from './MailWorkspace';
import { ComposeModal } from './ComposeModal';
import { CalendarWorkspace } from './CalendarWorkspace';
import { ContactsWorkspace, TasksWorkspace } from './ContactsAndTasksWorkspace';
import { SmtpTransportConsole } from './SmtpTransportConsole';
import { AdminCenterWorkspace } from './AdminCenterWorkspace';

type WorkspaceSection = 'MAIL' | 'CALENDAR' | 'CONTACTS' | 'TASKS' | 'TRANSPORT' | 'ADMIN';

interface TenantOption {
  id: string;
  name: string;
  primaryDomain: string;
  plan: string;
}

interface ExchangeShellProps {
  initialOrganizations: TenantOption[];
  initialDataset: ExchangeTenantDataset;
  domainBoundaries: NestDomainModuleSpec[];
}

export function ExchangeShell({
  initialOrganizations,
  initialDataset,
  domainBoundaries,
}: ExchangeShellProps) {
  const [organizations] = useState<TenantOption[]>(initialOrganizations);
  const [activeOrgId, setActiveOrgId] = useState(initialDataset.organization.id);
  const [dataset, setDataset] = useState<ExchangeTenantDataset>(initialDataset);
  const [section, setSection] = useState<WorkspaceSection>('MAIL');
  const [selectedFolder, setSelectedFolder] = useState<SystemFolderType>('INBOX');
  const [selectedMailboxFilter, setSelectedMailboxFilter] = useState<string | 'ALL'>('ALL');
  const [locale, setLocale] = useState<Locale>('en');
  const [darkMode, setDarkMode] = useState(false);
  const [mobilePrefsOpen, setMobilePrefsOpen] = useState(false);
  const [composeState, setComposeState] = useState<{
    open: boolean;
    mode: 'new' | 'reply' | 'replyAll' | 'forward';
    sourceMessage?: EmailMessageView;
    presetTo?: string;
  }>({ open: false, mode: 'new' });

  const t = UI_COPY[locale];

  useEffect(() => {
    const html = document.documentElement;
    if (darkMode) {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
  }, [locale]);

  const refreshWorkspace = useCallback(
    async (orgId = activeOrgId) => {
      const res = await fetch(
        `/api/exchange/workspace?organizationId=${encodeURIComponent(orgId)}`,
        {
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { dataset: ExchangeTenantDataset };
        setDataset(data.dataset);
      }
    },
    [activeOrgId]
  );

  const handleSwitchTenant = async (newOrgId: string) => {
    setActiveOrgId(newOrgId);
    setSelectedMailboxFilter('ALL');
    setSelectedFolder('INBOX');
    await refreshWorkspace(newOrgId);
  };

  const handleSendEmail = async (payload: {
    organizationId: string;
    fromMailboxId: string;
    to: string[];
    cc: string[];
    subject: string;
    bodyText: string;
    importance: EmailImportance;
    inReplyTo?: string;
    attachments: Array<{ filename: string; contentType: string; sizeBytes: number }>;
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
  };

  const handleMutateMessages = async (
    messageIds: string[],
    action: 'MARK_READ' | 'MARK_UNREAD' | 'TOGGLE_FLAG' | 'MOVE_FOLDER' | 'DELETE_PERMANENT',
    targetFolder?: SystemFolderType
  ) => {
    await fetch('/api/exchange/emails', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        messageIds,
        action,
        targetFolder,
      }),
    });
    await refreshWorkspace();
  };

  const handleCreateEvent = async (payload: {
    organizationId: string;
    title: string;
    location: string;
    roomAddress?: string;
    startAt: string;
    endAt: string;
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

  const navItems: Array<{
    key: WorkspaceSection;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'MAIL', label: t.navMail, shortLabel: t.navMail, icon: Mail },
    { key: 'CALENDAR', label: t.navCalendar, shortLabel: t.navCalendar, icon: Calendar },
    { key: 'CONTACTS', label: t.navContacts, shortLabel: t.navContacts, icon: Users },
    { key: 'TASKS', label: t.navTasks, shortLabel: t.navTasks, icon: CheckSquare },
    {
      key: 'TRANSPORT',
      label: t.navTransport,
      shortLabel: locale === 'ar' ? 'النقل' : 'Relay',
      icon: Server,
    },
    {
      key: 'ADMIN',
      label: t.navAdmin,
      shortLabel: t.navAdmin,
      icon: Shield,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f5f5] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5]">
      {/* Outlook Fluent Brand Suite Header (52px mobile / 48px desktop) */}
      <header className="sticky top-0 z-30 h-[52px] md:h-12 bg-[#0f6cbd] dark:bg-[#0b3a63] text-white px-3 md:px-6 flex items-center justify-between gap-2 md:gap-8 shrink-0 shadow-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display text-sm md:text-[15px] font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            <span className="sm:hidden">{locale === 'ar' ? 'فانغارد' : 'Vanguard'}</span>
            <span className="hidden sm:inline">{t.brand}</span>
          </span>
        </div>

        <nav aria-label="Primary workspace navigation" className="hidden md:flex items-center gap-6">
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

        <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobilePrefsOpen(true)}
            aria-label="Open tenant and display settings"
            className="md:hidden min-h-[40px] px-2.5 py-1.5 rounded-lg border border-white/25 bg-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 max-w-[144px]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-mono">{dataset.organization.primaryDomain}</span>
          </button>

          <button
            type="button"
            onClick={() => setComposeState({ open: true, mode: 'new' })}
            className="min-h-[40px] md:min-h-0 px-3 md:px-3.5 py-1.5 rounded-lg md:rounded-md bg-white text-[#0f6cbd] hover:bg-[#ebf3fc] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
          >
            <PenSquare className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">{locale === 'ar' ? 'إنشاء' : 'Compose'}</span>
            <span className="hidden sm:inline">{t.newMessage}</span>
          </button>
        </div>
      </header>

      {/* Fluent Desktop Account & Environment Strip */}
      <div className="hidden md:flex border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#1b1b1b] px-6 py-1.5 items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-2 font-medium text-[#424242] dark:text-[#d6d6d6]">
            <Building2 className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>{t.tenantLabel}:</span>
            <select
              aria-label="Active Organization Tenant"
              value={activeOrgId}
              onChange={(e) => handleSwitchTenant(e.target.value)}
              className="px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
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
          <span className="font-mono text-[#616161] dark:text-[#adadad]">
            {dataset.mailboxes[0]?.primaryAddress}
          </span>
        </div>

        <div className="flex items-center gap-2">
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

      {/* Main Content Area (bottom padding clears the 60px mobile bottom bar) */}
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
                messages={dataset.messages}
                selectedFolder={selectedFolder}
                selectedMailboxFilter={selectedMailboxFilter}
                onSelectFolder={setSelectedFolder}
                onSelectMailboxFilter={setSelectedMailboxFilter}
                onOpenCompose={(preset) =>
                  setComposeState({
                    open: true,
                    mode: preset?.mode ?? 'new',
                    sourceMessage: preset?.sourceMessage,
                  })
                }
                onMutateMessages={handleMutateMessages}
              />
            )}

            {section === 'CALENDAR' && (
              <CalendarWorkspace
                organizationId={activeOrgId}
                events={dataset.events}
                mailboxes={dataset.mailboxes}
                onCreateEvent={handleCreateEvent}
                onRespondEvent={handleRespondEvent}
              />
            )}

            {section === 'CONTACTS' && (
              <ContactsWorkspace
                contacts={dataset.contacts}
                onComposeTo={(email) =>
                  setComposeState({
                    open: true,
                    mode: 'new',
                    presetTo: email,
                  })
                }
              />
            )}

            {section === 'TASKS' && (
              <TasksWorkspace
                organizationId={activeOrgId}
                tasks={dataset.tasks}
                onCreateTask={handleCreateTask}
                onToggleTask={handleToggleTask}
              />
            )}

            {section === 'TRANSPORT' && (
              <SmtpTransportConsole
                organizationId={activeOrgId}
                primaryDomain={dataset.organization.primaryDomain}
                mailboxes={dataset.mailboxes}
                deliveries={dataset.deliveries}
                onRefreshWorkspace={() => refreshWorkspace(activeOrgId)}
              />
            )}

            {section === 'ADMIN' && (
              <AdminCenterWorkspace
                organization={dataset.organization}
                domains={dataset.domains}
                mailboxes={dataset.mailboxes}
                transportRules={dataset.transportRules}
                auditLogs={dataset.auditLogs}
                domainBoundaries={domainBoundaries}
                onRefreshWorkspace={() => refreshWorkspace(activeOrgId)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Thumb-Zone Fixed Mobile Bottom Tab Bar (60px height — aggregate sticky height <= 14% of 844px) */}
      <nav
        aria-label="Mobile thumb navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-[60px] bg-white/95 dark:bg-[#1f1f1f]/95 backdrop-blur-md border-t border-[#e0e0e0] dark:border-[#2e2e2e] grid grid-cols-6 items-center px-1"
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
              <span className="text-[11px] leading-tight mt-0.5 truncate max-w-[58px]">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Tenant & Preferences Bottom Sheet */}
      {mobilePrefsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tenant and display preferences"
          className="fixed inset-0 z-50 md:hidden flex items-end bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full rounded-t-3xl bg-white dark:bg-[#1f1f1f] border-t border-[#e0e0e0] dark:border-[#2e2e2e] p-5 flex flex-col gap-4">
            <div className="w-10 h-1.5 bg-[#d1d1d1] dark:bg-[#424242] rounded-full mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#242424] dark:text-[#f5f5f5]">
                Account &amp; Display Settings
              </h3>
              <button
                type="button"
                onClick={() => setMobilePrefsOpen(false)}
                aria-label="Close tenant settings"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#616161] dark:text-[#adadad] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
              <span>Active Organization Tenant</span>
              <select
                aria-label="Mobile Active Organization Tenant"
                value={activeOrgId}
                onChange={async (e) => {
                  await handleSwitchTenant(e.target.value);
                  setMobilePrefsOpen(false);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.primaryDomain})
                  </option>
                ))}
              </select>
            </label>

            <div className="text-xs font-mono text-[#616161] dark:text-[#adadad]">
              Primary Mailbox: {dataset.mailboxes[0]?.primaryAddress}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#f5f5f5] inline-flex items-center justify-center gap-2"
              >
                <Globe className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.switchLanguage}</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((prev) => !prev)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#f5f5f5] inline-flex items-center justify-center gap-2"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-[#0f6cbd]" />
                )}
                <span>{darkMode ? t.lightMode : t.darkMode}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {composeState.open && (
        <ComposeModal
          organizationId={activeOrgId}
          mailboxes={dataset.mailboxes}
          mode={composeState.mode}
          sourceMessage={composeState.sourceMessage}
          presetTo={composeState.presetTo}
          onClose={() => setComposeState({ open: false, mode: 'new' })}
          onSend={handleSendEmail}
        />
      )}
    </div>
  );
}
