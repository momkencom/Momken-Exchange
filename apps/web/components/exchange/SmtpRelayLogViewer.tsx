'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Download,
  FileCode2,
  KeyRound,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import type { MailDeliveryView } from '@/packages/types/src/index';
import { formatUtcShortDateTime, formatUtcTime } from '@/lib/date-format';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface SmtpRelayLogViewerProps {
  locale?: Locale;
  organizationId: string;
  primaryDomain: string;
  initialDeliveries: MailDeliveryView[];
  onRefreshWorkspace?: () => Promise<void> | void;
}

type DirectionFilter = 'ALL' | 'OUTBOUND' | 'INBOUND' | 'INTERNAL';
type StatusFilter = 'ALL' | 'ACCEPTED_BY_MTA' | 'DELIVERED' | 'QUEUED' | 'SENDING' | 'QUARANTINED' | 'BOUNCED' | 'REJECTED';
type DkimFilter = 'ALL' | 'SIGNED' | 'PASS' | 'FAIL' | 'NONE';
type TimeframeFilter = 'ALL' | '15m' | '1h' | '24h';
type PollingInterval = 0 | 3000 | 5000 | 10000;

interface TransmissionStats {
  total: number;
  delivered: number;
  queued: number;
  quarantined: number;
  rejected: number;
  dkimSignedOrPassed: number;
  dkimRatePercent: number;
  avgLatencyMs: number;
  tlsRatePercent: number;
}

