'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  Mail,
  Phone,
  Plus,
  Search,
  StickyNote,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  ContactView,
  DistributionGroupView,
  NoteView,
  TaskView,
} from '@/packages/types/src/index';
import {
  generateVCard,
  generateVCardBundle,
  parseVCards,
} from '@/packages/mail-core/src/client';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface ContactsWorkspaceProps {
  locale: Locale;
  organizationId: string;
  contacts: ContactView[];
  distributionGroups: DistributionGroupView[];
  onComposeTo: (email: string) => void;
  onCreateContact: (payload: {
    organizationId: string;
    displayName: string;
    email: string;
    phone: string;
    company: string;
    jobTitle: string;
  }) => Promise<void>;
  onDeleteContact: (contactId: string) => Promise<void>;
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

export function ContactsWorkspace({
  locale,
  organizationId,
  contacts,
  distributionGroups,
  onComposeTo,
  onCreateContact,
  onDeleteContact,
}: ContactsWorkspaceProps) {
  const t = UI_COPY[locale];
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'ALL' | 'DIRECTORY' | 'EXTERNAL' | 'GROUPS'>('ALL');
  const [selectedContactId, setSelectedContactId] = useState<string | null>(
    contacts[0]?.id ?? null
  );
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [vcfNotice, setVcfNotice] = useState<string | null>(null);
  const vcfInputRef = useRef<HTMLInputElement>(null);

  const downloadVcf = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportVcf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_048_576) {
      setVcfNotice('vCard file exceeds 1 MB limit.');
      return;
    }
    const text = await file.text();
    const cards = parseVCards(text, 50);
    if (cards.length === 0) {
      setVcfNotice(t.importVcfEmptyNotice);
      return;
    }
    let imported = 0;
    for (const card of cards) {
      try {
        await onCreateContact({
          organizationId,
          displayName: card.displayName,
          email: card.email,
          phone: card.phone,
          company: card.company,
          jobTitle: card.jobTitle,
        });
        imported += 1;
      } catch {
        // Skip duplicate email conflicts cleanly
      }
    }
    setVcfNotice(`${t.importVcfSuccessPrefix} ${imported}`);
  };

  const handleCopyEmail = async (addr: string) => {
    try {
      await navigator.clipboard.writeText(addr);
      setCopiedEmail(addr);
      window.setTimeout(() => setCopiedEmail(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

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

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return distributionGroups;
    return distributionGroups.filter((g) =>
      `${g.displayName} ${g.emailAddress} ${g.members.join(' ')}`.toLowerCase().includes(q)
    );
  }, [distributionGroups, query]);

  const activeContact = useMemo(() => {
    return filtered.find((c) => c.id === selectedContactId) ?? filtered[0] ?? null;
  }, [filtered, selectedContactId]);

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    try {
      await onCreateContact({
        organizationId,
        displayName: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        company: company.trim(),
        jobTitle: jobTitle.trim(),
      });
      setName('');
      setEmail('');
      setPhone('');
      setCompany('');
      setJobTitle('');
      setShowAddForm(false);
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Failed to create contact');
    }
  };

  return (
    <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] overflow-hidden shadow-2xs">
      <div className="px-4 md:px-5 pt-4 pb-0 border-b border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="pb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#242424] dark:text-white">
              {t.peopleTitle}
            </h2>
            <p className="text-xs text-[#616161] dark:text-[#adadad]">
              {t.peopleSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={vcfInputRef}
              type="file"
              accept=".vcf,text/vcard"
              onChange={(e) => void handleImportVcf(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => vcfInputRef.current?.click()}
              className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.importVcfBtn}</span>
            </button>
            <button
              type="button"
              disabled={contacts.length === 0}
              onClick={() =>
                downloadVcf(generateVCardBundle(contacts), `contacts-${organizationId}.vcf`)
              }
              className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.exportVcfAllBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.newContactBtn}</span>
            </button>
          </div>
        </div>
        {vcfNotice && (
          <div
            role="status"
            className="mb-2 px-3 py-1.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2"
          >
            <span>{vcfNotice}</span>
            <button
              type="button"
              onClick={() => setVcfNotice(null)}
              className="font-semibold underline"
            >
              OK
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end gap-3 pb-2 lg:pb-0">
          <div className="relative lg:mb-2">
            <Search className="w-4 h-4 text-[#616161] dark:text-[#adadad] absolute top-3 md:top-2 start-3 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPeoplePlaceholder}
              aria-label={t.searchPeoplePlaceholder}
              className="w-full sm:w-52 min-h-[44px] md:min-h-[34px] ps-9 pe-3 py-2 md:py-1 text-sm rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5]"
            />
          </div>
          <div className="flex items-center gap-4 overflow-x-auto">
            {(
              [
                { id: 'ALL', label: t.peopleTabAll },
                { id: 'DIRECTORY', label: t.peopleTabDirectory },
                { id: 'EXTERNAL', label: t.peopleTabExternal },
                { id: 'GROUPS', label: `${t.peopleTabGroups} (${distributionGroups.length})` },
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

      {showAddForm && (
        <form
          onSubmit={handleSaveContact}
          className="p-4 md:px-5 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#181818] flex flex-col gap-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white">
              {t.newContactTitle}
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              aria-label={t.closePanelBtn}
              className="p-1 rounded text-[#616161] hover:bg-[#e6e6e6] dark:hover:bg-[#292929]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {contactError && (
            <p className="text-xs text-[#c50f1f] dark:text-rose-300">{contactError}</p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.contactNameLabel}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] text-xs"
            />
            <input
              type="email"
              dir="ltr"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.contactEmailLabel}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] text-xs font-mono"
            />
            <input
              type="text"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t.contactPhoneLabel}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] text-xs font-mono"
            />
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder={t.contactCompanyLabel}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] text-xs"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder={t.contactJobLabel}
                className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] text-xs"
              />
              <button
                type="submit"
                className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#0f6cbd] text-white text-xs font-semibold hover:bg-[#115ea3] shrink-0"
              >
                {t.saveContactBtn}
              </button>
            </div>
          </div>
        </form>
      )}

      {scope === 'GROUPS' ? (
        <div className="p-4 md:p-5 divide-y divide-[#ededed] dark:divide-[#292929]">
          {filteredGroups.map((grp) => (
            <div key={grp.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Users className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                  <span className="text-sm font-semibold text-[#242424] dark:text-white">
                    {grp.displayName}
                  </span>
                  <span dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad]">
                    {grp.emailAddress}
                  </span>
                </div>
                <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1 tabular-nums">
                  {grp.members.length} {t.groupMembersCountSuffix} ·{' '}
                  {grp.allowExternalSenders ? t.externalAllowedBadge : t.internalOnlyBadge}
                </p>
                <p dir="ltr" className="text-xs font-mono text-[#424242] dark:text-[#d6d6d6] mt-1 truncate text-start">
                  {grp.members.join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onComposeTo(grp.emailAddress)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] hover:bg-[#ebf3fc] text-xs font-semibold text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{t.emailAction}</span>
              </button>
            </div>
          ))}
        </div>
      ) : (
        <>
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
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyEmail(c.email)}
                    aria-label={`${t.copiedLabel} ${c.email}`}
                    className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] text-[#616161] dark:text-[#adadad]"
                  >
                    {copiedEmail === c.email ? (
                      <Check className="w-4 h-4 text-[#107c10]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onComposeTo(c.email)}
                    aria-label={`${t.emailAction} ${c.displayName}`}
                    className="min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{t.emailAction}</span>
                  </button>
                  {!c.isDirectoryUser && (
                    <button
                      type="button"
                      onClick={() => onDeleteContact(c.id)}
                      aria-label={`${t.deleteContactBtn} ${c.displayName}`}
                      className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900 text-[#c50f1f]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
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
                    <div className="flex items-center justify-between gap-2 text-[#424242] dark:text-[#d6d6d6]">
                      <div className="flex items-center gap-2 min-w-0">
                        <Mail className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                        <span dir="ltr" className="font-mono truncate">
                          {activeContact.email}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyEmail(activeContact.email)}
                        className="px-2 py-0.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
                      >
                        {copiedEmail === activeContact.email ? (
                          <>
                            <Check className="w-3 h-3 text-[#107c10]" />
                            <span>{t.copiedLabel}</span>
                          </>
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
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

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onComposeTo(activeContact.email)}
                      className="flex-1 py-2 px-4 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>
                        {t.sendMailToPrefix} {activeContact.displayName.split(' ')[0]}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        downloadVcf(
                          generateVCard(activeContact),
                          `${activeContact.displayName.replace(/[^a-z0-9-_]+/gi, '_') || activeContact.id}.vcf`
                        )
                      }
                      className="py-2 px-3 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                      <span>{t.exportVcfSingleBtn}</span>
                    </button>

                    {!activeContact.isDirectoryUser && (
                      <button
                        type="button"
                        onClick={() => onDeleteContact(activeContact.id)}
                        className="py-2 px-3 rounded-md border border-rose-200 dark:border-rose-900 text-xs font-medium text-[#c50f1f] hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.deleteContactBtn}</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#616161] dark:text-[#adadad]">
                  {t.selectContactPrompt}
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

interface TasksWorkspaceProps {
  locale: Locale;
  organizationId: string;
  tasks: TaskView[];
  notes: NoteView[];
  onCreateTask: (payload: {
    organizationId: string;
    title: string;
    priority: TaskView['priority'];
    dueDate: string;
  }) => Promise<void>;
  onToggleTask: (taskId: string, status: TaskView['status']) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onCreateNote: (payload: {
    organizationId: string;
    title: string;
    content: string;
    color: NoteView['color'];
  }) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const NOTE_COLOR_CLASSES: Record<NoteView['color'], string> = {
  YELLOW: 'border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/30',
  BLUE: 'border-sky-300 dark:border-sky-800 bg-sky-50/90 dark:bg-sky-950/30',
  GREEN: 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/90 dark:bg-emerald-950/30',
  PINK: 'border-rose-300 dark:border-rose-800 bg-rose-50/90 dark:bg-rose-950/30',
};

export function TasksWorkspace({
  locale,
  organizationId,
  tasks,
  notes,
  onCreateTask,
  onToggleTask,
  onDeleteTask,
  onCreateNote,
  onDeleteNote,
}: TasksWorkspaceProps) {
  const t = UI_COPY[locale];
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskView['priority']>('MEDIUM');
  const [dueDate, setDueDate] = useState('2026-12-10');

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteColor, setNoteColor] = useState<NoteView['color']>('YELLOW');

  const [taskQuery, setTaskQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaskView['status']>('ALL');

  const filteredTasks = useMemo(() => {
    const q = taskQuery.trim().toLowerCase();
    return tasks.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.listName} ${item.priority}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, taskQuery, statusFilter]);

  const activeTasks = filteredTasks.filter((item) => item.status !== 'COMPLETED');
  const completedTasks = filteredTasks.filter((item) => item.status === 'COMPLETED');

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

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    await onCreateNote({
      organizationId,
      title: noteTitle.trim(),
      content: noteContent.trim(),
      color: noteColor,
    });
    setNoteTitle('');
    setNoteContent('');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#242424] dark:text-white mb-0.5">
                {t.tasksTitle}
              </h2>
              <p className="text-xs text-[#616161] dark:text-[#adadad]">
                {t.tasksSubtitle}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-2.5 pointer-events-none" />
                <input
                  type="search"
                  value={taskQuery}
                  onChange={(e) => setTaskQuery(e.target.value)}
                  placeholder={t.taskSearchPlaceholder}
                  aria-label={t.taskSearchPlaceholder}
                  className="w-40 sm:w-44 min-h-[34px] ps-8 pe-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                />
              </div>
              <select
                aria-label={t.allStatusesOption}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TaskView['status'])}
                className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              >
                <option value="ALL">{t.allStatusesOption}</option>
                <option value="NOT_STARTED">{t.statusNotStarted}</option>
                <option value="IN_PROGRESS">{t.statusInProgress}</option>
                <option value="COMPLETED">{t.statusCompleted}</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
            {activeTasks.map((task) => (
              <div key={task.id} className="py-1.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleTask(task.id, 'COMPLETED')}
                  className="flex-1 min-h-[52px] py-2 flex items-start gap-3 text-start rounded-md hover:bg-[#f5f5f5] dark:hover:bg-[#262626] px-2 transition-colors"
                >
                  <Circle
                    className={`w-5 h-5 mt-0.5 shrink-0 ${
                      task.status === 'IN_PROGRESS'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-[#0f6cbd] dark:text-[#479ef5]'
                    }`}
                  />
                  <div className="min-w-0">
                    <p dir="auto" className="text-sm font-medium text-[#242424] dark:text-white">
                      {task.title}
                    </p>
                    <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5 tabular-nums">
                      {task.listName} · {t.priorityLabel}: {translatePriority(task.priority)} ·{' '}
                      {t.dueLabel} {task.dueDate}
                    </p>
                  </div>
                </button>
                <select
                  aria-label={`${task.title} status`}
                  value={task.status}
                  onChange={(e) => onToggleTask(task.id, e.target.value as TaskView['status'])}
                  className="min-h-[34px] px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs shrink-0"
                >
                  <option value="NOT_STARTED">{t.statusNotStarted}</option>
                  <option value="IN_PROGRESS">{t.statusInProgress}</option>
                  <option value="COMPLETED">{t.statusCompleted}</option>
                </select>
                <button
                  type="button"
                  onClick={() => onDeleteTask(task.id)}
                  aria-label={`${t.deleteAction} ${task.title}`}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-[#8a8886] hover:text-[#c50f1f] hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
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
                  <div key={task.id} className="py-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id, 'NOT_STARTED')}
                      className="flex-1 min-h-[52px] py-2 flex items-start gap-3 text-start rounded-md hover:bg-[#f5f5f5] dark:hover:bg-[#262626] px-2 transition-colors"
                    >
                      <CheckCircle2 className="w-5 h-5 text-[#107c10] dark:text-emerald-400 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p dir="auto" className="text-sm font-medium line-through text-[#8a8886] dark:text-[#707070]">
                          {task.title}
                        </p>
                        <p className="text-xs text-[#8a8886] dark:text-[#707070] mt-0.5 tabular-nums">
                          {task.listName} · {t.dueLabel} {task.dueDate}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      aria-label={`${t.deleteAction} ${task.title}`}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-[#8a8886] hover:text-[#c50f1f] hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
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
                className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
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

      {/* Exchange / Outlook Sticky Notes Board */}
      <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
            <StickyNote className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>{t.stickyNotesHeading}</span>
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {notes.map((note) => (
            <div
              key={note.id}
              className={`rounded-lg border p-3.5 flex flex-col justify-between gap-2 ${NOTE_COLOR_CLASSES[note.color]}`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h4 dir="auto" className="text-xs font-semibold text-[#242424] dark:text-white">
                    {note.title}
                  </h4>
                  <button
                    type="button"
                    onClick={() => onDeleteNote(note.id)}
                    aria-label={`${t.deleteAction} ${note.title}`}
                    className="p-1 rounded text-[#616161] hover:text-[#c50f1f]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p dir="auto" className="text-xs text-[#424242] dark:text-[#d6d6d6] mt-1.5 whitespace-pre-wrap">
                  {note.content}
                </p>
              </div>
            </div>
          ))}

          <form
            onSubmit={handleAddNote}
            className="rounded-lg border border-dashed border-[#c7c7c7] dark:border-[#424242] bg-[#fafafa] dark:bg-[#181818] p-3 flex flex-col gap-2"
          >
            <input
              type="text"
              required
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder={t.noteTitlePlaceholder}
              className="px-2.5 py-1.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] text-xs font-medium"
            />
            <textarea
              rows={2}
              required
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder={t.noteContentPlaceholder}
              className="px-2.5 py-1.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(['YELLOW', 'BLUE', 'GREEN', 'PINK'] as const).map((clr) => (
                  <button
                    key={clr}
                    type="button"
                    aria-label={clr}
                    onClick={() => setNoteColor(clr)}
                    className={`w-4 h-4 rounded-full border ${
                      clr === 'YELLOW'
                        ? 'bg-amber-300'
                        : clr === 'BLUE'
                          ? 'bg-sky-300'
                          : clr === 'GREEN'
                            ? 'bg-emerald-300'
                            : 'bg-rose-300'
                    } ${noteColor === clr ? 'ring-2 ring-[#0f6cbd]' : 'border-black/20'}`}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="px-2.5 py-1 rounded bg-[#0f6cbd] text-white text-xs font-semibold hover:bg-[#115ea3]"
              >
                {t.addNoteBtn}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
