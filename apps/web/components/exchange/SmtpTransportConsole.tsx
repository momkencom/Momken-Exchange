'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode2,
  Play,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  IngestedEmailEnvelope,
  MailDeliveryView,
  MailboxSummary,
} from '@/packages/types/src/index';
import { formatUtcTime } from '@/lib/date-format';
import { UI_COPY, type Locale } from '@/lib/i18n';
import { SmtpRelayLogViewer } from './SmtpRelayLogViewer';

interface SmtpTransportConsoleProps {
  locale?: Locale;
  organizationId: string;
  primaryDomain: string;
  mailboxes: MailboxSummary[];
  deliveries: MailDeliveryView[];
  onRefreshWorkspace: () => Promise<void>;
}

interface IngestResponseState {
  accepted: boolean;
  smtpCode?: number;
  durationMs?: number;
  hmacVerified?: boolean;
  hmacSignaturePrefix?: string;
  rawMimePreview?: string;
  envelope?: IngestedEmailEnvelope;
  error?: string;
}

type DeliveryStatusFilter = 'ALL' | 'DELIVERED' | 'ACCEPTED_BY_MTA' | 'QUARANTINED' | 'REJECTED' | 'BOUNCED' | 'SENDING' | 'QUEUED';

function buildDefaultRawMime(from: string, to: string): string {
  return [
    `From: Partner Dispatch <${from}>`,
    `To: <${to}>`,
    'Subject: Raw RFC 5322 Ingestion Probe',
    'Message-ID: <raw-probe-20261216@partner-relay.net>',
    'Authentication-Results: mx.partner-relay.net; spf=pass; dkim=pass; dmarc=pass',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'This message was submitted as a raw RFC 5322 MIME stream through the Vanguard mail ingestion pipeline.',
  ].join('\r\n');
}