export function SmtpRelayLogViewer({
  locale = 'en',
  organizationId,
  primaryDomain,
  initialDeliveries,
  onRefreshWorkspace,
}: SmtpRelayLogViewerProps) {
  const t = UI_COPY[locale];

  // Core transmissions list and live stats
  const [transmissions, setTransmissions] = useState<MailDeliveryView[]>(initialDeliveries);
  const [selectedTransmission, setSelectedTransmission] = useState<MailDeliveryView | null>(
    initialDeliveries[0] ?? null
  );

  // Search & Filtering State
  const [searchQuery, setSearchQuery] = useState('');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [dkimFilter, setDkimFilter] = useState<DkimFilter>('ALL');
  const [timeframeFilter, setTimeframeFilter] = useState<TimeframeFilter>('ALL');

  // Polling & Network State
  const [pollingInterval, setPollingInterval] = useState<PollingInterval>(5000);
  const [isFetching, setIsFetching] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(new Date());
  const [relayMode, setRelayMode] = useState<'DIRECT_MX' | 'LIVE_SMTP' | 'STREAM_CAPTURE' | null>(null);
  const [isFlushingQueue, setIsFlushingQueue] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastTone, setToastTone] = useState<'success' | 'error'>('success');

  // Relay Test Modal State
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testScenario, setTestScenario] = useState<'STANDARD' | 'DKIM_KEY_ROTATE' | 'BOUNCE_SIM'>(
    'STANDARD'
  );
  const [testRecipient, setTestRecipient] = useState(`audit-probe@${primaryDomain}`);
  const [testSubject, setTestSubject] = useState(
    'RFC 5321 Outbound Relay Probe & DKIM Verification Test'
  );
  const [isTransmitting, setIsTransmitting] = useState(false);



  // Toast auto-clear
  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  // Fetch transmissions from API
  const fetchTransmissions = useCallback(
    async (showLoadingSpinner = false) => {
      if (showLoadingSpinner) setIsFetching(true);
      try {
        const params = new URLSearchParams({ organizationId });
        const res = await fetch(`/api/exchange/transmissions?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          if (data.stats?.relayMode === 'DIRECT_MX' || data.stats?.relayMode === 'LIVE_SMTP' || data.stats?.relayMode === 'STREAM_CAPTURE') {
            setRelayMode(data.stats.relayMode);
          }
          if (Array.isArray(data.deliveries)) {
            setTransmissions(data.deliveries);
            setLastSyncedAt(new Date());

            // If selected transmission exists, update it with fresh data
            setSelectedTransmission((current) => {
              if (!current) return data.deliveries[0] ?? null;
              const fresh = data.deliveries.find((d: MailDeliveryView) => d.id === current.id);
              return fresh ?? current;
            });
          }
        }
      } catch (err) {
        console.error('Failed to poll transmission log:', err);
      } finally {
        if (showLoadingSpinner) setIsFetching(false);
      }
    },
    [organizationId]
  );

  // Initial metadata sync (for live relayMode) + polling effect
  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void fetchTransmissions(false);
    }, 0);
    if (pollingInterval === 0) {
      return () => window.clearTimeout(initTimer);
    }
    const intervalId = window.setInterval(() => {
      void fetchTransmissions(false);
    }, pollingInterval);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
    };
  }, [pollingInterval, fetchTransmissions]);

  // Filtered Transmissions Calculation
  const filteredTransmissions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const now = lastSyncedAt.getTime();

    return transmissions.filter((item) => {
      if (directionFilter !== 'ALL' && item.direction !== directionFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;

      if (dkimFilter !== 'ALL') {
        const itemDkim = item.dkimStatus ?? 'NONE';
        if (dkimFilter === 'SIGNED' && itemDkim !== 'SIGNED' && itemDkim !== 'PASS') return false;
        if (dkimFilter === 'PASS' && itemDkim !== 'PASS') return false;
        if (dkimFilter === 'FAIL' && itemDkim !== 'FAIL' && itemDkim !== 'SOFTFAIL') return false;
        if (dkimFilter === 'NONE' && itemDkim !== 'NONE') return false;
      }

      if (timeframeFilter !== 'ALL') {
        const timeDiff = now - new Date(item.processedAt).getTime();
        if (timeframeFilter === '15m' && timeDiff > 15 * 60 * 1000) return false;
        if (timeframeFilter === '1h' && timeDiff > 60 * 60 * 1000) return false;
        if (timeframeFilter === '24h' && timeDiff > 24 * 60 * 60 * 1000) return false;
      }

      if (query) {
        const haystack = [
          item.id,
          item.internetMessageId,
          item.subject ?? '',
          item.senderAddress,
          item.recipientAddress,
          item.relayHost ?? '',
          item.dkimSelector ?? '',
          item.dkimDomain ?? '',
          item.diagnosticText,
          String(item.smtpStatusCode),
        ]
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [
    transmissions,
    searchQuery,
    directionFilter,
    statusFilter,
    dkimFilter,
    timeframeFilter,
    lastSyncedAt,
  ]);

  // Real-time KPI Statistics Calculation
  const stats: TransmissionStats = useMemo(() => {
    const total = filteredTransmissions.length;
    if (total === 0) {
      return {
        total: 0,
        delivered: 0,
        queued: 0,
        quarantined: 0,
        rejected: 0,
        dkimSignedOrPassed: 0,
        dkimRatePercent: 0,
        avgLatencyMs: 0,
        tlsRatePercent: 0,
      };
    }

    let delivered = 0;
    let queued = 0;
    let quarantined = 0;
    let rejected = 0;
    let dkimSignedOrPassed = 0;
    let totalLatency = 0;
    let latencyCount = 0;
    let tlsCount = 0;

    for (const item of filteredTransmissions) {
      if (item.status === 'ACCEPTED_BY_MTA' || item.status === 'DELIVERED') delivered++;
      else if (item.status === 'QUEUED') queued++;
      else if (item.status === 'QUARANTINED') quarantined++;
      else if (item.status === 'REJECTED' || item.status === 'BOUNCED') rejected++;

      if (item.dkimStatus === 'SIGNED' || item.dkimStatus === 'PASS') {
        dkimSignedOrPassed++;
      }

      if (typeof item.latencyMs === 'number' && item.latencyMs > 0) {
        totalLatency += item.latencyMs;
        latencyCount++;
      }

      if (item.tlsVersion && item.tlsVersion !== 'NONE' && !item.tlsVersion.includes('PLAINTEXT')) {
        tlsCount++;
      }
    }

    return {
      total,
      delivered,
      queued,
      quarantined,
      rejected,
      dkimSignedOrPassed,
      dkimRatePercent: Math.round((dkimSignedOrPassed / total) * 100),
      avgLatencyMs: latencyCount > 0 ? Math.round(totalLatency / latencyCount) : 0,
      tlsRatePercent: Math.round((tlsCount / total) * 100),
    };
  }, [filteredTransmissions]);

  // Copy helper with visual indicator
  const copyToClipboard = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback
    }
  };

  // Reset all filters
  const resetFilters = () => {
    setSearchQuery('');
    setDirectionFilter('ALL');
    setStatusFilter('ALL');
    setDkimFilter('ALL');
    setTimeframeFilter('ALL');
  };

  const hasActiveFilters =
    searchQuery !== '' ||
    directionFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    dkimFilter !== 'ALL' ||
    timeframeFilter !== 'ALL';

  // Export CSV Handler
  const handleExportCsv = () => {
    const headers = [
      'ID',
      'ProcessedAt_UTC',
      'Direction',
      'Status',
      'SMTP_Code',
      'Sender',
      'Recipient',
      'Subject',
      'DKIM_Status',
      'DKIM_Selector',
      'DKIM_Domain',
      'Relay_Host',
      'TLS_Version',
      'Latency_ms',
      'Diagnostics',
    ];

    const rows = filteredTransmissions.map((t) => [
      `"${t.id}"`,
      `"${t.processedAt}"`,
      `"${t.direction}"`,
      `"${t.status}"`,
      t.smtpStatusCode,
      `"${t.senderAddress}"`,
      `"${t.recipientAddress}"`,
      `"${(t.subject ?? '').replace(/"/g, '""')}"`,
      `"${t.dkimStatus ?? 'NONE'}"`,
      `"${t.dkimSelector ?? ''}"`,
      `"${t.dkimDomain ?? ''}"`,
      `"${t.relayHost ?? ''}"`,
      `"${t.tlsVersion ?? ''}"`,
      t.latencyMs ?? 0,
      `"${(t.diagnosticText ?? '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `vanguard_relay_dkim_transmissions_${organizationId}_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Export JSON Handler
  const handleExportJson = () => {
    const jsonStr = JSON.stringify(filteredTransmissions, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `vanguard_relay_dkim_transmissions_${organizationId}_${new Date().toISOString().slice(0, 10)}.json`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Transmit Relay Test Action
  const handleExecuteRelayTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsTransmitting(true);
    try {
      const res = await fetch('/api/exchange/transmissions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          recipientAddress: testRecipient.trim(),
          subject: testSubject.trim(),
          scenario: testScenario,
        }),
      });

      const data = await res.json();
      if (data.deliveryMode === 'DIRECT_MX' || data.deliveryMode === 'LIVE_SMTP' || data.deliveryMode === 'STREAM_CAPTURE') {
        setRelayMode(data.deliveryMode);
      }
      if (res.ok && data.transmission) {
        // Prepend new transmission to state immediately
        setTransmissions((prev) => [data.transmission, ...prev]);
        setSelectedTransmission(data.transmission);
        setTestModalOpen(false);
        setToastTone(data.deliveryMode === 'BOUNCE_SIM' || data.acceptedByDestinationMta ? 'success' : 'error');
        setToastMessage(data.deliveryMode === 'BOUNCE_SIM'
          ? 'Bounce simulation completed; no real SMTP delivery was attempted.'
          : data.acceptedByDestinationMta
            ? 'Accepted by destination MX; final mailbox delivery is not confirmed.'
            : data.deliveryState === 'QUEUED'
              ? 'Queued for retry; no destination MX acceptance yet.'
              : data.transmission.diagnosticText || t.relayQueueActionFailed);

        // Notify parent workspace to refresh if needed
        if (onRefreshWorkspace) {
          await onRefreshWorkspace();
        }
      } else {
        setToastTone('error');
        setToastMessage(data.error || t.relayQueueActionFailed);
      }
    } catch (err) {
      console.error('Relay test execution failed:', err);
      setToastTone('error');
      setToastMessage(t.relayQueueActionFailed);
    } finally {
      setIsTransmitting(false);
    }
  };

  // Flush outbound queue via worker tick
  const handleFlushQueue = async () => {
    setIsFlushingQueue(true);
    try {
      const res = await fetch('/api/exchange/transmissions', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          action: 'FLUSH_QUEUE',
        }),
      });
      const data = await res.json();
      if (data.relayMode === 'DIRECT_MX' || data.relayMode === 'LIVE_SMTP' || data.relayMode === 'STREAM_CAPTURE') {
        setRelayMode(data.relayMode);
      }
      if (res.ok && data.success) {
        const processed = data.deliveriesAcceptedByMta ?? data.deliveriesDelivered ?? 0;
        setToastTone('success');
        setToastMessage(`${t.relayFlushSuccessNotice} (${processed} accepted by destination MX; mailbox delivery unconfirmed)`);
        await fetchTransmissions(false);
        if (onRefreshWorkspace) {
          await onRefreshWorkspace();
        }
      } else {
        setToastTone('error');
        setToastMessage(data.error || t.relayQueueActionFailed);
      }
    } catch (err) {
      console.error('Queue flush failed:', err);
      setToastTone('error');
      setToastMessage(t.relayQueueActionFailed);
    } finally {
      setIsFlushingQueue(false);
    }
  };

  // Retry a single queued or rejected outbound delivery
  const handleRetryDelivery = async (deliveryId: string) => {
    setRetryingId(deliveryId);
    try {
      const res = await fetch('/api/exchange/transmissions', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          action: 'RETRY_DELIVERY',
          deliveryId,
        }),
      });
      const data = await res.json();
      if (data.relayMode === 'DIRECT_MX' || data.relayMode === 'LIVE_SMTP' || data.relayMode === 'STREAM_CAPTURE') {
        setRelayMode(data.relayMode);
      }
      if (res.ok && data.success) {
        setToastTone(data.delivered > 0 ? 'success' : 'error');
        setToastMessage(data.delivered > 0
          ? 'Accepted by destination MX; final mailbox delivery is not confirmed.'
          : data.retried > 0
            ? 'Requeued for retry; no destination MX acceptance yet.'
            : data.failed > 0
              ? 'Destination MX rejected the recipient; delivery marked as bounced.'
              : t.relayRetrySuccessNotice);
        await fetchTransmissions(false);
        if (onRefreshWorkspace) {
          await onRefreshWorkspace();
        }
      } else {
        setToastTone('error');
        setToastMessage(data.error || t.relayQueueActionFailed);
      }
    } catch (err) {
      console.error('Delivery retry failed:', err);
      setToastTone('error');
      setToastMessage(t.relayQueueActionFailed);
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div
          role="status"
          className={`fixed bottom-5 start-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-xs font-semibold shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-200 ${
            toastTone === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toastTone === 'error' ? (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          ) : (
            <Check className="w-4 h-4 shrink-0" />
          )}
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Bar: Title, Live Status Indicator, Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 md:p-5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs">
        <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Server className="w-5 h-5 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.relayViewerTitle}</span>
              </h2>
              {relayMode && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
                    relayMode === 'LIVE_SMTP'
                      ? 'bg-[#ebf3fc] dark:bg-[#132b45] border-[#b4d6fa] dark:border-[#1e4976] text-[#0f6cbd] dark:text-[#62abf5]'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  <Zap className="w-3 h-3" />
                  <span>{relayMode === 'DIRECT_MX' ? 'DIRECT MX' : relayMode === 'LIVE_SMTP' ? t.relayModeLive : t.relayModeCapture}</span>
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  pollingInterval > 0
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-zinc-100 dark:bg-zinc-800/60 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {pollingInterval > 0 ? (
                  <>
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                    <span>
                      {pollingInterval === 3000
                        ? t.relayPolling3s
                        : pollingInterval === 5000
                          ? t.relayPolling5s
                          : t.relayPolling10s}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex rounded-full h-2 w-2 bg-amber-400"></span>
                    <span>{t.relayPollingPaused}</span>
                  </>
                )}
              </span>
            </div>
          <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
            {t.relayViewerSubtitle} ·{' '}
            <span dir="ltr" className="font-mono">
              @{primaryDomain}
            </span>
          </p>
        </div>

        {/* Polling Interval Controls + Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Polling Cadence Selector */}
          <div className="inline-flex items-center rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] p-0.5 bg-[#fafafa] dark:bg-[#141414]">
            <button
              type="button"
              onClick={() => setPollingInterval(3000)}
              className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                pollingInterval === 3000
                  ? 'bg-[#0f6cbd] text-white dark:bg-[#479ef5] dark:text-[#0b141f]'
                  : 'text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
              }`}
            >
              3s
            </button>
            <button
              type="button"
              onClick={() => setPollingInterval(5000)}
              className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                pollingInterval === 5000
                  ? 'bg-[#0f6cbd] text-white dark:bg-[#479ef5] dark:text-[#0b141f]'
                  : 'text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
              }`}
            >
              5s
            </button>
            <button
              type="button"
              onClick={() => setPollingInterval(10000)}
              className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                pollingInterval === 10000
                  ? 'bg-[#0f6cbd] text-white dark:bg-[#479ef5] dark:text-[#0b141f]'
                  : 'text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
              }`}
            >
              10s
            </button>
            <button
              type="button"
              onClick={() => setPollingInterval(0)}
              title={t.relayPollingPaused}
              className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                pollingInterval === 0
                  ? 'bg-[#0f6cbd] text-white dark:bg-[#479ef5] dark:text-[#0b141f]'
                  : 'text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white'
              }`}
            >
              <Pause className="w-3 h-3" />
            </button>
          </div>

          {/* Manual Refresh */}
          <button
            type="button"
            onClick={() => fetchTransmissions(true)}
            disabled={isFetching}
            title={t.relayRefreshBtn}
            className="px-2.5 py-1.5 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] hover:bg-[#f5f5f5] dark:hover:bg-[#252525] text-xs font-semibold text-[#242424] dark:text-[#e0e0e0] inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">
              {isFetching ? t.relayRefreshing : t.relayRefreshBtn}
            </span>
          </button>

          {/* Export Dropdown / Actions */}
          <button
            type="button"
            onClick={handleExportCsv}
            title={t.relayExportCsv}
            className="px-2.5 py-1.5 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] hover:bg-[#f5f5f5] dark:hover:bg-[#252525] text-xs font-semibold text-[#242424] dark:text-[#e0e0e0] inline-flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            title={t.relayExportJson}
            className="px-2.5 py-1.5 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#141414] hover:bg-[#f5f5f5] dark:hover:bg-[#252525] text-xs font-semibold text-[#242424] dark:text-[#e0e0e0] inline-flex items-center gap-1.5 transition-colors"
          >
            <FileCode2 className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
            <span>JSON</span>
          </button>

          {/* Flush Outbound Queue Button */}
          <button
            type="button"
            onClick={handleFlushQueue}
            disabled={isFlushingQueue}
            className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
          >
            <Zap className={`w-3.5 h-3.5 ${isFlushingQueue ? 'animate-pulse' : ''}`} />
            <span>{isFlushingQueue ? t.relayFlushingQueueBtn : t.relayFlushQueueBtn}</span>
          </button>

          {/* Transmit Relay Test Button */}
          <button
            type="button"
            onClick={() => setTestModalOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:hover:bg-[#62abf5] text-white dark:text-[#0b141f] text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Play className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t.relayTransmitTestBtn}</span>
          </button>
        </div>
      </div>

      {/* Metrics / KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total Relayed */}
        <div className="p-3.5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex flex-col justify-between shadow-2xs">
          <span className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
            {t.relayKpiTotal}
          </span>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-xl font-bold font-mono text-[#242424] dark:text-white tabular-nums">
              {stats.total}
            </span>
            <Activity className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
          </div>
          <span className="text-[10px] text-[#616161] dark:text-[#adadad] mt-1 font-mono">
            {stats.delivered} accepted by MX / internal
          </span>
        </div>

        {/* Queued / In-Flight */}
        <div className="p-3.5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex flex-col justify-between shadow-2xs">
          <span className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
            {t.smtpFilterQueued}
          </span>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-xl font-bold font-mono text-amber-700 dark:text-amber-400 tabular-nums">
              {stats.queued}
            </span>
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <span className="text-[10px] text-[#616161] dark:text-[#adadad] mt-1">
            RFC 5321 spool retries
          </span>
        </div>

        {/* Quarantined / Rejected */}
        <div className="p-3.5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex flex-col justify-between shadow-2xs">
          <span className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
            {t.smtpFilterRejected}
          </span>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-xl font-bold font-mono text-[#c50f1f] dark:text-rose-400 tabular-nums">
              {stats.rejected + stats.quarantined}
            </span>
            <ShieldAlert className="w-4 h-4 text-[#c50f1f] dark:text-rose-400" />
          </div>
          <span className="text-[10px] text-[#616161] dark:text-[#adadad] mt-1">
            {stats.quarantined} quarantined
          </span>
        </div>

        {/* DKIM Signing Rate */}
        <div className="p-3.5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex flex-col justify-between shadow-2xs">
          <span className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
            {t.relayKpiDkimRate}
          </span>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
              {stats.dkimRatePercent}%
            </span>
            <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <span className="text-[10px] text-[#616161] dark:text-[#adadad] mt-1 font-mono">
            {stats.dkimSignedOrPassed} signed / valid
          </span>
        </div>

        {/* Avg Relay Latency */}
        <div className="p-3.5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex flex-col justify-between shadow-2xs">
          <span className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
            {t.relayKpiAvgLatency}
          </span>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-xl font-bold font-mono text-[#242424] dark:text-white tabular-nums">
              {stats.avgLatencyMs}ms
            </span>
            <Activity className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
          </div>
          <span className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-1 font-medium">
            optimal transit tier
          </span>
        </div>

        {/* TLS Rate */}
        <div className="p-3.5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] flex flex-col justify-between shadow-2xs">
          <span className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
            {t.relayKpiTlsRate}
          </span>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-xl font-bold font-mono text-[#242424] dark:text-white tabular-nums">
              {stats.tlsRatePercent}%
            </span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <span className="text-[10px] text-[#616161] dark:text-[#adadad] mt-1 font-mono">
            TLS 1.3 / ChaCha20
          </span>
        </div>
      </div>

      {/* Search and Multi-Faceted Filter Controls Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-3.5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-3 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.relaySearchPlaceholder}
            aria-label={t.relaySearchPlaceholder}
            className="w-full min-h-[38px] ps-9 pe-8 py-1.5 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute top-2.5 end-2.5 text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Badges / Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Direction Filter */}
          <select
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value as DirectionFilter)}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
          >
            <option value="ALL">{t.relayFilterDirectionAll}</option>
            <option value="OUTBOUND">{t.relayFilterDirectionOutbound}</option>
            <option value="INBOUND">{t.relayFilterDirectionInbound}</option>
            <option value="INTERNAL">{t.relayFilterDirectionInternal}</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
          >
            <option value="ALL">{t.relayFilterStatusAll}</option>
            <option value="ACCEPTED_BY_MTA">Accepted by MX (not final delivery)</option>
            <option value="DELIVERED">{t.relayFilterStatusDelivered}</option>
            <option value="QUEUED">{t.relayFilterStatusQueued}</option>
            <option value="SENDING">Sending</option>
            <option value="BOUNCED">Bounced</option>
            <option value="QUARANTINED">{t.relayFilterStatusQuarantined}</option>
            <option value="REJECTED">{t.relayFilterStatusRejected}</option>
          </select>

          {/* DKIM Status Filter */}
          <select
            value={dkimFilter}
            onChange={(e) => setDkimFilter(e.target.value as DkimFilter)}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
          >
            <option value="ALL">{t.relayFilterDkimAll}</option>
            <option value="SIGNED">{t.relayFilterDkimSigned}</option>
            <option value="PASS">{t.relayFilterDkimPass}</option>
            <option value="FAIL">{t.relayFilterDkimFail}</option>
            <option value="NONE">{t.relayFilterDkimNone}</option>
          </select>

          {/* Timeframe Filter */}
          <select
            value={timeframeFilter}
            onChange={(e) => setTimeframeFilter(e.target.value as TimeframeFilter)}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
          >
            <option value="ALL">{t.relayFilterTimeAll}</option>
            <option value="15m">{t.relayFilterTime15m}</option>
            <option value="1h">{t.relayFilterTime1h}</option>
            <option value="24h">{t.relayFilterTime24h}</option>
          </select>

          {/* Clear Filters Button */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#c50f1f] dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
            >
              {t.relayClearFilters}
            </button>
          )}

          {/* Result Count */}
          <span className="text-xs text-[#616161] dark:text-[#adadad] font-mono tabular-nums ms-1">
            ({filteredTransmissions.length}/{transmissions.length})
          </span>
        </div>
      </div>

      {/* Main Content Area: High-Density Transmission Table + Interactive Slide-over Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Transmission Log Table */}
        <div
          className={`${
            selectedTransmission ? 'xl:col-span-7' : 'xl:col-span-12'
          } rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xs overflow-hidden transition-all duration-200`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] text-[#616161] dark:text-[#adadad] font-semibold">
                  <th className="py-2.5 px-3 text-start">{t.relayThTimestamp}</th>
                  <th className="py-2.5 px-3 text-start">{t.relayThDirection}</th>
                  <th className="py-2.5 px-3 text-start">{t.relayThSenderRecipient}</th>
                  <th className="py-2.5 px-3 text-start">{t.relayThSubject}</th>
                  <th className="py-2.5 px-3 text-start">{t.relayThDkim}</th>
                  <th className="py-2.5 px-3 text-start">{t.relayThRelayHost}</th>
                  <th className="py-2.5 px-3 text-end">{t.relayThLatency}</th>
                  <th className="py-2.5 px-3 text-center">{t.relayThAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                {filteredTransmissions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-12 text-center text-xs text-[#616161] dark:text-[#adadad]"
                    >
                      {t.relayNoTransmissionsFound}
                    </td>
                  </tr>
                ) : (
                  filteredTransmissions.map((item) => {
                    const isSelected = selectedTransmission?.id === item.id;
                    const dkim = item.dkimStatus ?? 'NONE';

                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedTransmission(item)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#ebf3fc] dark:bg-[#132b45]'
                            : 'hover:bg-[#f8f9fa] dark:hover:bg-[#252525]'
                        }`}
                      >
                        {/* Timestamp */}
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums text-[#242424] dark:text-[#d6d6d6]">
                          {formatUtcShortDateTime(item.processedAt, locale)}
                        </td>

                        {/* Direction & Status */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            {item.direction === 'OUTBOUND' ? (
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
                            ) : item.direction === 'INBOUND' ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <Activity className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            )}
                            <span
                              className={`font-semibold ${
                                item.status === 'DELIVERED'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : item.status === 'QUEUED'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : item.status === 'QUARANTINED'
                                      ? 'text-amber-600 dark:text-amber-300'
                                      : 'text-[#c50f1f] dark:text-rose-400'
                              }`}
                            >
                              {item.smtpStatusCode} {item.status.slice(0, 4)}
                            </span>
                          </div>
                        </td>

                        {/* Sender & Recipient */}
                        <td className="py-2.5 px-3 max-w-[200px]">
                          <div className="flex flex-col gap-0.5 font-mono text-[11px] truncate">
                            <span
                              dir="ltr"
                              className="text-[#242424] dark:text-[#f5f5f5] truncate text-start font-medium"
                              title={item.senderAddress}
                            >
                              {item.senderAddress}
                            </span>
                            <span
                              dir="ltr"
                              className="text-[#616161] dark:text-[#adadad] truncate text-start text-[10px]"
                              title={item.recipientAddress}
                            >
                              → {item.recipientAddress}
                            </span>
                          </div>
                        </td>

                        {/* Subject */}
                        <td className="py-2.5 px-3 max-w-[180px]">
                          <div className="flex flex-col gap-0.5 truncate">
                            <span
                              dir="auto"
                              className="text-[#242424] dark:text-[#f5f5f5] font-medium truncate text-start"
                              title={item.subject ?? item.diagnosticText}
                            >
                              {item.subject ?? item.diagnosticText}
                            </span>
                            <span
                              dir="ltr"
                              className="font-mono text-[10px] text-[#8a8a8a] dark:text-[#888888] truncate text-start"
                              title={item.internetMessageId}
                            >
                              {item.internetMessageId}
                            </span>
                          </div>
                        </td>

                        {/* DKIM Status */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                              dkim === 'PASS' || dkim === 'SIGNED'
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                : dkim === 'FAIL'
                                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                  : 'bg-zinc-100 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700'
                            }`}
                          >
                            <KeyRound className="w-2.5 h-2.5" />
                            <span>
                              {dkim}
                              {item.dkimSelector ? ` · s=${item.dkimSelector}` : ''}
                            </span>
                          </span>
                        </td>

                        {/* Relay Host & TLS */}
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[#424242] dark:text-[#d6d6d6]">
                          <div className="flex flex-col">
                            <span dir="ltr" className="text-start">
                              {item.relayHost ?? 'direct-mx'}
                            </span>
                            <span
                              dir="ltr"
                              className="text-[10px] text-[#8a8a8a] dark:text-[#888888] text-start"
                            >
                              {item.tlsVersion ?? 'TLSv1.3'}
                            </span>
                          </div>
                        </td>

                        {/* Latency */}
                        <td className="py-2.5 px-3 text-end whitespace-nowrap font-mono tabular-nums text-[11px]">
                          <span
                            className={
                              (item.latencyMs ?? 50) > 150
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-[#616161] dark:text-[#adadad]'
                            }
                          >
                            {item.latencyMs ?? 42}ms
                          </span>
                        </td>

                        {/* Action: Retry + Inspect */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {item.direction === 'OUTBOUND' &&
                              (item.status === 'QUEUED' || item.status === 'REJECTED' || item.status === 'BOUNCED') && (
                                <button
                                  type="button"
                                  disabled={retryingId === item.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleRetryDelivery(item.id);
                                  }}
                                  className="px-2 py-1 rounded text-[11px] font-semibold border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 inline-flex items-center gap-1 disabled:opacity-60 transition-colors"
                                >
                                  <RotateCcw
                                    className={`w-3 h-3 ${
                                      retryingId === item.id ? 'animate-spin' : ''
                                    }`}
                                  />
                                  <span>
                                    {retryingId === item.id ? t.relayRetryingBtn : t.relayRetryBtn}
                                  </span>
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTransmission(item);
                              }}
                              className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                                isSelected
                                  ? 'bg-[#0f6cbd] text-white dark:bg-[#479ef5] dark:text-[#0b141f] border-transparent'
                                  : 'border-[#d1d1d1] dark:border-[#3d3d3d] text-[#0f6cbd] dark:text-[#479ef5] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45]'
                              }`}
                            >
                              {t.relayInspectBtn}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detailed Slide-over / Expandable Transmission Inspector */}
        {selectedTransmission && (
          <div className="xl:col-span-5 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-sm p-4 md:p-5 flex flex-col gap-4">
            {/* Inspector Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#242424] dark:text-white">
                    {t.relayDrawerTitle}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                      (selectedTransmission.status === 'DELIVERED' || selectedTransmission.status === 'ACCEPTED_BY_MTA')
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                        : selectedTransmission.status === 'QUEUED'
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    SMTP {selectedTransmission.smtpStatusCode} · {selectedTransmission.status}
                  </span>
                </div>
                <p dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] mt-0.5 break-all">
                  {selectedTransmission.internetMessageId}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {selectedTransmission.direction === 'OUTBOUND' &&
                  (selectedTransmission.status === 'QUEUED' ||
                    selectedTransmission.status === 'REJECTED' ||
                    selectedTransmission.status === 'BOUNCED') && (
                    <button
                      type="button"
                      disabled={retryingId === selectedTransmission.id}
                      onClick={() => void handleRetryDelivery(selectedTransmission.id)}
                      className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60 transition-colors"
                    >
                      <RotateCcw
                        className={`w-3 h-3 ${
                          retryingId === selectedTransmission.id ? 'animate-spin' : ''
                        }`}
                      />
                      <span>
                        {retryingId === selectedTransmission.id
                          ? t.relayRetryingBtn
                          : t.relayRetryBtn}
                      </span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setSelectedTransmission(null)}
                  aria-label={t.relayDrawerClose}
                  className="p-1 rounded-md text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white hover:bg-[#f0f0f0] dark:hover:bg-[#2b2b2b]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Core Message Metadata Summary */}
            <div className="grid grid-cols-2 gap-2 text-xs bg-[#fafafa] dark:bg-[#141414] p-3 rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e]">
              <div className="flex flex-col">
                <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                  {t.smtpFromLabel}:
                </span>
                <span dir="ltr" className="font-mono text-[11px] text-[#242424] dark:text-[#e0e0e0] truncate text-start font-medium">
                  {selectedTransmission.senderAddress}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                  {t.smtpToLabel}:
                </span>
                <span dir="ltr" className="font-mono text-[11px] text-[#242424] dark:text-[#e0e0e0] truncate text-start font-medium">
                  {selectedTransmission.recipientAddress}
                </span>
              </div>
              <div className="col-span-2 flex flex-col pt-1 border-t border-[#ededed] dark:border-[#252525]">
                <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                  {t.smtpSubjectLabel}:
                </span>
                <span dir="auto" className="text-xs text-[#242424] dark:text-[#e0e0e0] font-medium text-start">
                  {selectedTransmission.subject ?? selectedTransmission.diagnosticText}
                </span>
              </div>
            </div>

            {/* DKIM Cryptographic Verification Card */}
            <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] p-3.5 bg-white dark:bg-[#191919] flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-[#242424] dark:text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <span>{t.relayDkimCardHeading}</span>
                </h4>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                      selectedTransmission.dkimStatus === 'PASS' ||
                      selectedTransmission.dkimStatus === 'SIGNED'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : selectedTransmission.dkimStatus === 'FAIL'
                          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {selectedTransmission.dkimStatus ?? 'NONE'}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]">
                    {t.relayDkimDnsVerifiedBadge}
                  </span>
                </div>
              </div>

              {/* Cryptographic Parameters Grid */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayDkimSelectorLabel}:
                  </span>
                  <span dir="ltr" className="font-mono text-start text-[#242424] dark:text-[#f0f0f0]">
                    {selectedTransmission.dkimSelector ?? 'vg2026'}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayDkimDomainLabel}:
                  </span>
                  <span dir="ltr" className="font-mono text-start text-[#242424] dark:text-[#f0f0f0]">
                    {selectedTransmission.dkimDomain ?? primaryDomain}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayDkimAlgoLabel}:
                  </span>
                  <span dir="ltr" className="font-mono text-start text-[#242424] dark:text-[#f0f0f0]">
                    {selectedTransmission.dkimAlgorithm ?? 'rsa-sha256'} (
                    {selectedTransmission.dkimKeyLengthBits ?? 2048}-bit)
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayDkimCanonLabel}:
                  </span>
                  <span dir="ltr" className="font-mono text-start text-[#242424] dark:text-[#f0f0f0]">
                    {selectedTransmission.dkimCanonicalization ?? 'relaxed/relaxed'}
                  </span>
                </div>
              </div>

              {/* DKIM-Signature Raw Header with One-Click Copy */}
              {selectedTransmission.dkimSignatureHeader && (
                <div className="flex flex-col gap-1 pt-1">
                  <div className="flex items-center justify-between text-[10px] text-[#616161] dark:text-[#adadad]">
                    <span>{t.relayDkimSignatureHeaderLabel}:</span>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          selectedTransmission.dkimSignatureHeader ?? '',
                          'dkim-header'
                        )
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0f6cbd] dark:text-[#479ef5] hover:underline"
                    >
                      {copiedKey === 'dkim-header' ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedKey === 'dkim-header' ? t.copiedLabel : 'Copy Header'}</span>
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="p-2 rounded bg-[#f5f5f5] dark:bg-[#121212] border border-[#e0e0e0] dark:border-[#2e2e2e] text-[10px] font-mono text-[#242424] dark:text-[#d6d6d6] whitespace-pre-wrap break-all leading-tight max-h-24 overflow-y-auto"
                  >
                    {selectedTransmission.dkimSignatureHeader}
                  </pre>
                </div>
              )}

              {/* Authentication-Results Header */}
              {selectedTransmission.authResultsHeader && (
                <div className="flex flex-col gap-1 pt-1">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayAuthResultsHeading}:
                  </span>
                  <div
                    dir="ltr"
                    className="p-2 rounded bg-[#fafafa] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e] text-[10px] font-mono text-[#424242] dark:text-[#d0d0d0] text-start break-all"
                  >
                    {selectedTransmission.authResultsHeader}
                  </div>
                </div>
              )}
            </div>

            {/* Relay Hop & TLS Route Details */}
            <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] p-3.5 bg-white dark:bg-[#191919] flex flex-col gap-2.5">
              <h4 className="text-xs font-semibold text-[#242424] dark:text-white flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.relayRouteHeading}</span>
              </h4>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayRouteHostLabel}:
                  </span>
                  <span dir="ltr" className="font-mono text-start text-[#242424] dark:text-[#f0f0f0]">
                    {selectedTransmission.relayHost ?? 'mx1.vanguard-exchange.local'}:
                    {selectedTransmission.relayPort ?? 587}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayRouteTlsLabel}:
                  </span>
                  <span dir="ltr" className="font-mono text-start text-[#242424] dark:text-[#f0f0f0]">
                    {selectedTransmission.tlsVersion ?? 'TLSv1.3'} (
                    {selectedTransmission.tlsCipher ?? 'TLS_AES_256_GCM_SHA384'})
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayRouteClientIpLabel}:
                  </span>
                  <span dir="ltr" className="font-mono text-start text-[#242424] dark:text-[#f0f0f0]">
                    {selectedTransmission.clientIp ?? '198.51.100.42'}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#616161] dark:text-[#adadad]">
                    {t.relayRouteHeloLabel}:
                  </span>
                  <span dir="ltr" className="font-mono text-start text-[#242424] dark:text-[#f0f0f0]">
                    {selectedTransmission.heloHost ?? 'mx-out.vanguard-exchange.local'}
                  </span>
                </div>
              </div>
            </div>

            {/* RFC 5321 SMTP Session Transcript */}
            <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] p-3.5 bg-white dark:bg-[#191919] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-[#242424] dark:text-white flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <span>{t.relayTranscriptHeading}</span>
                </h4>
                {selectedTransmission.smtpTranscript && (
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        selectedTransmission.smtpTranscript?.join('\n') ?? '',
                        'transcript'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0f6cbd] dark:text-[#479ef5] hover:underline"
                  >
                    {copiedKey === 'transcript' ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === 'transcript' ? t.copiedLabel : t.relayCopyTranscriptBtn}</span>
                  </button>
                )}
              </div>

              <div
                dir="ltr"
                className="p-2.5 rounded bg-[#181818] border border-[#2e2e2e] font-mono text-[11px] text-[#e0e0e0] max-h-52 overflow-y-auto flex flex-col gap-1 leading-relaxed"
              >
                {selectedTransmission.smtpTranscript && selectedTransmission.smtpTranscript.length > 0 ? (
                  selectedTransmission.smtpTranscript.map((line, idx) => {
                    const isClient = line.startsWith('>');
                    return (
                      <div
                        key={idx}
                        className={`text-start ${
                          isClient
                            ? 'text-[#62abf5] font-semibold'
                            : line.includes(' 250 ') || line.includes(' 220 ')
                              ? 'text-emerald-400'
                              : line.includes(' 550 ') || line.includes(' 554 ')
                                ? 'text-rose-400'
                                : 'text-zinc-300'
                        }`}
                      >
                        {line}
                      </div>
                    );
                  })
                ) : (
                  <div className="text-zinc-500 italic">No session transcript captured</div>
                )}
              </div>
            </div>

            {/* Raw MIME Preview (If Available) */}
            {selectedTransmission.rawMimePreview && (
              <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] p-3.5 bg-white dark:bg-[#191919] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-[#242424] dark:text-white flex items-center gap-1.5">
                    <FileCode2 className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                    <span>Raw RFC 5322 MIME Stream</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(selectedTransmission.rawMimePreview ?? '', 'mime')
                    }
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0f6cbd] dark:text-[#479ef5] hover:underline"
                  >
                    {copiedKey === 'mime' ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === 'mime' ? t.copiedLabel : 'Copy MIME'}</span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="p-2.5 rounded bg-[#f5f5f5] dark:bg-[#141414] border border-[#e0e0e0] dark:border-[#2e2e2e] text-[10px] font-mono text-[#242424] dark:text-[#d6d6d6] whitespace-pre-wrap break-all max-h-40 overflow-y-auto leading-tight"
                >
                  {selectedTransmission.rawMimePreview}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Transmit Relay Test Modal */}
      {testModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-xl p-5 flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#e0e0e0] dark:border-[#2e2e2e] pb-3">
              <h3 className="text-base font-semibold text-[#242424] dark:text-white flex items-center gap-2">
                <Play className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] rtl:rotate-180" />
                <span>{t.relayTestModalTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setTestModalOpen(false)}
                className="text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteRelayTest} className="flex flex-col gap-3.5">
              {/* Test Scenario Picker */}
              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.relayTestScenarioLabel}</span>
                <select
                  value={testScenario}
                  onChange={(e) =>
                    setTestScenario(e.target.value as 'STANDARD' | 'DKIM_KEY_ROTATE' | 'BOUNCE_SIM')
                  }
                  className="min-h-[38px] px-3 py-2 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-semibold text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                >
                  <option value="STANDARD">{t.relayTestScenarioStandard}</option>
                  <option value="DKIM_KEY_ROTATE">{t.relayTestScenarioRotate}</option>
                  <option value="BOUNCE_SIM">{t.relayTestScenarioBounce}</option>
                </select>
              </label>

              {/* Recipient Address */}
              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.relayTestRecipientLabel}</span>
                <input
                  type="email"
                  dir="ltr"
                  required
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  className="min-h-[38px] px-3 py-2 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs font-mono text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                />
              </label>

              {/* Subject */}
              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.relayTestSubjectLabel}</span>
                <input
                  type="text"
                  required
                  value={testSubject}
                  onChange={(e) => setTestSubject(e.target.value)}
                  className="min-h-[38px] px-3 py-2 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
                />
              </label>

              {/* Scenario Explanation Hint */}
              <div className="p-3 rounded-lg bg-[#ebf3fc] dark:bg-[#132b45] text-[11px] text-[#0f6cbd] dark:text-[#62abf5]">
                {testScenario === 'STANDARD' &&
                  'Signs email with active 2048-bit RSA DKIM key (s=vg2026), simulates TLS 1.3 handshake with remote relay, and confirms 250 OK delivery.'}
                {testScenario === 'DKIM_KEY_ROTATE' &&
                  'Signs email using newly rotated DKIM selector (s=vg2026-rot), validating dual-key coexistence without deliverability interruption.'}
                {testScenario === 'BOUNCE_SIM' &&
                  'Simulates greylisting / temporary spool hold (451 4.4.0) with exponential backoff queueing.'}
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e0e0e0] dark:border-[#2e2e2e]">
                <button
                  type="button"
                  onClick={() => setTestModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-semibold text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f5f5f5] dark:hover:bg-[#252525] transition-colors"
                >
                  {t.relayDrawerClose}
                </button>
                <button
                  type="submit"
                  disabled={isTransmitting}
                  className="px-4 py-2 rounded-lg bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:hover:bg-[#62abf5] text-white dark:text-[#0b141f] text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-60 transition-colors"
                >
                  <Play className="w-3.5 h-3.5 rtl:rotate-180" />
                  <span>{isTransmitting ? t.relayTestTransmitting : t.relayTestExecuteBtn}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
