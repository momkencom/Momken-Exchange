'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Globe,
  Laptop,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';
import type { UserSessionItem } from '@/packages/types/src/index';
import { formatUtcFullDateTime } from '@/lib/date-format';
import { UI_COPY, type Locale } from '@/lib/i18n';
import { parseSessionDevice } from '@/lib/session-device';

interface ActiveSessionManagerProps {
  locale: Locale;
  organizationId: string;
  /** Optional externally managed session list (used inside SecuritySessionsModal). */
  sessions?: UserSessionItem[];
  loading?: boolean;
  onSessionsChange?: (sessions: UserSessionItem[]) => void;
  onAuthChanged?: () => Promise<void> | void;
  compact?: boolean;
}

function formatSessionExpiry(
  expiresAtIso: string,
  labels: { days: string; hours: string; soon: string; expired: string }
): { text: string; urgent: boolean } {
  const diffMs = Date.parse(expiresAtIso) - Date.now();
  if (!Number.isFinite(diffMs)) {
    return { text: expiresAtIso, urgent: false };
  }
  if (diffMs <= 0) {
    return { text: labels.expired, urgent: true };
  }
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours >= 24) {
    const days = Math.ceil(hours / 24);
    return { text: `${days}${labels.days}`, urgent: false };
  }
  if (hours >= 1) {
    return { text: `${hours}${labels.hours}`, urgent: hours <= 6 };
  }
  return { text: labels.soon, urgent: true };
}

function DeviceIcon({
  kind,
  isCurrent,
}: {
  kind: 'mobile' | 'tablet' | 'desktop';
  isCurrent: boolean;
}) {
  const iconClass = `w-4 h-4 ${
    isCurrent
      ? 'text-emerald-700 dark:text-emerald-300'
      : 'text-[#424242] dark:text-[#d6d6d6]'
  }`;
  if (kind === 'mobile') return <Smartphone className={iconClass} />;
  if (kind === 'tablet') return <Tablet className={iconClass} />;
  return <Laptop className={iconClass} />;
}

