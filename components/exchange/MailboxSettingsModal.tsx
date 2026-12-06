'use client';

import React, { useState } from 'react';
import { BellOff, FileSignature, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type {
  CustomFolderView,
  EmailRuleView,
  MailboxPreferencesView,
  MailboxSummary,
} from '@/packages/types/src/index';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface MailboxSettingsModalProps {
  locale: Locale;
  organizationId: string;
  mailbox: MailboxSummary;
  preferences?: MailboxPreferencesView;
  rules: EmailRuleView[];
  customFolders: CustomFolderView[];
  onClose: () => void;
  onRefreshWorkspace: () => Promise<void>;
}

export function MailboxSettingsModal({
  locale,
  organizationId,
  mailbox,
  preferences,
  rules,
  customFolders,
  onClose,
  onRefreshWorkspace,
}: MailboxSettingsModalProps) {
  const t = UI_COPY[locale];
  const [tab, setTab] = useState<'SIGNATURE' | 'OOF' | 'RULES'>('SIGNATURE');

  const [signatureText, setSignatureText] = useState(
    preferences?.signatureText ?? `${mailbox.displayName}\n${mailbox.title ?? ''}`
  );
  const [autoAppendSignature, setAutoAppendSignature] = useState(
    preferences?.autoAppendSignature ?? true
  );
  const [oofEnabled, setOofEnabled] = useState(preferences?.oofEnabled ?? false);
  const [oofSubject, setOofSubject] = useState(preferences?.oofSubject ?? 'Automatic Reply');
  const [oofMessage, setOofMessage] = useState(
    preferences?.oofMessage ??
      'Thank you for your message. I am currently out of office with limited access to email.'
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [ruleName, setRuleName] = useState('');
  const [matchFromContains, setMatchFromContains] = useState('');
  const [matchSubjectContains, setMatchSubjectContains] = useState('');
  const [moveToCustomFolder, setMoveToCustomFolder] = useState('');
  const [addCategory, setAddCategory] = useState('');
  const [markAsRead, setMarkAsRead] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);

  const mailboxRules = rules.filter((r) => r.mailboxId === mailbox.id);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await fetch('/api/exchange/mailbox-prefs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind: 'MAILBOX_PREFS',
          organizationId,
          mailboxId: mailbox.id,
          signatureText,
          autoAppendSignature,
          oofEnabled,
          oofSubject,
          oofMessage,
        }),
      });
      await onRefreshWorkspace();
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setRuleError(null);
    const res = await fetch('/api/exchange/mailbox-prefs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'INBOX_RULE',
        organizationId,
        mailboxId: mailbox.id,
        name: ruleName.trim(),
        matchFromContains: matchFromContains.trim() || undefined,
        matchSubjectContains: matchSubjectContains.trim() || undefined,
        moveToFolder: moveToCustomFolder ? 'CUSTOM' : undefined,
        moveToCustomFolder: moveToCustomFolder || undefined,
        addCategory: addCategory.trim() || undefined,
        markAsRead,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setRuleError(data.error ?? 'Failed to add rule');
      return;
    }
    setRuleName('');
    setMatchFromContains('');
    setMatchSubjectContains('');
    setMoveToCustomFolder('');
    setAddCategory('');
    setMarkAsRead(false);
    await onRefreshWorkspace();
  };

  const handleToggleRule = async (ruleId: string) => {
    await fetch('/api/exchange/mailbox-prefs', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId,
        kind: 'TOGGLE_RULE',
        targetId: ruleId,
      }),
    });
    await onRefreshWorkspace();
  };

  const handleDeleteRule = async (ruleId: string) => {
    await fetch('/api/exchange/mailbox-prefs', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId,
        kind: 'INBOX_RULE',
        targetId: ruleId,
      }),
    });
    await onRefreshWorkspace();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mailbox-settings-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-2xl max-h-[90vh] rounded-t-3xl sm:rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#1b1b1b]">
          <div>
            <h2
              id="mailbox-settings-title"
              className="text-base font-semibold text-[#242424] dark:text-[#f5f5f5]"
            >
              {t.mailboxSettingsTitle}
            </h2>
            <p dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] text-start">
              {mailbox.primaryAddress}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeSettings}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#616161] dark:text-[#adadad] hover:bg-[#ededed] dark:hover:bg-[#292929]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-4 px-5 pt-2 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] overflow-x-auto">
          {(
            [
              { id: 'SIGNATURE', label: t.signatureTab, icon: FileSignature },
              { id: 'OOF', label: t.oofTab, icon: BellOff },
              { id: 'RULES', label: t.inboxRulesTab, icon: SlidersHorizontal },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] pb-2 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  tab === item.id
                    ? 'border-[#0f6cbd] dark:border-[#479ef5] text-[#0f6cbd] dark:text-[#62abf5]'
                    : 'border-transparent text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          {tab === 'SIGNATURE' && (
            <form onSubmit={handleSavePreferences} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.signatureLabel}</span>
                <textarea
                  rows={5}
                  value={signatureText}
                  onChange={(e) => setSignatureText(e.target.value)}
                  className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
                />
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#242424] dark:text-[#e0e0e0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAppendSignature}
                  onChange={(e) => setAutoAppendSignature(e.target.checked)}
                  className="w-4 h-4 accent-[#0f6cbd]"
                />
                <span>{t.autoAppendSignatureLabel}</span>
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPrefs}
                  className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white text-xs font-semibold"
                >
                  {t.savePreferencesBtn}
                </button>
              </div>
            </form>
          )}

          {tab === 'OOF' && (
            <form onSubmit={handleSavePreferences} className="flex flex-col gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#242424] dark:text-[#f5f5f5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={oofEnabled}
                  onChange={(e) => setOofEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#0f6cbd]"
                />
                <span>{t.oofEnabledLabel}</span>
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.oofSubjectLabel}</span>
                <input
                  type="text"
                  value={oofSubject}
                  onChange={(e) => setOofSubject(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.oofMessageLabel}</span>
                <textarea
                  rows={4}
                  value={oofMessage}
                  onChange={(e) => setOofMessage(e.target.value)}
                  className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
                />
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPrefs}
                  className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white text-xs font-semibold"
                >
                  {t.savePreferencesBtn}
                </button>
              </div>
            </form>
          )}

          {tab === 'RULES' && (
            <div className="flex flex-col gap-4">
              {mailboxRules.length === 0 ? (
                <p className="text-xs text-[#616161] dark:text-[#adadad]">{t.noPersonalRules}</p>
              ) : (
                <div className="divide-y divide-[#ededed] dark:divide-[#292929] border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-lg px-3">
                  {mailboxRules.map((rule) => (
                    <div key={rule.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#242424] dark:text-white truncate">
                          {rule.name}
                        </p>
                        <p className="text-[11px] text-[#616161] dark:text-[#adadad] truncate">
                          {rule.matchFromContains ? `From~"${rule.matchFromContains}" ` : ''}
                          {rule.matchSubjectContains ? `Subject~"${rule.matchSubjectContains}" ` : ''}
                          {rule.moveToCustomFolder ? `→ ${rule.moveToCustomFolder} ` : ''}
                          {rule.addCategory ? `[${rule.addCategory}]` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleRule(rule.id)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                            rule.isEnabled
                              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#616161]'
                          }`}
                        >
                          {rule.isEnabled ? t.ruleEnabled : t.ruleDisabled}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(rule.id)}
                          aria-label={`${t.deleteAction} ${rule.name}`}
                          className="p-1.5 rounded text-[#c50f1f] hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleCreateRule}
                className="border-t border-[#e0e0e0] dark:border-[#2e2e2e] pt-3 flex flex-col gap-2.5"
              >
                {ruleError && (
                  <p className="text-xs text-[#c50f1f] dark:text-rose-300">{ruleError}</p>
                )}
                <input
                  type="text"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder={t.ruleNamePlaceholder}
                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={matchFromContains}
                    onChange={(e) => setMatchFromContains(e.target.value)}
                    placeholder={t.ruleFromContainsLabel}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  />
                  <input
                    type="text"
                    value={matchSubjectContains}
                    onChange={(e) => setMatchSubjectContains(e.target.value)}
                    placeholder={t.ruleSubjectContainsLabel}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={moveToCustomFolder}
                    onChange={(e) => setMoveToCustomFolder(e.target.value)}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  >
                    <option value="">{t.ruleMoveFolderLabel}</option>
                    {customFolders.map((f) => (
                      <option key={f.id} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={addCategory}
                    onChange={(e) => setAddCategory(e.target.value)}
                    placeholder={t.ruleAddCategoryLabel}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-[#424242] dark:text-[#d6d6d6]">
                    <input
                      type="checkbox"
                      checked={markAsRead}
                      onChange={(e) => setMarkAsRead(e.target.checked)}
                      className="w-4 h-4 accent-[#0f6cbd]"
                    />
                    <span>{t.ruleMarkAsReadLabel}</span>
                  </label>
                  <button
                    type="submit"
                    className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.addPersonalRuleBtn}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
