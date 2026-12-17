'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { UI_COPY, type Locale } from '@/lib/i18n';

export interface ConsentTenantOption {
  organizationId: string;
  organizationName: string;
  primaryDomain: string;
  mailboxes: Array<{
    id: string;
    primaryAddress: string;
    displayName: string;
  }>;
}

interface OAuthConsentClientProps {
  locale: Locale;
  tenants: ConsentTenantOption[];
  validationError?: string;
  clientId?: string;
  clientName?: string;
  redirectUri?: string;
  requestedScopes: string[];
  codeChallenge?: string;
  codeChallengeMethod?: string;
  state?: string;
}

export function OAuthConsentClient({
  locale,
  tenants,
  validationError,
  clientId,
  clientName,
  redirectUri,
  requestedScopes,
  codeChallenge,
  codeChallengeMethod = 'S256',
  state,
}: OAuthConsentClientProps) {
  const t = UI_COPY[locale];
  const [selectedOrgId, setSelectedOrgId] = useState(
    tenants[0]?.organizationId ?? ''
  );
  const currentTenant =
    tenants.find((item) => item.organizationId === selectedOrgId) ?? tenants[0];
  const [selectedMailbox, setSelectedMailbox] = useState(
    tenants[0]?.mailboxes[0]?.primaryAddress ?? ''
  );
  const [approvedScopes, setApprovedScopes] = useState<string[]>(requestedScopes);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [issuedResult, setIssuedResult] = useState<{
    code?: string;
    redirectTo: string;
    denied?: boolean;
  } | null>(null);

  const handleOrgChange = (orgId: string) => {
    setSelectedOrgId(orgId);
    const nextTenant = tenants.find((item) => item.organizationId === orgId);
    if (nextTenant?.mailboxes[0]) {
      setSelectedMailbox(nextTenant.mailboxes[0].primaryAddress);
    }
  };

  const toggleScope = (scope: string) => {
    setApprovedScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope]
    );
  };

  const submitDecision = async (decision: 'approve' | 'deny') => {
    if (!clientId || !redirectUri || !codeChallenge) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          decision,
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: approvedScopes.join(' '),
          code_challenge: codeChallenge,
          code_challenge_method: codeChallengeMethod,
          state,
          organizationId: selectedOrgId,
          userEmail: selectedMailbox,
        }),
      });
      const data = (await res.json()) as {
        code?: string;
        redirectTo?: string;
        denied?: boolean;
        error_description?: string;
      };
      if (!res.ok || !data.redirectTo) {
        setSubmitError(data.error_description ?? 'Authorization failed');
        setSubmitting(false);
        return;
      }
      setIssuedResult({
        code: data.code,
        redirectTo: data.redirectTo,
        denied: data.denied,
      });
      window.location.assign(data.redirectTo);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Authorization request failed');
      setSubmitting(false);
    }
  };

  if (validationError || !clientId || !redirectUri || !codeChallenge || tenants.length === 0) {
    const emptyTenantNotice =
      tenants.length === 0
        ? 'No Exchange tenant is initialized yet. Complete the First-Time Setup Wizard before authorizing OAuth clients.'
        : undefined;
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#f5f5f5] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5]">
        <div className="max-w-lg w-full rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-lg p-6 flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#fff4ce] dark:bg-[#3a2d0b] text-[#9a6700] dark:text-[#f0c24b] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold">{t.oauthConsentInvalidTitle}</h1>
              <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
                {emptyTenantNotice ?? validationError ?? t.oauthConsentInvalidHint}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ededed] dark:border-[#292929]">
            <Link
              href={tenants.length === 0 ? '/setup' : '/admin'}
              className="px-4 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <span>{tenants.length === 0 ? t.adminSetup : t.oauthConsentBackToAdmin}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#f5f5f5] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5]">
      <div className="max-w-xl w-full rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] shadow-xl overflow-hidden">
        <div className="bg-[#201f1e] dark:bg-[#0d0d0d] text-white px-6 py-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#479ef5]" />
            <div>
              <h1 className="text-sm font-semibold">{t.oauthConsentTitle}</h1>
              <p className="text-[11px] text-white/75">{t.brand}</p>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded bg-white/10 text-[11px] font-mono">
            PKCE S256
          </span>
        </div>

        <div className="p-6 flex flex-col gap-5">
          <p className="text-xs text-[#616161] dark:text-[#adadad] leading-relaxed">
            {t.oauthConsentSubtitle}
          </p>

          <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#181818] p-3.5 grid grid-cols-1 gap-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#616161] dark:text-[#adadad]">{t.oauthConsentAppLabel}</span>
              <span className="font-semibold text-[#242424] dark:text-white">{clientName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#616161] dark:text-[#adadad]">client_id</span>
              <span dir="ltr" className="font-mono text-[11px]">
                {clientId}
              </span>
            </div>
            <div className="flex flex-col gap-1 pt-1 border-t border-[#ededed] dark:border-[#292929]">
              <span className="text-[#616161] dark:text-[#adadad]">
                {t.oauthConsentRedirectLabel}
              </span>
              <code dir="ltr" className="text-[11px] font-mono break-all text-[#0f6cbd] dark:text-[#62abf5]">
                {redirectUri}
              </code>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium">
              <span className="text-[#616161] dark:text-[#adadad]">{t.tenantLabel}</span>
              <select
                dir="ltr"
                value={selectedOrgId}
                onChange={(e) => handleOrgChange(e.target.value)}
                className="px-2.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs"
              >
                {tenants.map((org) => (
                  <option key={org.organizationId} value={org.organizationId}>
                    {org.organizationName} ({org.primaryDomain})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium">
              <span className="text-[#616161] dark:text-[#adadad]">
                {t.oauthConsentIdentityLabel}
              </span>
              <select
                dir="ltr"
                value={selectedMailbox}
                onChange={(e) => setSelectedMailbox(e.target.value)}
                className="px-2.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs"
              >
                {(currentTenant?.mailboxes ?? []).map((mbx) => (
                  <option key={mbx.id} value={mbx.primaryAddress}>
                    {mbx.displayName} ({mbx.primaryAddress})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.oauthConsentScopesLabel}</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {requestedScopes.map((scope) => {
                const checked = approvedScopes.includes(scope);
                return (
                  <label
                    key={scope}
                    className={`px-3 py-2 rounded-md border text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#0f6cbd] dark:border-[#479ef5] bg-[#ebf3fc] dark:bg-[#132b45]'
                        : 'border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#181818]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScope(scope)}
                      className="accent-[#0f6cbd]"
                    />
                    <span dir="ltr" className="font-mono text-[11px]">
                      {scope}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {submitError && (
            <div className="rounded-md border border-[#f1bbbc] bg-[#fdf3f4] dark:bg-[#3a1618] dark:border-[#6e2a2d] px-3 py-2 text-xs text-[#c50f1f] dark:text-[#f87171]">
              {submitError}
            </div>
          )}

          {issuedResult && (
            <div className="rounded-md border border-[#9fd89f] bg-[#f1faf1] dark:bg-[#132a13] dark:border-[#265c26] px-3 py-2 text-xs flex flex-col gap-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#107c10] dark:text-[#6ccb5f]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Redirecting to callback...</span>
              </div>
              <code dir="ltr" className="text-[11px] font-mono break-all">
                {issuedResult.redirectTo}
              </code>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ededed] dark:border-[#292929]">
            <div className="inline-flex items-center gap-1.5 text-[11px] text-[#616161] dark:text-[#adadad]">
              <Lock className="w-3.5 h-3.5" />
              <span>RFC 7636 S256 · Single-use code</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitDecision('deny')}
                className="px-3.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5 text-[#c50f1f]" />
                <span>{t.oauthConsentDenyBtn}</span>
              </button>
              <button
                type="button"
                disabled={submitting || approvedScopes.length === 0}
                onClick={() => submitDecision('approve')}
                className="px-4 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t.oauthConsentAuthorizeBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
