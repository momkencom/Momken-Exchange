'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Plug,
  RefreshCw,
  Rocket,
  Server,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  ApiKeyRecord,
  DomainRecordSummary,
  SetupStateSummary,
  TenantPlan,
} from '@/packages/types/src/index';
import {
  LOCALE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  UI_COPY,
  type Locale,
} from '@/lib/i18n';

interface AuthMethodSummary {
  id: string;
  label: string;
  header: string;
}

interface SetupEndpointMap {
  mcp: string;
  oauthProtectedResource: string;
  oauthAuthorizationServer: string;
  setupBootstrapApi: string;
  apiKeysApi: string;
  adminManagementApi: string;
  healthCheck: string;
}

interface SetupApiResponse {
  setupState: SetupStateSummary;
  endpoints: SetupEndpointMap;
  supportedAuthMethods: AuthMethodSummary[];
}

interface SetupBootstrapSuccess {
  success: boolean;
  tenantId: string;
  primaryDomain: string;
  adminEmail: string;
  masterApiKey?: string;
  domains: DomainRecordSummary[];
  mcpConfigSnippet: Record<string, unknown>;
}

type SafeApiKeyRecord = Omit<ApiKeyRecord, 'keyHash'>;
type DeployTab = 'bash' | 'compose' | 'coolify' | 'github';

interface FirstSetupWizardProps {
  initialLocale?: Locale;
  initialDarkMode?: boolean;
  embeddedInAdmin?: boolean;
  organizationId?: string;
  onSetupComplete?: () => Promise<void> | void;
}

