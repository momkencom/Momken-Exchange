'use client';

import React, { useState } from 'react';
import {
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Shield,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuthSessionSummary, RbacRole, UserStatus } from '@/packages/types/src/index';
import { UI_COPY, type Locale } from '@/lib/i18n';

export interface TenantAuthUserItem {
  id: string;
  email: string;
  displayName: string;
  role: RbacRole;
  status?: UserStatus;
  mfaEnabled?: boolean;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  hasPasswordSet: boolean;
}

interface AuthSessionControlProps {
  locale: Locale;
  organizationId: string;
  session: AuthSessionSummary | null;
  users: TenantAuthUserItem[];
  onSessionUpdated: (session: AuthSessionSummary, users?: TenantAuthUserItem[]) => void;
  onOpenSignIn: () => void;
  onOpenSecurityModal?: () => void;
  variant?: 'header-dark' | 'bar-light';
}

export function AuthSessionControl({
  locale,
  organizationId,
  session,
  users,
  onSessionUpdated,
  onOpenSignIn,
  onOpenSecurityModal,
  variant = 'bar-light',
}: AuthSessionControlProps) {
  const t = UI_COPY[locale];
  const [busy, setBusy] = useState(false);

  const handleSwitchPersona = async (userEmail: string) => {
    if (!userEmail || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'SWITCH_PERSONA',
          organizationId,
          userEmail,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          session: AuthSessionSummary;
          users?: TenantAuthUserItem[];
        };
        onSessionUpdated(data.session, data.users);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'LOGOUT',
          organizationId,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          session: AuthSessionSummary;
          users?: TenantAuthUserItem[];
        };
        onSessionUpdated(data.session, data.users);
      }
    } finally {
      setBusy(false);
    }
  };

  const gateEnabled = session?.enforceLoginGate ?? false;
  const isRealCookie = session?.authMode === 'SESSION_COOKIE' && session.authenticated;
  const isDark = variant === 'header-dark';

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <span
        className={`hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap ${
          gateEnabled
            ? isDark
              ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
              : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
            : isDark
              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
              : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
        }`}
      >
        {gateEnabled ? <Lock className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
        <span>{gateEnabled ? t.authGateActive : t.authInstantMode}</span>
      </span>

      {!gateEnabled && users.length > 0 && (
        <label className="inline-flex items-center gap-1.5 min-w-0">
          <UserCheck
            className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-[#479ef5]' : 'text-[#0f6cbd] dark:text-[#479ef5]'}`}
          />
          <select
            aria-label={t.authPersonaLabel}
            disabled={busy}
            value={session?.email ?? ''}
            onChange={(e) => void handleSwitchPersona(e.target.value)}
            className={`max-w-[205px] px-2 py-1 rounded-md border text-xs font-medium truncate focus:outline-none ${
              isDark
                ? 'border-white/20 bg-white/10 text-white [&>option]:bg-[#1f1f1f] [&>option]:text-white'
                : 'border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[#242424] dark:text-[#f5f5f5]'
            }`}
          >
            {users.map((u) => (
              <option key={u.id} value={u.email}>
                {u.displayName} ({u.role})
              </option>
            ))}
          </select>
        </label>
      )}

      {gateEnabled && session?.authenticated && (
        <span
          className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md border text-xs font-medium truncate max-w-[190px] ${
            isDark
              ? 'border-white/20 bg-white/10 text-white'
              : 'border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[#242424] dark:text-[#f5f5f5]'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span className="truncate">
            {session.displayName} · {session.role}
          </span>
        </span>
      )}

      {onOpenSecurityModal && session?.userId && (
        <button
          type="button"
          onClick={onOpenSecurityModal}
          className={`px-2 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
            isDark
              ? 'border-white/20 bg-white/10 hover:bg-white/20 text-white'
              : 'border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e]'
          }`}
        >
          <Shield
            className={`w-3.5 h-3.5 ${
              session.mfaEnabled ? 'text-emerald-500' : isDark ? 'text-[#479ef5]' : 'text-[#0f6cbd]'
            }`}
          />
          <span className="hidden lg:inline">{t.mfaSessionsBtn}</span>
        </button>
      )}

      {isRealCookie ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleLogout()}
          title={t.authSignOutBtn}
          className={`px-2 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
            isDark
              ? 'border-white/20 bg-white/10 hover:bg-white/20 text-white'
              : 'border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e]'
          }`}
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{t.authSignOutBtn}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={onOpenSignIn}
          className={`px-2.5 py-1 rounded-md border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
            isDark
              ? 'border-white/25 bg-white/15 hover:bg-white/25 text-white'
              : 'border-[#0f6cbd]/40 bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] hover:bg-[#cfe4fa]'
          }`}
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>{t.authSignInBtn}</span>
        </button>
      )}
    </div>
  );
}

