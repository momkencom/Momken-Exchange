'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  Globe,
  Inbox,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Paperclip,
  Plus,
  Search,
  Server,
  Shield,
  ShieldAlert,
  Terminal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AuditLogView,
  DistributionGroupView,
  DomainRecordSummary,
  MailboxSummary,
  NestDomainModuleSpec,
  OrganizationSummary,
  RbacAssignmentView,
  RbacRole,
  TenantPlan,
  TransportRuleView,
} from '@/packages/types/src/index';
import { formatUtcFullDateTime } from '@/lib/date-format';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface AdminCenterWorkspaceProps {
  locale?: Locale;
  organization: OrganizationSummary;
  domains: DomainRecordSummary[];
  mailboxes: MailboxSummary[];
  distributionGroups: DistributionGroupView[];
  rbacAssignments: RbacAssignmentView[];
  transportRules: TransportRuleView[];
  auditLogs: AuditLogView[];
  domainBoundaries: NestDomainModuleSpec[];
  activeTab?: AdminTab;
  quarantineVersion?: number;
  onTabChange?: (tab: AdminTab) => void;
  onOpenTransport?: () => void;
  hideHeader?: boolean;
  onRefreshWorkspace: () => Promise<void>;
}

export type AdminTab = 'OVERVIEW' | 'MAILBOXES' | 'DOMAINS' | 'RULES_AUDIT' | 'QUARANTINE' | 'ARCHITECTURE';