export function FirstSetupWizard({
  initialLocale = 'en',
  initialDarkMode = false,
  embeddedInAdmin = false,
  organizationId,
  onSetupComplete,
}: FirstSetupWizardProps) {
  const [localLocale, setLocalLocale] = useState<Locale>(initialLocale);
  const [localDarkMode, setLocalDarkMode] = useState<boolean>(initialDarkMode);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const locale = embeddedInAdmin ? initialLocale : localLocale;
  const darkMode = embeddedInAdmin ? initialDarkMode : localDarkMode;

  // Apply document theme/direction when standalone (/setup)
  useEffect(() => {
    if (embeddedInAdmin) return;
    const html = document.documentElement;
    if (darkMode) {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    document.cookie = `${THEME_STORAGE_KEY}=${darkMode ? 'dark' : 'light'}; path=/; max-age=31536000; SameSite=Lax`;
  }, [darkMode, embeddedInAdmin]);

  useEffect(() => {
    if (embeddedInAdmin) return;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
    document.cookie = `${LOCALE_STORAGE_KEY}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
  }, [locale, embeddedInAdmin]);

  const t = UI_COPY[locale];

  // Setup state & preflight data
  const [setupInfo, setSetupInfo] = useState<SetupApiResponse | null>(null);
  const [loadingSetup, setLoadingSetup] = useState<boolean>(true);
  const [setupLoadError, setSetupLoadError] = useState<string | null>(null);

  // Wizard form fields (Steps 2 & 3)
  const [organizationName, setOrganizationName] = useState('Vanguard Enterprise');
  const [primaryDomain, setPrimaryDomain] = useState('acme-mail.io');
  const [plan, setPlan] = useState<TenantPlan>('ENTERPRISE');
  const [adminDisplayName, setAdminDisplayName] = useState('Exchange Administrator');
  const [adminEmail, setAdminEmail] = useState('postmaster@acme-mail.io');
  const [dkimSelector, setDkimSelector] = useState('vg2026');
  const [dmarcPolicy, setDmarcPolicy] = useState<'none' | 'quarantine' | 'reject'>('quarantine');
  const [enableLitigationHold, setEnableLitigationHold] = useState(false);
  const [generateMasterApiKey, setGenerateMasterApiKey] = useState(true);

  // Deployment & Multi-auth tab (Step 4)
  const [deployTab, setDeployTab] = useState<DeployTab>('coolify');
  const [apiKeys, setApiKeys] = useState<SafeApiKeyRecord[]>([]);
  const [newKeyName, setNewKeyName] = useState('Coolify CI/CD & MCP Automation');
  const [createdKeySecret, setCreatedKeySecret] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  // Bootstrap execution state (Step 5)
  const [bootstrapping, setBootstrapping] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [bootstrapResult, setBootstrapResult] = useState<SetupBootstrapSuccess | null>(null);

  const bootstrappedTenantId = bootstrapResult?.tenantId;
  const activeKeyOrgId =
    bootstrappedTenantId ?? organizationId ?? setupInfo?.setupState.primaryTenantId ?? '';

  const loadSetupData = useCallback(async () => {
    setLoadingSetup(true);
    setSetupLoadError(null);
    try {
      const setupRes = await fetch('/api/exchange/setup', { cache: 'no-store' });
      if (!setupRes.ok) {
        throw new Error(`Preflight failed with HTTP ${setupRes.status}`);
      }
      const setupJson = (await setupRes.json()) as SetupApiResponse;
      setSetupInfo(setupJson);

      const resolvedOrgId =
        bootstrappedTenantId ??
        organizationId ??
        setupJson.setupState.primaryTenantId ??
        '';

      if (resolvedOrgId) {
        const keysRes = await fetch(
          `/api/exchange/api-keys?organizationId=${encodeURIComponent(resolvedOrgId)}`,
          { cache: 'no-store' }
        );
        if (keysRes.ok) {
          const keysJson = (await keysRes.json()) as { keys: SafeApiKeyRecord[] };
          setApiKeys(keysJson.keys ?? []);
        }
      } else {
        setApiKeys([]);
      }
    } catch (err) {
      setSetupLoadError(err instanceof Error ? err.message : 'Unable to load setup metadata');
    } finally {
      setLoadingSetup(false);
    }
  }, [bootstrappedTenantId, organizationId]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const setupRes = await fetch('/api/exchange/setup', { cache: 'no-store' });
        if (!active) return;
        if (!setupRes.ok) {
          setSetupLoadError(`Preflight failed with HTTP ${setupRes.status}`);
          return;
        }
        const setupJson = (await setupRes.json()) as SetupApiResponse;
        setSetupInfo(setupJson);

        const resolvedOrgId =
          bootstrappedTenantId ??
          organizationId ??
          setupJson.setupState.primaryTenantId ??
          '';

        if (resolvedOrgId) {
          const keysRes = await fetch(
            `/api/exchange/api-keys?organizationId=${encodeURIComponent(resolvedOrgId)}`,
            { cache: 'no-store' }
          );
          if (active && keysRes.ok) {
            const keysJson = (await keysRes.json()) as { keys: SafeApiKeyRecord[] };
            setApiKeys(keysJson.keys ?? []);
          }
        } else if (active) {
          setApiKeys([]);
        }
      } catch (err) {
        if (active) {
          setSetupLoadError(err instanceof Error ? err.message : 'Unable to load setup status');
        }
      } finally {
        if (active) {
          setLoadingSetup(false);
        }
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [bootstrappedTenantId, organizationId]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeKeyOrgId) {
      setKeyError('Initialize your first tenant in Step 5 before creating additional API keys.');
      return;
    }
    if (!newKeyName.trim()) return;
    setKeyBusy(true);
    setKeyError(null);
    setCreatedKeySecret(null);
    try {
      const res = await fetch('/api/exchange/api-keys', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId: activeKeyOrgId,
          name: newKeyName.trim(),
          scopes: ['*'],
          createdBy: adminEmail.trim() || 'postmaster@acme-mail.io',
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        rawSecretKey?: string;
        keyRecord?: SafeApiKeyRecord;
      };
      if (!res.ok || !data.rawSecretKey) {
        setKeyError(data.error ?? 'Failed to generate API key');
        return;
      }
      setCreatedKeySecret(data.rawSecretKey);
      if (data.keyRecord) {
        setApiKeys((prev) => [data.keyRecord!, ...prev]);
      } else {
        await loadSetupData();
      }
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Failed to create API key');
    } finally {
      setKeyBusy(false);
    }
  };

  const handleRevokeApiKey = async (keyId: string) => {
    setKeyBusy(true);
    setKeyError(null);
    try {
      const res = await fetch(
        `/api/exchange/api-keys?organizationId=${encodeURIComponent(activeKeyOrgId)}&keyId=${encodeURIComponent(keyId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setApiKeys((prev) => prev.filter((k) => k.id !== keyId));
      }
    } finally {
      setKeyBusy(false);
    }
  };

  const handleRunBootstrap = async () => {
    setBootstrapping(true);
    setBootstrapError(null);
    try {
      const res = await fetch('/api/exchange/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationName: organizationName.trim(),
          primaryDomain: primaryDomain.trim().toLowerCase(),
          adminDisplayName: adminDisplayName.trim(),
          adminEmail: adminEmail.trim().toLowerCase(),
          plan,
          dkimSelector: dkimSelector.trim() || 'vg2026',
          dmarcPolicy,
          enableLitigationHold,
          generateMasterApiKey,
        }),
      });
      const data = (await res.json()) as SetupBootstrapSuccess & { message?: string };
      if (!res.ok || !data.success) {
        setBootstrapError(data.message ?? 'Setup bootstrap failed. Verify inputs and retry.');
        return;
      }
      setBootstrapResult(data);
      setStep(5);
      await loadSetupData();
      if (onSetupComplete) {
        await onSetupComplete();
      }
    } catch (err) {
      setBootstrapError(err instanceof Error ? err.message : 'Network error during setup');
    } finally {
      setBootstrapping(false);
    }
  };

  const baseOrigin = useMemo(() => {
    if (setupInfo?.endpoints.setupBootstrapApi) {
      return setupInfo.endpoints.setupBootstrapApi.replace(/\/api\/exchange\/setup$/, '');
    }
    return 'https://mail.example.com';
  }, [setupInfo]);

  const cleanDomain = primaryDomain.trim().toLowerCase() || 'acme-mail.io';
  const cleanSelector = dkimSelector.trim() || 'vg2026';

  const deploymentSnippets: Record<DeployTab, { title: string; subtitle: string; code: string }> =
    useMemo(
      () => ({
        bash: {
          title: t.deployOneClickHeading,
          subtitle:
            'Zero-prompt shell script: generates cryptographic secrets into .env, launches Docker Compose, waits for /api/health, and optionally bootstraps your first Exchange tenant.',
          code: `# 1. Interactive one-click install on Ubuntu/Debian/Docker host
chmod +x scripts/install.sh
./scripts/install.sh

# 2. Or fully unattended one-shot setup & tenant bootstrap
BOOTSTRAP_ORG_NAME="${organizationName}" \\
BOOTSTRAP_DOMAIN="${cleanDomain}" \\
BOOTSTRAP_ADMIN_NAME="${adminDisplayName}" \\
BOOTSTRAP_ADMIN_EMAIL="${adminEmail}" \\
./scripts/install.sh`,
        },
        compose: {
          title: t.deployComposeHeading,
          subtitle:
            'Production full-stack orchestration with PostgreSQL 16, Redis 7, NestJS API, Postfix-compatible SMTP server, background worker, and Next.js web workspace.',
          code: `cp .env.example .env
# Set ACCESS_TOKEN_SECRET, INGEST_SHARED_SECRET, MFA_ENCRYPTION_KEY, SMTP_HOSTNAME
docker compose -f docker-compose.yml up -d --build

# Verify health & live readiness probe
curl -fsS http://localhost:3000/api/health`,
        },
        coolify: {
          title: t.deployCoolifyHeading,
          subtitle:
            'Ready for Coolify Docker Compose Build Pack using SERVICE_URL_WEB, SERVICE_FQDN_WEB, and auto-generated SERVICE_PASSWORD_* secret variables.',
          code: `# Coolify Resource -> Docker Compose File Path:
docker-compose.coolify.yml

# Required Coolify Environment Variables (auto-filled by Coolify Magic Vars):
SERVICE_URL_WEB=https://mail.${cleanDomain}
SERVICE_FQDN_WEB=mail.${cleanDomain}
SERVICE_PASSWORD_POSTGRES=<auto-generated>
SERVICE_PASSWORD_JWT=<auto-generated>
SERVICE_PASSWORD_INGEST=<auto-generated>
SERVICE_PASSWORD_MFA=<auto-generated>
VANGUARD_API_KEY=<optional-static-admin-key>`,
        },
        github: {
          title: t.deployGitHubActionsHeading,
          subtitle:
            'Automated CI validation of both Compose stacks plus webhook-triggered deployment to Coolify on pushes to main.',
          code: `# Repository Secrets in GitHub Settings -> Secrets and variables -> Actions:
COOLIFY_WEBHOOK_URL=https://coolify.yourdomain.com/api/v1/deploy?uuid=<APP_UUID>&force=false
COOLIFY_API_TOKEN=<coolify-bearer-token>

# Workflow included at:
.github/workflows/coolify-deploy.yml

# Supports manual dry-run validation via workflow_dispatch (verify_compose_only=true)`,
        },
      }),
      [
        adminDisplayName,
        adminEmail,
        cleanDomain,
        organizationName,
        t.deployComposeHeading,
        t.deployCoolifyHeading,
        t.deployGitHubActionsHeading,
        t.deployOneClickHeading,
      ]
    );

  const authCurlExample = useMemo(() => {
    const sampleKey = createdKeySecret ?? bootstrapResult?.masterApiKey ?? 'vgk_live_<your_key>';
    const basicCreds =
      typeof window !== 'undefined' ? btoa(`${adminEmail}:${sampleKey}`) : '<base64>';
    return `# 1) Tenant API Key (X-API-Key)
curl -X POST ${baseOrigin}/mcp \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${sampleKey}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_system_setup_status","arguments":{}}}'

# 2) Bearer API Key / OAuth 2.0 Access Token
curl -H "Authorization: Bearer ${sampleKey}" ${baseOrigin}/api/exchange/admin?organizationId=${activeKeyOrgId}

# 3) HTTP Basic Auth (email:api_key)
curl -H "Authorization: Basic ${basicCreds}" ${baseOrigin}/api/exchange/admin?organizationId=${activeKeyOrgId}

# 4) Bootstrap Setup Token (First-time headless provisioning)
curl -X POST ${baseOrigin}/api/exchange/setup \\
  -H "Content-Type: application/json" \\
  -H "X-Setup-Token: \${SETUP_BOOTSTRAP_TOKEN:-setup_initial_bootstrap_token_01}" \\
  -d '{"organizationName":"${organizationName}","primaryDomain":"${cleanDomain}","adminDisplayName":"${adminDisplayName}","adminEmail":"${adminEmail}"}'`;
  }, [
    activeKeyOrgId,
    adminDisplayName,
    adminEmail,
    baseOrigin,
    bootstrapResult?.masterApiKey,
    cleanDomain,
    createdKeySecret,
    organizationName,
  ]);

  const stepsMeta: Array<{ id: 1 | 2 | 3 | 4 | 5; label: string }> = [
    { id: 1, label: t.setupStepChecks },
    { id: 2, label: t.setupStepOrgAdmin },
    { id: 3, label: t.setupStepDnsMail },
    { id: 4, label: t.setupStepDeployMcp },
    { id: 5, label: t.setupStepComplete },
  ];

  const renderCheckIcon = (status: 'READY' | 'WARNING' | 'FAILED') => {
    if (status === 'READY') {
      return <CheckCircle2 className="w-4 h-4 text-[#107c10] dark:text-[#6ccb5f] shrink-0" />;
    }
    if (status === 'WARNING') {
      return <AlertTriangle className="w-4 h-4 text-[#c19c00] dark:text-[#f5d061] shrink-0" />;
    }
    return <XCircle className="w-4 h-4 text-[#c50f1f] dark:text-[#f87171] shrink-0" />;
  };

  return (
    <div
      className={
        embeddedInAdmin
          ? 'flex flex-col gap-5'
          : 'min-h-screen flex flex-col bg-[#f5f5f5] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5]'
      }
    >
      {/* Standalone Setup Header */}
      {!embeddedInAdmin && (
        <header className="sticky top-0 z-30 h-14 bg-[#201f1e] dark:bg-[#0d0d0d] text-white px-4 md:px-8 flex items-center justify-between gap-4 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0f6cbd] flex items-center justify-center shrink-0">
              <Rocket className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold tracking-tight truncate">
                {t.brand}
              </p>
              <p className="text-[11px] text-white/70 truncate">{t.adminSetup}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLocalLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
              className="px-2.5 py-1.5 rounded-md border border-white/20 bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{t.switchLanguage}</span>
            </button>
            <button
              type="button"
              onClick={() => setLocalDarkMode((prev) => !prev)}
              aria-label={darkMode ? t.lightMode : t.darkMode}
              className="p-2 rounded-md border border-white/20 bg-white/10 hover:bg-white/15"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              href="/admin"
              className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1"
            >
              <span>{t.openAdminPortal}</span>
              <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
            </Link>
            <Link
              href="/"
              className="px-3 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <span>{t.openUserPortalShort}</span>
              <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
            </Link>
          </div>
        </header>
      )}

      <div
        className={
          embeddedInAdmin
            ? 'flex flex-col gap-5'
            : 'flex-1 w-full max-w-6xl mx-auto px-4 py-6 md:py-8 flex flex-col gap-6'
        }
      >
        {/* Hero Overview Banner */}
        <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] text-[11px] font-semibold mb-2">
              <Rocket className="w-3.5 h-3.5" />
              <span>{t.adminSetup}</span>
            </div>
            <h2 className="font-display text-lg md:text-xl font-semibold text-[#242424] dark:text-white">
              {t.setupWizardTitle}
            </h2>
            <p className="text-xs md:text-sm text-[#616161] dark:text-[#adadad] mt-1 leading-relaxed">
              {t.setupWizardSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {setupInfo?.setupState && (
              <span
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  setupInfo.setupState.isSetupCompleted
                    ? 'bg-[#dff6dd] dark:bg-[#132a13] text-[#107c10] dark:text-[#6ccb5f]'
                    : 'bg-[#fff4ce] dark:bg-[#3a2d0b] text-[#8a6300] dark:text-[#f5d061]'
                }`}
              >
                {setupInfo.setupState.isSetupCompleted
                  ? `Ready · ${setupInfo.setupState.primaryDomain}`
                  : 'Awaiting Initial Setup'}
              </span>
            )}
            <button
              type="button"
              onClick={loadSetupData}
              disabled={loadingSetup}
              className="px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] hover:bg-[#ededed] dark:hover:bg-[#2e2e2e] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSetup ? 'animate-spin' : ''}`} />
              <span>{t.relayRefreshBtn}</span>
            </button>
          </div>
        </section>

        {/* 5-Step Interactive Stepper */}
        <nav
          aria-label="Setup Progress"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2"
        >
          {stepsMeta.map((item) => {
            const active = step === item.id;
            const completed = step > item.id || (item.id === 5 && Boolean(bootstrapResult));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(item.id)}
                className={`px-3 py-2.5 rounded-lg border text-start transition-colors flex items-center gap-2 ${
                  active
                    ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] font-semibold'
                    : completed
                      ? 'border-[#9fd89f] dark:border-[#265c26] bg-[#f1faf1] dark:bg-[#132a13]/70 text-[#107c10] dark:text-[#6ccb5f] font-medium'
                      : 'border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] text-[#616161] dark:text-[#adadad] hover:bg-[#fafafa] dark:hover:bg-[#242424]'
                }`}
              >
                {completed && !active ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <span className="w-5 h-5 rounded-md bg-black/5 dark:bg-white/10 text-[11px] font-bold flex items-center justify-center shrink-0">
                    {item.id}
                  </span>
                )}
                <span className="text-xs truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {setupLoadError && (
          <div className="rounded-lg border border-[#f1bbbc] bg-[#fdf3f4] dark:bg-[#3a1618] dark:border-[#6e2a2d] px-4 py-3 text-xs text-[#c50f1f] dark:text-[#f87171]">
            {setupLoadError}
          </div>
        )}

        {/* STEP 1: Infrastructure Preflight Checks */}
        {step === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="lg:col-span-2 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-4">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <span>{t.setupChecksHeading}</span>
                </h3>
                <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
                  {t.setupChecksSubtitle}
                </p>
              </div>

              <div className="divide-y divide-[#ededed] dark:divide-[#292929] border border-[#ededed] dark:border-[#292929] rounded-lg">
                {(setupInfo?.setupState.checks ?? []).map((chk) => (
                  <div
                    key={chk.id}
                    className="p-3.5 flex items-start justify-between gap-3 bg-[#fafafa]/60 dark:bg-[#181818]/60"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5">{renderCheckIcon(chk.status)}</div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#242424] dark:text-white">
                          {chk.name}
                        </p>
                        <p className="text-xs text-[#616161] dark:text-[#adadad] mt-0.5">
                          {chk.details}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 ${
                        chk.status === 'READY'
                          ? 'bg-[#dff6dd] dark:bg-[#132a13] text-[#107c10] dark:text-[#6ccb5f]'
                          : chk.status === 'WARNING'
                            ? 'bg-[#fff4ce] dark:bg-[#3a2d0b] text-[#8a6300] dark:text-[#f5d061]'
                            : 'bg-[#fdf3f4] dark:bg-[#3a1618] text-[#c50f1f] dark:text-[#f87171]'
                      }`}
                    >
                      {chk.status}
                    </span>
                  </div>
                ))}
                {!loadingSetup && (setupInfo?.setupState.checks.length ?? 0) === 0 && (
                  <div className="p-4 text-xs text-[#616161] dark:text-[#adadad]">
                    No preflight telemetry reported.
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Plug className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>Service Endpoints</span>
              </h3>
              <div className="flex flex-col gap-2 text-xs">
                {setupInfo &&
                  [
                    { label: 'MCP JSON-RPC', value: setupInfo.endpoints.mcp, k: 'ep_mcp' },
                    {
                      label: 'Setup Bootstrap API',
                      value: setupInfo.endpoints.setupBootstrapApi,
                      k: 'ep_setup',
                    },
                    {
                      label: 'Admin REST API',
                      value: setupInfo.endpoints.adminManagementApi,
                      k: 'ep_admin',
                    },
                    {
                      label: 'API Keys Endpoint',
                      value: setupInfo.endpoints.apiKeysApi,
                      k: 'ep_keys',
                    },
                    {
                      label: 'OAuth Discovery',
                      value: setupInfo.endpoints.oauthProtectedResource,
                      k: 'ep_prm',
                    },
                    {
                      label: 'Health Probe',
                      value: setupInfo.endpoints.healthCheck,
                      k: 'ep_health',
                    },
                  ].map((item) => (
                    <div
                      key={item.k}
                      className="rounded-md border border-[#ededed] dark:border-[#292929] bg-[#fafafa] dark:bg-[#181818] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
                          {item.label}
                        </p>
                        <code dir="ltr" className="text-[11px] font-mono break-all">
                          {item.value}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(item.k, item.value)}
                        className="p-1.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] shrink-0"
                        aria-label={`Copy ${item.label}`}
                      >
                        {copiedKey === item.k ? (
                          <Check className="w-3 h-3 text-[#107c10]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  ))}
              </div>
            </section>
          </div>
        )}

        {/* STEP 2: Organization Tenant & Admin Identity */}
        {step === 2 && (
          <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium text-[#424242] dark:text-[#d6d6d6]">
                {t.setupOrgNameLabel}
              </span>
              <input
                type="text"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                placeholder="Vanguard Enterprise"
                className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-sm"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium text-[#424242] dark:text-[#d6d6d6]">
                {t.setupDomainLabel}
              </span>
              <input
                dir="ltr"
                type="text"
                value={primaryDomain}
                onChange={(e) => {
                  const nextDomain = e.target.value;
                  setPrimaryDomain(nextDomain);
                  if (adminEmail.startsWith('postmaster@')) {
                    setAdminEmail(`postmaster@${nextDomain.trim().toLowerCase() || 'example.com'}`);
                  }
                }}
                placeholder="acme-mail.io"
                className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-sm font-mono"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium text-[#424242] dark:text-[#d6d6d6]">
                {t.setupAdminNameLabel}
              </span>
              <input
                type="text"
                value={adminDisplayName}
                onChange={(e) => setAdminDisplayName(e.target.value)}
                placeholder="Exchange Administrator"
                className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-sm"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium text-[#424242] dark:text-[#d6d6d6]">
                {t.setupAdminEmailLabel}
              </span>
              <input
                dir="ltr"
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="postmaster@acme-mail.io"
                className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-sm font-mono"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs md:col-span-2">
              <span className="font-medium text-[#424242] dark:text-[#d6d6d6]">
                {t.planLabel}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(['STANDARD', 'ENTERPRISE', 'SOVEREIGN'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setPlan(tier)}
                    className={`px-3.5 py-2.5 rounded-lg border text-start transition-colors ${
                      plan === tier
                        ? 'border-[#0f6cbd] bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5]'
                        : 'border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{tier}</p>
                    <p className="text-[11px] text-[#616161] dark:text-[#adadad] mt-0.5">
                      {tier === 'SOVEREIGN'
                        ? '3650d retention · Mandatory MFA · Dedicated HSM DKIM'
                        : tier === 'ENTERPRISE'
                          ? '2555d retention · Mandatory MFA · Full MCP & Relay'
                          : '365d retention · Core Exchange & SMTP'}
                    </p>
                  </button>
                ))}
              </div>
            </label>
          </section>
        )}

        {/* STEP 3: DNS, DKIM & Security Hardening */}
        {step === 3 && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <section className="lg:col-span-2 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-4">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>DKIM, DMARC & Compliance</span>
              </h3>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium text-[#424242] dark:text-[#d6d6d6]">
                  {t.setupDkimSelectorLabel}
                </span>
                <input
                  dir="ltr"
                  type="text"
                  value={dkimSelector}
                  onChange={(e) => setDkimSelector(e.target.value)}
                  className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-xs font-mono"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium text-[#424242] dark:text-[#d6d6d6]">
                  {t.setupDmarcPolicyLabel}
                </span>
                <select
                  value={dmarcPolicy}
                  onChange={(e) =>
                    setDmarcPolicy(e.target.value as 'none' | 'quarantine' | 'reject')
                  }
                  className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-xs"
                >
                  <option value="none">{t.dmarcNone}</option>
                  <option value="quarantine">{t.dmarcQuarantine}</option>
                  <option value="reject">{t.dmarcReject}</option>
                </select>
              </label>

              <label className="flex items-start gap-2.5 text-xs cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={enableLitigationHold}
                  onChange={(e) => setEnableLitigationHold(e.target.checked)}
                  className="mt-0.5 rounded border-[#d1d1d1]"
                />
                <span>{t.setupLitigationHoldLabel}</span>
              </label>

              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={generateMasterApiKey}
                  onChange={(e) => setGenerateMasterApiKey(e.target.checked)}
                  className="mt-0.5 rounded border-[#d1d1d1]"
                />
                <span>{t.setupGenerateMasterKeyLabel}</span>
              </label>
            </section>

            <section className="lg:col-span-3 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <span>{t.dnsOnboardingChecklistTitle} ({cleanDomain})</span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'dns_preview',
                      `${cleanDomain}. IN MX 10 mx.${cleanDomain}.\n${cleanDomain}. IN TXT "v=spf1 mx include:_spf.${cleanDomain} ~all"\n${cleanSelector}._domainkey.${cleanDomain}. IN TXT "v=DKIM1; k=rsa; p=MIIBIjANBgkqh..."\n_dmarc.${cleanDomain}. IN TXT "v=DMARC1; p=${dmarcPolicy}; rua=mailto:dmarc@${cleanDomain}"`
                    )
                  }
                  className="px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-[11px] inline-flex items-center gap-1"
                >
                  {copiedKey === 'dns_preview' ? (
                    <Check className="w-3 h-3 text-[#107c10]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKey === 'dns_preview' ? t.copiedLabel : t.copyDnsBtn}</span>
                </button>
              </div>

              <div className="rounded-lg border border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#161616] divide-y divide-[#ededed] dark:divide-[#262626]">
                {[
                  {
                    key: 'mx',
                    type: 'MX',
                    host: cleanDomain,
                    val: `10 mx.${cleanDomain}`,
                  },
                  {
                    key: 'spf',
                    type: 'TXT (SPF)',
                    host: cleanDomain,
                    val: `v=spf1 mx include:_spf.${cleanDomain} ~all`,
                  },
                  {
                    key: 'dkim',
                    type: 'TXT (DKIM)',
                    host: `${cleanSelector}._domainkey.${cleanDomain}`,
                    val: 'v=DKIM1; k=rsa; p=<generated-on-provision>',
                  },
                  {
                    key: 'dmarc',
                    type: 'TXT (DMARC)',
                    host: `_dmarc.${cleanDomain}`,
                    val: `v=DMARC1; p=${dmarcPolicy}; rua=mailto:dmarc@${cleanDomain}; adkim=s; aspf=s`,
                  },
                ].map((rec) => (
                  <div
                    key={rec.key}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span dir="ltr" className="font-mono font-bold text-[#0f6cbd] dark:text-[#62abf5]">
                          {rec.type}
                        </span>
                        <span dir="ltr" className="font-mono text-[#616161] dark:text-[#adadad] truncate">
                          {rec.host}
                        </span>
                      </div>
                      <p dir="ltr" className="font-mono text-[#242424] dark:text-[#e5e7eb] truncate text-start">
                        {rec.val}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(`wiz_${rec.key}`, rec.val)}
                      className="px-2 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-[10.5px] inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedKey === `wiz_${rec.key}` ? (
                        <Check className="w-3 h-3 text-[#107c10]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedKey === `wiz_${rec.key}` ? t.copiedLabel : t.dnsCopyValueBtn}</span>
                    </button>
                  </div>
                ))}
              </div>

              <pre
                dir="ltr"
                className="flex-1 rounded-lg border border-[#2e2e2e] bg-[#161616] text-[#e5e7eb] p-3 text-[11px] font-mono overflow-x-auto leading-relaxed"
              >{`${cleanDomain}.            IN  MX   10 mx.${cleanDomain}.
${cleanDomain}.            IN  TXT  "v=spf1 mx include:_spf.${cleanDomain} ~all"
${cleanSelector}._domainkey.${cleanDomain}.  IN  TXT  "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A..."
_dmarc.${cleanDomain}.     IN  TXT  "v=DMARC1; p=${dmarcPolicy}; rua=mailto:dmarc@${cleanDomain}; adkim=s; aspf=s"`}</pre>
            </section>
          </div>
        )}

        {/* STEP 4: One-Click Install / Coolify / GitHub Actions + API Key & Multi-Auth Manager */}
        {step === 4 && (
          <div className="flex flex-col gap-5">
            {/* Deployment Manifest Tabs */}
            <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                  <h3 className="text-sm font-semibold">
                    One-Click Deployment, Coolify & GitHub Actions CI/CD
                  </h3>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'coolify', label: 'Coolify Stack', icon: Server },
                      { id: 'bash', label: 'One-Click Script', icon: Terminal },
                      { id: 'compose', label: 'Docker Compose', icon: Database },
                      { id: 'github', label: 'GitHub Actions', icon: Rocket },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = deployTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDeployTab(tab.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                          active
                            ? 'bg-[#0f6cbd] text-white font-semibold'
                            : 'bg-[#fafafa] dark:bg-[#242424] border border-[#d1d1d1] dark:border-[#3d3d3d] hover:bg-[#ededed] dark:hover:bg-[#2e2e2e]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold">{deploymentSnippets[deployTab].title}</p>
                    <p className="text-[11px] text-[#616161] dark:text-[#adadad]">
                      {deploymentSnippets[deployTab].subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(`deploy_${deployTab}`, deploymentSnippets[deployTab].code)
                    }
                    className="px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-[11px] inline-flex items-center gap-1"
                  >
                    {copiedKey === `deploy_${deployTab}` ? (
                      <Check className="w-3 h-3 text-[#107c10]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>
                      {copiedKey === `deploy_${deployTab}` ? t.copiedLabel : t.deployCopyCommandBtn}
                    </span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="rounded-lg border border-[#2e2e2e] bg-[#161616] text-[#e5e7eb] p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed"
                >
                  {deploymentSnippets[deployTab].code}
                </pre>
              </div>
            </section>

            {/* Multi-Auth Matrix & API Key Manager */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {/* API Keys Card */}
              <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-3.5">
                <div>
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                    <span>{t.apiKeysHeading}</span>
                  </h3>
                  <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
                    {t.apiKeysSubtitle}
                  </p>
                </div>

                <form onSubmit={handleCreateApiKey} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder={t.apiKeyNameLabel}
                    className="flex-1 min-w-[180px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={keyBusy}
                    className="px-3.5 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {t.apiKeyCreateBtn}
                  </button>
                </form>

                {keyError && (
                  <p className="text-xs text-[#c50f1f] dark:text-[#f87171]">{keyError}</p>
                )}

                {createdKeySecret && (
                  <div className="rounded-md border border-[#9fd89f] bg-[#f1faf1] dark:bg-[#132a13] dark:border-[#265c26] p-3 text-xs flex flex-col gap-1.5">
                    <p className="font-semibold text-[#107c10] dark:text-[#6ccb5f]">
                      One-time API Key Generated (copy now):
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <code
                        dir="ltr"
                        className="font-mono text-[11px] break-all bg-black/5 dark:bg-white/10 px-2 py-1 rounded flex-1"
                      >
                        {createdKeySecret}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy('created_key', createdKeySecret)}
                        className="px-2 py-1 rounded border border-[#9fd89f] bg-white dark:bg-[#1f1f1f] text-[11px] inline-flex items-center gap-1 shrink-0"
                      >
                        {copiedKey === 'created_key' ? (
                          <Check className="w-3 h-3 text-[#107c10]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedKey === 'created_key' ? t.copiedLabel : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto border border-[#ededed] dark:border-[#292929] rounded-lg">
                  <table className="w-full text-xs text-start border-collapse">
                    <thead>
                      <tr className="border-b border-[#ededed] dark:border-[#292929] bg-[#fafafa] dark:bg-[#181818] text-[#616161] dark:text-[#adadad]">
                        <th className="py-2 px-3 font-medium text-start">{t.apiKeyNameLabel}</th>
                        <th className="py-2 px-3 font-medium text-start">{t.apiKeyPrefixHeader}</th>
                        <th className="py-2 px-3 font-medium text-start">{t.apiKeyScopesHeader}</th>
                        <th className="py-2 px-3 font-medium text-end">{t.thActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                      {apiKeys.map((k) => (
                        <tr key={k.id}>
                          <td className="py-2 px-3 font-medium">{k.name}</td>
                          <td dir="ltr" className="py-2 px-3 font-mono text-[11px]">
                            {k.keyPrefix}…
                          </td>
                          <td dir="ltr" className="py-2 px-3 font-mono text-[11px] text-[#616161] dark:text-[#adadad]">
                            {k.scopes.join(', ')}
                          </td>
                          <td className="py-2 px-3 text-end">
                            <button
                              type="button"
                              disabled={keyBusy}
                              onClick={() => handleRevokeApiKey(k.id)}
                              className="px-2 py-1 rounded border border-[#f1bbbc] dark:border-[#6e2a2d] bg-[#fdf3f4] dark:bg-[#3a1618] text-[#c50f1f] dark:text-[#f87171] text-[11px] inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{t.apiKeyRevokeBtn}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                      {apiKeys.length === 0 && (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-4 px-3 text-center text-xs text-[#616161] dark:text-[#adadad]"
                          >
                            {activeKeyOrgId
                              ? `No active API keys in ${activeKeyOrgId}.`
                              : 'Initialize your first tenant in Step 5 to issue database-backed API keys.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Supported Auth Schemes + Ready Curl Examples */}
              <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <Lock className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                      <span>{t.multiAuthHeading}</span>
                    </h3>
                    <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
                      {t.multiAuthSubtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('auth_curl', authCurlExample)}
                    className="px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-[11px] inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === 'auth_curl' ? (
                      <Check className="w-3 h-3 text-[#107c10]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === 'auth_curl' ? t.copiedLabel : 'Copy cURL'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {(setupInfo?.supportedAuthMethods ?? []).map((method) => (
                    <div
                      key={method.id}
                      className="rounded-md border border-[#ededed] dark:border-[#292929] bg-[#fafafa] dark:bg-[#181818] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="font-semibold">{method.label}</span>
                      <code dir="ltr" className="font-mono text-[#0f6cbd] dark:text-[#62abf5]">
                        {method.header}
                      </code>
                    </div>
                  ))}
                </div>

                <pre
                  dir="ltr"
                  className="rounded-lg border border-[#2e2e2e] bg-[#161616] text-[#e5e7eb] p-3 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-[220px]"
                >
                  {authCurlExample}
                </pre>
              </section>
            </div>
          </div>
        )}

        {/* STEP 5: Finalize / Provisioning Complete */}
        {step === 5 && (
          <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-5 flex flex-col gap-5">
            {!bootstrapResult ? (
              <div className="flex flex-col gap-4">
                <h3 className="text-sm font-semibold">Review & Initialize Exchange Tenant</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg border border-[#ededed] dark:border-[#292929] bg-[#fafafa] dark:bg-[#181818] p-3">
                    <p className="text-[#616161] dark:text-[#adadad]">{t.setupOrgNameLabel}</p>
                    <p className="font-semibold mt-1">
                      {organizationName} ({plan})
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#ededed] dark:border-[#292929] bg-[#fafafa] dark:bg-[#181818] p-3">
                    <p className="text-[#616161] dark:text-[#adadad]">{t.setupDomainLabel}</p>
                    <p dir="ltr" className="font-mono font-semibold mt-1">
                      {cleanDomain} · DKIM {cleanSelector} · p={dmarcPolicy}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#ededed] dark:border-[#292929] bg-[#fafafa] dark:bg-[#181818] p-3">
                    <p className="text-[#616161] dark:text-[#adadad]">{t.setupAdminEmailLabel}</p>
                    <p dir="ltr" className="font-mono font-semibold mt-1">
                      {adminEmail}
                    </p>
                  </div>
                </div>
                {bootstrapError && (
                  <div className="rounded-md border border-[#f1bbbc] bg-[#fdf3f4] dark:bg-[#3a1618] dark:border-[#6e2a2d] px-3 py-2 text-xs text-[#c50f1f] dark:text-[#f87171]">
                    {bootstrapError}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                <div className="rounded-lg border border-[#9fd89f] bg-[#f1faf1] dark:bg-[#132a13] dark:border-[#265c26] p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#107c10] dark:text-[#6ccb5f] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#107c10] dark:text-[#6ccb5f]">
                      {t.setupSuccessHeading} — {bootstrapResult.primaryDomain}
                    </h3>
                    <p className="text-xs text-[#424242] dark:text-[#d6d6d6] mt-1">
                      {t.setupSuccessBody}
                    </p>
                    <p dir="ltr" className="text-[11px] font-mono mt-1.5 text-[#616161] dark:text-[#adadad]">
                      Tenant ID: {bootstrapResult.tenantId} · Admin Mailbox: {bootstrapResult.adminEmail}
                    </p>
                  </div>
                </div>

                {bootstrapResult.masterApiKey && (
                  <div className="rounded-lg border border-[#f5d061] bg-[#fff9e6] dark:bg-[#3a2d0b] dark:border-[#785a14] p-4 flex flex-col gap-2">
                    <p className="text-xs font-semibold text-[#8a6300] dark:text-[#f5d061]">
                      {t.setupMasterKeyWarning}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <code
                        dir="ltr"
                        className="font-mono text-xs break-all bg-black/5 dark:bg-black/30 px-3 py-1.5 rounded flex-1"
                      >
                        {bootstrapResult.masterApiKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy('master_key', bootstrapResult.masterApiKey!)}
                        className="px-3 py-1.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-medium inline-flex items-center gap-1 shrink-0"
                      >
                        {copiedKey === 'master_key' ? (
                          <Check className="w-3.5 h-3.5 text-[#107c10]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === 'master_key' ? t.copiedLabel : 'Copy Key'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{t.mcpClientConfigHeading}</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'mcp_snippet',
                            JSON.stringify(bootstrapResult.mcpConfigSnippet, null, 2)
                          )
                        }
                        className="px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-[11px] inline-flex items-center gap-1"
                      >
                        {copiedKey === 'mcp_snippet' ? (
                          <Check className="w-3 h-3 text-[#107c10]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedKey === 'mcp_snippet' ? t.copiedLabel : 'Copy JSON'}</span>
                      </button>
                    </div>
                    <pre
                      dir="ltr"
                      className="rounded-lg border border-[#2e2e2e] bg-[#161616] text-[#e5e7eb] p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed"
                    >
                      {JSON.stringify(bootstrapResult.mcpConfigSnippet, null, 2)}
                    </pre>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold">
                      Provisioned DNS & DKIM Records ({bootstrapResult.domains.length})
                    </span>
                    <div className="border border-[#ededed] dark:border-[#292929] rounded-lg divide-y divide-[#ededed] dark:divide-[#292929] text-[11px]">
                      {bootstrapResult.domains.map((dom) => (
                        <div key={dom.id} className="p-3 flex flex-col gap-1">
                          <div className="flex items-center justify-between">
                            <code dir="ltr" className="font-mono font-semibold">
                              {dom.domainName}
                            </code>
                            <span className="px-2 py-0.5 rounded bg-[#dff6dd] dark:bg-[#132a13] text-[#107c10] dark:text-[#6ccb5f] font-semibold">
                              {dom.status}
                            </span>
                          </div>
                          <p dir="ltr" className="font-mono text-[#616161] dark:text-[#adadad] truncate">
                            MX: {dom.mxTarget} · Selector: {dom.dkimSelector}
                          </p>
                          <p dir="ltr" className="font-mono text-[#616161] dark:text-[#adadad] truncate">
                            {dom.dmarcPolicy}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    href="/"
                    className="px-4 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>{t.setupOpenMailBtn}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
                  </Link>
                  <Link
                    href="/admin"
                    className="px-4 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] hover:bg-[#ededed] dark:hover:bg-[#2e2e2e] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>{t.setupOpenAdminBtn}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
                  </Link>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Footer Navigation Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((prev) => Math.max(1, prev - 1) as 1 | 2 | 3 | 4 | 5)}
            className="px-3.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t.setupBackBtn}</span>
          </button>

          <div className="flex items-center gap-2.5">
            {step < 5 && (
              <button
                type="button"
                onClick={() => setStep((prev) => Math.min(5, prev + 1) as 1 | 2 | 3 | 4 | 5)}
                className="px-3.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] hover:bg-[#fafafa] dark:hover:bg-[#292929] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>{t.setupNextBtn}</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            )}

            <button
              type="button"
              disabled={bootstrapping}
              onClick={handleRunBootstrap}
              className="px-4 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Rocket className="w-3.5 h-3.5" />
              <span>{bootstrapping ? t.setupBootstrappingBtn : t.setupExecuteBootstrapBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
