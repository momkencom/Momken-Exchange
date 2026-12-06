'use client';

import React, { useState } from 'react';
import { Database, Globe, Layers, Lock, Mail, Plus, Shield } from 'lucide-react';
import type {
  AuditLogView,
  DomainRecordSummary,
  MailboxSummary,
  NestDomainModuleSpec,
  OrganizationSummary,
  TransportRuleView,
} from '@/packages/types/src/index';
import { formatUtcFullDateTime } from '@/lib/date-format';

interface AdminCenterWorkspaceProps {
  organization: OrganizationSummary;
  domains: DomainRecordSummary[];
  mailboxes: MailboxSummary[];
  transportRules: TransportRuleView[];
  auditLogs: AuditLogView[];
  domainBoundaries: NestDomainModuleSpec[];
  onRefreshWorkspace: () => Promise<void>;
}

type AdminTab = 'OVERVIEW' | 'MAILBOXES' | 'DOMAINS' | 'RULES_AUDIT' | 'ARCHITECTURE';

export function AdminCenterWorkspace({
  organization,
  domains,
  mailboxes,
  transportRules,
  auditLogs,
  domainBoundaries,
  onRefreshWorkspace,
}: AdminCenterWorkspaceProps) {
  const [tab, setTab] = useState<AdminTab>('OVERVIEW');
  const [displayName, setDisplayName] = useState('');
  const [localPart, setLocalPart] = useState('');
  const [domainName, setDomainName] = useState(domains[0]?.domainName ?? organization.primaryDomain);
  const [mailboxType, setMailboxType] = useState<'USER' | 'SHARED' | 'ROOM' | 'EQUIPMENT'>('SHARED');
  const [adminError, setAdminError] = useState<string | null>(null);

  const [ruleName, setRuleName] = useState('');
  const [ruleDirection, setRuleDirection] = useState<'INBOUND' | 'OUTBOUND' | 'ALL'>('INBOUND');
  const [ruleCondition, setRuleCondition] = useState('');
  const [ruleAction, setRuleAction] = useState('');

  const storagePercent = Math.min(
    100,
    Math.round((organization.storageUsedMb / organization.storageQuotaMb) * 100)
  );

  const handleProvisionMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const res = await fetch('/api/exchange/admin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'MAILBOX',
        organizationId: organization.id,
        displayName,
        localPart,
        domainName,
        type: mailboxType,
        quotaMb: 51200,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAdminError(data.error ?? 'Failed to provision mailbox');
      return;
    }
    setDisplayName('');
    setLocalPart('');
    await onRefreshWorkspace();
  };

  const handleToggleHold = async (mailboxId: string) => {
    await fetch('/api/exchange/admin', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        kind: 'TOGGLE_HOLD',
        targetId: mailboxId,
      }),
    });
    await onRefreshWorkspace();
  };

  const handleToggleRule = async (ruleId: string) => {
    await fetch('/api/exchange/admin', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        kind: 'TOGGLE_RULE',
        targetId: ruleId,
      }),
    });
    await onRefreshWorkspace();
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const res = await fetch('/api/exchange/admin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'TRANSPORT_RULE',
        organizationId: organization.id,
        name: ruleName,
        direction: ruleDirection,
        priority: transportRules.length + 1,
        conditionSummary: ruleCondition,
        actionSummary: ruleAction,
      }),
    });
    if (res.ok) {
      setRuleName('');
      setRuleCondition('');
      setRuleAction('');
      await onRefreshWorkspace();
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Admin Center Fluent Sub-Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] px-4 pt-3.5 pb-0 shadow-2xs">
        <div className="pb-2.5 lg:pb-3.5">
          <h2 className="text-base font-semibold text-[#242424] dark:text-white">
            Exchange Admin Center · {organization.name}
          </h2>
          <p className="text-xs text-[#616161] dark:text-[#adadad]">
            Tenant ID: <span className="font-mono">{organization.id}</span> · Primary Domain:{' '}
            <span className="font-mono">{organization.primaryDomain}</span> · Plan: {organization.plan}
          </p>
        </div>

        <div className="flex items-center gap-4 overflow-x-auto">
          {(
            [
              { id: 'OVERVIEW', label: 'Overview' },
              { id: 'MAILBOXES', label: 'Mailboxes' },
              { id: 'DOMAINS', label: 'Domains & DNS' },
              { id: 'RULES_AUDIT', label: 'Rules & Audit' },
              { id: 'ARCHITECTURE', label: 'NestJS & Prisma' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] lg:min-h-[36px] pb-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'border-[#0f6cbd] dark:border-[#479ef5] text-[#0f6cbd] dark:text-[#62abf5]'
                  : 'border-transparent text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'OVERVIEW' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 shadow-2xs">
            <p className="text-xs text-[#616161] dark:text-[#adadad]">Active Mailboxes</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#242424] dark:text-white mt-1">
              {organization.mailboxCount}
            </p>
            <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
              {organization.userCount} licensed users
            </p>
          </div>
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 shadow-2xs">
            <p className="text-xs text-[#616161] dark:text-[#adadad]">Storage Utilization</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#242424] dark:text-white mt-1">
              {storagePercent}%
            </p>
            <p className="text-xs font-mono tabular-nums text-[#616161] dark:text-[#adadad] mt-1">
              {(organization.storageUsedMb / 1024).toFixed(1)} GB /{' '}
              {(organization.storageQuotaMb / 1024).toFixed(0)} GB
            </p>
          </div>
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 shadow-2xs">
            <p className="text-xs text-[#616161] dark:text-[#adadad]">Verified Domains</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#242424] dark:text-white mt-1">
              {domains.length}
            </p>
            <p className="text-xs font-medium text-[#107c10] dark:text-emerald-400 mt-1">
              SPF / DKIM / DMARC active
            </p>
          </div>
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 shadow-2xs">
            <p className="text-xs text-[#616161] dark:text-[#adadad]">Compliance Retention</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#242424] dark:text-white mt-1">
              {organization.retentionDays}d
            </p>
            <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
              MFA Enforced: {organization.enforceMfa ? 'Yes' : 'Optional'}
            </p>
          </div>
        </div>
      )}

      {tab === 'MAILBOXES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3 flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>Organization Mailboxes &amp; Quotas</span>
            </h3>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#ededed] dark:divide-[#292929]">
              {mailboxes.map((m) => (
                <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#242424] dark:text-white truncate">
                      {m.displayName}
                    </p>
                    <p className="text-xs font-mono text-[#616161] dark:text-[#adadad] truncate">
                      {m.primaryAddress}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-[#616161] dark:text-[#adadad] mt-0.5">
                      {m.type} · {(m.usedMb / 1024).toFixed(1)} GB / {(m.quotaMb / 1024).toFixed(0)} GB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleHold(m.id)}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border shrink-0 ${
                      m.litigationHold
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                        : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6]'
                    }`}
                  >
                    {m.litigationHold ? 'Hold Active' : 'Enable Hold'}
                  </button>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-start border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#e0e0e0] dark:border-[#2e2e2e] text-xs text-[#616161] dark:text-[#adadad]">
                    <th className="py-2 pe-3">Mailbox</th>
                    <th className="py-2 pe-3">Type</th>
                    <th className="py-2 pe-3">Used / Quota</th>
                    <th className="py-2 text-end">Litigation Hold</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                  {mailboxes.map((m) => (
                    <tr key={m.id} className="hover:bg-[#f5f5f5] dark:hover:bg-[#262626]">
                      <td className="py-2.5 pe-3">
                        <p className="font-medium text-[#242424] dark:text-white">{m.displayName}</p>
                        <p className="text-xs font-mono text-[#616161] dark:text-[#adadad]">
                          {m.primaryAddress}
                        </p>
                      </td>
                      <td className="py-2.5 pe-3 text-xs font-mono">{m.type}</td>
                      <td className="py-2.5 pe-3 text-xs font-mono tabular-nums">
                        {(m.usedMb / 1024).toFixed(1)} GB / {(m.quotaMb / 1024).toFixed(0)} GB
                      </td>
                      <td className="py-2.5 text-end">
                        <button
                          type="button"
                          onClick={() => handleToggleHold(m.id)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                            m.litigationHold
                              ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                              : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6]'
                          }`}
                        >
                          {m.litigationHold ? 'Hold Active' : 'Enable Hold'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 h-fit shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3">
              Provision Tenant Mailbox
            </h3>
            {adminError && (
              <p className="mb-3 text-xs text-[#c50f1f] dark:text-rose-300">{adminError}</p>
            )}
            <form onSubmit={handleProvisionMailbox} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>Display Name</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Flight Readiness Desk"
                  className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>Local Part</span>
                  <input
                    type="text"
                    required
                    value={localPart}
                    onChange={(e) => setLocalPart(e.target.value)}
                    placeholder="readiness"
                    className="min-h-[44px] lg:min-h-[36px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>Domain</span>
                  <select
                    value={domainName}
                    onChange={(e) => setDomainName(e.target.value)}
                    className="min-h-[44px] lg:min-h-[36px] px-2 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                  >
                    {domains.map((d) => (
                      <option key={d.id} value={d.domainName}>
                        @{d.domainName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>Mailbox Type</span>
                <select
                  value={mailboxType}
                  onChange={(e) =>
                    setMailboxType(e.target.value as 'USER' | 'SHARED' | 'ROOM' | 'EQUIPMENT')
                  }
                  className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
                >
                  <option value="USER">User Mailbox</option>
                  <option value="SHARED">Shared Mailbox</option>
                  <option value="ROOM">Room Resource</option>
                  <option value="EQUIPMENT">Equipment Resource</option>
                </select>
              </label>
              <button
                type="submit"
                className="min-h-[44px] lg:min-h-[36px] py-2 px-4 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Mailbox</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'DOMAINS' && (
        <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
          <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>Accepted Domains &amp; DNS Authentication Records</span>
          </h3>
          <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
            {domains.map((dom) => (
              <div key={dom.id} className="py-4 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold font-mono text-[#242424] dark:text-white">
                    {dom.domainName} {dom.isDefault ? '· Primary' : ''}
                  </span>
                  <span className="text-xs font-semibold text-[#107c10] dark:text-emerald-400">
                    {dom.status}
                  </span>
                </div>
                <div
                  dir="ltr"
                  className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs font-mono text-[#424242] dark:text-[#d6d6d6] bg-[#fafafa] dark:bg-[#141414] p-3 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] break-all"
                >
                  <div>MX: {dom.mxTarget} (Priority 10)</div>
                  <div>DKIM Selector: {dom.dkimSelector}._domainkey</div>
                  <div className="md:col-span-2">SPF TXT: {dom.spfRecord}</div>
                  <div className="md:col-span-2">DMARC TXT: {dom.dmarcPolicy}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'RULES_AUDIT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>Exchange Transport Rules</span>
            </h3>
            <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
              {transportRules.map((rule) => (
                <div key={rule.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#242424] dark:text-white">
                      {rule.priority}. {rule.name}
                    </p>
                    <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5">
                      {rule.direction} · If {rule.conditionSummary} → {rule.actionSummary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleRule(rule.id)}
                    className={`min-h-[40px] md:min-h-0 px-3 md:px-2.5 py-1.5 md:py-1 rounded-md text-xs font-medium border shrink-0 ${
                      rule.isEnabled
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                        : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#616161]'
                    }`}
                  >
                    {rule.isEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleCreateRule}
              className="pt-3 border-t border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-col gap-2.5"
            >
              <p className="text-xs font-semibold text-[#424242] dark:text-[#d6d6d6]">
                Add Transport Rule
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Rule name"
                  className="min-h-[44px] md:min-h-[34px] px-3 py-2 md:py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                />
                <select
                  value={ruleDirection}
                  onChange={(e) => setRuleDirection(e.target.value as 'INBOUND' | 'OUTBOUND' | 'ALL')}
                  className="min-h-[44px] md:min-h-[34px] px-3 py-2 md:py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                >
                  <option value="INBOUND">INBOUND</option>
                  <option value="OUTBOUND">OUTBOUND</option>
                  <option value="ALL">ALL</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={ruleCondition}
                onChange={(e) => setRuleCondition(e.target.value)}
                placeholder="Condition (e.g. Header contains X-Urgent)"
                className="min-h-[44px] md:min-h-[34px] px-3 py-2 md:py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              />
              <input
                type="text"
                required
                value={ruleAction}
                onChange={(e) => setRuleAction(e.target.value)}
                placeholder="Action (e.g. Copy to legal-hold@)"
                className="min-h-[44px] md:min-h-[34px] px-3 py-2 md:py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              />
              <button
                type="submit"
                className="min-h-[44px] md:min-h-[34px] py-2 md:py-1.5 px-4 md:px-3 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold self-start"
              >
                Create Transport Rule
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>Tenant Audit Log</span>
            </h3>
            <div className="divide-y divide-[#ededed] dark:divide-[#292929] max-h-[420px] overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 text-xs flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#242424] dark:text-white">
                      {log.action}
                    </span>
                    <span className="font-mono tabular-nums text-[#616161] dark:text-[#adadad]">
                      {formatUtcFullDateTime(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#424242] dark:text-[#d6d6d6]">{log.details}</p>
                  <p className="font-mono text-[11px] text-[#616161] dark:text-[#adadad]">
                    Actor: {log.actorEmail} · IP: {log.ipAddress}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'ARCHITECTURE' && (
        <div dir="ltr" className="flex flex-col gap-4 text-start">
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2 mb-2">
              <Database className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
              <span>Prisma Multi-Tenant Isolation Model</span>
            </h3>
            <p className="text-xs text-[#424242] dark:text-[#d6d6d6] leading-relaxed">
              Every tenant-owned model (<span className="font-mono">Organization</span>,{' '}
              <span className="font-mono">Domain</span>, <span className="font-mono">User</span>,{' '}
              <span className="font-mono">Mailbox</span>, <span className="font-mono">Folder</span>,{' '}
              <span className="font-mono">EmailMessage</span>, <span className="font-mono">Calendar</span>,{' '}
              <span className="font-mono">Contact</span>, <span className="font-mono">Task</span>,{' '}
              <span className="font-mono">AuditLog</span>) carries a mandatory{' '}
              <span className="font-mono">organizationId</span> foreign key, composite unique keys (
              <span className="font-mono">@@unique([organizationId, primaryAddress])</span>), and{' '}
              <span className="font-mono">TenantIsolationGuard</span> enforcement.
            </p>
          </div>

          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2 mb-3">
              <Layers className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
              <span>NestJS Backend Domain Boundaries (20 Modules)</span>
            </h3>

            {/* Mobile Card Stack */}
            <div className="md:hidden divide-y divide-[#ededed] dark:divide-[#292929]">
              {domainBoundaries.map((mod) => (
                <div key={mod.moduleName} className="py-3 flex flex-col gap-1">
                  <p className="text-xs font-mono font-semibold text-[#0f6cbd] dark:text-[#62abf5]">
                    {mod.moduleName}
                  </p>
                  <p className="text-xs text-[#242424] dark:text-[#e0e0e0]">
                    {mod.domainBoundary}
                  </p>
                  <p className="text-[11px] font-mono text-[#616161] dark:text-[#adadad]">
                    Models: {mod.ownsModels.length > 0 ? mod.ownsModels.join(', ') : 'Stateless Adapter'}
                  </p>
                  <p className="text-[11px] text-[#616161] dark:text-[#adadad]">
                    Isolation: {mod.tenantIsolationRule}
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop Data Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e0e0e0] dark:border-[#2e2e2e] text-[#616161] dark:text-[#adadad]">
                    <th className="py-2 pe-4">Module</th>
                    <th className="py-2 pe-4">Bounded Context</th>
                    <th className="py-2 pe-4">Owned Prisma Models</th>
                    <th className="py-2">Tenant Isolation Rule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                  {domainBoundaries.map((mod) => (
                    <tr key={mod.moduleName} className="hover:bg-[#f5f5f5] dark:hover:bg-[#262626]">
                      <td className="py-2.5 pe-4 font-mono font-semibold text-[#0f6cbd] dark:text-[#62abf5] whitespace-nowrap">
                        {mod.moduleName}
                      </td>
                      <td className="py-2.5 pe-4 text-[#424242] dark:text-[#d6d6d6]">
                        {mod.domainBoundary}
                      </td>
                      <td className="py-2.5 pe-4 font-mono text-[#616161] dark:text-[#adadad]">
                        {mod.ownsModels.length > 0 ? mod.ownsModels.join(', ') : 'Stateless Adapter'}
                      </td>
                      <td className="py-2.5 text-[#616161] dark:text-[#adadad]">
                        {mod.tenantIsolationRule}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
