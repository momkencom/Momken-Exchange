'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import {
  Check,
  Copy,
  KeyRound,
  Laptop,
  LogOut,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AuthSessionSummary,
  MfaStatusSummary,
  UserSessionItem,
} from '@/packages/types/src/index';
import { formatUtcFullDateTime } from '@/lib/date-format';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface SecuritySessionsModalProps {
  locale: Locale;
  organizationId: string;
  open: boolean;
  session?: AuthSessionSummary | null;
  currentUserEmail?: string;
  onClose: () => void;
  onRefreshAuth?: () => Promise<void> | void;
  onStatusUpdated?: () => Promise<void> | void;
}

export function SecuritySessionsModal({
  locale,
  organizationId,
  open,
  session,
  currentUserEmail,
  onClose,
  onRefreshAuth,
  onStatusUpdated,
}: SecuritySessionsModalProps) {
  const t = UI_COPY[locale];
  const [loading, setLoading] = useState(false);
  const [mfaStatus, setMfaStatus] = useState<MfaStatusSummary>({
    mfaEnabled: Boolean(session?.mfaEnabled),
    unusedRecoveryCodesCount: 0,
    lastTotpStep: null,
  });
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [setupData, setSetupData] = useState<{
    setupToken: string;
    manualSecret: string;
    otpAuthUri: string;
    qrDataUrl: string;
  } | null>(null);
  const [setupTotpInput, setSetupTotpInput] = useState('');
  const [manageCodeInput, setManageCodeInput] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/exchange/auth?organizationId=${encodeURIComponent(organizationId)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          mfaStatus?: MfaStatusSummary;
          sessions?: UserSessionItem[];
        };
        if (data.mfaStatus) setMfaStatus(data.mfaStatus);
        setSessions(data.sessions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    if (!open) return;
    setSetupData(null);
    setSetupTotpInput('');
    setManageCodeInput('');
    setRecoveryCodes(null);
    setError(null);
    setNotice(null);
    void loadData();
  }, [open, loadData]);

  if (!open) return null;

  const handleBeginSetup = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'MFA_BEGIN_SETUP', organizationId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to initialize MFA setup');
        return;
      }
      setSetupData({
        setupToken: data.setupToken,
        manualSecret: data.manualSecret,
        otpAuthUri: data.otpAuthUri,
        qrDataUrl: data.qrDataUrl,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupData) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'MFA_CONFIRM_SETUP',
          organizationId,
          setupToken: setupData.setupToken,
          totpCode: setupTotpInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Invalid verification code');
        return;
      }
      setSetupData(null);
      setSetupTotpInput('');
      setRecoveryCodes(data.recoveryCodes ?? []);
      if (data.mfaStatus) setMfaStatus(data.mfaStatus);
      await onRefreshAuth?.();
      await onStatusUpdated?.();
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCodes = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'MFA_REGENERATE_CODES',
          organizationId,
          totpCode: manageCodeInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Valid 6-digit TOTP code required to regenerate recovery codes');
        return;
      }
      setManageCodeInput('');
      setRecoveryCodes(data.recoveryCodes ?? []);
      if (data.mfaStatus) setMfaStatus(data.mfaStatus);
      await onRefreshAuth?.();
      await onStatusUpdated?.();
    } finally {
      setBusy(false);
    }
  };

  const handleDisableMfa = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'MFA_DISABLE',
          organizationId,
          code: manageCodeInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Verification code required to disable MFA');
        return;
      }
      setManageCodeInput('');
      setRecoveryCodes(null);
      if (data.mfaStatus) setMfaStatus(data.mfaStatus);
      await onRefreshAuth?.();
      await onStatusUpdated?.();
      setNotice(t.mfaStatusDisabled);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setBusy(true);
    setError(null);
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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to revoke session');
        return;
      }
      setSessions(data.sessions ?? []);
      await onRefreshAuth?.();
      await onStatusUpdated?.();
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'REVOKE_OTHER_SESSIONS',
          organizationId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to revoke other sessions');
        return;
      }
      setSessions(data.sessions ?? []);
      setNotice(`${data.revokedCount ?? 0} ${t.sessionRevokeOthersBtn}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.mfaSessionsTitle}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-2xl max-h-[90vh] rounded-t-3xl sm:rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#1b1b1b] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#242424] dark:text-white truncate">
                {t.mfaSessionsTitle}
              </h2>
              {session?.email && (
                <p dir="ltr" className="text-xs font-mono text-[#616161] dark:text-[#adadad] truncate">
                  {session.email} · {session.role}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeSettings}
            className="p-1.5 rounded-lg text-[#616161] dark:text-[#adadad] hover:bg-[#ededed] dark:hover:bg-[#292929]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-5 text-xs">
          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="px-3 py-2 rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200"
            >
              {notice}
            </div>
          )}

          {/* Section 1: TOTP MFA Enrollment & Recovery Codes */}
          <section className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {mfaStatus.mfaEnabled ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                )}
                <h3 className="text-sm font-semibold text-[#242424] dark:text-white">
                  {t.mfaSectionTitle}
                </h3>
              </div>

              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                  mfaStatus.mfaEnabled
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                }`}
              >
                {mfaStatus.mfaEnabled ? t.mfaStatusEnabled : t.mfaStatusDisabled}
              </span>
            </div>

            {!mfaStatus.mfaEnabled && !setupData && (
              <div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleBeginSetup()}
                  className="px-3.5 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{t.mfaSetupStartBtn}</span>
                </button>
              </div>
            )}

            {setupData && (
              <form onSubmit={handleConfirmSetup} className="flex flex-col gap-3 pt-1">
                <p className="text-[#424242] dark:text-[#d6d6d6]">{t.mfaScanQrInstruction}</p>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <Image
                    src={setupData.qrDataUrl}
                    alt="TOTP Authenticator QR Code"
                    width={168}
                    height={168}
                    className="rounded-lg bg-white p-2 border border-[#d1d1d1] shrink-0"
                  />
                  <div className="flex flex-col gap-2 min-w-0 flex-1">
                    <span className="font-semibold text-[#616161] dark:text-[#adadad]">
                      {t.mfaManualSecretLabel}:
                    </span>
                    <div className="flex items-center gap-2">
                      <code
                        dir="ltr"
                        className="px-2.5 py-1.5 rounded bg-white dark:bg-[#1f1f1f] border border-[#d1d1d1] dark:border-[#3d3d3d] font-mono text-xs break-all"
                      >
                        {setupData.manualSecret}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(setupData.manualSecret);
                          setCopiedSecret(true);
                          window.setTimeout(() => setCopiedSecret(false), 1800);
                        }}
                        className="px-2 py-1.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] hover:bg-[#f0f0f0] inline-flex items-center gap-1"
                      >
                        {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 flex-1 min-w-[180px]">
                    <span className="font-medium text-[#424242] dark:text-[#d6d6d6]">
                      {t.mfaCodeInputLabel}
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      required
                      value={setupTotpInput}
                      onChange={(e) => setSetupTotpInput(e.target.value)}
                      placeholder={t.mfaCodePlaceholder}
                      className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] font-mono text-sm"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[38px] px-4 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-60"
                  >
                    {t.mfaVerifyActivateBtn}
                  </button>
                </div>
              </form>
            )}

            {mfaStatus.mfaEnabled && (
              <div className="flex flex-col gap-2.5 pt-1 border-t border-[#e0e0e0] dark:border-[#2e2e2e]">
                <p className="text-[#424242] dark:text-[#d6d6d6]">
                  {t.mfaRecoveryCodesTitle}:{' '}
                  <strong className="font-mono">{mfaStatus.unusedRecoveryCodesCount}</strong>
                </p>
                <p className="text-[11px] text-[#616161] dark:text-[#adadad]">{t.mfaDisablePrompt}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={manageCodeInput}
                    onChange={(e) => setManageCodeInput(e.target.value)}
                    placeholder={t.mfaRecoveryOrCodeHint}
                    className="min-h-[36px] min-w-[200px] flex-1 px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || !manageCodeInput.trim()}
                    onClick={() => void handleRegenerateCodes()}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#0f6cbd] text-[#0f6cbd] dark:text-[#62abf5] hover:bg-[#ebf3fc] dark:hover:bg-[#132b45] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t.mfaRegenerateCodesBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !manageCodeInput.trim()}
                    onClick={() => void handleDisableMfa()}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold disabled:opacity-50"
                  >
                    {t.mfaDisableBtn}
                  </button>
                </div>
              </div>
            )}

            {recoveryCodes && recoveryCodes.length > 0 && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-amber-900 dark:text-amber-200">
                    {t.mfaRecoveryCodesTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(recoveryCodes.join('\n'));
                      setCopiedCodes(true);
                      window.setTimeout(() => setCopiedCodes(false), 1800);
                    }}
                    className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1"
                  >
                    {copiedCodes ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCodes ? t.copiedLabel : t.mfaCopyAllCodesBtn}</span>
                  </button>
                </div>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  {t.mfaRecoveryCodesWarning}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {recoveryCodes.map((code) => (
                    <code
                      key={code}
                      dir="ltr"
                      className="px-2 py-1 rounded bg-white dark:bg-[#1f1f1f] border border-amber-200 dark:border-amber-900 font-mono text-center font-semibold text-[#242424] dark:text-white"
                    >
                      {code}
                    </code>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Section 2: Active Browser Sessions */}
          <section className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#141414] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <h3 className="text-sm font-semibold text-[#242424] dark:text-white">
                  {t.sessionsSectionTitle} ({sessions.length})
                </h3>
              </div>
              {sessions.some((s) => !s.isCurrent) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRevokeOtherSessions()}
                  className="px-2.5 py-1 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold inline-flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.sessionRevokeOthersBtn}</span>
                </button>
              )}
            </div>

            {loading ? (
              <p className="text-[#616161] dark:text-[#adadad] py-2">{t.quarantineRefreshingBtn}</p>
            ) : sessions.length === 0 ? (
              <p className="text-[#616161] dark:text-[#adadad] py-2">{t.sessionNoOtherActive}</p>
            ) : (
              <div className="divide-y divide-[#ededed] dark:divide-[#292929] border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-md bg-white dark:bg-[#1f1f1f] px-3">
                {sessions.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-mono font-semibold text-[#242424] dark:text-white truncate">
                          {s.ipAddress}
                        </span>
                        {s.isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold">
                            {t.sessionCurrentBadge}
                          </span>
                        )}
                      </div>
                      <p dir="ltr" className="text-[11px] text-[#616161] dark:text-[#adadad] truncate">
                        {s.userAgent}
                      </p>
                      <p className="text-[10px] text-[#8a8886] tabular-nums">
                        {formatUtcFullDateTime(s.createdAt, locale)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRevokeSession(s.id)}
                      className="px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t.sessionRevokeBtn}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
