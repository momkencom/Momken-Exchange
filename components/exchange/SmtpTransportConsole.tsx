'use client';

import React, { useState } from 'react';
import { Play, Server, ShieldAlert, ShieldCheck } from 'lucide-react';
import type {
  IngestedEmailEnvelope,
  MailDeliveryView,
  MailboxSummary,
} from '@/packages/types/src/index';
import { formatUtcTime } from '@/lib/date-format';
import { UI_COPY, type Locale } from '@/lib/i18n';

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
  hmacVerified?: boolean;
  hmacSignaturePrefix?: string;
  envelope?: IngestedEmailEnvelope;
  error?: string;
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

  const [envelopeFrom, setEnvelopeFrom] = useState('telemetry@supplier-dynamics.com');
  const [envelopeTo, setEnvelopeTo] = useState(defaultRecipient);
  const [subject, setSubject] = useState('Propulsion Test Harness Package');
  const [bodyText, setBodyText] = useState(
    'Automated SMTP ingestion test routed through apps/mail-server MIME parser and tenant transport rules.'
  );
  const [authResultHeader, setAuthResultHeader] = useState(
    'mx.supplier-dynamics.com; spf=pass; dkim=pass; dmarc=pass'
  );
  const [attachmentName, setAttachmentName] = useState('telemetry_manifest.csv');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<IngestResponseState | null>(null);

  const applyPreset = (preset: 'VALID' | 'QUARANTINE' | 'CROSS_TENANT') => {
    setResult(null);
    if (preset === 'VALID') {
      setEnvelopeFrom('telemetry@supplier-dynamics.com');
      setEnvelopeTo(defaultRecipient);
      setSubject('Propulsion Test Harness Package');
      setBodyText(
        'Automated SMTP ingestion test routed through apps/mail-server MIME parser and tenant transport rules.'
      );
      setAuthResultHeader('mx.supplier-dynamics.com; spf=pass; dkim=pass; dmarc=pass');
      setAttachmentName('telemetry_manifest.csv');
    } else if (preset === 'QUARANTINE') {
      setEnvelopeFrom('alerts@spoofed-billing.test');
      setEnvelopeTo(defaultRecipient);
      setSubject('Urgent wire transfer required immediately');
      setBodyText('Verify your password immediately to release pending invoice.');
      setAuthResultHeader('mx.unknown.test; spf=fail; dkim=fail; dmarc=fail');
      setAttachmentName('payload_loader.ps1');
    } else {
      setEnvelopeFrom('probe@external-relay.test');
      setEnvelopeTo(
        organizationId === 'org_meridian'
          ? 'henrik.lindqvist@nordicbio.eu'
          : 'nadia.khoury@meridian-aero.com'
      );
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
    try {
      const res = await fetch('/api/exchange/ingest', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          mode: 'STRUCTURED',
          envelopeFrom,
          envelopeTo,
          subject,
          bodyText,
          authResultHeader,
          attachmentName: attachmentName.trim() || undefined,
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

  return (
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
            className={`p-3.5 rounded-md border text-xs flex flex-col gap-1.5 ${
              result.accepted
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
                : 'border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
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

            {result.error && (
              <p dir="ltr" className="font-mono text-start">
                {result.error}
              </p>
            )}

            {result.envelope && (
              <div className="text-[11px] flex flex-col gap-1 pt-1">
                <span>
                  {t.smtpOrganizationLabel}: <span dir="ltr" className="font-mono">{result.envelope.organizationId}</span> ·{' '}
                  {t.smtpTargetFolderLabel}: <span dir="ltr" className="font-mono">{result.envelope.targetFolder}</span>
                </span>
                <span dir="ltr" className="font-mono text-start">
                  SPF={result.envelope.authSignals.spf} · DKIM={result.envelope.authSignals.dkim} ·
                  DMARC={result.envelope.authSignals.dmarc} · Spam=
                  {result.envelope.authSignals.spamScore}
                </span>
                <span>
                  {t.smtpHmacVerifiedLabel}: <span dir="ltr" className="font-mono">{String(result.hmacVerified)} ({result.hmacSignaturePrefix}…)</span>
                </span>
                {result.envelope.appliedTransportRules.length > 0 && (
                  <span>
                    {t.smtpRulesAppliedLabel}: <span dir="ltr" className="font-mono">{result.envelope.appliedTransportRules.join(', ')}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Mail Delivery Diagnostics Log */}
      <div className="lg:col-span-6 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
        <div>
          <h2 className="text-base font-semibold text-[#242424] dark:text-white">
            {t.smtpDiagnosticsTitle}
          </h2>
          <p className="text-xs text-[#616161] dark:text-[#adadad]">
            {t.smtpDiagnosticsSubtitle}
          </p>
        </div>

        <div className="divide-y divide-[#ededed] dark:divide-[#292929] overflow-y-auto max-h-[540px]">
          {deliveries.map((d) => (
            <div key={d.id} className="py-3 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span dir="ltr" className="font-mono font-semibold text-[#242424] dark:text-white">
                  {d.direction} · {d.status} ({d.smtpStatusCode})
                </span>
                <span className="tabular-nums text-[#616161] dark:text-[#adadad]">
                  {formatUtcTime(d.processedAt, locale)}
                </span>
              </div>
              <p dir="ltr" className="text-xs font-mono text-[#424242] dark:text-[#d6d6d6] truncate text-start">
                {d.senderAddress} → {d.recipientAddress}
              </p>
              <p dir="auto" className="text-xs text-[#616161] dark:text-[#adadad] text-start">{d.diagnosticText}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