export function SmtpTransportConsole({
  locale = 'en',
  organizationId,
  primaryDomain,
  mailboxes,
  deliveries,
  onRefreshWorkspace,
}: SmtpTransportConsoleProps) {
  const t = UI_COPY[locale];
  const defaultRecipient = mailboxes[0]?.primaryAddress ?? `nadia.khoury@${primaryDomain}`;

  const [activeTab, setActiveTab] = useState<'TRANSMISSIONS' | 'INGESTION'>('TRANSMISSIONS');
  const [mode, setMode] = useState<'STRUCTURED' | 'RAW_MIME'>('STRUCTURED');
  const [envelopeFrom, setEnvelopeFrom] = useState('telemetry@supplier-dynamics.com');
  const [envelopeTo, setEnvelopeTo] = useState(defaultRecipient);
  const [remoteIp, setRemoteIp] = useState('198.51.100.42');
  const [heloHost, setHeloHost] = useState('mx-out.partner-relay.net');
  const [subject, setSubject] = useState('Propulsion Test Harness Package');
  const [bodyText, setBodyText] = useState(
    'Automated SMTP ingestion test routed through apps/mail-server MIME parser and tenant transport rules.'
  );
  const [authResultHeader, setAuthResultHeader] = useState(
    'mx.supplier-dynamics.com; spf=pass; dkim=pass; dmarc=pass'
  );
  const [attachmentName, setAttachmentName] = useState('telemetry_manifest.csv');
  const [rawMime, setRawMime] = useState(() =>
    buildDefaultRawMime('telemetry@supplier-dynamics.com', defaultRecipient)
  );
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<IngestResponseState | null>(null);
  const [showRawMimePreview, setShowRawMimePreview] = useState(false);
  const [copiedMime, setCopiedMime] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const handleReleaseDelivery = async (messageId: string) => {
    setActionNotice(t.quarantineReleasingNotice);
    try {
      const res = await fetch('/api/exchange/quarantine', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          messageId,
          action: 'RELEASE',
        }),
      });
      if (res.ok) {
        setActionNotice(t.quarantineReleasedNotice);
        await onRefreshWorkspace();
      } else {
        setActionNotice(t.quarantineReleaseFailedNotice);
      }
    } catch {
      setActionNotice(t.quarantineReleaseFailedNotice);
    }
  };

  const handleRejectDelivery = async (messageId: string) => {
    setActionNotice(t.quarantineRejectingNotice);
    try {
      const res = await fetch('/api/exchange/quarantine', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          messageId,
          action: 'REJECT',
        }),
      });
      if (res.ok) {
        setActionNotice(t.quarantineRejectedNotice);
        await onRefreshWorkspace();
      } else {
        setActionNotice(t.quarantineRejectFailedNotice);
      }
    } catch {
      setActionNotice(t.quarantineRejectFailedNotice);
    }
  };

  const [statusFilter, setStatusFilter] = useState<DeliveryStatusFilter>('ALL');
  const [logSearch, setLogSearch] = useState('');

  const filteredDeliveries = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return deliveries.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (q) {
        const hay =
          `${d.senderAddress} ${d.recipientAddress} ${d.diagnosticText} ${d.internetMessageId} ${d.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [deliveries, statusFilter, logSearch]);

  const applyPreset = (preset: 'VALID' | 'QUARANTINE' | 'CROSS_TENANT' | 'RAW_MIME') => {
    setResult(null);
    setShowRawMimePreview(false);
    if (preset === 'RAW_MIME') {
      setMode('RAW_MIME');
      setEnvelopeFrom('telemetry@supplier-dynamics.com');
      setEnvelopeTo(defaultRecipient);
      setRemoteIp('198.51.100.42');
      setHeloHost('mx-out.supplier-dynamics.com');
      setRawMime(buildDefaultRawMime('telemetry@supplier-dynamics.com', defaultRecipient));
      return;
    }

    setMode('STRUCTURED');
    if (preset === 'VALID') {
      setEnvelopeFrom('telemetry@supplier-dynamics.com');
      setEnvelopeTo(defaultRecipient);
      setRemoteIp('198.51.100.42');
      setHeloHost('mx-out.supplier-dynamics.com');
      setSubject('Propulsion Test Harness Package');
      setBodyText(
        'Automated SMTP ingestion test routed through apps/mail-server MIME parser and tenant transport rules.'
      );
      setAuthResultHeader('mx.supplier-dynamics.com; spf=pass; dkim=pass; dmarc=pass');
      setAttachmentName('telemetry_manifest.csv');
    } else if (preset === 'QUARANTINE') {
      setEnvelopeFrom('alerts@spoofed-billing.test');
      setEnvelopeTo(defaultRecipient);
      setRemoteIp('203.0.113.99');
      setHeloHost('unknown-relay.test');
      setSubject('Urgent wire transfer required immediately');
      setBodyText('Verify your password immediately to release pending invoice.');
      setAuthResultHeader('mx.unknown.test; spf=fail; dkim=fail; dmarc=fail');
      setAttachmentName('payload_loader.ps1');
    } else {
      setEnvelopeFrom('probe@external-relay.test');
      setEnvelopeTo('external-probe@untrusted-partner.test');
      setRemoteIp('192.0.2.77');
      setHeloHost('probe.external-relay.test');
      setSubject('Cross-Tenant Relay Probe');
      setBodyText('Must be rejected at SMTP boundary with 550 5.7.1.');
      setAuthResultHeader('mx.external.test; spf=neutral; dkim=none; dmarc=none');
      setAttachmentName('');
    }
  };

  const handleSimulateSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);
    setShowRawMimePreview(false);
    try {
      const res = await fetch('/api/exchange/ingest', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          mode,
          envelopeFrom,
          envelopeTo,
          remoteIp,
          heloHost,
          subject,
          bodyText,
          authResultHeader,
          attachmentName: attachmentName.trim() || undefined,
          rawMime: mode === 'RAW_MIME' ? rawMime : undefined,
        }),
      });
      const data = (await res.json()) as IngestResponseState;
      setResult(data);
      if (res.ok) {
        await onRefreshWorkspace();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyMime = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMime(true);
      window.setTimeout(() => setCopiedMime(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Sub-Navigation Tabs */}
      <div className="flex items-center justify-between border-b border-[#e0e0e0] dark:border-[#2e2e2e] pb-1">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('TRANSMISSIONS')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 -mb-1 transition-colors ${
              activeTab === 'TRANSMISSIONS'
                ? 'border-[#0f6cbd] dark:border-[#479ef5] text-[#0f6cbd] dark:text-[#479ef5]'
                : 'border-transparent text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
            }`}
          >
            <Server className="w-4 h-4" />
            <span>{t.relayTabTransmissions}</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#479ef5] font-bold">
              {deliveries.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('INGESTION')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 -mb-1 transition-colors ${
              activeTab === 'INGESTION'
                ? 'border-[#0f6cbd] dark:border-[#479ef5] text-[#0f6cbd] dark:text-[#479ef5]'
                : 'border-transparent text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
            }`}
          >
            <Play className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t.relayTabIngestion}</span>
          </button>
        </div>
      </div>

      {activeTab === 'TRANSMISSIONS' ? (
        <SmtpRelayLogViewer
          key={`${organizationId}-${deliveries.length}`}
          locale={locale}
          organizationId={organizationId}
          primaryDomain={primaryDomain}
          initialDeliveries={deliveries}
          onRefreshWorkspace={onRefreshWorkspace}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* SMTP Ingestion Pipeline Tester */}
          <div className="lg:col-span-6 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#e0e0e0] dark:border-[#2e2e2e] pb-3">
              <div>
                <h2 className="text-base font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                  <span>{t.smtpPipelineTitle}</span>
                </h2>
                <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5">
                  {t.smtpPipelineSubtitle}
                </p>
              </div>

              <div className="flex items-center rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] p-0.5 bg-[#fafafa] dark:bg-[#141414]">
                <button
                  type="button"
                  onClick={() => setMode('STRUCTURED')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                    mode === 'STRUCTURED'
                      ? 'bg-[#0f6cbd] text-white dark:bg-[#479ef5] dark:text-[#0b141f]'
                      : 'text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
                  }`}
                >
                  {t.smtpModeStructured}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('RAW_MIME')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                    mode === 'RAW_MIME'
                      ? 'bg-[#0f6cbd] text-white dark:bg-[#479ef5] dark:text-[#0b141f]'
                      : 'text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
                  }`}
                >
                  {t.smtpModeRawMime}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-[#616161] dark:text-[#adadad] me-1">
                {t.smtpScenariosLabel}
              </span>
              <button
                type="button"
                onClick={() => applyPreset('VALID')}
                className="min-h-[38px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 rounded-md text-xs font-medium border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-[#242424] dark:text-[#e0e0e0] transition-colors"
              >
                {t.smtpPresetValid}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('QUARANTINE')}
                className="min-h-[38px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 rounded-md text-xs font-medium border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-[#242424] dark:text-[#e0e0e0] transition-colors"
              >
                {t.smtpPresetQuarantine}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('CROSS_TENANT')}
                className="min-h-[38px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 rounded-md text-xs font-medium border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-[#242424] dark:text-[#e0e0e0] transition-colors"
              >
                {t.smtpPresetCrossTenant}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('RAW_MIME')}
                className="min-h-[38px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 rounded-md text-xs font-medium border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] text-[#242424] dark:text-[#e0e0e0] transition-colors"
              >
                {t.smtpPresetRawMime}
              </button>
            </div>

            <form onSubmit={handleSimulateSmtp} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>{t.smtpFromLabel}</span>
                  <input
                    type="email"
                    dir="ltr"
                    required
                    value={envelopeFrom}
                    onChange={(e) => setEnvelopeFrom(e.target.value)}
                    className="min-h-[44px] lg:min-h-[36px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>{t.smtpToLabel}</span>
                  <input
                    type="email"
                    dir="ltr"
                    required
                    value={envelopeTo}
                    onChange={(e) => setEnvelopeTo(e.target.value)}
                    className="min-h-[44px] lg:min-h-[36px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>{t.smtpRemoteIpLabel}</span>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={remoteIp}
                    onChange={(e) => setRemoteIp(e.target.value)}
                    className="min-h-[44px] lg:min-h-[36px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>{t.smtpHeloHostLabel}</span>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={heloHost}
                    onChange={(e) => setHeloHost(e.target.value)}
                    className="min-h-[44px] lg:min-h-[36px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                  />
                </label>
              </div>

              {mode === 'STRUCTURED' ? (
                <>
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.smtpSubjectLabel}</span>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="min-h-[44px] lg:min-h-[38px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.smtpAuthHeaderLabel}</span>
                    <input
                      type="text"
                      dir="ltr"
                      value={authResultHeader}
                      onChange={(e) => setAuthResultHeader(e.target.value)}
                      className="min-h-[44px] lg:min-h-[36px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.smtpAttachmentLabel}</span>
                    <input
                      type="text"
                      dir="ltr"
                      value={attachmentName}
                      onChange={(e) => setAttachmentName(e.target.value)}
                      className="min-h-[44px] lg:min-h-[36px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                    <span>{t.smtpBodyLabel}</span>
                    <textarea
                      rows={3}
                      value={bodyText}
                      onChange={(e) => setBodyText(e.target.value)}
                      className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                    />
                  </label>
                </>
              ) : (
                <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                  <span>{t.smtpRawMimeLabel}</span>
                  <textarea
                    rows={9}
                    dir="ltr"
                    required
                    value={rawMime}
                    onChange={(e) => setRawMime(e.target.value)}
                    className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] lg:min-h-[38px] py-2 px-4 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
              >
                <Play className="w-3.5 h-3.5 rtl:rotate-180" />
                <span>{submitting ? t.smtpIngestingButton : t.smtpExecuteButton}</span>
              </button>
            </form>

            {result && (
              <div
                role="status"
                className={`p-3.5 rounded-md border text-xs flex flex-col gap-2 ${
                  result.accepted
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
                    : 'border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <div className="flex items-center gap-2">
                    {result.accepted ? (
                      <ShieldCheck className="w-4 h-4 text-[#107c10] dark:text-emerald-400" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-[#c50f1f] dark:text-rose-400" />
                    )}
                    <span>
                      SMTP {result.smtpCode ?? (result.accepted ? 250 : 550)} —{' '}
                      {result.accepted ? t.smtpAcceptedTitle : t.smtpRejectedTitle}
                    </span>
                  </div>
                  {typeof result.durationMs === 'number' && (
                    <span className="text-[11px] font-mono tabular-nums opacity-85">
                      {t.smtpDurationLabel} {result.durationMs}ms
                    </span>
                  )}
                </div>

                {result.error && (
                  <p dir="ltr" className="font-mono text-start">
                    {result.error}
                  </p>
                )}

                {result.envelope && (
                  <div className="text-[11px] flex flex-col gap-1 pt-0.5">
                    <span dir="ltr" className="font-mono text-[10px] opacity-80">
                      RFC 5322 Parse → Tenant Route → HMAC-SHA256 Sign → Deliver ({result.envelope.targetFolder})
                    </span>
                    <span>
                      {t.smtpOrganizationLabel}:{' '}
                      <span dir="ltr" className="font-mono">
                        {result.envelope.organizationId}
                      </span>{' '}
                      · {t.smtpTargetFolderLabel}:{' '}
                      <span dir="ltr" className="font-mono">
                        {result.envelope.targetFolder}
                      </span>
                    </span>
                    <span dir="ltr" className="font-mono text-start">
                      SPF={result.envelope.authSignals.spf} · DKIM={result.envelope.authSignals.dkim} ·
                      DMARC={result.envelope.authSignals.dmarc} · Spam=
                      {result.envelope.authSignals.spamScore}
                    </span>
                    <span>
                      {t.smtpHmacVerifiedLabel}:{' '}
                      <span dir="ltr" className="font-mono">
                        {String(result.hmacVerified)} ({result.hmacSignaturePrefix}…)
                      </span>
                    </span>
                    {result.envelope.appliedTransportRules.length > 0 && (
                      <span>
                        {t.smtpRulesAppliedLabel}:{' '}
                        <span dir="ltr" className="font-mono">
                          {result.envelope.appliedTransportRules.join(', ')}
                        </span>
                      </span>
                    )}
                  </div>
                )}

                {result.rawMimePreview && (
                  <div className="pt-1 border-t border-black/10 dark:border-white/10 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRawMimePreview((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
                      >
                        <FileCode2 className="w-3.5 h-3.5" />
                        <span>
                          {showRawMimePreview ? t.smtpHideRawMimeBtn : t.smtpShowRawMimeBtn}
                        </span>
                        {showRawMimePreview ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {showRawMimePreview && (
                        <button
                          type="button"
                          onClick={() => handleCopyMime(result.rawMimePreview ?? '')}
                          className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                        >
                          {copiedMime ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedMime ? t.copiedLabel : 'MIME'}</span>
                        </button>
                      )}
                    </div>

                    {showRawMimePreview && (
                      <pre
                        dir="ltr"
                        className="max-h-48 overflow-auto p-2.5 rounded border border-black/10 dark:border-white/10 bg-white/80 dark:bg-[#141414] text-[11px] font-mono leading-relaxed text-[#242424] dark:text-[#e0e0e0] whitespace-pre-wrap break-all"
                      >
                        {result.rawMimePreview}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Mail Delivery Diagnostics Log */}
          <div className="lg:col-span-6 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-3.5 shadow-2xs">
            <div className="flex flex-col gap-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e] pb-3">
              <div>
                <h2 className="text-base font-semibold text-[#242424] dark:text-white">
                  {t.smtpDiagnosticsTitle}
                </h2>
                <p className="text-xs text-[#616161] dark:text-[#adadad]">
                  {t.smtpDiagnosticsSubtitle}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'ALL', label: t.smtpFilterAll },
                      { id: 'DELIVERED', label: t.smtpFilterDelivered },
                      { id: 'QUARANTINED', label: t.smtpFilterQuarantined },
                      { id: 'REJECTED', label: t.smtpFilterRejected },
                      { id: 'QUEUED', label: t.smtpFilterQueued },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                        statusFilter === f.id
                          ? 'bg-[#ebf3fc] dark:bg-[#132b45] border-[#0f6cbd] dark:border-[#479ef5] text-[#0f6cbd] dark:text-[#62abf5]'
                          : 'border-[#e0e0e0] dark:border-[#2e2e2e] text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-2.5 pointer-events-none" />
                  <input
                    type="search"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder={t.smtpSearchPlaceholder}
                    aria-label={t.smtpSearchPlaceholder}
                    className="w-full sm:w-52 min-h-[34px] ps-8 pe-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs text-[#242424] dark:text-[#f5f5f5]"
                  />
                </div>
              </div>
            </div>

            {actionNotice && (
              <div className="mx-4 mt-2 p-2 rounded bg-[#ebf3fc] dark:bg-[#132b45] border border-[#0f6cbd] dark:border-[#479ef5] text-xs font-semibold text-[#0f6cbd] dark:text-[#62abf5] flex items-center justify-between gap-2">
                <span>{actionNotice}</span>
                <button
                  type="button"
                  onClick={() => setActionNotice(null)}
                  className="text-xs hover:underline cursor-pointer shrink-0"
                >
                  {t.quarantineDismissBtn}
                </button>
              </div>
            )}

            <div className="divide-y divide-[#ededed] dark:divide-[#292929] overflow-y-auto max-h-[540px]">
              {filteredDeliveries.length === 0 ? (
                <p className="py-6 text-xs text-center text-[#616161] dark:text-[#adadad]">
                  {t.emptyFolderTitle}
                </p>
              ) : (
                filteredDeliveries.map((d) => (
                  <div key={d.id} className="py-3 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        dir="ltr"
                        className={`font-mono font-semibold ${
                          d.status === 'QUARANTINED'
                            ? 'text-amber-700 dark:text-amber-400'
                            : d.status === 'REJECTED'
                              ? 'text-[#c50f1f] dark:text-rose-400'
                              : 'text-[#242424] dark:text-white'
                        }`}
                      >
                        {d.direction} · {d.status} ({d.smtpStatusCode})
                      </span>
                      <span className="tabular-nums text-[#616161] dark:text-[#adadad]">
                        {formatUtcTime(d.processedAt, locale)}
                      </span>
                    </div>
                    <p
                      dir="ltr"
                      className="text-xs font-mono text-[#424242] dark:text-[#d6d6d6] truncate text-start"
                    >
                      {d.senderAddress} → {d.recipientAddress}
                    </p>
                    <p dir="auto" className="text-xs text-[#616161] dark:text-[#adadad] text-start">
                      {d.diagnosticText}
                    </p>
                    {d.status === 'QUARANTINED' && d.messageId && (
                      <div className="flex items-center gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => handleReleaseDelivery(d.messageId!)}
                          className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#0f6cbd] hover:bg-[#115ea3] text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{t.quarantineReleaseBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectDelivery(d.messageId!)}
                          className="px-2 py-0.5 rounded text-[11px] font-semibold border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[#c50f1f] dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{t.quarantinePurgeShortBtn}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