interface SignInGateModalProps {
  locale: Locale;
  organizationId: string;
  open: boolean;
  requiredByGate?: boolean;
  defaultEmail?: string;
  onClose?: () => void;
  onSignedIn: (session: AuthSessionSummary, users?: TenantAuthUserItem[]) => void;
}

export function SignInGateModal({
  locale,
  organizationId,
  open,
  requiredByGate = false,
  defaultEmail = '',
  onClose,
  onSignedIn,
}: SignInGateModalProps) {
  const t = UI_COPY[locale];
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetForm = () => {
    setPassword('');
    setMfaToken(null);
    setMfaCode('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mfaToken) {
        const res = await fetch('/api/exchange/auth', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            action: 'VERIFY_MFA_CHALLENGE',
            organizationId,
            mfaToken,
            code: mfaCode.trim(),
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          session?: AuthSessionSummary;
          users?: TenantAuthUserItem[];
        };
        if (!res.ok || !data.session) {
          setError(data.error ?? t.authAccessDenied);
          return;
        }
        resetForm();
        onSignedIn(data.session, data.users);
        onClose?.();
        return;
      }

      const res = await fetch('/api/exchange/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'LOGIN',
          organizationId,
          email: email.trim(),
          password,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        mfaRequired?: boolean;
        mfaToken?: string;
        session?: AuthSessionSummary;
        users?: TenantAuthUserItem[];
      };
      if (!res.ok) {
        setError(data.error ?? t.authAccessDenied);
        return;
      }
      if (data.mfaRequired && data.mfaToken) {
        setMfaToken(data.mfaToken);
        setPassword('');
        setMfaCode('');
        return;
      }
      if (!data.session) {
        setError(data.error ?? t.authAccessDenied);
        return;
      }
      resetForm();
      onSignedIn(data.session, data.users);
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.authAccessDenied);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.authSignInModalTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#1b1b1b] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
            <h2 className="text-sm font-semibold text-[#242424] dark:text-white">
              {t.authSignInModalTitle}
            </h2>
          </div>
          {!requiredByGate && onClose && (
            <button
              type="button"
              onClick={() => {
                resetForm();
                onClose();
              }}
              aria-label={t.closeSettings}
              className="p-1 rounded-md text-[#616161] dark:text-[#adadad] hover:bg-[#ededed] dark:hover:bg-[#292929]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-3.5">
          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {mfaToken ? (
            <>
              <div className="px-3 py-2 rounded-md border border-[#0f6cbd]/30 bg-[#ebf3fc] dark:bg-[#132b45] text-xs text-[#0c3b5e] dark:text-[#cfe4fa]">
                {t.mfaChallengePrompt}
              </div>
              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.mfaCodeInputLabel}</span>
                <input
                  type="text"
                  dir="ltr"
                  required
                  autoFocus
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder={t.mfaRecoveryOrCodeHint}
                  className="min-h-[40px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm font-mono text-[#242424] dark:text-[#f5f5f5]"
                />
              </label>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.authEmailLabel}</span>
                <input
                  type="email"
                  dir="ltr"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@meridian-aero.com"
                  className="min-h-[40px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm font-mono text-[#242424] dark:text-[#f5f5f5]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
                <span>{t.authPasswordLabel}</span>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[40px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
                />
              </label>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            {mfaToken && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#424242] dark:text-[#d6d6d6]"
              >
                {t.setupBackBtn}
              </button>
            )}
            {!requiredByGate && onClose && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  onClose();
                }}
                className="px-3.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] text-xs font-medium text-[#424242] dark:text-[#d6d6d6] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]"
              >
                {t.toolbarLinkCancelBtn}
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] dark:hover:bg-[#62abf5] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>
                {submitting ? t.sending : mfaToken ? t.mfaVerifySignInBtn : t.authSubmitBtn}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
