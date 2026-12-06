'use client';

import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Circle,
  Mail,
  Phone,
  Plus,
  Search,
  UserCheck,
} from 'lucide-react';
import type { ContactView, TaskView } from '@/packages/types/src/index';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface ContactsWorkspaceProps {
  locale: Locale;
  contacts: ContactView[];
  onComposeTo: (email: string) => void;
}

const CONTACT_AVATAR_TONES = [
  'bg-[#0f6cbd] text-white',
  'bg-[#038387] text-white',
  'bg-[#8764b8] text-white',
  'bg-[#ca5010] text-white',
];

function contactInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function ContactsWorkspace({ locale, contacts, onComposeTo }: ContactsWorkspaceProps) {
  const t = UI_COPY[locale];
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'ALL' | 'DIRECTORY' | 'EXTERNAL'>('ALL');
  const [selectedContactId, setSelectedContactId] = useState<string | null>(
    contacts[0]?.id ?? null
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts.filter((c) => {
      if (scope === 'DIRECTORY' && !c.isDirectoryUser) return false;
      if (scope === 'EXTERNAL' && c.isDirectoryUser) return false;
      if (q) {
        return `${c.displayName} ${c.email} ${c.department} ${c.company}`
          .toLowerCase()
          .includes(q);
      }
      return true;
    });
  }, [contacts, query, scope]);

  const activeContact = useMemo(() => {
    return filtered.find((c) => c.id === selectedContactId) ?? filtered[0] ?? null;
  }, [filtered, selectedContactId]);

  return (
    <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] overflow-hidden shadow-2xs">
      <div className="px-4 md:px-5 pt-4 pb-0 border-b border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="pb-3">
          <h2 className="text-base font-semibold text-[#242424] dark:text-white">
            {t.peopleTitle}
          </h2>
          <p className="text-xs text-[#616161] dark:text-[#adadad]">
            {t.peopleSubtitle}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3 pb-2 md:pb-0">
          <div className="relative md:mb-2">
            <Search className="w-4 h-4 text-[#616161] dark:text-[#adadad] absolute top-3 md:top-2 start-3 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPeoplePlaceholder}
              aria-label={t.searchPeoplePlaceholder}
              className="w-full sm:w-56 min-h-[44px] md:min-h-[34px] ps-9 pe-3 py-2 md:py-1 text-sm rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
            />
          </div>
          <div className="flex items-center gap-4">
            {(
              [
                { id: 'ALL', label: t.peopleTabAll },
                { id: 'DIRECTORY', label: t.peopleTabDirectory },
                { id: 'EXTERNAL', label: t.peopleTabExternal },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`min-h-[38px] md:min-h-[34px] pb-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  scope === tab.id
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

      {/* Mobile Touch Card List */}
      <div className="md:hidden px-4 divide-y divide-[#ededed] dark:divide-[#292929]">
        {filtered.map((c, idx) => (
          <div key={c.id} className="py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                  CONTACT_AVATAR_TONES[idx % CONTACT_AVATAR_TONES.length]
                }`}
              >
                {contactInitials(c.displayName)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#242424] dark:text-white inline-flex items-center gap-1.5">
                  <span className="truncate">{c.displayName}</span>
                  {c.isDirectoryUser && (
                    <UserCheck
                      className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0"
                      aria-label={t.verifiedDirectoryUser}
                    />
                  )}
                </p>
                <p dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] truncate mt-0.5 text-start">
                  {c.email}
                </p>
                <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5 truncate">
                  {c.department} · <span dir="ltr">{c.phone}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onComposeTo(c.email)}
              aria-label={`${t.emailAction} ${c.displayName}`}
              className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center gap-1.5 shrink-0"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{t.emailAction}</span>
            </button>
          </div>
        ))}
      </div>

      {/* Desktop Outlook People Split Pane */}
      <div className="hidden md:grid md:grid-cols-12 min-h-[460px]">
        <div className="md:col-span-7 border-e border-[#e0e0e0] dark:border-[#2e2e2e] divide-y divide-[#ededed] dark:divide-[#292929]">
          {filtered.map((c, idx) => {
            const selected = activeContact?.id === c.id;
            return (
              <div
                key={c.id}
                className={`px-5 py-3 flex items-center justify-between gap-3 transition-colors ${
                  selected
                    ? 'bg-[#ebf3fc] dark:bg-[#132b45]'
                    : 'hover:bg-[#f5f5f5] dark:hover:bg-[#262626]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedContactId(c.id)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-start"
                >
                  <span
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                      CONTACT_AVATAR_TONES[idx % CONTACT_AVATAR_TONES.length]
                    }`}
                  >
                    {contactInitials(c.displayName)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#242424] dark:text-white inline-flex items-center gap-1.5">
                      <span className="truncate">{c.displayName}</span>
                      {c.isDirectoryUser && (
                        <UserCheck
                          className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0"
                          aria-label={t.verifiedDirectoryUser}
                        />
                      )}
                    </p>
                    <p className="text-xs text-[#616161] dark:text-[#adadad] truncate">
                      {c.jobTitle} · {c.department}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onComposeTo(c.email)}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center gap-1.5 shrink-0"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{t.emailAction}</span>
                </button>
              </div>
            );
          })}
        </div>

        <div className="md:col-span-5 bg-[#faf9f8] dark:bg-[#181818] p-6">
          {activeContact ? (
            <div className="rounded-lg border border-[#e6e6e6] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-4 shadow-2xs">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-[#0f6cbd] text-white flex items-center justify-center text-sm font-semibold shrink-0">
                  {contactInitials(activeContact.displayName)}
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[#242424] dark:text-white truncate">
                    {activeContact.displayName}
                  </h3>
                  <p className="text-xs text-[#616161] dark:text-[#adadad]">
                    {activeContact.jobTitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 text-xs pt-2 border-t border-[#ededed] dark:border-[#292929]">
                <div className="flex items-center gap-2 text-[#424242] dark:text-[#d6d6d6]">
                  <Mail className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                  <span dir="ltr" className="font-mono">
                    {activeContact.email}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[#424242] dark:text-[#d6d6d6]">
                  <Phone className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                  <span dir="ltr" className="font-mono">
                    {activeContact.phone}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[#424242] dark:text-[#d6d6d6]">
                  <Building2 className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                  <span>
                    {activeContact.company} · {activeContact.department}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onComposeTo(activeContact.email)}
                className="w-full py-2 px-4 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>
                  {t.sendMailToPrefix} {activeContact.displayName.split(' ')[0]}
                </span>
              </button>
            </div>
          ) : (
            <p className="text-xs text-[#616161] dark:text-[#adadad]">
              {t.selectContactPrompt}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

interface TasksWorkspaceProps {
  locale: Locale;
  organizationId: string;
  tasks: TaskView[];
  onCreateTask: (payload: {
    organizationId: string;
    title: string;
    priority: TaskView['priority'];
    dueDate: string;
  }) => Promise<void>;
  onToggleTask: (taskId: string, status: TaskView['status']) => Promise<void>;
}

export function TasksWorkspace({
  locale,
  organizationId,
  tasks,
  onCreateTask,
  onToggleTask,
}: TasksWorkspaceProps) {
  const t = UI_COPY[locale];
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskView['priority']>('MEDIUM');
  const [dueDate, setDueDate] = useState('2026-12-10');

  const activeTasks = tasks.filter((item) => item.status !== 'COMPLETED');
  const completedTasks = tasks.filter((item) => item.status === 'COMPLETED');

  const translatePriority = (p: TaskView['priority']) => {
    if (p === 'LOW') return t.priorityLow;
    if (p === 'MEDIUM') return t.priorityMedium;
    if (p === 'HIGH') return t.priorityHigh;
    return t.priorityUrgent;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onCreateTask({ organizationId, title: title.trim(), priority, dueDate });
    setTitle('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-8 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
        <h2 className="text-base font-semibold text-[#242424] dark:text-white mb-1">
          {t.tasksTitle}
        </h2>
        <p className="text-xs text-[#616161] dark:text-[#adadad] mb-4">
          {t.tasksSubtitle}
        </p>

        <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
          {activeTasks.map((task) => (
            <div key={task.id} className="py-1.5">
              <button
                type="button"
                onClick={() => onToggleTask(task.id, 'COMPLETED')}
                className="w-full min-h-[52px] py-2 flex items-start gap-3 text-start rounded-md hover:bg-[#f5f5f5] dark:hover:bg-[#262626] px-2 transition-colors"
              >
                <Circle className="w-5 h-5 text-[#0f6cbd] dark:text-[#479ef5] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#242424] dark:text-white">
                    {task.title}
                  </p>
                  <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5 tabular-nums">
                    {task.listName} · {t.priorityLabel}: {translatePriority(task.priority)} ·{' '}
                    {t.dueLabel} {task.dueDate}
                  </p>
                </div>
              </button>
            </div>
          ))}
        </div>

        {completedTasks.length > 0 && (
          <div className="mt-5 pt-4 border-t border-[#e0e0e0] dark:border-[#2e2e2e]">
            <p className="text-xs font-semibold text-[#616161] dark:text-[#adadad] mb-2">
              {t.completedSection} ({completedTasks.length})
            </p>
            <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
              {completedTasks.map((task) => (
                <div key={task.id} className="py-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id, 'NOT_STARTED')}
                    className="w-full min-h-[52px] py-2 flex items-start gap-3 text-start rounded-md hover:bg-[#f5f5f5] dark:hover:bg-[#262626] px-2 transition-colors"
                  >
                    <CheckCircle2 className="w-5 h-5 text-[#107c10] dark:text-emerald-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium line-through text-[#8a8886] dark:text-[#707070]">
                        {task.title}
                      </p>
                      <p className="text-xs text-[#8a8886] dark:text-[#707070] mt-0.5 tabular-nums">
                        {task.listName} · {t.dueLabel} {task.dueDate}
                      </p>
                    </div>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="lg:col-span-4 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 h-fit shadow-2xs">
        <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3">
          {t.addTaskHeading}
        </h3>
        <form onSubmit={handleAdd} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
            <span>{t.taskTitleLabel}</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.taskTitlePlaceholder}
              className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
            <span>{t.priorityLabel}</span>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskView['priority'])}
              className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
            >
              <option value="LOW">{t.priorityLow}</option>
              <option value="MEDIUM">{t.priorityMedium}</option>
              <option value="HIGH">{t.priorityHigh}</option>
              <option value="URGENT">{t.priorityUrgent}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
            <span>{t.dueDateLabel}</span>
            <input
              type="date"
              dir="ltr"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm font-mono text-[#242424] dark:text-[#f5f5f5]"
            />
          </label>
          <button
            type="submit"
            className="min-h-[44px] lg:min-h-[36px] py-2 px-4 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.addTaskButton}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