export function ActiveSessionManager({
  locale,
  organizationId,
  sessions: controlledSessions,
  loading: controlledLoading,
  onSessionsChange,
  onAuthChanged,
  compact = false,
}: ActiveSessionManagerProps) {
  const t = UI_COPY[locale];
  const isControlled = Array.isArray(controlledSessions);

  const [internalSessions, setInternalSessions] = useState<UserSessionItem[]>([]);
  const [internalLoading, setInternalLoading] = useState(!isControlled);
  const [authenticated, setAuthenticated] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyBulk, setBusyBulk] = useState(false);
  const [confirmSessionId, setConfirmSessionId] = useState<string | null>(null);
  const [confirmRevokeOthers, setConfirmRevokeOthers] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sessions = isControlled ? controlledSessions : internalSessions;
  const loading = isControlled ? Boolean(controlledLoading) : internalLoading;

  const applySessions = useCallback(
    (next: UserSessionItem[]) => {
      if (isControlled) {
        onSessionsChange?.(next);
      } else {
        setInternalSessions(next);
        onSessionsChange?.(next);
      }
    },
    [isControlled, onSessionsChange]
  );

  const fetchSessions = useCallback(async () => {
    setError(null);
    if (!isControlled) setInternalLoading(true);
    try {
      const res = await fetch(
        `/api/exchange/auth?organizationId=${encodeURIComponent(organizationId)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        setError(t.sessionLoadError);
        return;
      }
      const data = (await res.json()) as {
        session?: { authenticated?: boolean };
        sessions?: UserSessionItem[];
      };
      setAuthenticated(data.session?.authenticated !== false);
      applySessions(data.sessions ?? []);
    } catch {
      setError(t.sessionLoadError);
    } finally {
      if (!isControlled) setInternalLoading(false);
    }
  }, [applySessions, isControlled, organizationId, t.sessionLoadError]);

  useEffect(() => {
    if (isControlled) return;
    let cancelled = false;
    fetch(`/api/exchange/auth?organizationId=${encodeURIComponent(organizationId)}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            session?: { authenticated?: boolean };
            sessions?: UserSessionItem[];
          } | null
        ) => {
          if (cancelled) return;
          if (!data) {
            setError(t.sessionLoadError);
            return;
          }
          setAuthenticated(data.session?.authenticated !== false);
          setInternalSessions(data.sessions ?? []);
          onSessionsChange?.(data.sessions ?? []);
        }
      )
      .catch(() => {
        if (!cancelled) setError(t.sessionLoadError);
      })
      .finally(() => {
        if (!cancelled) setInternalLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isControlled, onSessionsChange, organizationId, t.sessionLoadError]);

  const enriched = useMemo(() => {
    return sessions.map((s) => ({
      session: s,
      device: parseSessionDevice(s.userAgent),
    }));
  }, [sessions]);

  const sortedAndFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enriched.filter(({ session, device }) => {
      if (!q) return true;
      return `${device.label} ${device.browser} ${device.os} ${session.ipAddress} ${session.userAgent}`
        .toLowerCase()
        .includes(q);
    });
    return list.sort((a, b) => {
      if (a.session.isCurrent !== b.session.isCurrent) {
        return a.session.isCurrent ? -1 : 1;
      }
      return Date.parse(b.session.createdAt) - Date.parse(a.session.createdAt);
    });
  }, [enriched, searchQuery]);

  const remoteCount = useMemo(
    () => sessions.filter((s) => !s.isCurrent).length,
    [sessions]
  );

  const handleRevokeOne = async (sessionId: string) => {
    setBusyId(sessionId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'REVOKE_SESSION',
          organizationId,
          sessionId,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        sessions?: UserSessionItem[];
      };
      if (!res.ok) {
        setError(data.error ?? t.sessionRevokeError);
        return;
      }
      setConfirmSessionId(null);
      applySessions(data.sessions ?? []);
      setNotice(t.sessionRevokedNotice);
      await onAuthChanged?.();
    } catch {
      setError(t.sessionRevokeError);
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeOthers = async () => {
    setBusyBulk(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'REVOKE_OTHER_SESSIONS',
          organizationId,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        revokedCount?: number;
        sessions?: UserSessionItem[];
      };
      if (!res.ok) {
        setError(data.error ?? t.sessionRevokeError);
        return;
      }
      setConfirmRevokeOthers(false);
      applySessions(data.sessions ?? []);
      setNotice(`${t.sessionOthersRevokedPrefix} ${data.revokedCount ?? 0}`);
      await onAuthChanged?.();
    } catch {
      setError(t.sessionRevokeError);
    } finally {
      setBusyBulk(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 text-xs">
      {/* Header & Bulk Actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Laptop className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
            <h3 className="text-sm font-semibold text-[#242424] dark:text-white">
              {t.sessionsSectionTitle}
            </h3>
          </div>
          {!compact && (
            <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1 leading-relaxed">
              {t.sessionsDescription}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || busyBulk}
            onClick={() => void fetchSessions()}
            className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] hover:bg-[#f5f5f5] dark:hover:bg-[#292929] text-[#424242] dark:text-[#d6d6d6] font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.sessionsRefreshBtn}</span>
          </button>

          {remoteCount > 0 && !confirmRevokeOthers && (
            <button
              type="button"
              disabled={busyBulk || Boolean(busyId)}
              onClick={() => {
                setConfirmSessionId(null);
                setConfirmRevokeOthers(true);
              }}
              className="min-h-[34px] px-3 py-1 rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.sessionRevokeOthersBtn}</span>
            </button>
          )}

          {remoteCount > 0 && confirmRevokeOthers && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={busyBulk}
                onClick={() => void handleRevokeOthers()}
                className="min-h-[34px] px-3 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.sessionRevokeOthersConfirmBtn}</span>
              </button>
              <button
                type="button"
                disabled={busyBulk}
                onClick={() => setConfirmRevokeOthers(false)}
                className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-[#616161] dark:text-[#adadad] hover:bg-[#f5f5f5] dark:hover:bg-[#292929]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary Stats */}
      {!compact && (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
              {t.sessionsSummaryActive}
            </span>
            <span className="text-base font-semibold tabular-nums text-[#242424] dark:text-white">
              {sessions.length}
            </span>
          </div>
          <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
              {t.sessionsSummaryRemote}
            </span>
            <span
              className={`text-base font-semibold tabular-nums ${
                remoteCount > 0
                  ? 'text-[#0f6cbd] dark:text-[#62abf5]'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {remoteCount}
            </span>
          </div>
        </div>
      )}

      {/* Alerts */}
      {error && (
        <div
          role="alert"
          className="px-3 py-2 rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="px-3 py-2 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Filter Bar */}
      {sessions.length > 2 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-3 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.sessionsSearchPlaceholder}
            aria-label={t.sessionsSearchPlaceholder}
            className="w-full min-h-[34px] ps-8 pe-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
          />
        </div>
      )}

      {/* Session List */}
      {!authenticated ? (
        <div className="rounded-lg border border-dashed border-[#d1d1d1] dark:border-[#333333] bg-[#fafafa] dark:bg-[#141414] px-4 py-6 text-center text-[#616161] dark:text-[#adadad]">
          {t.sessionSignInRequiredNotice}
        </div>
      ) : loading ? (
        <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] px-4 py-6 text-center text-[#616161] dark:text-[#adadad] flex items-center justify-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>{t.sessionsLoadingLabel}</span>
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#d1d1d1] dark:border-[#333333] bg-[#fafafa] dark:bg-[#141414] px-4 py-6 text-center flex flex-col items-center gap-1.5 text-[#616161] dark:text-[#adadad]">
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          <span>{t.sessionNoOtherActive}</span>
        </div>
      ) : sortedAndFiltered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#d1d1d1] dark:border-[#333333] bg-[#fafafa] dark:bg-[#141414] px-4 py-6 text-center text-[#616161] dark:text-[#adadad]">
          {t.sessionNoMatches}
        </div>
      ) : (
        <div className="border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-lg bg-white dark:bg-[#1f1f1f] divide-y divide-[#ededed] dark:divide-[#292929] overflow-hidden">
          {sortedAndFiltered.map(({ session, device }) => {
            const isConfirming = confirmSessionId === session.id;
            const isBusy = busyId === session.id || busyBulk;
            const expiry = formatSessionExpiry(session.expiresAt, {
              days: t.sessionExpiresInDays,
              hours: t.sessionExpiresInHours,
              soon: t.sessionExpiresSoon,
              expired: t.sessionExpiredLabel,
            });

            return (
              <div
                key={session.id}
                className={`p-3.5 flex flex-col gap-2.5 transition-colors ${
                  session.isCurrent
                    ? 'bg-emerald-50/35 dark:bg-emerald-950/15'
                    : 'hover:bg-[#fafafa] dark:hover:bg-[#242424]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                        session.isCurrent
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-100/80 dark:bg-emerald-950/60'
                          : 'border-[#e0e0e0] dark:border-[#333333] bg-[#f5f5f5] dark:bg-[#141414]'
                      }`}
                    >
                      <DeviceIcon kind={device.deviceKind} isCurrent={session.isCurrent} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#242424] dark:text-white truncate">
                          {device.label || t.sessionUnknownDevice}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            session.isCurrent
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                              : 'bg-[#f0f0f0] dark:bg-[#2c2c2c] text-[#616161] dark:text-[#c7c7c7]'
                          }`}
                        >
                          {session.isCurrent ? t.sessionCurrentBadge : t.sessionRemoteBadge}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#616161] dark:text-[#adadad]">
                        <span className="inline-flex items-center gap-1">
                          <Globe className="w-3 h-3 shrink-0" />
                          <span dir="ltr" className="font-mono text-[#424242] dark:text-[#d6d6d6]">
                            {session.ipAddress}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>
                            {t.sessionSignedInLabel}: {formatUtcFullDateTime(session.createdAt, locale)}
                          </span>
                        </span>
                        <span
                          className={`tabular-nums font-medium ${
                            expiry.urgent
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#616161] dark:text-[#adadad]'
                          }`}
                        >
                          {t.sessionExpiresLabel}: {expiry.text}
                        </span>
                      </div>

                      {!compact && session.userAgent && (
                        <p
                          dir="ltr"
                          title={session.userAgent}
                          className="mt-1 text-[10px] font-mono text-[#8a8886] dark:text-[#7a7a7a] truncate text-start"
                        >
                          {session.userAgent}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isConfirming ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setConfirmRevokeOthers(false);
                          setConfirmSessionId(session.id);
                        }}
                        className="min-h-[32px] px-2.5 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] hover:border-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{t.sessionRevokeBtn}</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRevokeOne(session.id)}
                          className="min-h-[32px] px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{t.sessionRevokeConfirmBtn}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmSessionId(null)}
                          className="min-h-[32px] px-2 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-[#616161] dark:text-[#adadad] hover:bg-[#f5f5f5] dark:hover:bg-[#292929]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isConfirming && session.isCurrent && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md px-2.5 py-1.5">
                    {t.sessionRevokeCurrentWarning}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