export function AdminCenterWorkspace({
  locale = 'en',
  organization,
  domains,
  mailboxes,
  distributionGroups,
  rbacAssignments,
  transportRules,
  auditLogs,
  domainBoundaries,
  activeTab,
  quarantineVersion = 0,
  onTabChange,
  onOpenTransport,
  hideHeader = false,
  onRefreshWorkspace,
}: AdminCenterWorkspaceProps) {
  const t = UI_COPY[locale];
  const [internalTab, setInternalTab] = useState<AdminTab>('OVERVIEW');
  const tab = activeTab ?? internalTab;
  const setTab = (next: AdminTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };

  // Provision mailbox state
  const [displayName, setDisplayName] = useState('');
  const [localPart, setLocalPart] = useState('');
  const [domainName, setDomainName] = useState(domains[0]?.domainName ?? organization.primaryDomain);
  const [mailboxType, setMailboxType] = useState<'USER' | 'SHARED' | 'ROOM' | 'EQUIPMENT'>('SHARED');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [mailboxQuery, setMailboxQuery] = useState('');

  // Delegation & Aliases panel state
  const [managedMailboxId, setManagedMailboxId] = useState<string | null>(null);
  const [delegateInput, setDelegateInput] = useState('');
  const [aliasInput, setAliasInput] = useState('');
  const [mailboxActionError, setMailboxActionError] = useState<string | null>(null);

  // Distribution group creation & membership state
  const [groupDisplayName, setGroupDisplayName] = useState('');
  const [groupLocalPart, setGroupLocalPart] = useState('');
  const [groupDomainName, setGroupDomainName] = useState(
    domains[0]?.domainName ?? organization.primaryDomain
  );
  const [groupDescription, setGroupDescription] = useState('');
  const [groupMembersInput, setGroupMembersInput] = useState('');
  const [groupAllowExternal, setGroupAllowExternal] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [newMemberByGroup, setNewMemberByGroup] = useState<Record<string, string>>({});

  // Domain registration & copy state
  const [newDomainInput, setNewDomainInput] = useState('');
  const [domainError, setDomainError] = useState<string | null>(null);
  const [copiedDomainId, setCopiedDomainId] = useState<string | null>(null);

  // Tenant Policy draft state
  const [policyDraft, setPolicyDraft] = useState<{
    enforceMfa?: boolean;
    retentionDays?: string;
    plan?: TenantPlan;
  }>({});
  const [policySavedNotice, setPolicySavedNotice] = useState(false);

  // Transport rule & audit filter state
  const [ruleName, setRuleName] = useState('');
  const [ruleDirection, setRuleDirection] = useState<'INBOUND' | 'OUTBOUND' | 'ALL'>('INBOUND');
  const [ruleCondition, setRuleCondition] = useState('');
  const [ruleAction, setRuleAction] = useState('');
  const [auditQuery, setAuditQuery] = useState('');

  // Health probe status
  const [webHealthOk, setWebHealthOk] = useState<boolean | null>(null);

  // Quarantine Queue state
  interface QuarantinedEntry {
    id: string;
    internetMessageId: string | null;
    mailboxId: string;
    mailboxAddress: string;
    mailboxName: string;
    fromAddress: string;
    fromName: string;
    to?: Array<{ address: string; name?: string }>;
    cc?: Array<{ address: string; name?: string }>;
    subject: string;
    snippet: string;
    bodyText?: string;
    bodyHtml?: string;
    receivedAt: string;
    spfResult: string;
    dkimResult: string;
    dmarcResult: string;
    spamScore?: number;
    hasAttachments: boolean;
    attachmentCount: number;
    attachments?: Array<{
      id: string;
      filename: string;
      contentType: string;
      sizeBytes: number;
      scanStatus: 'CLEAN' | 'QUARANTINED';
    }>;
    categories: string[];
    diagnosticText: string;
    clientIp: string;
    tlsVersion: string;
    heloHost?: string;
    smtpTranscript?: string[];
    rawMimePreview?: string;
  }
  const [quarantinedItems, setQuarantinedItems] = useState<QuarantinedEntry[]>([]);
  const [quarantineLoading, setQuarantineLoading] = useState(false);
  const [quarantineNotice, setQuarantineNotice] = useState<string | null>(null);
  const [quarantineSearch, setQuarantineSearch] = useState('');
  const [selectedQuarantineIds, setSelectedQuarantineIds] = useState<string[]>([]);
  const [inspectedQuarantineId, setInspectedQuarantineId] = useState<string | null>(null);
  const [drawerRenderMode, setDrawerRenderMode] = useState<'PLAIN' | 'HTML'>('PLAIN');

  const fetchQuarantine = useCallback(async () => {
    setQuarantineLoading(true);
    try {
      const res = await fetch(
        `/api/exchange/quarantine?organizationId=${encodeURIComponent(organization.id)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = (await res.json()) as { quarantinedMessages: QuarantinedEntry[] };
        const rows = data.quarantinedMessages || [];
        setQuarantinedItems(rows);
        setSelectedQuarantineIds((prev) => prev.filter((id) => rows.some((r) => r.id === id)));
      }
    } finally {
      setQuarantineLoading(false);
    }
  }, [organization.id]);

  useEffect(() => {
    if (tab === 'QUARANTINE') {
      queueMicrotask(() => {
        void fetchQuarantine();
      });
    }
  }, [tab, quarantineVersion, fetchQuarantine]);

  const filteredQuarantined = useMemo(() => {
    const q = quarantineSearch.trim().toLowerCase();
    if (!q) return quarantinedItems;
    return quarantinedItems.filter(
      (item) =>
        item.subject.toLowerCase().includes(q) ||
        item.fromAddress.toLowerCase().includes(q) ||
        item.fromName.toLowerCase().includes(q) ||
        item.mailboxAddress.toLowerCase().includes(q)
    );
  }, [quarantinedItems, quarantineSearch]);

  const allQuarantineSelected =
    filteredQuarantined.length > 0 &&
    filteredQuarantined.every((item) => selectedQuarantineIds.includes(item.id));

  const inspectedQuarantine =
    quarantinedItems.find((item) => item.id === inspectedQuarantineId) ?? null;

  const toggleQuarantineSelect = (id: string) => {
    setSelectedQuarantineIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleQuarantineSelectAll = () => {
    if (allQuarantineSelected) {
      setSelectedQuarantineIds([]);
    } else {
      setSelectedQuarantineIds(filteredQuarantined.map((item) => item.id));
    }
  };

  const runQuarantineAction = async (ids: string[], action: 'RELEASE' | 'REJECT') => {
    if (ids.length === 0) return;
    setQuarantineNotice(
      action === 'RELEASE' ? t.quarantineReleasingNotice : t.quarantineRejectingNotice
    );
    try {
      const res = await fetch('/api/exchange/quarantine', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          messageIds: ids,
          action,
          ...(action === 'REJECT'
            ? { reason: 'Security violation (DMARC / anti-spoofing policy)' }
            : {}),
        }),
      });
      if (res.ok) {
        setQuarantineNotice(
          action === 'RELEASE' ? t.quarantineReleasedNotice : t.quarantineRejectedNotice
        );
        setSelectedQuarantineIds((prev) => prev.filter((id) => !ids.includes(id)));
        if (inspectedQuarantineId && ids.includes(inspectedQuarantineId)) {
          setInspectedQuarantineId(null);
        }
        await fetchQuarantine();
        await onRefreshWorkspace();
      } else {
        setQuarantineNotice(
          action === 'RELEASE' ? t.quarantineReleaseFailedNotice : t.quarantineRejectFailedNotice
        );
      }
    } catch {
      setQuarantineNotice(
        action === 'RELEASE' ? t.quarantineReleaseFailedNotice : t.quarantineRejectFailedNotice
      );
    }
  };

  const handleReleaseQuarantine = async (messageId: string) => {
    await runQuarantineAction([messageId], 'RELEASE');
  };

  const handleRejectQuarantine = async (messageId: string) => {
    await runQuarantineAction([messageId], 'REJECT');
  };

  useEffect(() => {
    let active = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((r) => {
        if (active) setWebHealthOk(r.ok);
      })
      .catch(() => {
        if (active) setWebHealthOk(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredMailboxes = useMemo(() => {
    const q = mailboxQuery.trim().toLowerCase();
    if (!q) return mailboxes;
    return mailboxes.filter((m) =>
      `${m.displayName} ${m.primaryAddress} ${m.type}`.toLowerCase().includes(q)
    );
  }, [mailboxes, mailboxQuery]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) =>
      `${l.action} ${l.details} ${l.actorEmail} ${l.ipAddress}`.toLowerCase().includes(q)
    );
  }, [auditLogs, auditQuery]);

  const storagePercent = Math.min(
    100,
    Math.round((organization.storageUsedMb / organization.storageQuotaMb) * 100)
  );

  const effectiveEnforceMfa = policyDraft.enforceMfa ?? organization.enforceMfa;
  const effectiveRetentionDays = policyDraft.retentionDays ?? String(organization.retentionDays);
  const effectivePlan = policyDraft.plan ?? organization.plan;

  const managedMailbox = mailboxes.find((m) => m.id === managedMailboxId) ?? null;

  const translateMailboxType = (type: MailboxSummary['type']) => {
    if (type === 'USER') return t.mailboxTypeUser;
    if (type === 'SHARED') return t.mailboxTypeShared;
    if (type === 'ROOM') return t.mailboxTypeRoom;
    return t.mailboxTypeEquipment;
  };

  const translateDirection = (dir: TransportRuleView['direction']) => {
    if (dir === 'INBOUND') return t.ruleDirectionInbound;
    if (dir === 'OUTBOUND') return t.ruleDirectionOutbound;
    return t.ruleDirectionAll;
  };

  const handleSaveOrgPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicySavedNotice(false);
    const parsedRetention = Number.parseInt(effectiveRetentionDays, 10);
    const res = await fetch('/api/exchange/admin', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        kind: 'ORG_POLICY',
        targetId: organization.id,
        enforceMfa: effectiveEnforceMfa,
        retentionDays: Number.isFinite(parsedRetention) ? parsedRetention : organization.retentionDays,
        plan: effectivePlan,
      }),
    });
    if (res.ok) {
      setPolicyDraft({});
      setPolicySavedNotice(true);
      await onRefreshWorkspace();
    }
  };

  const handleUpdateRbacRole = async (assignmentId: string, role: RbacRole) => {
    await fetch('/api/exchange/admin', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        kind: 'RBAC_ASSIGN',
        targetId: assignmentId,
        role,
      }),
    });
    await onRefreshWorkspace();
  };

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
      setAdminError(data.error ?? t.errSendFailed);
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

  const handleMailboxDelegateOrAlias = async (
    kind:
      | 'MAILBOX_ADD_DELEGATE'
      | 'MAILBOX_REMOVE_DELEGATE'
      | 'MAILBOX_ADD_ALIAS'
      | 'MAILBOX_REMOVE_ALIAS',
    mailboxId: string,
    value: string
  ) => {
    setMailboxActionError(null);
    const trimmed = value.trim();
    if (!trimmed) return;
    const res = await fetch('/api/exchange/admin', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        kind,
        targetId: mailboxId,
        value: trimmed,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMailboxActionError(data.error ?? t.errSendFailed);
      return;
    }
    if (kind === 'MAILBOX_ADD_DELEGATE') setDelegateInput('');
    if (kind === 'MAILBOX_ADD_ALIAS') setAliasInput('');
    await onRefreshWorkspace();
  };

  const handleCreateDistributionGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupError(null);
    const members = groupMembersInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await fetch('/api/exchange/admin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'DISTRIBUTION_GROUP',
        organizationId: organization.id,
        displayName: groupDisplayName,
        localPart: groupLocalPart,
        domainName: groupDomainName,
        description: groupDescription.trim() || undefined,
        members,
        allowExternalSenders: groupAllowExternal,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setGroupError(data.error ?? t.errSendFailed);
      return;
    }
    setGroupDisplayName('');
    setGroupLocalPart('');
    setGroupDescription('');
    setGroupMembersInput('');
    setGroupAllowExternal(false);
    await onRefreshWorkspace();
  };

  const handleGroupMemberChange = async (
    kind: 'GROUP_ADD_MEMBER' | 'GROUP_REMOVE_MEMBER',
    groupId: string,
    email: string
  ) => {
    setGroupError(null);
    const trimmed = email.trim();
    if (!trimmed) return;
    const res = await fetch('/api/exchange/admin', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        kind,
        targetId: groupId,
        value: trimmed,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setGroupError(data.error ?? t.errSendFailed);
      return;
    }
    if (kind === 'GROUP_ADD_MEMBER') {
      setNewMemberByGroup((prev) => ({ ...prev, [groupId]: '' }));
    }
    await onRefreshWorkspace();
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    setDomainError(null);
    const res = await fetch('/api/exchange/admin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'DOMAIN',
        organizationId: organization.id,
        domainName: newDomainInput,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setDomainError(data.error ?? t.errSendFailed);
      return;
    }
    setNewDomainInput('');
    await onRefreshWorkspace();
  };

  const handleDomainAction = async (
    kind: 'DOMAIN_VERIFY' | 'DOMAIN_ROTATE_DKIM' | 'DOMAIN_SET_DMARC',
    domainId: string,
    value?: string
  ) => {
    await fetch('/api/exchange/admin', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        kind,
        targetId: domainId,
        value,
      }),
    });
    await onRefreshWorkspace();
  };

  const extractDmarcMode = (policy: string): 'none' | 'quarantine' | 'reject' => {
    if (policy.includes('p=reject')) return 'reject';
    if (policy.includes('p=quarantine')) return 'quarantine';
    return 'none';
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

  const handleCopyDnsBundle = async (dom: DomainRecordSummary) => {
    const bundle = [
      `; DNS Authentication Records for ${dom.domainName}`,
      `${dom.domainName}. IN MX 10 ${dom.mxTarget}.`,
      `${dom.domainName}. IN TXT "${dom.spfRecord}"`,
      `${dom.dkimSelector}._domainkey.${dom.domainName}. IN TXT "v=DKIM1; k=rsa; p=..."`,
      `_dmarc.${dom.domainName}. IN TXT "${dom.dmarcPolicy}"`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(bundle);
      setCopiedDomainId(dom.id);
      window.setTimeout(() => setCopiedDomainId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExportAuditCsv = () => {
    const csvCell = (val: string) => `"${val.replaceAll('"', '""')}"`;
    const header = ['CreatedAt', 'Action', 'ActorEmail', 'IPAddress', 'TargetType', 'TargetId', 'Details'].join(',');
    const rows = filteredAuditLogs.map((l) =>
      [l.createdAt, l.action, l.actorEmail, l.ipAddress, l.targetType, l.targetId, l.details]
        .map(csvCell)
        .join(',')
    );
    const csv = [header, ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${organization.id}-audit-log.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Admin Center Fluent Sub-Navigation */}
      {!hideHeader && (
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] px-4 pt-3.5 pb-0 shadow-2xs">
          <div className="pb-2.5 lg:pb-3.5">
            <h2 className="text-base font-semibold text-[#242424] dark:text-white">
              {t.adminBrand} · {organization.name}
            </h2>
            <p className="text-xs text-[#616161] dark:text-[#adadad]">
              <span dir="ltr" className="font-mono">
                {organization.id}
              </span>{' '}
              ·{' '}
              <span dir="ltr" className="font-mono">
                {organization.primaryDomain}
              </span>{' '}
              · {organization.plan}
            </p>
          </div>

          <div className="flex items-center gap-4 overflow-x-auto">
            {(
              [
                { id: 'OVERVIEW', label: t.adminOverview },
                { id: 'MAILBOXES', label: t.adminShortMailboxes },
                { id: 'DOMAINS', label: t.adminDomains },
                { id: 'RULES_AUDIT', label: t.adminRulesAudit },
                { id: 'QUARANTINE', label: t.adminQuarantineQueue },
                { id: 'ARCHITECTURE', label: t.adminArchitecture },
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
      )}

      {tab === 'QUARANTINE' && (
        <div className="flex flex-col gap-4 text-start">
          {/* Top KPI Cards for Quarantine */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs">
              <span className="text-[11px] font-semibold text-[#616161] dark:text-[#adadad] uppercase tracking-wider block">
                {t.quarantineKpiTotal}
              </span>
              <span className="text-xl font-bold text-[#c50f1f] dark:text-rose-400 mt-1 block tabular-nums">
                {quarantinedItems.length}
              </span>
            </div>
            <div className="p-3.5 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs">
              <span className="text-[11px] font-semibold text-[#616161] dark:text-[#adadad] uppercase tracking-wider block">
                {t.quarantineKpiDmarc}
              </span>
              <span className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1 block tabular-nums">
                {quarantinedItems.filter((m) => m.dmarcResult === 'fail').length}
              </span>
            </div>
            <div className="p-3.5 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs">
              <span className="text-[11px] font-semibold text-[#616161] dark:text-[#adadad] uppercase tracking-wider block">
                {t.quarantineKpiSpfDkim}
              </span>
              <span className="text-xl font-bold text-[#242424] dark:text-white mt-1 block tabular-nums">
                {quarantinedItems.filter((m) => m.spfResult === 'fail' || m.dkimResult === 'fail').length}
              </span>
            </div>
            <div className="p-3.5 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs">
              <span className="text-[11px] font-semibold text-[#616161] dark:text-[#adadad] uppercase tracking-wider block">
                {t.quarantineKpiAttachments}
              </span>
              <span className="text-xl font-bold text-[#0f6cbd] dark:text-[#479ef5] mt-1 block tabular-nums">
                {quarantinedItems.filter((m) => m.hasAttachments).length}
              </span>
            </div>
          </div>

          {/* Quarantine Notice */}
          {quarantineNotice && (
            <div className="p-3 rounded-lg bg-[#ebf3fc] dark:bg-[#132b45] border border-[#0f6cbd] dark:border-[#479ef5] text-xs font-semibold text-[#0f6cbd] dark:text-[#62abf5] flex items-center justify-between gap-2">
              <span>{quarantineNotice}</span>
              <button
                type="button"
                onClick={() => setQuarantineNotice(null)}
                className="text-xs hover:underline cursor-pointer shrink-0"
              >
                {t.quarantineDismissBtn}
              </button>
            </div>
          )}

          {/* Main Quarantine Container */}
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e]">
              <div>
                <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#c50f1f] dark:text-rose-400" />
                  <span>{t.quarantineTitle}</span>
                </h3>
                <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5">
                  {t.quarantineSubtitle}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-2.5 pointer-events-none" />
                  <input
                    type="search"
                    value={quarantineSearch}
                    onChange={(e) => setQuarantineSearch(e.target.value)}
                    placeholder={t.quarantineSearchPlaceholder}
                    aria-label={t.quarantineSearchPlaceholder}
                    className="w-full sm:w-56 min-h-[32px] ps-8 pe-2.5 py-1 text-xs rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5]"
                  />
                </div>
                <button
                  type="button"
                  onClick={fetchQuarantine}
                  disabled={quarantineLoading}
                  className="px-2.5 py-1 min-h-[32px] rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] hover:bg-[#f0f0f0] dark:hover:bg-[#242424] text-xs font-medium text-[#242424] dark:text-white shrink-0"
                >
                  {quarantineLoading ? t.quarantineRefreshingBtn : t.quarantineRefreshBtn}
                </button>
              </div>
            </div>

            {/* Bulk Selection & Action Bar */}
            {filteredQuarantined.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-b border-[#ededed] dark:border-[#292929] text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-[#424242] dark:text-[#d6d6d6] font-medium">
                  <input
                    type="checkbox"
                    checked={allQuarantineSelected}
                    onChange={toggleQuarantineSelectAll}
                    aria-label={t.quarantineSelectAllLabel}
                    className="w-4 h-4 accent-[#0f6cbd] cursor-pointer"
                  />
                  <span>{t.quarantineSelectAllLabel}</span>
                </label>

                {selectedQuarantineIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#0f6cbd] dark:text-[#62abf5] tabular-nums">
                      {selectedQuarantineIds.length} {t.quarantineSelectedSuffix}
                    </span>
                    <button
                      type="button"
                      onClick={() => runQuarantineAction(selectedQuarantineIds, 'RELEASE')}
                      className="px-2.5 py-1 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Inbox className="w-3.5 h-3.5" />
                      <span>{t.quarantineReleaseSelectedBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runQuarantineAction(selectedQuarantineIds, 'REJECT')}
                      className="px-2.5 py-1 rounded-md bg-[#c50f1f] hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.quarantinePurgeSelectedBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="divide-y divide-[#ededed] dark:divide-[#292929] mt-1">
              {filteredQuarantined.length === 0 ? (
                <div className="py-12 text-center flex flex-col items-center justify-center gap-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
                  <p className="text-sm font-semibold text-[#242424] dark:text-white">
                    {t.quarantineEmptyTitle}
                  </p>
                  <p className="text-xs text-[#616161] dark:text-[#adadad] max-w-md">
                    {t.quarantineEmptyBodyPrefix} &apos;{organization.name}&apos;.{' '}
                    {t.quarantineEmptyBodySuffix}
                  </p>
                </div>
              ) : (
                filteredQuarantined.map((item) => {
                  const isChecked = selectedQuarantineIds.includes(item.id);
                  return (
                    <div key={item.id} className="py-3.5 flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleQuarantineSelect(item.id)}
                        aria-label={`${t.quarantinePreviewBtn} ${item.subject || item.id}`}
                        className="mt-1 w-4 h-4 accent-[#0f6cbd] cursor-pointer shrink-0"
                      />
                      <div className="flex-1 min-w-0 flex flex-col gap-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                setDrawerRenderMode('PLAIN');
                                setInspectedQuarantineId(item.id);
                              }}
                              dir="auto"
                              className="font-semibold text-xs text-[#0f6cbd] dark:text-[#62abf5] hover:underline text-start cursor-pointer"
                            >
                              {item.subject || t.quarantineNoSubject}
                            </button>
                            {item.hasAttachments && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 dark:bg-rose-950/40 text-[#c50f1f] dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 tabular-nums">
                                {item.attachmentCount} {t.quarantineAttachmentBadgeSuffix}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-[#616161] dark:text-[#adadad] tabular-nums shrink-0">
                            {formatUtcFullDateTime(item.receivedAt, locale)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono text-[#616161] dark:text-[#adadad]">
                            {t.quarantineFromLabel}:{' '}
                            <strong dir="ltr" className="text-[#242424] dark:text-white">
                              {item.fromAddress}
                            </strong>
                          </span>
                          <span className="text-[#8a8886]">·</span>
                          <span className="font-mono text-[#616161] dark:text-[#adadad]">
                            {t.quarantineTargetMailboxLabel}:{' '}
                            <strong dir="ltr" className="text-[#242424] dark:text-white">
                              {item.mailboxAddress}
                            </strong>
                          </span>
                        </div>

                        {/* Security Assessment Badges */}
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span
                            dir="ltr"
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase ${
                              item.dmarcResult === 'pass'
                                ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                                : 'bg-rose-100 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
                            }`}
                          >
                            DMARC: {item.dmarcResult || 'none'}
                          </span>
                          <span
                            dir="ltr"
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase ${
                              item.spfResult === 'pass'
                                ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                                : 'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            SPF: {item.spfResult || 'none'}
                          </span>
                          <span
                            dir="ltr"
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase ${
                              item.dkimResult === 'pass'
                                ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                                : 'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            DKIM: {item.dkimResult || 'none'}
                          </span>
                          <span dir="auto" className="text-[11px] text-[#616161] dark:text-[#adadad] italic ms-1">
                            {item.diagnosticText}
                          </span>
                        </div>

                        <p
                          dir="auto"
                          className="text-xs text-[#424242] dark:text-[#d6d6d6] bg-[#fafafa] dark:bg-[#141414] p-2 rounded border border-[#ededed] dark:border-[#292929] line-clamp-2"
                        >
                          {item.snippet}
                        </p>

                        {/* Action Bar */}
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setDrawerRenderMode('PLAIN');
                              setInspectedQuarantineId(item.id);
                            }}
                            className="px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#292929] text-[#242424] dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                            <span>{t.quarantinePreviewBtn}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReleaseQuarantine(item.id)}
                            className="px-3 py-1 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Inbox className="w-3.5 h-3.5" />
                            <span>{t.quarantineReleaseBtn}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectQuarantine(item.id)}
                            className="px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[#c50f1f] dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.quarantineRejectBtn}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Slide-over Quarantine Message Preview & SMTP Transcript Drawer */}
          {inspectedQuarantine && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t.quarantineDrawerTitle}
              className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
              onClick={() => setInspectedQuarantineId(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-2xl h-full bg-white dark:bg-[#1b1b1b] border-s border-[#e0e0e0] dark:border-[#2e2e2e] shadow-2xl flex flex-col overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] flex items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c50f1f] dark:text-rose-400">
                      {t.quarantineDrawerTitle}
                    </p>
                    <h4 dir="auto" className="text-sm font-semibold text-[#242424] dark:text-white truncate">
                      {inspectedQuarantine.subject || t.quarantineNoSubject}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedQuarantineId(null)}
                    aria-label={t.quarantineDrawerClose}
                    className="p-1.5 rounded-md text-[#616161] dark:text-[#adadad] hover:bg-[#ededed] dark:hover:bg-[#292929] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5 text-xs">
                  {/* Auth & Transport Metadata */}
                  <div className="p-3.5 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] flex flex-col gap-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#616161] dark:text-[#adadad]">
                      {t.quarantineDrawerAuthHeading}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <span className="text-[#616161] dark:text-[#adadad]">{t.quarantineFromLabel}: </span>
                        <span dir="ltr" className="font-mono font-semibold text-[#242424] dark:text-white">
                          {inspectedQuarantine.fromName} &lt;{inspectedQuarantine.fromAddress}&gt;
                        </span>
                      </div>
                      <div>
                        <span className="text-[#616161] dark:text-[#adadad]">{t.quarantineDrawerRecipientsLabel}: </span>
                        <span dir="ltr" className="font-mono text-[#242424] dark:text-white">
                          {(inspectedQuarantine.to?.map((r) => r.address).join(', ')) || inspectedQuarantine.mailboxAddress}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#616161] dark:text-[#adadad]">{t.quarantineDrawerClientIpLabel}: </span>
                        <span dir="ltr" className="font-mono text-[#242424] dark:text-white">
                          {inspectedQuarantine.clientIp}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#616161] dark:text-[#adadad]">{t.quarantineDrawerTlsLabel}: </span>
                        <span dir="ltr" className="font-mono text-[#242424] dark:text-white">
                          {inspectedQuarantine.tlsVersion}
                        </span>
                      </div>
                      {inspectedQuarantine.heloHost && (
                        <div>
                          <span className="text-[#616161] dark:text-[#adadad]">{t.quarantineDrawerHeloLabel}: </span>
                          <span dir="ltr" className="font-mono text-[#242424] dark:text-white">
                            {inspectedQuarantine.heloHost}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-[#616161] dark:text-[#adadad]">{t.quarantineDrawerSpamLabel}: </span>
                        <span dir="ltr" className="font-mono font-semibold text-[#c50f1f] dark:text-rose-400">
                          {(inspectedQuarantine.spamScore ?? 0).toFixed(1)}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span dir="ltr" className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase ${inspectedQuarantine.dmarcResult === 'pass' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'}`}>
                        DMARC: {inspectedQuarantine.dmarcResult}
                      </span>
                      <span dir="ltr" className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase ${inspectedQuarantine.spfResult === 'pass' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'}`}>
                        SPF: {inspectedQuarantine.spfResult}
                      </span>
                      <span dir="ltr" className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase ${inspectedQuarantine.dkimResult === 'pass' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'}`}>
                        DKIM: {inspectedQuarantine.dkimResult}
                      </span>
                    </div>
                    <p dir="auto" className="text-[11px] text-[#616161] dark:text-[#adadad] border-t border-[#ededed] dark:border-[#292929] pt-2">
                      <strong>{t.quarantineDrawerDiagnosticLabel}:</strong> {inspectedQuarantine.diagnosticText}
                    </p>
                  </div>

                  {/* Attachments List */}
                  {inspectedQuarantine.attachments && inspectedQuarantine.attachments.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      {inspectedQuarantine.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414]"
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Paperclip className="w-3.5 h-3.5 text-[#c50f1f] shrink-0" />
                            <span dir="ltr" className="font-mono truncate">{att.filename}</span>
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${att.scanStatus === 'CLEAN' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                            {att.scanStatus === 'CLEAN' ? t.cleanScanStatus : t.quarantinedScanStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Message Content Preview */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#616161] dark:text-[#adadad]">
                        {t.quarantineDrawerBodyHeading}
                      </p>
                      <div className="flex items-center gap-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] p-0.5 bg-[#fafafa] dark:bg-[#141414]">
                        <button
                          type="button"
                          onClick={() => setDrawerRenderMode('PLAIN')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${drawerRenderMode === 'PLAIN' ? 'bg-[#0f6cbd] text-white' : 'text-[#616161] dark:text-[#adadad]'}`}
                        >
                          {t.quarantineDrawerPlainBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrawerRenderMode('HTML')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${drawerRenderMode === 'HTML' ? 'bg-[#0f6cbd] text-white' : 'text-[#616161] dark:text-[#adadad]'}`}
                        >
                          {t.quarantineDrawerHtmlBtn}
                        </button>
                      </div>
                    </div>

                    {drawerRenderMode === 'HTML' && inspectedQuarantine.bodyHtml ? (
                      <iframe
                        title={`Quarantine preview ${inspectedQuarantine.id}`}
                        sandbox=""
                        srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:12px;font-family:system-ui,sans-serif;font-size:13px;line-height:1.5;color:#242424;word-break:break-word;}</style></head><body>${inspectedQuarantine.bodyHtml}</body></html>`}
                        className="w-full min-h-[180px] rounded-md border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white"
                      />
                    ) : (
                      <pre
                        dir="auto"
                        className="p-3.5 rounded-md border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] whitespace-pre-wrap text-xs text-[#242424] dark:text-[#e0e0e0] leading-relaxed font-sans max-h-60 overflow-y-auto"
                      >
                        {inspectedQuarantine.bodyText || inspectedQuarantine.snippet}
                      </pre>
                    )}
                  </div>

                  {/* SMTP Session Transcript */}
                  <div className="flex flex-col gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#616161] dark:text-[#adadad] flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                      <span>{t.quarantineDrawerTranscriptHeading}</span>
                    </p>
                    {inspectedQuarantine.smtpTranscript && inspectedQuarantine.smtpTranscript.length > 0 ? (
                      <pre
                        dir="ltr"
                        className="p-3.5 rounded-md bg-[#1a1a1a] text-[#e5e5e5] font-mono text-[11px] leading-relaxed overflow-x-auto max-h-60"
                      >
                        {inspectedQuarantine.smtpTranscript.join('\n')}
                      </pre>
                    ) : (
                      <p className="text-xs italic text-[#616161] dark:text-[#adadad] bg-[#fafafa] dark:bg-[#141414] p-3 rounded-md border border-[#ededed] dark:border-[#292929]">
                        {t.quarantineDrawerNoTranscript}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReleaseQuarantine(inspectedQuarantine.id)}
                    className="px-3.5 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Inbox className="w-3.5 h-3.5" />
                    <span>{t.quarantineReleaseBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRejectQuarantine(inspectedQuarantine.id)}
                    className="px-3.5 py-1.5 rounded-md bg-[#c50f1f] hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.quarantineRejectBtn}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'OVERVIEW' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
            <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 shadow-2xs">
              <p className="text-xs text-[#616161] dark:text-[#adadad]">{t.kpiActiveMailboxes}</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#242424] dark:text-white mt-1">
                {organization.mailboxCount}
              </p>
              <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
                {organization.userCount} {t.kpiLicensedUsers}
              </p>
            </div>
            <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 shadow-2xs">
              <p className="text-xs text-[#616161] dark:text-[#adadad]">{t.kpiStorageUtilization}</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#242424] dark:text-white mt-1">
                {storagePercent}%
              </p>
              <p className="text-xs tabular-nums text-[#616161] dark:text-[#adadad] mt-1">
                {(organization.storageUsedMb / 1024).toFixed(1)} {t.unitGb} /{' '}
                {(organization.storageQuotaMb / 1024).toFixed(0)} {t.unitGb}
              </p>
            </div>
            <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 shadow-2xs">
              <p className="text-xs text-[#616161] dark:text-[#adadad]">{t.kpiVerifiedDomains}</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#242424] dark:text-white mt-1">
                {domains.filter((d) => d.status === 'VERIFIED').length}
              </p>
              <p className="text-xs font-medium text-[#107c10] dark:text-emerald-400 mt-1">
                {t.kpiAuthRecordsActive}
              </p>
            </div>
            <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 shadow-2xs">
              <p className="text-xs text-[#616161] dark:text-[#adadad]">{t.kpiComplianceRetention}</p>
              <p className="text-2xl font-semibold text-[#242424] dark:text-white mt-1 flex items-baseline gap-1.5">
                <span className="font-mono tabular-nums">{organization.retentionDays}</span>
                <span className="text-sm font-medium text-[#616161] dark:text-[#adadad]">
                  {t.daysSuffix}
                </span>
              </p>
              <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
                {t.mfaEnforcedLabel}: {organization.enforceMfa ? t.mfaYes : t.mfaOptional}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Tenant Security & Retention Policy */}
            <div className="lg:col-span-5 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs h-fit">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3 flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.tenantPolicyTitle}</span>
              </h3>

              <form onSubmit={handleSaveOrgPolicy} className="flex flex-col gap-3">
                <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] cursor-pointer">
                  <span className="text-xs font-medium text-[#242424] dark:text-[#e0e0e0]">
                    {t.mfaEnforcedLabel}
                  </span>
                  <input
                    type="checkbox"
                    checked={effectiveEnforceMfa}
                    onChange={(e) => {
                      setPolicySavedNotice(false);
                      setPolicyDraft((prev) => ({ ...prev, enforceMfa: e.target.checked }));
                    }}
                    className="w-4 h-4 accent-[#0f6cbd]"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.retentionDaysLabel}</span>
                    <input
                      type="number"
                      min={30}
                      max={36500}
                      dir="ltr"
                      value={effectiveRetentionDays}
                      onChange={(e) => {
                        setPolicySavedNotice(false);
                        setPolicyDraft((prev) => ({ ...prev, retentionDays: e.target.value }));
                      }}
                      className="min-h-[44px] lg:min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.planLabel}</span>
                    <select
                      value={effectivePlan}
                      onChange={(e) => {
                        setPolicySavedNotice(false);
                        setPolicyDraft((prev) => ({ ...prev, plan: e.target.value as TenantPlan }));
                      }}
                      className="min-h-[44px] lg:min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                    >
                      <option value="STANDARD">{t.planStandard}</option>
                      <option value="ENTERPRISE">{t.planEnterprise}</option>
                      <option value="SOVEREIGN">{t.planSovereign}</option>
                    </select>
                  </label>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="submit"
                    className="min-h-[40px] lg:min-h-[34px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t.savePolicyBtn}</span>
                  </button>
                  {policySavedNotice && (
                    <span className="text-xs font-medium text-[#107c10] dark:text-emerald-400">
                      {t.policyUpdatedNotice}
                    </span>
                  )}
                </div>
              </form>
            </div>

            {/* RBAC Role Assignments */}
            <div className="lg:col-span-7 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3 flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.rbacTitle}</span>
              </h3>

              <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
                {rbacAssignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#242424] dark:text-white truncate">
                        {assignment.displayName}
                      </p>
                      <p
                        dir="ltr"
                        className="text-xs font-mono text-[#616161] dark:text-[#adadad] truncate text-start"
                      >
                        {assignment.userEmail}
                      </p>
                    </div>
                    <select
                      aria-label={`${t.rbacRoleHeader} — ${assignment.displayName}`}
                      value={assignment.role}
                      onChange={(e) =>
                        handleUpdateRbacRole(assignment.id, e.target.value as RbacRole)
                      }
                      className="min-h-[40px] lg:min-h-[34px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-medium shrink-0"
                    >
                      <option value="ORG_ADMIN">{t.roleAdmin}</option>
                      <option value="SECURITY_AUDITOR">{t.roleAuditor}</option>
                      <option value="HELPDESK">{t.roleHelpdesk}</option>
                      <option value="USER">{t.roleUser}</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.deploymentReadinessTitle}</span>
              </h3>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#107c10] dark:text-emerald-400">
                  <Activity className="w-3.5 h-3.5" />
                  <span>{webHealthOk === false ? 'Degraded' : t.liveHealthStatusLabel}</span>
                </span>
                {onOpenTransport && (
                  <button
                    type="button"
                    onClick={onOpenTransport}
                    className="px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-xs font-semibold text-[#0f6cbd] dark:text-[#62abf5]"
                  >
                    {t.adminTransport}
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[#616161] dark:text-[#adadad]">{t.smtpInboundEndpointLabel}</p>
                <p dir="ltr" className="font-mono font-semibold text-[#242424] dark:text-white mt-0.5">
                  smtp://{organization.primaryDomain}:2525
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[#616161] dark:text-[#adadad]">{t.smtpSubmissionEndpointLabel}</p>
                <p dir="ltr" className="font-mono font-semibold text-[#242424] dark:text-white mt-0.5">
                  submission://{organization.primaryDomain}:2587
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[#616161] dark:text-[#adadad]">{t.healthEndpointLabel}</p>
                <p dir="ltr" className="font-mono font-semibold text-[#242424] dark:text-white mt-0.5">
                  GET /api/health · :8085/health
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'MAILBOXES' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 flex flex-col gap-5">
              <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                    <Mail className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                    <span>{t.orgMailboxesTitle}</span>
                  </h3>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-2.5 pointer-events-none" />
                    <input
                      type="search"
                      value={mailboxQuery}
                      onChange={(e) => setMailboxQuery(e.target.value)}
                      placeholder={t.searchMailboxesPlaceholder}
                      aria-label={t.searchMailboxesPlaceholder}
                      className="w-full sm:w-56 min-h-[34px] ps-8 pe-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                    />
                  </div>
                </div>

                {/* Mobile Card List */}
                <div className="md:hidden divide-y divide-[#ededed] dark:divide-[#292929]">
                  {filteredMailboxes.map((m) => {
                    const pct = Math.min(100, Math.round((m.usedMb / Math.max(1, m.quotaMb)) * 100));
                    return (
                    <div key={m.id} className="py-3 flex flex-col gap-2.5">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#242424] dark:text-white truncate">
                          {m.displayName}
                        </p>
                        <p
                          dir="ltr"
                          className="text-xs font-mono text-[#616161] dark:text-[#adadad] truncate text-start"
                        >
                          {m.primaryAddress}
                        </p>
                        <p className="text-xs tabular-nums text-[#616161] dark:text-[#adadad] mt-0.5">
                          {translateMailboxType(m.type)} · {(m.usedMb / 1024).toFixed(1)} {t.unitGb}{' '}
                          / {(m.quotaMb / 1024).toFixed(0)} {t.unitGb} ({pct}%)
                        </p>
                        <div className="mt-1 h-1.5 w-full rounded-full bg-[#e6e6e6] dark:bg-[#2e2e2e] overflow-hidden">
                          <div
                            className="h-full bg-[#0f6cbd] dark:bg-[#479ef5]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleHold(m.id)}
                          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border flex-1 ${
                            m.litigationHold
                              ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                              : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6]'
                          }`}
                        >
                          {m.litigationHold ? t.holdActive : t.enableHold}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setManagedMailboxId((prev) => (prev === m.id ? null : m.id))
                          }
                          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                            managedMailboxId === m.id
                              ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                              : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6]'
                          }`}
                        >
                          {t.manageMailboxBtn}
                        </button>
                      </div>
                    </div>
                  );})}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-start border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#e0e0e0] dark:border-[#2e2e2e] text-xs text-[#616161] dark:text-[#adadad]">
                        <th className="py-2 pe-3 text-start">{t.thMailbox}</th>
                        <th className="py-2 pe-3 text-start">{t.thType}</th>
                        <th className="py-2 pe-3 text-start">{t.thUsedQuota}</th>
                        <th className="py-2 text-end">{t.thActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                      {filteredMailboxes.map((m) => {
                        const pct = Math.min(100, Math.round((m.usedMb / Math.max(1, m.quotaMb)) * 100));
                        return (
                        <tr key={m.id} className="hover:bg-[#f5f5f5] dark:hover:bg-[#262626]">
                          <td className="py-2.5 pe-3">
                            <p className="font-medium text-[#242424] dark:text-white">
                              {m.displayName}
                            </p>
                            <p
                              dir="ltr"
                              className="text-xs font-mono text-[#616161] dark:text-[#adadad] text-start"
                            >
                              {m.primaryAddress}
                            </p>
                          </td>
                          <td className="py-2.5 pe-3 text-xs">{translateMailboxType(m.type)}</td>
                          <td className="py-2.5 pe-3 text-xs tabular-nums min-w-[150px]">
                            <div>
                              {(m.usedMb / 1024).toFixed(1)} {t.unitGb} /{' '}
                              {(m.quotaMb / 1024).toFixed(0)} {t.unitGb} ({pct}%)
                            </div>
                            <div className="mt-1 h-1.5 w-28 rounded-full bg-[#e6e6e6] dark:bg-[#2e2e2e] overflow-hidden">
                              <div
                                className="h-full bg-[#0f6cbd] dark:bg-[#479ef5]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-2.5 text-end">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleHold(m.id)}
                                className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                                  m.litigationHold
                                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                                    : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6]'
                                }`}
                              >
                                {m.litigationHold ? t.holdActive : t.enableHold}
                              </button>
                              <button
                                type="button"
                                aria-label={`${t.manageMailboxBtn} ${m.displayName}`}
                                onClick={() =>
                                  setManagedMailboxId((prev) => (prev === m.id ? null : m.id))
                                }
                                className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                                  managedMailboxId === m.id
                                    ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                                    : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#424242] dark:text-[#d6d6d6]'
                                }`}
                              >
                                {t.manageMailboxBtn}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );})}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Selected Mailbox Delegation & SMTP Aliases Drawer */}
              {managedMailbox && (
                <div className="border border-[#0f6cbd]/40 dark:border-[#479ef5]/40 rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-[#242424] dark:text-white">
                        {t.delegatesAndAliasesTitle} · {managedMailbox.displayName}
                      </h4>
                      <p dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] text-start">
                        {managedMailbox.primaryAddress}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setManagedMailboxId(null)}
                      className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#424242] dark:text-[#d6d6d6] inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{t.closePanelBtn}</span>
                    </button>
                  </div>

                  {mailboxActionError && (
                    <p className="text-xs text-[#c50f1f] dark:text-rose-300">
                      {mailboxActionError}
                    </p>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Delegates */}
                    <div className="flex flex-col gap-2 p-3 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                      <p className="text-xs font-semibold text-[#242424] dark:text-white">
                        {t.delegatesLabel}
                      </p>
                      <div className="flex flex-wrap gap-1.5 min-h-[24px]">
                        {managedMailbox.delegates.map((del) => (
                          <span
                            key={del}
                            dir="ltr"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#242424] border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-mono"
                          >
                            <span>{del}</span>
                            <button
                              type="button"
                              aria-label={`${t.deleteAction} ${del}`}
                              onClick={() =>
                                handleMailboxDelegateOrAlias(
                                  'MAILBOX_REMOVE_DELEGATE',
                                  managedMailbox.id,
                                  del
                                )
                              }
                              className="text-[#616161] hover:text-[#c50f1f] dark:hover:text-rose-400"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleMailboxDelegateOrAlias(
                            'MAILBOX_ADD_DELEGATE',
                            managedMailbox.id,
                            delegateInput
                          );
                        }}
                        className="flex items-center gap-2 pt-1"
                      >
                        <input
                          type="email"
                          dir="ltr"
                          value={delegateInput}
                          onChange={(e) => setDelegateInput(e.target.value)}
                          placeholder={t.addDelegatePlaceholder}
                          className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-mono"
                        />
                        <button
                          type="submit"
                          className="min-h-[36px] px-3 py-1 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold shrink-0"
                        >
                          {t.addBtn}
                        </button>
                      </form>
                    </div>

                    {/* SMTP Proxy Aliases */}
                    <div className="flex flex-col gap-2 p-3 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                      <p className="text-xs font-semibold text-[#242424] dark:text-white">
                        {t.aliasesLabel}
                      </p>
                      <div className="flex flex-wrap gap-1.5 min-h-[24px]">
                        {managedMailbox.aliases.map((alias) => (
                          <span
                            key={alias}
                            dir="ltr"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#242424] border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-mono"
                          >
                            <span>{alias}</span>
                            <button
                              type="button"
                              aria-label={`${t.deleteAction} ${alias}`}
                              onClick={() =>
                                handleMailboxDelegateOrAlias(
                                  'MAILBOX_REMOVE_ALIAS',
                                  managedMailbox.id,
                                  alias
                                )
                              }
                              className="text-[#616161] hover:text-[#c50f1f] dark:hover:text-rose-400"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleMailboxDelegateOrAlias(
                            'MAILBOX_ADD_ALIAS',
                            managedMailbox.id,
                            aliasInput
                          );
                        }}
                        className="flex items-center gap-2 pt-1"
                      >
                        <input
                          type="email"
                          dir="ltr"
                          value={aliasInput}
                          onChange={(e) => setAliasInput(e.target.value)}
                          placeholder={t.addAliasPlaceholder}
                          className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-mono"
                        />
                        <button
                          type="submit"
                          className="min-h-[36px] px-3 py-1 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold shrink-0"
                        >
                          {t.addBtn}
                        </button>
                      </form>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-4 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 h-fit shadow-2xs">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3">
                {t.provisionMailboxTitle}
              </h3>
              {adminError && (
                <p className="mb-3 text-xs text-[#c50f1f] dark:text-rose-300">{adminError}</p>
              )}
              <form onSubmit={handleProvisionMailbox} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>{t.displayNameLabel}</span>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t.displayNamePlaceholder}
                    className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.localPartLabel}</span>
                    <input
                      type="text"
                      dir="ltr"
                      required
                      value={localPart}
                      onChange={(e) => setLocalPart(e.target.value)}
                      placeholder="readiness"
                      className="min-h-[44px] lg:min-h-[36px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.domainLabel}</span>
                    <select
                      dir="ltr"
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
                  <span>{t.mailboxTypeLabel}</span>
                  <select
                    value={mailboxType}
                    onChange={(e) =>
                      setMailboxType(e.target.value as 'USER' | 'SHARED' | 'ROOM' | 'EQUIPMENT')
                    }
                    className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
                  >
                    <option value="USER">{t.mailboxTypeUser}</option>
                    <option value="SHARED">{t.mailboxTypeShared}</option>
                    <option value="ROOM">{t.mailboxTypeRoom}</option>
                    <option value="EQUIPMENT">{t.mailboxTypeEquipment}</option>
                  </select>
                </label>
                <button
                  type="submit"
                  className="min-h-[44px] lg:min-h-[36px] py-2 px-4 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.createMailboxButton}</span>
                </button>
              </form>
            </div>
          </div>

          {/* Distribution Lists & Group Mailboxes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.distributionGroupsTitle}</span>
              </h3>

              <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
                {distributionGroups.map((grp) => (
                  <div key={grp.id} className="py-3.5 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#242424] dark:text-white">
                          {grp.displayName}
                        </p>
                        <p dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] text-start">
                          {grp.emailAddress}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded bg-[#f5f5f5] dark:bg-[#2a2a2a] text-[#424242] dark:text-[#d6d6d6] font-medium">
                          {grp.allowExternalSenders ? t.externalAllowedBadge : t.internalOnlyBadge}
                        </span>
                        <span className="tabular-nums text-[#616161] dark:text-[#adadad]">
                          {grp.members.length} {t.groupMembersCountSuffix}
                        </span>
                      </div>
                    </div>

                    {grp.description && (
                      <p dir="auto" className="text-xs text-[#616161] dark:text-[#adadad]">
                        {grp.description}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {grp.members.map((member) => (
                        <span
                          key={member}
                          dir="ltr"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e] text-xs font-mono"
                        >
                          <span>{member}</span>
                          <button
                            type="button"
                            aria-label={`${t.deleteAction} ${member} ${grp.displayName}`}
                            onClick={() =>
                              handleGroupMemberChange('GROUP_REMOVE_MEMBER', grp.id, member)
                            }
                            className="text-[#616161] hover:text-[#c50f1f] dark:hover:text-rose-400"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleGroupMemberChange(
                          'GROUP_ADD_MEMBER',
                          grp.id,
                          newMemberByGroup[grp.id] ?? ''
                        );
                      }}
                      className="flex items-center gap-2 pt-1 max-w-md"
                    >
                      <input
                        type="email"
                        dir="ltr"
                        aria-label={`${t.addMemberPlaceholder} — ${grp.displayName}`}
                        value={newMemberByGroup[grp.id] ?? ''}
                        onChange={(e) =>
                          setNewMemberByGroup((prev) => ({ ...prev, [grp.id]: e.target.value }))
                        }
                        placeholder={t.addMemberPlaceholder}
                        className="flex-1 min-w-0 min-h-[34px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                      />
                      <button
                        type="submit"
                        className="min-h-[34px] px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-semibold shrink-0"
                      >
                        {t.addBtn}
                      </button>
                    </form>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 h-fit shadow-2xs">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3">
                {t.createGroupTitle}
              </h3>
              {groupError && (
                <p className="mb-3 text-xs text-[#c50f1f] dark:text-rose-300">{groupError}</p>
              )}
              <form onSubmit={handleCreateDistributionGroup} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>{t.groupNameLabel}</span>
                  <input
                    type="text"
                    required
                    value={groupDisplayName}
                    onChange={(e) => setGroupDisplayName(e.target.value)}
                    placeholder="Flight Operations Advisory"
                    className="min-h-[40px] lg:min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.localPartLabel}</span>
                    <input
                      type="text"
                      dir="ltr"
                      required
                      value={groupLocalPart}
                      onChange={(e) => setGroupLocalPart(e.target.value)}
                      placeholder="flight-ops"
                      className="min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.domainLabel}</span>
                    <select
                      dir="ltr"
                      value={groupDomainName}
                      onChange={(e) => setGroupDomainName(e.target.value)}
                      className="min-h-[40px] lg:min-h-[36px] px-2 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                    >
                      {domains.map((d) => (
                        <option key={d.id} value={d.domainName}>
                          @{d.domainName}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <input
                  type="text"
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  placeholder={t.groupDescriptionPlaceholder}
                  className="min-h-[38px] lg:min-h-[34px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                />

                <input
                  type="text"
                  dir="ltr"
                  required
                  value={groupMembersInput}
                  onChange={(e) => setGroupMembersInput(e.target.value)}
                  placeholder={t.groupMembersPlaceholder}
                  className="min-h-[38px] lg:min-h-[34px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                />

                <label className="inline-flex items-center gap-2 text-xs text-[#424242] dark:text-[#d6d6d6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={groupAllowExternal}
                    onChange={(e) => setGroupAllowExternal(e.target.checked)}
                    className="w-4 h-4 accent-[#0f6cbd]"
                  />
                  <span>{t.allowExternalGroupLabel}</span>
                </label>

                <button
                  type="submit"
                  className="min-h-[40px] lg:min-h-[36px] py-2 px-4 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.createGroupBtn}</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {tab === 'DOMAINS' && (
        <div className="flex flex-col gap-5">
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.addDomainTitle}</span>
            </h3>
            {domainError && (
              <p className="text-xs text-[#c50f1f] dark:text-rose-300">{domainError}</p>
            )}
            <form onSubmit={handleAddDomain} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                dir="ltr"
                required
                value={newDomainInput}
                onChange={(e) => setNewDomainInput(e.target.value)}
                placeholder={t.domainInputPlaceholder}
                className="flex-1 min-h-[44px] lg:min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
              />
              <button
                type="submit"
                className="min-h-[44px] lg:min-h-[36px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold shrink-0"
              >
                {t.addDomainBtn}
              </button>
            </form>
          </div>

          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.acceptedDomainsTitle}</span>
            </h3>
            <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
              {domains.map((dom) => (
                <div key={dom.id} className="py-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#242424] dark:text-white inline-flex items-center gap-1.5">
                      <span dir="ltr" className="font-mono">
                        {dom.domainName}
                      </span>
                      {dom.isDefault && (
                        <span className="text-xs font-medium text-[#0f6cbd] dark:text-[#62abf5]">
                          · {t.primaryBadge}
                        </span>
                      )}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        dom.status === 'VERIFIED'
                          ? 'text-[#107c10] dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {dom.status === 'VERIFIED' ? t.domainVerified : t.domainPending}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-[#424242] dark:text-[#d6d6d6] bg-[#fafafa] dark:bg-[#141414] p-3 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] text-start">
                    <div className="flex flex-wrap items-baseline gap-1.5">
                      <span className="font-medium text-[#616161] dark:text-[#adadad]">
                        MX ({t.mxPriorityLabel}):
                      </span>
                      <span dir="ltr" className="font-mono break-words">
                        {dom.mxTarget}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-1.5">
                      <span className="font-medium text-[#616161] dark:text-[#adadad]">
                        {t.dkimSelectorLabel}:
                      </span>
                      <span dir="ltr" className="font-mono break-words">
                        {dom.dkimSelector}._domainkey
                      </span>
                    </div>
                    <div dir="ltr" className="md:col-span-2 font-mono break-words text-start">
                      SPF TXT: {dom.spfRecord}
                    </div>
                    <div dir="ltr" className="md:col-span-2 font-mono break-words text-start">
                      DMARC TXT: {dom.dmarcPolicy}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {dom.status !== 'VERIFIED' && (
                      <button
                        type="button"
                        onClick={() => handleDomainAction('DOMAIN_VERIFY', dom.id)}
                        className="min-h-[36px] px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{t.verifyDnsBtn}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDomainAction('DOMAIN_ROTATE_DKIM', dom.id)}
                      className="min-h-[36px] px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                      <span>{t.rotateDkimBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyDnsBundle(dom)}
                      className="min-h-[36px] px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      {copiedDomainId === dom.id ? (
                        <Check className="w-3.5 h-3.5 text-[#107c10]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                      )}
                      <span>{copiedDomainId === dom.id ? t.copiedLabel : t.copyDnsBtn}</span>
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-xs text-[#424242] dark:text-[#d6d6d6]">
                      <span>{t.dmarcPolicyLabel}:</span>
                      <select
                        aria-label={`${t.dmarcPolicyLabel} — ${dom.domainName}`}
                        value={extractDmarcMode(dom.dmarcPolicy)}
                        onChange={(e) =>
                          handleDomainAction('DOMAIN_SET_DMARC', dom.id, e.target.value)
                        }
                        className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                      >
                        <option value="none">{t.dmarcNone}</option>
                        <option value="quarantine">{t.dmarcQuarantine}</option>
                        <option value="reject">{t.dmarcReject}</option>
                      </select>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'RULES_AUDIT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.transportRulesTitle}</span>
            </h3>
            <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
              {transportRules.map((rule) => (
                <div key={rule.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#242424] dark:text-white">
                      {rule.priority}. {rule.name}
                    </p>
                    <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5">
                      {translateDirection(rule.direction)} · {t.ruleConditionPrefix}{' '}
                      {rule.conditionSummary} → {rule.actionSummary}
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
                    {rule.isEnabled ? t.ruleEnabled : t.ruleDisabled}
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleCreateRule}
              className="pt-3 border-t border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-col gap-2.5"
            >
              <p className="text-xs font-semibold text-[#424242] dark:text-[#d6d6d6]">
                {t.addTransportRule}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder={t.ruleNamePlaceholder}
                  className="min-h-[44px] md:min-h-[34px] px-3 py-2 md:py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                />
                <select
                  value={ruleDirection}
                  onChange={(e) => setRuleDirection(e.target.value as 'INBOUND' | 'OUTBOUND' | 'ALL')}
                  className="min-h-[44px] md:min-h-[34px] px-3 py-2 md:py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                >
                  <option value="INBOUND">{t.ruleDirectionInbound}</option>
                  <option value="OUTBOUND">{t.ruleDirectionOutbound}</option>
                  <option value="ALL">{t.ruleDirectionAll}</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={ruleCondition}
                onChange={(e) => setRuleCondition(e.target.value)}
                placeholder={t.ruleConditionPlaceholder}
                className="min-h-[44px] md:min-h-[34px] px-3 py-2 md:py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              />
              <input
                type="text"
                required
                value={ruleAction}
                onChange={(e) => setRuleAction(e.target.value)}
                placeholder={t.ruleActionPlaceholder}
                className="min-h-[44px] md:min-h-[34px] px-3 py-2 md:py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              />
              <button
                type="submit"
                className="min-h-[44px] md:min-h-[34px] py-2 md:py-1.5 px-4 md:px-3 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold self-start"
              >
                {t.createTransportRule}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.tenantAuditLogTitle}</span>
              </h3>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-2.5 pointer-events-none" />
                  <input
                    type="search"
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder={t.searchAuditPlaceholder}
                    aria-label={t.searchAuditPlaceholder}
                    className="w-40 sm:w-44 min-h-[34px] ps-8 pe-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleExportAuditCsv}
                  className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <span>{t.exportCsvBtn}</span>
                </button>
              </div>
            </div>
            <div className="divide-y divide-[#ededed] dark:divide-[#292929] max-h-[420px] overflow-y-auto">
              {filteredAuditLogs.map((log) => (
                <div key={log.id} className="py-2.5 text-xs flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span dir="ltr" className="font-mono font-semibold text-[#242424] dark:text-white">
                      {log.action}
                    </span>
                    <span className="tabular-nums text-[#616161] dark:text-[#adadad]">
                      {formatUtcFullDateTime(log.createdAt, locale)}
                    </span>
                  </div>
                  <p dir="auto" className="text-[#424242] dark:text-[#d6d6d6] text-start">
                    {log.details}
                  </p>
                  <p className="text-[11px] text-[#616161] dark:text-[#adadad]">
                    {t.auditActorLabel}:{' '}
                    <span dir="ltr" className="font-mono">
                      {log.actorEmail}
                    </span>{' '}
                    · {t.auditIpLabel}:{' '}
                    <span dir="ltr" className="font-mono">
                      {log.ipAddress}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'ARCHITECTURE' && (
        <div className="flex flex-col gap-4 text-start">
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2 mb-2">
              <Database className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
              <span>{t.prismaIsolationTitle}</span>
            </h3>
            <p className="text-xs text-[#424242] dark:text-[#d6d6d6] leading-relaxed">
              {t.prismaIsolationBodyPrefix} (
              <span dir="ltr" className="font-mono">
                Organization, Domain, User, Mailbox, Folder, EmailMessage, Calendar, Contact, Task, AuditLog
              </span>
              ) {t.prismaIsolationBodyMiddle}{' '}
              <span dir="ltr" className="font-mono">
                organizationId
              </span>{' '}
              {t.prismaIsolationBodySuffix} (
              <span dir="ltr" className="font-mono">
                @@unique([organizationId, primaryAddress])
              </span>
              ,{' '}
              <span dir="ltr" className="font-mono">
                TenantIsolationGuard
              </span>
              ).
            </p>
          </div>

          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2 mb-3">
              <Layers className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
              <span>{t.nestBoundariesTitle}</span>
            </h3>

            {/* Mobile Card Stack */}
            <div className="md:hidden divide-y divide-[#ededed] dark:divide-[#292929]">
              {domainBoundaries.map((mod) => (
                <div key={mod.moduleName} className="py-3 flex flex-col gap-1">
                  <p
                    dir="ltr"
                    className="text-xs font-mono font-semibold text-[#0f6cbd] dark:text-[#62abf5] text-start"
                  >
                    {mod.moduleName}
                  </p>
                  <p dir="ltr" className="text-xs text-[#242424] dark:text-[#e0e0e0] text-start">
                    {mod.domainBoundary}
                  </p>
                  <p className="text-[11px] text-[#616161] dark:text-[#adadad]">
                    {t.modelsPrefix}:{' '}
                    {mod.ownsModels.length > 0 ? (
                      <span dir="ltr" className="font-mono">
                        {mod.ownsModels.join(', ')}
                      </span>
                    ) : (
                      <span>{t.statelessAdapter}</span>
                    )}
                  </p>
                  <p className="text-[11px] text-[#616161] dark:text-[#adadad]">
                    {t.isolationPrefix}: <span dir="ltr">{mod.tenantIsolationRule}</span>
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop Data Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e0e0e0] dark:border-[#2e2e2e] text-[#616161] dark:text-[#adadad]">
                    <th className="py-2 pe-4 text-start">{t.thModule}</th>
                    <th className="py-2 pe-4 text-start">{t.thBoundedContext}</th>
                    <th className="py-2 pe-4 text-start">{t.thOwnedModels}</th>
                    <th className="py-2 text-start">{t.thIsolationRule}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                  {domainBoundaries.map((mod) => (
                    <tr key={mod.moduleName} className="hover:bg-[#f5f5f5] dark:hover:bg-[#262626]">
                      <td
                        dir="ltr"
                        className="py-2.5 pe-4 font-mono font-semibold text-[#0f6cbd] dark:text-[#62abf5] whitespace-nowrap text-start"
                      >
                        {mod.moduleName}
                      </td>
                      <td
                        dir="ltr"
                        className="py-2.5 pe-4 text-[#424242] dark:text-[#d6d6d6] text-start"
                      >
                        {mod.domainBoundary}
                      </td>
                      <td className="py-2.5 pe-4 text-[#616161] dark:text-[#adadad] text-start">
                        {mod.ownsModels.length > 0 ? (
                          <span dir="ltr" className="font-mono">
                            {mod.ownsModels.join(', ')}
                          </span>
                        ) : (
                          <span>{t.statelessAdapter}</span>
                        )}
                      </td>
                      <td dir="ltr" className="py-2.5 text-[#616161] dark:text-[#adadad] text-start">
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
