'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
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
  Play,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  AuditLogView,
  AuthSessionSummary,
  DistributionGroupView,
  DmarcRuaReportView,
  DomainRecordSummary,
  MailboxAccessLevel,
  MailboxSummary,
  NestDomainModuleSpec,
  OrganizationSummary,
  RbacAssignmentView,
  RbacRole,
  RetentionAction,
  RetentionPolicyView,
  TenantPlan,
  TransportRuleView,
} from '@/packages/types/src/index';
import {
  escapeCsvCell,
  generateDomainBindZone,
  generateDomainDnsCsv,
  sanitizeEmailHtml,
} from '@/packages/mail-core/src/client';
import { formatUtcFullDateTime } from '@/lib/date-format';
import { UI_COPY, type Locale } from '@/lib/i18n';
import type { TenantAuthUserItem } from './AuthSessionControl';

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
  activeSession?: AuthSessionSummary | null;
  tenantUsers?: TenantAuthUserItem[];
  onAuthUpdated?: (session: AuthSessionSummary, users?: TenantAuthUserItem[]) => void;
  onTabChange?: (tab: AdminTab) => void;
  onOpenTransport?: () => void;
  hideHeader?: boolean;
  onRefreshWorkspace: () => Promise<void>;
}

export type AdminTab =
  | 'OVERVIEW'
  | 'MAILBOXES'
  | 'DOMAINS'
  | 'RULES_AUDIT'
  | 'QUARANTINE'
  | 'COMPLIANCE'
  | 'ARCHITECTURE';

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
  activeSession = null,
  tenantUsers = [],
  onAuthUpdated,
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
  const [delegateAccessLevel, setDelegateAccessLevel] = useState<MailboxAccessLevel>('FULL_ACCESS');
  const [aliasInput, setAliasInput] = useState('');
  const [mailboxActionError, setMailboxActionError] = useState<string | null>(null);
  const [mailboxQuotaInput, setMailboxQuotaInput] = useState<string>('');
  const [mailboxQuotaNotice, setMailboxQuotaNotice] = useState<string | null>(null);
  const [updatingQuota, setUpdatingQuota] = useState(false);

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
  const [checkingDnsDomainId, setCheckingDnsDomainId] = useState<string | null>(null);
  const [rotatingDkimDomainId, setRotatingDkimDomainId] = useState<string | null>(null);
  const [dnsResultsByDomain, setDnsResultsByDomain] = useState<
    Record<
      string,
      {
        overallStatus: 'VERIFIED' | 'PARTIAL' | 'UNVERIFIED';
        checkedAtIso: string;
        checks: Array<{
          recordType: 'MX' | 'SPF' | 'DKIM' | 'DMARC';
          host: string;
          status: 'PASS' | 'WARN' | 'MISSING' | 'ERROR';
          expectedValue: string;
          observedValues: string[];
          detail: string;
        }>;
      }
    >
  >({});
  const [rotatedKeyByDomain, setRotatedKeyByDomain] = useState<
    Record<string, { selector: string; host: string; publicKeyTxtRecord: string; keyProtection: string }>
  >({});
  const [copiedDkimDomainId, setCopiedDkimDomainId] = useState<string | null>(null);
  const [copiedRecordKey, setCopiedRecordKey] = useState<string | null>(null);
  const [checkingAllDns, setCheckingAllDns] = useState(false);
  const [isProbingSmtp, setIsProbingSmtp] = useState(false);
  const [smtpProbeHost, setSmtpProbeHost] = useState('');
  const [smtpProbePort, setSmtpProbePort] = useState('587');
  const [smtpProbeTlsMode, setSmtpProbeTlsMode] = useState<'STARTTLS' | 'IMPLICIT_TLS' | 'PLAIN'>('STARTTLS');
  const [smtpProbeTestRecipient, setSmtpProbeTestRecipient] = useState('');
  const [smtpTestSendNotice, setSmtpTestSendNotice] = useState<string | null>(null);
  const [relayConfigSummary, setRelayConfigSummary] = useState<{
    mode: 'LIVE_SMTP' | 'STREAM_CAPTURE';
    configuredHost: string | null;
    configuredPort: number;
    secure: boolean;
    hasAuth: boolean;
    tlsRejectUnauthorized: boolean;
    dkimConfigured: boolean;
  } | null>(null);
  const [onboardingRecordsByDomain, setOnboardingRecordsByDomain] = useState<
    Record<
      string,
      Array<{
        id: string;
        recordType: 'MX' | 'SPF' | 'DKIM' | 'DMARC';
        host: string;
        fqdn: string;
        ttl: number;
        value: string;
        priority?: number;
        purpose: string;
      }>
    >
  >({});
  const [smtpProbe, setSmtpProbe] = useState<{
    mode: 'LIVE_SMTP' | 'STREAM_CAPTURE';
    host: string;
    port: number;
    secure: boolean;
    connected: boolean;
    tlsEstablished: boolean;
    startTlsAdvertised: boolean;
    startTlsUpgraded?: boolean;
    tlsProtocol?: string;
    tlsCipher?: string;
    tlsAuthorized?: boolean;
    tlsCertificateSubject?: string;
    ehloBanner?: string;
    capabilities?: string[];
    latencyMs: number;
    error?: string;
    checkedAtIso: string;
  } | null>(null);

  // Worker Health & Queue Metrics state
  const [workerHealth, setWorkerHealth] = useState<{
    relayMode: 'LIVE_SMTP' | 'STREAM_CAPTURE';
    worker: {
      ticksCompleted: number;
      pollIntervalMs: number;
      maxRetries: number;
      lastTickAtIso: string | null;
      lastError: string | null;
    };
    queues: {
      outboxScheduled: number;
      queuedDeliveries: number;
      deliveredDeliveries: number;
      rejectedDeliveries: number;
      quarantinedTotal: number;
    };
  } | null>(null);
  const [isLoadingWorkerHealth, setIsLoadingWorkerHealth] = useState(false);
  const [isFlushingQueue, setIsFlushingQueue] = useState(false);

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

  // Transport Rule Dry-Run Simulator state
  const [simDirection, setSimDirection] = useState<'INBOUND' | 'OUTBOUND' | 'ALL'>('INBOUND');
  const [simEnvelopeFrom, setSimEnvelopeFrom] = useState('external@partner.test');
  const [simSubject, setSimSubject] = useState('Urgent wire invoice update');
  const [simAttachmentsCsv, setSimAttachmentsCsv] = useState('');
  const [simSpf, setSimSpf] = useState<'pass' | 'fail' | 'softfail' | 'none'>('pass');
  const [simDkim, setSimDkim] = useState<'pass' | 'fail' | 'none'>('pass');
  const [simDmarc, setSimDmarc] = useState<'pass' | 'fail' | 'none'>('pass');
  const [simRunning, setSimRunning] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<{
    verdict: 'DELIVERED' | 'QUARANTINED' | 'REJECTED';
    targetFolder: string;
    resultingSubject: string;
    rejectReason?: string;
    matchedRuleNames: string[];
    spamScore: number;
    signalReasons: string[];
  } | null>(null);

  // Compliance, Retention, eDiscovery, Auth Directory & API Keys state
  const [retentionPolicies, setRetentionPolicies] = useState<RetentionPolicyView[]>([]);
  const [retentionName, setRetentionName] = useState('');
  const [retentionDaysInput, setRetentionDaysInput] = useState('365');
  const [retentionActionInput, setRetentionActionInput] = useState<RetentionAction>('ARCHIVE');
  const [retentionNotice, setRetentionNotice] = useState<string | null>(null);
  const [retentionError, setRetentionError] = useState<string | null>(null);
  const [retentionBusyId, setRetentionBusyId] = useState<string | null>(null);

  interface EDiscoveryResultItem {
    id: string;
    mailboxId: string;
    mailboxAddress: string;
    mailboxName: string;
    litigationHold: boolean;
    folder: string;
    internetMessageId: string;
    fromAddress: string;
    fromName: string;
    toAddresses: string[];
    subject: string;
    snippet: string;
    receivedAt: string;
    hasAttachments: boolean;
    attachmentNames: string[];
    spamScore: number;
  }
  const [ediscoveryQuery, setEdiscoveryQuery] = useState('');
  const [ediscoveryMailboxId, setEdiscoveryMailboxId] = useState('ALL');
  const [ediscoveryHoldOnly, setEdiscoveryHoldOnly] = useState(false);
  const [ediscoveryResults, setEdiscoveryResults] = useState<EDiscoveryResultItem[]>([]);
  const [ediscoverySearching, setEdiscoverySearching] = useState(false);
  const [ediscoveryExporting, setEdiscoveryExporting] = useState<'MBOX' | 'EML_ZIP' | string | null>(null);
  const [ediscoveryNotice, setEdiscoveryNotice] = useState<string | null>(null);
  const [ediscoveryError, setEdiscoveryError] = useState<string | null>(null);

  interface SafeApiKeyView {
    id: string;
    name: string;
    keyPrefix: string;
    scopes: string[];
    createdAt: string;
    createdBy: string;
    lastUsedAt?: string;
  }
  const [apiKeys, setApiKeys] = useState<SafeApiKeyView[]>([]);
  const [newApiKeyName, setNewApiKeyName] = useState('');
  const [createdRawApiKey, setCreatedRawApiKey] = useState<string | null>(null);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [copiedApiKey, setCopiedApiKey] = useState(false);

  // DMARC RUA Aggregate Reports state
  const [dmarcReports, setDmarcReports] = useState<DmarcRuaReportView[]>([]);
  const [dmarcLoadingReports, setDmarcLoadingReports] = useState(false);
  const [dmarcSampleDomain, setDmarcSampleDomain] = useState(domains[0]?.domainName ?? organization.primaryDomain);
  const [dmarcPasteXml, setDmarcPasteXml] = useState('');
  const [dmarcUploading, setDmarcUploading] = useState(false);
  const [dmarcError, setDmarcError] = useState<string | null>(null);

  // Threat Intelligence & Domain Reputation state
  interface ThreatIntelligenceFeedItem {
    id: string;
    indicator: string;
    indicatorType: 'IP' | 'DOMAIN' | 'SENDER_EMAIL' | 'ATTACHMENT_HASH';
    threatType: 'SPAMBOT' | 'PHISHING' | 'MALWARE' | 'COMMAND_AND_CONTROL';
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    confidenceScore: number;
    sourceFeed: string;
    firstSeenIso: string;
    lastActiveIso: string;
    description: string;
  }
  interface DomainReputationSummary {
    domainName: string;
    reputationScore: number;
    outboundDeliveredCount: number;
    outboundBouncedCount: number;
    spamComplaintRate: number;
    blocklistHitsCount: number;
    tlsHandshakeSuccessRate: number;
    dnssecActive: boolean;
    lastEvaluatedIso: string;
  }
  const [threatFeeds, setThreatFeeds] = useState<ThreatIntelligenceFeedItem[]>([]);
  const [domainReputation, setDomainReputation] = useState<DomainReputationSummary | null>(null);
  const [loadingThreatIntel, setLoadingThreatIntel] = useState(false);

  const [passwordTargetEmail, setPasswordTargetEmail] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [authAdminNotice, setAuthAdminNotice] = useState<string | null>(null);
  const [authAdminError, setAuthAdminError] = useState<string | null>(null);
  const [authGateBusy, setAuthGateBusy] = useState(false);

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

  useEffect(() => {
    if (tab !== 'COMPLIANCE') return;
    let cancelled = false;
    async function loadComplianceData() {
      try {
        const [retRes, keysRes] = await Promise.all([
          fetch(`/api/exchange/retention?organizationId=${encodeURIComponent(organization.id)}`, {
            cache: 'no-store',
          }),
          fetch(`/api/exchange/api-keys?organizationId=${encodeURIComponent(organization.id)}`, {
            cache: 'no-store',
          }),
        ]);
        if (!cancelled && retRes.ok) {
          const data = (await retRes.json()) as { policies?: RetentionPolicyView[] };
          setRetentionPolicies(data.policies ?? []);
        }
        if (!cancelled && keysRes.ok) {
          const data = (await keysRes.json()) as { keys?: SafeApiKeyView[] };
          setApiKeys(data.keys ?? []);
        }
      } catch {
        // Non-blocking initial load
      }
    }
    void loadComplianceData();
    return () => {
      cancelled = true;
    };
  }, [tab, organization.id]);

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
        ...(kind === 'MAILBOX_ADD_DELEGATE' ? { accessLevel: delegateAccessLevel } : {}),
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

  const fetchDmarcReports = useCallback(async () => {
    setDmarcLoadingReports(true);
    setDmarcError(null);
    try {
      const res = await fetch(`/api/exchange/dmarc-reports?organizationId=${encodeURIComponent(organization.id)}`);
      if (res.ok) {
        const data = (await res.json()) as { reports?: DmarcRuaReportView[] };
        setDmarcReports(data.reports ?? []);
      }
    } catch {
      setDmarcError('Failed to load DMARC RUA aggregate reports');
    } finally {
      setDmarcLoadingReports(false);
    }
  }, [organization.id]);

  const fetchThreatIntel = useCallback(async () => {
    setLoadingThreatIntel(true);
    try {
      const res = await fetch(`/api/exchange/threat-intel?organizationId=${encodeURIComponent(organization.id)}`);
      if (res.ok) {
        const data = (await res.json()) as { feeds?: ThreatIntelligenceFeedItem[]; reputation?: DomainReputationSummary };
        setThreatFeeds(data.feeds ?? []);
        setDomainReputation(data.reputation ?? null);
      }
    } catch {
      // Ignore
    } finally {
      setLoadingThreatIntel(false);
    }
  }, [organization.id]);

  useEffect(() => {
    if (tab !== 'DOMAINS') return;
    let cancelled = false;
    const orgParam = encodeURIComponent(organization.id);
    fetch(`/api/exchange/dmarc-reports?organizationId=${orgParam}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { reports?: DmarcRuaReportView[] } | null) => {
        if (!cancelled && data) {
          setDmarcReports(data.reports ?? []);
          setDmarcError(null);
        }
      })
      .catch(() => {
        if (!cancelled) setDmarcError('Failed to load DMARC RUA aggregate reports');
      });

    fetch(`/api/exchange/threat-intel?organizationId=${orgParam}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { feeds?: ThreatIntelligenceFeedItem[]; reputation?: DomainReputationSummary } | null) => {
        if (!cancelled && data) {
          setThreatFeeds(data.feeds ?? []);
          setDomainReputation(data.reputation ?? null);
        }
      })
      .catch(() => {
        // Ignore
      });

    return () => {
      cancelled = true;
    };
  }, [tab, organization.id]);

  const handleUploadDmarcXml = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dmarcPasteXml.trim()) return;
    setDmarcUploading(true);
    setDmarcError(null);
    try {
      const res = await fetch('/api/exchange/dmarc-reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          xmlContent: dmarcPasteXml.trim(),
          useSamplePreset: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDmarcError(data.error ?? 'Failed to parse DMARC XML report');
        return;
      }
      setDmarcPasteXml('');
      setDmarcReports(data.reports ?? []);
    } catch {
      setDmarcError('DMARC XML upload failed');
    } finally {
      setDmarcUploading(false);
    }
  };

  const handleLoadSampleDmarc = async () => {
    setDmarcUploading(true);
    setDmarcError(null);
    try {
      const res = await fetch('/api/exchange/dmarc-reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          useSamplePreset: true,
          sampleDomain: dmarcSampleDomain,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDmarcError(data.error ?? 'Failed to load sample DMARC report');
        return;
      }
      setDmarcReports(data.reports ?? []);
    } catch {
      setDmarcError('Sample DMARC report creation failed');
    } finally {
      setDmarcUploading(false);
    }
  };

  const fetchWorkerHealth = useCallback(async () => {
    setIsLoadingWorkerHealth(true);
    try {
      const res = await fetch(
        `/api/exchange/worker-health?organizationId=${encodeURIComponent(organization.id)}`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.worker && data.queues) {
          setWorkerHealth({
            relayMode: data.relayMode,
            worker: data.worker,
            queues: data.queues,
          });
        }
      }
    } catch {
      // Transient health poll failure
    } finally {
      setIsLoadingWorkerHealth(false);
    }
  }, [organization.id]);

  useEffect(() => {
    if (tab !== 'OVERVIEW') return;
    const initTimer = window.setTimeout(() => {
      void fetchWorkerHealth();
    }, 0);
    const intervalId = window.setInterval(() => {
      void fetchWorkerHealth();
    }, 10000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
    };
  }, [tab, fetchWorkerHealth]);

  const handleFlushQueueFromOverview = async () => {
    setIsFlushingQueue(true);
    try {
      const res = await fetch('/api/exchange/transmissions', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ organizationId: organization.id, action: 'FLUSH_QUEUE' }),
      });
      if (res.ok) {
        await fetchWorkerHealth();
        await onRefreshWorkspace();
      }
    } finally {
      setIsFlushingQueue(false);
    }
  };

  useEffect(() => {
    if (tab !== 'DOMAINS') return;
    let active = true;
    const loadRelayMeta = async () => {
      try {
        const res = await fetch(
          `/api/exchange/domains/diagnostics?organizationId=${encodeURIComponent(organization.id)}`,
          { cache: 'no-store' }
        );
        if (!res.ok || !active) return;
        const data = await res.json();
        if (data.relayConfig) setRelayConfigSummary(data.relayConfig);
        if (data.onboardingRecords) setOnboardingRecordsByDomain(data.onboardingRecords);
      } catch {
        // Ignore transient fetch failures
      }
    };
    void loadRelayMeta();
    return () => {
      active = false;
    };
  }, [tab, organization.id, domains.length]);

  const handleCheckLiveDns = async (domainId: string) => {
    setCheckingDnsDomainId(domainId);
    setDomainError(null);
    try {
      const res = await fetch('/api/exchange/domains/diagnostics', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          domainId,
          action: 'CHECK_DNS',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDomainError(data.error ?? 'DNS verification failed');
        return;
      }
      if (data.dnsResult) {
        setDnsResultsByDomain((prev) => ({ ...prev, [domainId]: data.dnsResult }));
      }
      await onRefreshWorkspace();
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : 'DNS verification failed');
    } finally {
      setCheckingDnsDomainId(null);
    }
  };

  const handleCheckAllDomainsDns = async () => {
    setCheckingAllDns(true);
    setDomainError(null);
    try {
      const res = await fetch('/api/exchange/domains/diagnostics', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          action: 'CHECK_ALL_DNS',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDomainError(data.error ?? 'Bulk DNS verification failed');
        return;
      }
      if (data.resultsByDomain) {
        setDnsResultsByDomain(data.resultsByDomain);
      }
      await onRefreshWorkspace();
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : 'Bulk DNS verification failed');
    } finally {
      setCheckingAllDns(false);
    }
  };

  const handleRotateRsaDkim = async (domainId: string) => {
    setRotatingDkimDomainId(domainId);
    setDomainError(null);
    try {
      const res = await fetch('/api/exchange/domains/diagnostics', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          domainId,
          action: 'ROTATE_DKIM',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDomainError(data.error ?? 'DKIM rotation failed');
        return;
      }
      if (data.dkim) {
        setRotatedKeyByDomain((prev) => ({ ...prev, [domainId]: data.dkim }));
      }
      await onRefreshWorkspace();
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : 'DKIM rotation failed');
    } finally {
      setRotatingDkimDomainId(null);
    }
  };

  const handleProbeSmtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setIsProbingSmtp(true);
    setDomainError(null);
    setSmtpTestSendNotice(null);
    try {
      const parsedPort = Number(smtpProbePort);
      const res = await fetch('/api/exchange/domains/diagnostics', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          action: 'PROBE_SMTP',
          probeHost: smtpProbeHost.trim() || undefined,
          probePort: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : undefined,
          probeSecure: smtpProbeTlsMode === 'IMPLICIT_TLS',
          startTlsUpgrade: smtpProbeTlsMode === 'STARTTLS',
          testRecipient: smtpProbeTestRecipient.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.smtpProbe) {
        setSmtpProbe(data.smtpProbe);
        if (data.relayConfig) setRelayConfigSummary(data.relayConfig);
        if (data.testTransmission) {
          setSmtpTestSendNotice(
            `${data.testTransmission.recipientAddress} · ${data.testTransmission.status} (${data.testTransmission.smtpStatusCode})`
          );
          await onRefreshWorkspace();
        } else if (data.testSendError) {
          setDomainError(data.testSendError);
        }
      } else {
        setDomainError(data.error ?? t.smtpProbeFailed);
      }
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : t.smtpProbeFailed);
    } finally {
      setIsProbingSmtp(false);
    }
  };

  const triggerTextDownload = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyRecordValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRecordKey(key);
      window.setTimeout(() => setCopiedRecordKey(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyDnsBundle = async (dom: DomainRecordSummary) => {
    const bundle = generateDomainBindZone(dom);
    try {
      await navigator.clipboard.writeText(bundle);
      setCopiedDomainId(dom.id);
      window.setTimeout(() => setCopiedDomainId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyDkimTxt = async (domainId: string, txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedDkimDomainId(domainId);
      window.setTimeout(() => setCopiedDkimDomainId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExportAuditCsv = () => {
    const header = ['CreatedAt', 'Action', 'ActorEmail', 'IPAddress', 'TargetType', 'TargetId', 'Details']
      .map(escapeCsvCell)
      .join(',');
    const rows = filteredAuditLogs.map((l) =>
      [l.createdAt, l.action, l.actorEmail, l.ipAddress, l.targetType, l.targetId, l.details]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = [header, ...rows].join('\r\n');
    triggerTextDownload(csv, `${organization.id}-audit-log.csv`, 'text/csv;charset=utf-8');
  };

  const handleExportAuditJson = () => {
    triggerTextDownload(
      JSON.stringify(filteredAuditLogs, null, 2),
      `${organization.id}-audit-log.json`,
      'application/json;charset=utf-8'
    );
  };

  const handleRunRuleSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimError(null);
    setSimRunning(true);
    try {
      const attachmentNames = simAttachmentsCsv
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch('/api/exchange/rules/simulate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          direction: simDirection,
          envelopeFrom: simEnvelopeFrom.trim(),
          subject: simSubject.trim(),
          attachmentNames,
          spfResult: simSpf,
          dkimResult: simDkim,
          dmarcResult: simDmarc,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSimError(data.error ?? t.errSendFailed);
        return;
      }
      setSimResult(data);
    } catch (err) {
      setSimError(err instanceof Error ? err.message : t.errSendFailed);
    } finally {
      setSimRunning(false);
    }
  };

  const refreshRetentionPolicies = async () => {
    const res = await fetch(`/api/exchange/retention?organizationId=${encodeURIComponent(organization.id)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as { policies?: RetentionPolicyView[] };
      setRetentionPolicies(data.policies ?? []);
    }
  };

  const handleCreateRetentionPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setRetentionError(null);
    setRetentionNotice(null);
    const res = await fetch('/api/exchange/retention', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        name: retentionName.trim(),
        retentionDays: Number(retentionDaysInput) || 365,
        action: retentionActionInput,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setRetentionError(data.error ?? t.errSendFailed);
      return;
    }
    setRetentionName('');
    await refreshRetentionPolicies();
  };

  const handleRunRetentionSweep = async (policyId: string, dryRun: boolean) => {
    setRetentionError(null);
    setRetentionNotice(null);
    setRetentionBusyId(policyId);
    try {
      const res = await fetch('/api/exchange/retention', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          policyId,
          dryRun,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRetentionError(data.error ?? t.errSendFailed);
        return;
      }
      setRetentionNotice(
        `${t.retentionSweepSummaryPrefix} ${data.affectedCount} (${data.dryRun ? t.dryRunSweepBtn : t.executeSweepBtn}) · ${data.skippedByHold} ${t.retentionSkippedHoldSuffix}`
      );
      if (!dryRun) {
        await onRefreshWorkspace();
      }
    } finally {
      setRetentionBusyId(null);
    }
  };

  const handleDeleteRetentionPolicy = async (policyId: string) => {
    setRetentionError(null);
    const res = await fetch(
      `/api/exchange/retention?organizationId=${encodeURIComponent(organization.id)}&policyId=${encodeURIComponent(policyId)}`,
      { method: 'DELETE' }
    );
    const data = await res.json();
    if (!res.ok) {
      setRetentionError(data.error ?? t.errSendFailed);
      return;
    }
    await refreshRetentionPolicies();
  };

  const handleRunEDiscovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setEdiscoveryError(null);
    setEdiscoveryNotice(null);
    setEdiscoverySearching(true);
    try {
      const res = await fetch('/api/exchange/ediscovery', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          query: ediscoveryQuery.trim(),
          mailboxId: ediscoveryMailboxId,
          holdOnly: ediscoveryHoldOnly,
          limit: 100,
          exportFormat: 'JSON',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEdiscoveryError(data.error ?? t.errSendFailed);
        return;
      }
      setEdiscoveryResults(data.results ?? []);
    } catch (err) {
      setEdiscoveryError(err instanceof Error ? err.message : t.errSendFailed);
    } finally {
      setEdiscoverySearching(false);
    }
  };

  const handleExportEDiscoveryArchive = async (
    exportFormat: 'MBOX' | 'EML' | 'EML_ZIP',
    singleMessageId?: string
  ) => {
    setEdiscoveryError(null);
    setEdiscoveryNotice(null);
    setEdiscoveryExporting(singleMessageId ?? exportFormat);
    try {
      const res = await fetch('/api/exchange/ediscovery', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization.id,
          query: ediscoveryQuery.trim(),
          mailboxId: ediscoveryMailboxId,
          holdOnly: ediscoveryHoldOnly,
          limit: 250,
          exportFormat,
          messageIds: singleMessageId ? [singleMessageId] : ediscoveryResults.map((r) => r.id),
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setEdiscoveryError(errData.error ?? t.errSendFailed);
        return;
      }
      const disposition = res.headers.get('content-disposition') ?? '';
      const matchedName = disposition.match(/filename="([^"]+)"/i)?.[1];
      const ext = exportFormat === 'MBOX' ? 'mbox' : exportFormat === 'EML_ZIP' ? 'zip' : 'eml';
      const fallbackName = `${organization.id}-ediscovery.${ext}`;
      const blob = await res.blob();
      triggerBlobDownload(blob, matchedName || fallbackName);
      setEdiscoveryNotice(t.ediscoveryExportDoneNotice);
    } catch (err) {
      setEdiscoveryError(err instanceof Error ? err.message : t.errSendFailed);
    } finally {
      setEdiscoveryExporting(null);
    }
  };

  const handleExportEDiscoveryCsv = () => {
    const header = [
      'ReceivedAt',
      'Mailbox',
      'LitigationHold',
      'Folder',
      'From',
      'To',
      'Subject',
      'MessageId',
      'Attachments',
    ]
      .map(escapeCsvCell)
      .join(',');
    const rows = ediscoveryResults.map((r) =>
      [
        r.receivedAt,
        r.mailboxAddress,
        r.litigationHold ? 'HOLD' : 'NONE',
        r.folder,
        r.fromAddress,
        r.toAddresses.join('; '),
        r.subject,
        r.internetMessageId,
        r.attachmentNames.join('; '),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    triggerTextDownload(
      [header, ...rows].join('\r\n'),
      `${organization.id}-ediscovery.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportEDiscoveryJson = () => {
    triggerTextDownload(
      JSON.stringify(ediscoveryResults, null, 2),
      `${organization.id}-ediscovery.json`,
      'application/json;charset=utf-8'
    );
  };

  const refreshApiKeys = async () => {
    const res = await fetch(`/api/exchange/api-keys?organizationId=${encodeURIComponent(organization.id)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as { keys?: SafeApiKeyView[] };
      setApiKeys(data.keys ?? []);
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiKeyError(null);
    setCreatedRawApiKey(null);
    const res = await fetch('/api/exchange/api-keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: organization.id,
        name: newApiKeyName.trim(),
        scopes: ['mcp:tools', 'mcp:mail.read', 'mcp:mail.send', 'mcp:admin'],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setApiKeyError(data.error ?? t.errSendFailed);
      return;
    }
    setNewApiKeyName('');
    setCreatedRawApiKey(data.rawSecretKey ?? null);
    await refreshApiKeys();
  };

  const handleRevokeApiKey = async (keyId: string) => {
    setApiKeyError(null);
    const res = await fetch(
      `/api/exchange/api-keys?organizationId=${encodeURIComponent(organization.id)}&keyId=${encodeURIComponent(keyId)}`,
      { method: 'DELETE' }
    );
    const data = await res.json();
    if (!res.ok) {
      setApiKeyError(data.error ?? t.errSendFailed);
      return;
    }
    await refreshApiKeys();
  };

  const handleToggleLoginGate = async (nextEnabled: boolean) => {
    setAuthAdminError(null);
    setAuthAdminNotice(null);
    setAuthGateBusy(true);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'SET_LOGIN_GATE',
          organizationId: organization.id,
          enforceLoginGate: nextEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthAdminError(data.error ?? t.authAccessDenied);
        return;
      }
      if (data.session) {
        onAuthUpdated?.(data.session, tenantUsers);
      }
      await onRefreshWorkspace();
    } finally {
      setAuthGateBusy(false);
    }
  };

  const handleSetDirectoryUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthAdminError(null);
    setAuthAdminNotice(null);
    const targetEmail = passwordTargetEmail || tenantUsers[0]?.email || '';
    if (!targetEmail) return;
    const res = await fetch('/api/exchange/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'SET_PASSWORD',
        organizationId: organization.id,
        userEmail: targetEmail,
        newPassword: newPasswordInput,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthAdminError(data.error ?? t.authAccessDenied);
      return;
    }
    setNewPasswordInput('');
    setAuthAdminNotice(`${t.authPasswordUpdatedNotice} (${targetEmail})`);
    if (activeSession && data.users) {
      onAuthUpdated?.(activeSession, data.users);
    }
  };

  const formatAccessLevel = (level: MailboxAccessLevel) => {
    if (level === 'SEND_AS') return t.accessLevelSendAs;
    if (level === 'SEND_ON_BEHALF') return t.accessLevelSendOnBehalf;
    if (level === 'READ_ONLY') return t.accessLevelReadOnly;
    return t.accessLevelFull;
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
                { id: 'COMPLIANCE', label: t.navCompliance },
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
                        srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:12px;font-family:system-ui,sans-serif;font-size:13px;line-height:1.5;color:#242424;word-break:break-word;}a{color:#0f6cbd;}</style></head><body dir="auto">${sanitizeEmailHtml(inspectedQuarantine.bodyHtml)}</body></html>`}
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
          {/* Failed-Delivery / Queue Alert Banner */}
          {workerHealth &&
            (workerHealth.queues.rejectedDeliveries > 0 ||
              workerHealth.queues.queuedDeliveries > 0) && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200"
              >
                <div className="flex items-center gap-2.5 text-xs font-semibold">
                  <AlertTriangle className="w-4 h-4 text-[#c50f1f] dark:text-rose-400 shrink-0" />
                  <span>
                    {t.failedDeliveryBannerTitle} ·{' '}
                    <span className="font-mono tabular-nums">
                      {workerHealth.queues.rejectedDeliveries} {t.workerHealthRejectedLabel} /{' '}
                      {workerHealth.queues.queuedDeliveries} {t.workerHealthQueuedLabel}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isFlushingQueue}
                    onClick={() => void handleFlushQueueFromOverview()}
                    className="px-3 py-1.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{t.workerHealthFlushBtn}</span>
                  </button>
                  {onOpenTransport && (
                    <button
                      type="button"
                      onClick={onOpenTransport}
                      className="px-3 py-1.5 rounded-md bg-[#c50f1f] hover:bg-[#a40c19] text-white text-xs font-semibold"
                    >
                      {t.failedDeliveryBannerViewBtn}
                    </button>
                  )}
                </div>
              </div>
            )}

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

          {/* Live Worker Health & Queue Metrics Panel */}
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 shadow-2xs flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.workerHealthHeading}</span>
                {workerHealth && (
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                      workerHealth.relayMode === 'LIVE_SMTP'
                        ? 'bg-[#ebf3fc] dark:bg-[#132b45] border-[#b4d6fa] dark:border-[#1e4976] text-[#0f6cbd] dark:text-[#62abf5]'
                        : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {workerHealth.relayMode === 'LIVE_SMTP' ? t.relayModeLive : t.relayModeCapture}
                  </span>
                )}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isFlushingQueue}
                  onClick={() => void handleFlushQueueFromOverview()}
                  className="px-2.5 py-1.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Zap className={`w-3.5 h-3.5 ${isFlushingQueue ? 'animate-pulse' : ''}`} />
                  <span>{t.workerHealthFlushBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={isLoadingWorkerHealth}
                  onClick={() => void fetchWorkerHealth()}
                  className="px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingWorkerHealth ? 'animate-spin' : ''}`} />
                  <span>{t.relayRefreshBtn}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="p-2.5 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.workerHealthDeliveredLabel}</p>
                <p className="text-lg font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {workerHealth?.queues.deliveredDeliveries ?? 0}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.workerHealthOutboxLabel}</p>
                <p className="text-lg font-mono font-bold tabular-nums text-[#242424] dark:text-white">
                  {workerHealth?.queues.outboxScheduled ?? 0}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.workerHealthQueuedLabel}</p>
                <p className="text-lg font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                  {workerHealth?.queues.queuedDeliveries ?? 0}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.workerHealthRejectedLabel}</p>
                <p className="text-lg font-mono font-bold tabular-nums text-[#c50f1f] dark:text-rose-400">
                  {workerHealth?.queues.rejectedDeliveries ?? 0}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.workerHealthTicksLabel}</p>
                <p className="text-lg font-mono font-bold tabular-nums text-[#0f6cbd] dark:text-[#479ef5]">
                  {workerHealth?.worker.ticksCompleted ?? 0}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.workerHealthRetryPolicyLabel}</p>
                <p className="text-xs font-mono font-semibold text-[#242424] dark:text-white mt-1">
                  {workerHealth ? `max ${workerHealth.worker.maxRetries} · ${Math.round(workerHealth.worker.pollIntervalMs / 1000)}s` : '—'}
                </p>
                <p className="text-[10px] text-[#616161] dark:text-[#adadad] truncate mt-0.5">
                  {t.workerHealthLastTickLabel}:{' '}
                  {workerHealth?.worker.lastTickAtIso
                    ? formatUtcFullDateTime(workerHealth.worker.lastTickAtIso, locale)
                    : '—'}
                </p>
              </div>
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
                        {(managedMailbox.delegations && managedMailbox.delegations.length > 0
                          ? managedMailbox.delegations.map((entry) => ({
                              email: entry.userEmail,
                              levelLabel: formatAccessLevel(entry.accessLevel),
                            }))
                          : managedMailbox.delegates.map((del) => ({
                              email: del,
                              levelLabel: t.accessLevelFull,
                            }))
                        ).map((entry) => (
                          <span
                            key={`${entry.email}-${entry.levelLabel}`}
                            dir="ltr"
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white dark:bg-[#242424] border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-mono"
                          >
                            <span>{entry.email}</span>
                            <span className="text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]">
                              {entry.levelLabel}
                            </span>
                            <button
                              type="button"
                              aria-label={`${t.deleteAction} ${entry.email}`}
                              onClick={() =>
                                handleMailboxDelegateOrAlias(
                                  'MAILBOX_REMOVE_DELEGATE',
                                  managedMailbox.id,
                                  entry.email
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
                        className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1"
                      >
                        <input
                          type="email"
                          dir="ltr"
                          value={delegateInput}
                          onChange={(e) => setDelegateInput(e.target.value)}
                          placeholder={t.addDelegatePlaceholder}
                          className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-mono"
                        />
                        <select
                          aria-label={t.delegateAccessLevelLabel}
                          value={delegateAccessLevel}
                          onChange={(e) =>
                            setDelegateAccessLevel(e.target.value as MailboxAccessLevel)
                          }
                          className="min-h-[36px] px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-medium"
                        >
                          <option value="FULL_ACCESS">{t.accessLevelFull}</option>
                          <option value="SEND_AS">{t.accessLevelSendAs}</option>
                          <option value="SEND_ON_BEHALF">{t.accessLevelSendOnBehalf}</option>
                          <option value="READ_ONLY">{t.accessLevelReadOnly}</option>
                        </select>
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

                  {/* Mailbox Storage Quota Management */}
                  <div className="p-3 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs">
                      <Database className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                      <div>
                        <p className="font-semibold text-[#242424] dark:text-white">
                          {t.mailboxQuotaLabel} · <span className="font-mono">{managedMailbox.usedMb} MB / {managedMailbox.quotaMb} MB</span>
                        </p>
                        {mailboxQuotaNotice && <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">{mailboxQuotaNotice}</p>}
                      </div>
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const mb = parseInt(mailboxQuotaInput || String(managedMailbox.quotaMb), 10);
                        if (isNaN(mb) || mb < 64) return;
                        setUpdatingQuota(true);
                        setMailboxQuotaNotice(null);
                        try {
                          const res = await fetch('/api/exchange/admin', {
                            method: 'PATCH',
                            headers: { 'content-type': 'application/json' },
                            body: JSON.stringify({
                              organizationId: organization.id,
                              kind: 'MAILBOX_UPDATE_QUOTA',
                              targetId: managedMailbox.id,
                              quotaMb: mb,
                            }),
                          });
                          if (res.ok) {
                            setMailboxQuotaNotice(t.mailboxQuotaUpdatedNotice);
                            setMailboxQuotaInput('');
                            await onRefreshWorkspace();
                          }
                        } finally {
                          setUpdatingQuota(false);
                        }
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="number"
                        min={64}
                        max={1024000}
                        value={mailboxQuotaInput !== '' ? mailboxQuotaInput : String(managedMailbox.quotaMb)}
                        onChange={(e) => setMailboxQuotaInput(e.target.value)}
                        aria-label={t.mailboxQuotaLabel}
                        className="w-24 min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-mono"
                      />
                      <button
                        type="submit"
                        disabled={updatingQuota}
                        className="min-h-[36px] px-3 py-1 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {t.mailboxQuotaSaveBtn}
                      </button>
                    </form>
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
          {/* Interactive Outbound SMTP Relay & TLS Connectivity Tester */}
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <span>{t.smtpProbeHeading}</span>
                </h3>
                <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5">
                  {t.smtpProbeSubtitle}
                </p>
              </div>
              {relayConfigSummary && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      relayConfigSummary.mode === 'LIVE_SMTP'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {relayConfigSummary.mode}
                  </span>
                  <span dir="ltr" className="text-[#616161] dark:text-[#adadad]">
                    {relayConfigSummary.configuredHost
                      ? `${relayConfigSummary.configuredHost}:${relayConfigSummary.configuredPort}`
                      : 'stream-capture.local'}
                  </span>
                  <span className="text-[#424242] dark:text-[#d6d6d6]">
                    · {relayConfigSummary.hasAuth ? t.smtpProbeAuthConfigured : t.smtpProbeAuthMissing}
                  </span>
                </div>
              )}
            </div>

            <form onSubmit={(e) => void handleProbeSmtp(e)} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <label className="md:col-span-4 flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.smtpProbeHostLabel}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={smtpProbeHost}
                  onChange={(e) => setSmtpProbeHost(e.target.value)}
                  placeholder={t.smtpProbeHostPlaceholder}
                  className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                />
              </label>

              <label className="md:col-span-2 flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.smtpProbePortLabel}</span>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  dir="ltr"
                  value={smtpProbePort}
                  onChange={(e) => setSmtpProbePort(e.target.value)}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                />
              </label>

              <label className="md:col-span-3 flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.smtpProbeTlsModeLabel}</span>
                <select
                  value={smtpProbeTlsMode}
                  onChange={(e) => {
                    const next = e.target.value as 'STARTTLS' | 'IMPLICIT_TLS' | 'PLAIN';
                    setSmtpProbeTlsMode(next);
                    if (next === 'IMPLICIT_TLS' && smtpProbePort === '587') setSmtpProbePort('465');
                    if (next === 'STARTTLS' && smtpProbePort === '465') setSmtpProbePort('587');
                  }}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                >
                  <option value="STARTTLS">{t.smtpProbeTlsStartTls}</option>
                  <option value="IMPLICIT_TLS">{t.smtpProbeTlsImplicit}</option>
                  <option value="PLAIN">{t.smtpProbeTlsPlain}</option>
                </select>
              </label>

              <label className="md:col-span-3 flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.smtpProbeTestRecipientLabel}</span>
                <input
                  type="email"
                  dir="ltr"
                  value={smtpProbeTestRecipient}
                  onChange={(e) => setSmtpProbeTestRecipient(e.target.value)}
                  placeholder={t.smtpProbeTestRecipientPlaceholder}
                  className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                />
              </label>

              <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-1">
                {smtpTestSendNotice ? (
                  <span dir="ltr" className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                    {smtpTestSendNotice}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={isProbingSmtp}
                  className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Activity className={`w-3.5 h-3.5 ${isProbingSmtp ? 'animate-pulse' : ''}`} />
                  <span>
                    {isProbingSmtp
                      ? t.smtpProbingBtn
                      : smtpProbeTestRecipient.trim()
                        ? t.smtpProbeSendTestBtn
                        : t.smtpProbeBtn}
                  </span>
                </button>
              </div>
            </form>

            {smtpProbe && (
              <div className="p-3.5 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e] text-xs flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  <span
                    className={
                      smtpProbe.mode === 'STREAM_CAPTURE'
                        ? 'text-amber-700 dark:text-amber-400'
                        : smtpProbe.connected
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[#c50f1f] dark:text-rose-400'
                    }
                  >
                    {smtpProbe.mode === 'STREAM_CAPTURE'
                      ? t.smtpProbeCaptureMode
                      : smtpProbe.connected
                        ? t.smtpProbeConnected
                        : t.smtpProbeFailed}
                  </span>
                  <span dir="ltr" className="font-mono text-[#616161] dark:text-[#adadad]">
                    {smtpProbe.host}:{smtpProbe.port} · {smtpProbe.latencyMs}ms
                  </span>
                  {smtpProbe.tlsProtocol && (
                    <span dir="ltr" className="font-mono text-emerald-700 dark:text-emerald-400">
                      {smtpProbe.tlsProtocol} {smtpProbe.tlsCipher ?? ''}
                    </span>
                  )}
                  {(smtpProbe.startTlsAdvertised || smtpProbe.startTlsUpgraded) && (
                    <span dir="ltr" className="font-mono text-[#0f6cbd] dark:text-[#62abf5]">
                      {smtpProbe.startTlsUpgraded ? 'STARTTLS UPGRADED' : 'STARTTLS'}
                    </span>
                  )}
                  {smtpProbe.tlsCertificateSubject && (
                    <span dir="ltr" className="font-mono text-[#424242] dark:text-[#d6d6d6]">
                      · {t.smtpProbeCertSubjectLabel}: {smtpProbe.tlsCertificateSubject}
                    </span>
                  )}
                </div>
                {smtpProbe.ehloBanner && (
                  <p dir="ltr" className="font-mono text-[11px] text-[#424242] dark:text-[#d6d6d6] text-start break-all">
                    {smtpProbe.ehloBanner}
                  </p>
                )}
                {smtpProbe.capabilities && smtpProbe.capabilities.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[#616161] dark:text-[#adadad]">
                    <span>{t.smtpProbeCapabilitiesLabel}:</span>
                    {smtpProbe.capabilities.slice(0, 8).map((cap) => (
                      <span
                        key={cap}
                        dir="ltr"
                        className="px-1.5 py-0.5 rounded bg-white dark:bg-[#1f1f1f] border border-[#e0e0e0] dark:border-[#2e2e2e]"
                      >
                        {cap}
                      </span>
                    ))}
                  </div>
                )}
                {smtpProbe.error && (
                  <p className="text-[11px] text-[#c50f1f] dark:text-rose-300">{smtpProbe.error}</p>
                )}
              </div>
            )}
          </div>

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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.acceptedDomainsTitle}</span>
              </h3>
              <button
                type="button"
                disabled={checkingAllDns || domains.length === 0}
                onClick={() => void handleCheckAllDomainsDns()}
                className="min-h-[34px] px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-600 ${checkingAllDns ? 'animate-spin' : ''}`} />
                <span>{checkingAllDns ? t.dnsCheckingAllBtn : t.dnsCheckAllBtn}</span>
              </button>
            </div>
            <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
              {domains.map((dom) => {
                const dnsReport = dnsResultsByDomain[dom.id];
                const rotatedKey = rotatedKeyByDomain[dom.id];
                const onboardingRows = onboardingRecordsByDomain[dom.id] ?? [
                  {
                    id: `${dom.id}-mx`,
                    recordType: 'MX' as const,
                    host: '@',
                    fqdn: dom.domainName,
                    ttl: 3600,
                    priority: 10,
                    value: dom.mxTarget,
                    purpose: 'Inbound internet mail exchanger routing',
                  },
                  {
                    id: `${dom.id}-spf`,
                    recordType: 'SPF' as const,
                    host: '@',
                    fqdn: dom.domainName,
                    ttl: 3600,
                    value: dom.spfRecord,
                    purpose: 'Authorizes outbound relay IPs and mail hosts',
                  },
                  {
                    id: `${dom.id}-dkim`,
                    recordType: 'DKIM' as const,
                    host: `${dom.dkimSelector}._domainkey`,
                    fqdn: `${dom.dkimSelector}._domainkey.${dom.domainName}`,
                    ttl: 3600,
                    value:
                      rotatedKey?.publicKeyTxtRecord ||
                      'v=DKIM1; k=rsa; p=<rotate-key-to-generate>',
                    purpose: '2048-bit RSA cryptographic email signing verification',
                  },
                  {
                    id: `${dom.id}-dmarc`,
                    recordType: 'DMARC' as const,
                    host: '_dmarc',
                    fqdn: `_dmarc.${dom.domainName}`,
                    ttl: 3600,
                    value: dom.dmarcPolicy,
                    purpose: 'Enforcement policy and aggregate RUA telemetry',
                  },
                ];
                return (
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

                    {/* Copy-Ready Guided DNS Onboarding Checklist */}
                    <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] overflow-hidden">
                      <div className="px-3 py-2 border-b border-[#e0e0e0] dark:border-[#2e2e2e] flex items-center justify-between text-[11px] font-semibold text-[#424242] dark:text-[#d6d6d6]">
                        <span>{t.dnsOnboardingChecklistTitle}</span>
                        <span dir="ltr" className="font-mono text-[#616161] dark:text-[#adadad]">
                          {dom.domainName}
                        </span>
                      </div>
                      <div className="divide-y divide-[#ededed] dark:divide-[#262626]">
                        {onboardingRows.map((rec) => {
                          const liveCheck = dnsReport?.checks.find((c) => c.recordType === rec.recordType);
                          const copyId = `${dom.id}-${rec.recordType}`;
                          return (
                            <div
                              key={rec.id}
                              className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span dir="ltr" className="px-1.5 py-0.5 rounded bg-white dark:bg-[#1f1f1f] border border-[#d1d1d1] dark:border-[#3d3d3d] font-mono text-[10px] font-bold">
                                    {rec.recordType}
                                  </span>
                                  <span dir="ltr" className="font-mono text-[11px] font-semibold text-[#242424] dark:text-white">
                                    {rec.fqdn}
                                  </span>
                                  {liveCheck && (
                                    <span
                                      className={`font-mono text-[10px] font-bold ${
                                        liveCheck.status === 'PASS'
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : liveCheck.status === 'WARN'
                                            ? 'text-amber-700 dark:text-amber-400'
                                            : 'text-[#c50f1f] dark:text-rose-400'
                                      }`}
                                    >
                                      [{liveCheck.status}]
                                    </span>
                                  )}
                                </div>
                                <p dir="ltr" className="font-mono text-[11px] text-[#424242] dark:text-[#d6d6d6] break-all text-start">
                                  {rec.priority !== undefined ? `${rec.priority} ` : ''}
                                  {rec.value}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleCopyRecordValue(copyId, rec.value)}
                                className="min-h-[30px] px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-[11px] font-medium inline-flex items-center gap-1 shrink-0 self-start sm:self-center"
                              >
                                {copiedRecordKey === copyId ? (
                                  <Check className="w-3 h-3 text-[#107c10]" />
                                ) : (
                                  <Copy className="w-3 h-3 text-[#0f6cbd] dark:text-[#479ef5]" />
                                )}
                                <span>{copiedRecordKey === copyId ? t.copiedLabel : t.dnsCopyValueBtn}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={checkingDnsDomainId === dom.id}
                        onClick={() => void handleCheckLiveDns(dom.id)}
                        className="min-h-[36px] px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${checkingDnsDomainId === dom.id ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {checkingDnsDomainId === dom.id ? t.dnsCheckingBtn : t.dnsCheckLiveBtn}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={rotatingDkimDomainId === dom.id}
                        onClick={() => void handleRotateRsaDkim(dom.id)}
                        className="min-h-[36px] px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                        <span>
                          {rotatingDkimDomainId === dom.id ? t.dnsRotatingRsaBtn : t.dnsRotateRsaBtn}
                        </span>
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

                      <button
                        type="button"
                        onClick={() =>
                          triggerTextDownload(
                            generateDomainBindZone(dom),
                            `${dom.domainName}.zone`,
                            'text/plain;charset=utf-8'
                          )
                        }
                        className="min-h-[36px] px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                        <span>{t.dnsExportBindBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          triggerTextDownload(
                            generateDomainDnsCsv(dom),
                            `${dom.domainName}-dns.csv`,
                            'text/csv;charset=utf-8'
                          )
                        }
                        className="min-h-[36px] px-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                        <span>{t.dnsExportCsvBtn}</span>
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

                    {/* Newly Rotated RSA-2048 Public DKIM Record */}
                    {rotatedKey && (
                      <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                          <span dir="ltr" className="font-mono">
                            {rotatedKey.host} TXT ({rotatedKey.selector})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyDkimTxt(dom.id, rotatedKey.publicKeyTxtRecord)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
                          >
                            {copiedDkimDomainId === dom.id ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>
                              {copiedDkimDomainId === dom.id ? t.copiedLabel : t.dnsCopyKeyBtn}
                            </span>
                          </button>
                        </div>
                        <pre
                          dir="ltr"
                          className="text-[10px] font-mono text-emerald-950 dark:text-emerald-200 whitespace-pre-wrap break-all max-h-20 overflow-y-auto text-start"
                        >
                          {rotatedKey.publicKeyTxtRecord}
                        </pre>
                      </div>
                    )}

                    {/* Live DNS Verification Breakdown */}
                    {dnsReport && (
                      <div className="p-3 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] flex flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#242424] dark:text-white">
                            {dnsReport.overallStatus === 'VERIFIED'
                              ? t.dnsOverallVerified
                              : dnsReport.overallStatus === 'PARTIAL'
                                ? t.dnsOverallPartial
                                : t.dnsOverallUnverified}
                          </span>
                          <span className="text-[11px] font-mono text-[#616161] dark:text-[#adadad]">
                            {formatUtcFullDateTime(dnsReport.checkedAtIso, locale)}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {dnsReport.checks.map((chk) => (
                            <div
                              key={chk.recordType}
                              className="p-2.5 rounded border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex flex-col gap-1 text-[11px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span dir="ltr" className="font-mono font-bold text-[#242424] dark:text-white">
                                  {chk.recordType} · {chk.host}
                                </span>
                                <span
                                  className={`font-mono font-bold ${
                                    chk.status === 'PASS'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : chk.status === 'WARN'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-[#c50f1f] dark:text-rose-400'
                                  }`}
                                >
                                  {chk.status}
                                </span>
                              </div>
                              <p className="text-[#616161] dark:text-[#adadad]">{chk.detail}</p>
                              {chk.observedValues.length > 0 && (
                                <p
                                  dir="ltr"
                                  className="font-mono text-[10px] text-[#424242] dark:text-[#d0d0d0] break-all text-start"
                                >
                                  {chk.observedValues.join(' | ')}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* DMARC RUA Aggregate Reports Dashboard */}
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.dmarcReportsTitle}</span>
              </h3>
              <div className="flex items-center gap-2">
                <select
                  aria-label={t.domainLabel}
                  value={dmarcSampleDomain}
                  onChange={(e) => setDmarcSampleDomain(e.target.value)}
                  className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-mono"
                >
                  {domains.map((d) => (
                    <option key={d.id} value={d.domainName}>
                      {d.domainName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={dmarcUploading}
                  onClick={() => void handleLoadSampleDmarc()}
                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#0f6cbd]/40 bg-[#ebf3fc] dark:bg-[#132b45] hover:bg-[#d0e8fc] text-[#0f6cbd] dark:text-[#62abf5] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dmarcUploading ? 'animate-spin' : ''}`} />
                  <span>{t.dmarcLoadSampleBtn}</span>
                </button>
              </div>
            </div>

            {dmarcError && <p className="text-xs text-[#c50f1f] dark:text-rose-300">{dmarcError}</p>}

            <form onSubmit={handleUploadDmarcXml} className="flex flex-col gap-2 p-3 rounded-lg bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
              <p className="text-xs font-semibold text-[#424242] dark:text-[#d6d6d6]">
                {t.dmarcPasteXmlLabel}
              </p>
              <textarea
                rows={3}
                dir="ltr"
                value={dmarcPasteXml}
                onChange={(e) => setDmarcPasteXml(e.target.value)}
                placeholder="<?xml version='1.0'?><feedback>...</feedback>"
                className="w-full px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-mono"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={dmarcUploading || !dmarcPasteXml.trim()}
                  className="min-h-[36px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {t.dmarcUploadXmlBtn}
                </button>
              </div>
            </form>

            <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
              {dmarcReports.length === 0 ? (
                <p className="py-6 text-xs text-center text-[#616161] dark:text-[#adadad]">
                  No DMARC RUA aggregate feedback reports parsed yet. Click load sample or upload an XML report.
                </p>
              ) : (
                dmarcReports.map((rep) => {
                  const alignmentRate = rep.totalMessages > 0 ? rep.alignedPassedMessages / rep.totalMessages : 0;
                  return (
                  <div key={rep.id} className="py-3 flex flex-col gap-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#242424] dark:text-white">
                          {rep.orgName} · <span className="font-mono text-[#0f6cbd] dark:text-[#479ef5]">{rep.domain}</span>
                        </p>
                        <p className="text-[11px] text-[#616161] dark:text-[#adadad]">
                          ID: <span className="font-mono">{rep.reportId}</span> · {rep.totalMessages} {t.dmarcTotalMsgsLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300">
                          {t.dmarcAlignmentRateLabel}: {Math.round(alignmentRate * 100)}%
                        </span>
                        <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]">
                          {t.dmarcPassedLabel}: {rep.alignedPassedMessages} / {rep.failedMessages} {t.dmarcFailedLabel}
                        </span>
                      </div>
                    </div>

                    {rep.records.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-start text-[11px] font-mono">
                          <thead>
                            <tr className="border-b border-[#e0e0e0] dark:border-[#2e2e2e] text-[#616161] dark:text-[#adadad]">
                              <th className="py-1 px-2 text-start">Source IP</th>
                              <th className="py-1 px-2 text-end">Count</th>
                              <th className="py-1 px-2 text-center">Disposition</th>
                              <th className="py-1 px-2 text-center">DKIM</th>
                              <th className="py-1 px-2 text-center">SPF</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                            {rep.records.map((s, idx) => (
                              <tr key={`${rep.id}-${s.sourceIp}-${idx}`}>
                                <td className="py-1 px-2">{s.sourceIp}</td>
                                <td className="py-1 px-2 text-end tabular-nums">{s.count}</td>
                                <td className="py-1 px-2 text-center">{s.disposition}</td>
                                <td className={`py-1 px-2 text-center font-bold ${s.dkim === 'pass' ? 'text-emerald-600' : 'text-rose-600'}`}>
                                  {s.dkim}
                                </td>
                                <td className={`py-1 px-2 text-center font-bold ${s.spf === 'pass' ? 'text-emerald-600' : 'text-rose-600'}`}>
                                  {s.spf}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Live Threat Intelligence & Outbound Reputation Dashboard Widget */}
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#c50f1f] dark:text-rose-400" />
                  <span>{t.threatIntelHeading}</span>
                </h3>
                <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5">
                  {t.threatIntelSubtitle}
                </p>
              </div>
              <button
                type="button"
                disabled={loadingThreatIntel}
                onClick={() => void fetchThreatIntel()}
                className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingThreatIntel ? 'animate-spin' : ''}`} />
                <span>{t.relayRefreshBtn}</span>
              </button>
            </div>

            {domainReputation && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e]">
                <div>
                  <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.reputationScoreLabel}</p>
                  <p className="text-xl font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {domainReputation.reputationScore} / 100
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.deliveredOutboundLabel}</p>
                  <p className="text-xl font-mono font-bold tabular-nums text-[#242424] dark:text-white mt-0.5">
                    {domainReputation.outboundDeliveredCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.spamComplaintRateLabel}</p>
                  <p className="text-xl font-mono font-bold tabular-nums text-[#0f6cbd] dark:text-[#479ef5] mt-0.5">
                    {(domainReputation.spamComplaintRate * 100).toFixed(3)}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.tlsSuccessRateLabel}</p>
                  <p className="text-xl font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {(domainReputation.tlsHandshakeSuccessRate * 100).toFixed(1)}%
                  </p>
                </div>
              </div>
            )}

            <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
              {threatFeeds.length === 0 ? (
                <p className="py-6 text-xs text-center text-[#616161] dark:text-[#adadad]">
                  No active threat indicators detected.
                </p>
              ) : (
                threatFeeds.map((feed) => (
                  <div key={feed.id} className="py-3 flex flex-col gap-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          feed.severity === 'CRITICAL' || feed.severity === 'HIGH'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                        }`}>
                          {feed.severity}
                        </span>
                        <span dir="ltr" className="font-mono font-bold text-[#242424] dark:text-white truncate">
                          {feed.indicator}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]">
                          {feed.threatType}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#616161] dark:text-[#adadad]">
                        {t.confidenceLabel}: {feed.confidenceScore}% · {feed.sourceFeed}
                      </span>
                    </div>
                    <p className="text-[#424242] dark:text-[#d6d6d6] text-[11px] leading-relaxed">
                      {feed.description}
                    </p>
                  </div>
                ))
              )}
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
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-2.5 pointer-events-none" />
                  <input
                    type="search"
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder={t.searchAuditPlaceholder}
                    aria-label={t.searchAuditPlaceholder}
                    className="w-36 sm:w-44 min-h-[34px] ps-8 pe-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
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
                <button
                  type="button"
                  onClick={handleExportAuditJson}
                  className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <span>{t.exportJsonBtn}</span>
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

          {/* Transport Rule Dry-Run Simulator */}
          <div className="lg:col-span-12 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
              <Play className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.ruleSimulatorTitle}</span>
            </h3>
            <form onSubmit={handleRunRuleSimulation} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <label className="md:col-span-2 flex flex-col gap-1 text-xs font-medium text-[#616161] dark:text-[#adadad]">
                <span>{t.composeSubject} / Dir</span>
                <select
                  value={simDirection}
                  onChange={(e) => setSimDirection(e.target.value as 'INBOUND' | 'OUTBOUND' | 'ALL')}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                >
                  <option value="INBOUND">{t.ruleDirectionInbound}</option>
                  <option value="OUTBOUND">{t.ruleDirectionOutbound}</option>
                  <option value="ALL">{t.ruleDirectionAll}</option>
                </select>
              </label>
              <label className="md:col-span-3 flex flex-col gap-1 text-xs font-medium text-[#616161] dark:text-[#adadad]">
                <span>{t.simEnvelopeFromLabel}</span>
                <input
                  type="email"
                  dir="ltr"
                  required
                  value={simEnvelopeFrom}
                  onChange={(e) => setSimEnvelopeFrom(e.target.value)}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                />
              </label>
              <label className="md:col-span-3 flex flex-col gap-1 text-xs font-medium text-[#616161] dark:text-[#adadad]">
                <span>{t.simSubjectLabel}</span>
                <input
                  type="text"
                  required
                  value={simSubject}
                  onChange={(e) => setSimSubject(e.target.value)}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                />
              </label>
              <label className="md:col-span-2 flex flex-col gap-1 text-xs font-medium text-[#616161] dark:text-[#adadad]">
                <span>{t.simAttachmentsLabel}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={simAttachmentsCsv}
                  onChange={(e) => setSimAttachmentsCsv(e.target.value)}
                  placeholder="invoice.pdf, payload.exe"
                  className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                />
              </label>
              <div className="md:col-span-2 flex items-center gap-1.5">
                <select
                  aria-label="SPF"
                  value={simSpf}
                  onChange={(e) => setSimSpf(e.target.value as 'pass' | 'fail' | 'softfail' | 'none')}
                  className="min-h-[36px] px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[11px] font-mono"
                >
                  <option value="pass">SPF pass</option>
                  <option value="softfail">SPF soft</option>
                  <option value="fail">SPF fail</option>
                  <option value="none">SPF none</option>
                </select>
                <select
                  aria-label="DKIM"
                  value={simDkim}
                  onChange={(e) => setSimDkim(e.target.value as 'pass' | 'fail' | 'none')}
                  className="min-h-[36px] px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[11px] font-mono"
                >
                  <option value="pass">DKIM pass</option>
                  <option value="fail">DKIM fail</option>
                  <option value="none">DKIM none</option>
                </select>
                <select
                  aria-label="DMARC"
                  value={simDmarc}
                  onChange={(e) => setSimDmarc(e.target.value as 'pass' | 'fail' | 'none')}
                  className="min-h-[36px] px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-[11px] font-mono"
                >
                  <option value="pass">DMARC pass</option>
                  <option value="fail">DMARC fail</option>
                  <option value="none">DMARC none</option>
                </select>
              </div>
              <div className="md:col-span-12 flex items-center justify-between gap-3">
                {simError ? (
                  <p className="text-xs text-[#c50f1f] dark:text-rose-300">{simError}</p>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={simRunning}
                  className="min-h-[36px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t.runRuleSimBtn}</span>
                </button>
              </div>
            </form>

            {simResult && (
              <div className="p-3 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] flex flex-col gap-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      simResult.verdict === 'DELIVERED'
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                        : simResult.verdict === 'QUARANTINED'
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {simResult.verdict === 'DELIVERED'
                      ? t.simVerdictDelivered
                      : simResult.verdict === 'QUARANTINED'
                        ? t.simVerdictQuarantined
                        : t.simVerdictRejected}
                  </span>
                  <span className="font-mono text-[#616161] dark:text-[#adadad]">
                    Folder: {simResult.targetFolder} · {t.spamScoreLabel}: {simResult.spamScore}
                  </span>
                </div>
                {simResult.matchedRuleNames.length > 0 && (
                  <p className="text-[#424242] dark:text-[#d6d6d6]">
                    Rules: <span className="font-mono">{simResult.matchedRuleNames.join(', ')}</span>
                  </p>
                )}
                {simResult.signalReasons.length > 0 && (
                  <p className="text-[#616161] dark:text-[#adadad]">
                    Signals: {simResult.signalReasons.join(' · ')}
                  </p>
                )}
                {simResult.rejectReason && (
                  <p className="text-[#c50f1f] dark:text-rose-300">{simResult.rejectReason}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'COMPLIANCE' && (
        <div className="flex flex-col gap-5 text-start">
          {/* Panel 1: Auth Gate Enforcement & Directory Passwords */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <span>{t.authGateToggleLabel}</span>
                </h3>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(activeSession?.enforceLoginGate)}
                  disabled={authGateBusy}
                  onClick={() => void handleToggleLoginGate(!activeSession?.enforceLoginGate)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold border transition-colors ${
                    activeSession?.enforceLoginGate
                      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  {activeSession?.enforceLoginGate ? t.authGateActive : t.authInstantMode}
                </button>
              </div>

              <div className="divide-y divide-[#ededed] dark:divide-[#292929] max-h-52 overflow-y-auto">
                {tenantUsers.map((u) => (
                  <div key={u.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#242424] dark:text-white truncate">{u.displayName}</p>
                      <p dir="ltr" className="font-mono text-[11px] text-[#616161] dark:text-[#adadad] truncate">
                        {u.email} · {u.role}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium shrink-0 ${
                        u.hasPasswordSet
                          ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                          : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {u.hasPasswordSet ? t.authPasswordSetBadge : t.authNoPasswordBadge}
                    </span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSetDirectoryUserPassword} className="pt-2 border-t border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-col gap-2">
                <p className="text-xs font-semibold text-[#424242] dark:text-[#d6d6d6]">
                  {t.authSetPasswordTitle}
                </p>
                {authAdminError && <p className="text-xs text-[#c50f1f] dark:text-rose-300">{authAdminError}</p>}
                {authAdminNotice && <p className="text-xs text-emerald-700 dark:text-emerald-300">{authAdminNotice}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label={t.authEmailLabel}
                    value={passwordTargetEmail || tenantUsers[0]?.email || ''}
                    onChange={(e) => setPasswordTargetEmail(e.target.value)}
                    className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                  >
                    {tenantUsers.map((u) => (
                      <option key={u.id} value={u.email}>
                        {u.email}
                      </option>
                    ))}
                  </select>
                  <input
                    type="password"
                    dir="ltr"
                    minLength={8}
                    required
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder={t.authNewPasswordLabel}
                    className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[34px] px-3 py-1 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold self-start"
                >
                  {t.authUpdatePasswordBtn}
                </button>
              </form>
            </div>

            {/* Panel 2: Retention Policies & Sweeps */}
            <div className="lg:col-span-7 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3 shadow-2xs">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.retentionPoliciesTitle}</span>
              </h3>
              {retentionError && <p className="text-xs text-[#c50f1f] dark:text-rose-300">{retentionError}</p>}
              {retentionNotice && <p className="text-xs text-emerald-700 dark:text-emerald-300">{retentionNotice}</p>}

              <div className="divide-y divide-[#ededed] dark:divide-[#292929] max-h-56 overflow-y-auto">
                {retentionPolicies.map((pol) => (
                  <div key={pol.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#242424] dark:text-white">{pol.name}</p>
                      <p className="text-[#616161] dark:text-[#adadad]">
                        {pol.retentionDays}d ·{' '}
                        {pol.action === 'ARCHIVE'
                          ? t.retentionActionArchive
                          : pol.action === 'PERMANENT_DELETE'
                            ? t.retentionActionDelete
                            : t.retentionActionHold}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={retentionBusyId === pol.id}
                        onClick={() => void handleRunRetentionSweep(pol.id, true)}
                        className="px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-xs font-medium"
                      >
                        {t.dryRunSweepBtn}
                      </button>
                      <button
                        type="button"
                        disabled={retentionBusyId === pol.id}
                        onClick={() => void handleRunRetentionSweep(pol.id, false)}
                        className="px-2.5 py-1 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold"
                      >
                        {t.executeSweepBtn}
                      </button>
                      <button
                        type="button"
                        aria-label={`${t.deleteAction} ${pol.name}`}
                        onClick={() => void handleDeleteRetentionPolicy(pol.id)}
                        className="p-1.5 rounded-md text-[#616161] hover:text-[#c50f1f] dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleCreateRetentionPolicy} className="pt-2 border-t border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-wrap items-end gap-2">
                <input
                  type="text"
                  required
                  value={retentionName}
                  onChange={(e) => setRetentionName(e.target.value)}
                  placeholder={t.retentionPolicyNamePlaceholder}
                  className="flex-1 min-w-[160px] min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                />
                <input
                  type="number"
                  min={1}
                  max={36500}
                  required
                  value={retentionDaysInput}
                  onChange={(e) => setRetentionDaysInput(e.target.value)}
                  aria-label={t.retentionDaysLabel}
                  className="w-24 min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
                />
                <select
                  value={retentionActionInput}
                  onChange={(e) => setRetentionActionInput(e.target.value as RetentionAction)}
                  className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
                >
                  <option value="ARCHIVE">{t.retentionActionArchive}</option>
                  <option value="PERMANENT_DELETE">{t.retentionActionDelete}</option>
                  <option value="LEGAL_HOLD">{t.retentionActionHold}</option>
                </select>
                <button
                  type="submit"
                  className="min-h-[36px] px-3 py-1 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold"
                >
                  {t.createRetentionBtn}
                </button>
              </form>
            </div>
          </div>

          {/* Panel 3: eDiscovery Cross-Mailbox Search & Archive Export */}
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Search className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.ediscoveryTitle}</span>
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={ediscoveryResults.length === 0 || Boolean(ediscoveryExporting)}
                  onClick={() => void handleExportEDiscoveryArchive('MBOX')}
                  className="min-h-[32px] px-2.5 py-1 rounded-md border border-[#0f6cbd]/50 bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{ediscoveryExporting === 'MBOX' ? t.ediscoveryExportingLabel : t.exportMboxBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={ediscoveryResults.length === 0 || Boolean(ediscoveryExporting)}
                  onClick={() => void handleExportEDiscoveryArchive('EML_ZIP')}
                  className="min-h-[32px] px-2.5 py-1 rounded-md border border-[#0f6cbd]/50 bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{ediscoveryExporting === 'EML_ZIP' ? t.ediscoveryExportingLabel : t.exportEmlZipBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={ediscoveryResults.length === 0}
                  onClick={handleExportEDiscoveryCsv}
                  className="min-h-[32px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-[#0f6cbd]" />
                  <span>{t.exportCsvBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={ediscoveryResults.length === 0}
                  onClick={handleExportEDiscoveryJson}
                  className="min-h-[32px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-[#0f6cbd]" />
                  <span>{t.exportJsonBtn}</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleRunEDiscovery} className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={ediscoveryQuery}
                onChange={(e) => setEdiscoveryQuery(e.target.value)}
                placeholder={t.ediscoveryQueryPlaceholder}
                className="flex-1 min-w-[200px] min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              />
              <select
                value={ediscoveryMailboxId}
                onChange={(e) => setEdiscoveryMailboxId(e.target.value)}
                className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono"
              >
                <option value="ALL">{t.allTenantMailboxes}</option>
                {mailboxes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.primaryAddress}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#424242] dark:text-[#d6d6d6]">
                <input
                  type="checkbox"
                  checked={ediscoveryHoldOnly}
                  onChange={(e) => setEdiscoveryHoldOnly(e.target.checked)}
                />
                <span>{t.ediscoveryHoldOnly}</span>
              </label>
              <button
                type="submit"
                disabled={ediscoverySearching}
                className="min-h-[36px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold"
              >
                {t.ediscoverySearchBtn}
              </button>
            </form>

            {ediscoveryError && <p className="text-xs text-[#c50f1f] dark:text-rose-300">{ediscoveryError}</p>}
            {ediscoveryNotice && <p className="text-xs text-emerald-700 dark:text-emerald-400">{ediscoveryNotice}</p>}

            {ediscoveryResults.length > 0 && (
              <div className="overflow-x-auto max-h-72 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-lg">
                <table className="w-full text-start border-collapse text-xs">
                  <thead className="bg-[#fafafa] dark:bg-[#141414] text-[#616161] dark:text-[#adadad]">
                    <tr>
                      <th className="py-2 px-3 text-start">{t.composeSubject}</th>
                      <th className="py-2 px-3 text-start">{t.quarantineFromLabel}</th>
                      <th className="py-2 px-3 text-start">{t.quarantineTargetMailboxLabel}</th>
                      <th className="py-2 px-3 text-start">Hold</th>
                      <th className="py-2 px-3 text-end">{t.exportRowEmlBtn}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                    {ediscoveryResults.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2 px-3 font-medium text-[#242424] dark:text-white">{row.subject}</td>
                        <td dir="ltr" className="py-2 px-3 font-mono text-[#616161] dark:text-[#adadad]">{row.fromAddress}</td>
                        <td dir="ltr" className="py-2 px-3 font-mono text-[#616161] dark:text-[#adadad]">{row.mailboxAddress}</td>
                        <td className="py-2 px-3">
                          {row.litigationHold ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-semibold">
                              HOLD
                            </span>
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-end">
                          <button
                            type="button"
                            disabled={Boolean(ediscoveryExporting)}
                            onClick={() => void handleExportEDiscoveryArchive('EML', row.id)}
                            className="px-2 py-0.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#f0f0f0] dark:hover:bg-[#2a2a2a] text-[11px] font-mono inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Download className="w-3 h-3 text-[#0f6cbd]" />
                            <span>{t.exportRowEmlBtn}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Panel 4: Tenant API Keys Management */}
          <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3 shadow-2xs">
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.apiKeysTitle}</span>
            </h3>
            {apiKeyError && <p className="text-xs text-[#c50f1f] dark:text-rose-300">{apiKeyError}</p>}

            {createdRawApiKey && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">{t.apiKeyCreatedWarning}</p>
                  <p dir="ltr" className="font-mono break-all text-amber-950 dark:text-amber-100 mt-1">
                    {createdRawApiKey}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(createdRawApiKey);
                    setCopiedApiKey(true);
                    window.setTimeout(() => setCopiedApiKey(false), 1800);
                  }}
                  className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1"
                >
                  {copiedApiKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedApiKey ? 'Copied' : t.dnsCopyKeyBtn}</span>
                </button>
              </div>
            )}

            <form onSubmit={handleCreateApiKey} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                required
                minLength={2}
                value={newApiKeyName}
                onChange={(e) => setNewApiKeyName(e.target.value)}
                placeholder={t.apiKeyNamePlaceholder}
                className="flex-1 min-w-[200px] min-h-[36px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
              />
              <button
                type="submit"
                className="min-h-[36px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.createApiKeyBtn}</span>
              </button>
            </form>

            <div className="divide-y divide-[#ededed] dark:divide-[#292929]">
              {apiKeys.map((k) => (
                <div key={k.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#242424] dark:text-white">{k.name}</p>
                    <p dir="ltr" className="font-mono text-[11px] text-[#616161] dark:text-[#adadad]">
                      {k.keyPrefix} · {k.scopes.join(', ')} · {k.createdBy}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeApiKey(k.id)}
                    className="px-2.5 py-1 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold"
                  >
                    {t.revokeApiKeyBtn}
                  </button>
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
