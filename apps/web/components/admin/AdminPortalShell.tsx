'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowUpRight,
  Bell,
  Building2,
  Globe,
  Layers,
  Mail,
  Moon,
  Plug,
  Rocket,
  Scale,
  Server,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { AuthSessionSummary, NestDomainModuleSpec } from '@/packages/types/src/index';
import type { ExchangeTenantDataset } from '@/lib/exchange-store';
import {
  LOCALE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  UI_COPY,
  type Locale,
} from '@/lib/i18n';
import { AdminCenterWorkspace, type AdminTab } from '@/components/exchange/AdminCenterWorkspace';
import { SmtpTransportConsole } from '@/components/exchange/SmtpTransportConsole';
import { McpOAuthConsole } from '@/components/exchange/McpOAuthConsole';
import { FirstSetupWizard } from '@/components/exchange/FirstSetupWizard';
import {
  AuthSessionControl,
  SignInGateModal,
  type TenantAuthUserItem,
} from '@/components/exchange/AuthSessionControl';
import { SecuritySessionsModal } from '@/components/exchange/SecuritySessionsModal';

type AdminPortalSection = AdminTab | 'TRANSPORT' | 'MCP' | 'SETUP';

interface TenantOption {
  id: string;
  name: string;
  primaryDomain: string;
  plan: string;
}

interface AdminPortalShellProps {
  initialOrganizations: TenantOption[];
  initialDataset: ExchangeTenantDataset;
  domainBoundaries: NestDomainModuleSpec[];
  initialLocale?: Locale;
  initialDarkMode?: boolean;
}

export function AdminPortalShell({
  initialOrganizations,
  initialDataset,
  domainBoundaries,
  initialLocale = 'en',
  initialDarkMode = false,
}: AdminPortalShellProps) {
  const [organizations, setOrganizations] = useState<TenantOption[]>(initialOrganizations);
  const [activeOrgId, setActiveOrgId] = useState(initialDataset.organization.id);
  const [dataset, setDataset] = useState<ExchangeTenantDataset>(initialDataset);
  const [section, setSection] = useState<AdminPortalSection>('OVERVIEW');
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const [darkMode, setDarkMode] = useState(initialDarkMode);
  const [mobilePrefsOpen, setMobilePrefsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [quarantineVersion, setQuarantineVersion] = useState(0);
  const [activeSession, setActiveSession] = useState<AuthSessionSummary | null>(null);
  const [tenantUsers, setTenantUsers] = useState<TenantAuthUserItem[]>([]);
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);

  const t = UI_COPY[locale];

  useEffect(() => {
    const html = document.documentElement;
    if (darkMode) {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    document.cookie = `${THEME_STORAGE_KEY}=${darkMode ? 'dark' : 'light'}; path=/; max-age=31536000; SameSite=Lax`;
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
    document.cookie = `${LOCALE_STORAGE_KEY}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
  }, [locale]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (
        notificationsOpen &&
        notificationsRef.current &&
        !notificationsRef.current.contains(e.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotificationsOpen(false);
        setMobilePrefsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notificationsOpen]);

  const refreshWorkspace = useCallback(
    async (orgId = activeOrgId) => {
      const res = await fetch(
        `/api/exchange/workspace?organizationId=${encodeURIComponent(orgId)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          organizations?: TenantOption[];
          dataset: ExchangeTenantDataset;
        };
        if (data.organizations) {
          setOrganizations(data.organizations);
        }
        setDataset(data.dataset);
      }
    },
    [activeOrgId]
  );

  useEffect(() => {
    if (!activeOrgId) return;
    let cancelled = false;
    async function loadAdminAuth() {
      try {
        const res = await fetch(
          `/api/exchange/auth?organizationId=${encodeURIComponent(activeOrgId)}`,
          { cache: 'no-store' }
        );
        if (!cancelled && res.ok) {
          const data = (await res.json()) as {
            session: AuthSessionSummary;
            users: TenantAuthUserItem[];
          };
          setActiveSession(data.session);
          setTenantUsers(data.users ?? []);
        }
      } catch {
        // Ignore transient network errors
      }
    }
    void loadAdminAuth();
    return () => {
      cancelled = true;
    };
  }, [activeOrgId]);

  useEffect(() => {
    if (!activeOrgId) return;

    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectSSE = () => {
      try {
        eventSource = new EventSource(
          `/api/exchange/events?organizationId=${encodeURIComponent(activeOrgId)}`
        );

        eventSource.addEventListener('delivery_logged', () => {
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('quarantine_updated', () => {
          setQuarantineVersion((v) => v + 1);
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('email_received', () => {
          setQuarantineVersion((v) => v + 1);
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('email_updated', () => {
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('calendar_updated', () => {
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('task_updated', () => {
          refreshWorkspace(activeOrgId);
        });

        eventSource.addEventListener('contact_updated', () => {
          refreshWorkspace(activeOrgId);
        });

        eventSource.onerror = () => {
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }
          reconnectTimer = setTimeout(connectSSE, 5000);
        };
      } catch (err) {
        console.error('SSE admin connection error:', err);
      }
    };

    connectSSE();

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [activeOrgId, refreshWorkspace]);

  const handleSwitchTenant = async (newOrgId: string) => {
    setActiveOrgId(newOrgId);
    await refreshWorkspace(newOrgId);
  };

  const adminNotifications = dataset.notifications.filter(
    (n) => n.audience === 'ADMIN' || n.audience === 'ALL'
  );
  const unreadAdminNotifs = adminNotifications.filter((n) => !n.isRead).length;

  const handleMarkNotificationsRead = async () => {
    await fetch('/api/exchange/mailbox-prefs', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId: activeOrgId,
        kind: 'MARK_NOTIFICATIONS_READ',
        audience: 'ADMIN',
      }),
    });
    await refreshWorkspace(activeOrgId);
  };

  const quarantinedCount = dataset.messages.filter(
    (m) =>
      m.folder === 'JUNK' ||
      m.categories.some((c) => c.toLowerCase() === 'quarantined') ||
      m.dmarcResult === 'fail'
  ).length;

  const navItems: Array<{
    key: AdminPortalSection;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }> = [
    { key: 'OVERVIEW', label: t.adminOverview, shortLabel: t.adminOverview, icon: Activity },
    { key: 'MAILBOXES', label: t.adminMailboxes, shortLabel: t.adminShortMailboxes, icon: Mail },
    { key: 'DOMAINS', label: t.adminDomains, shortLabel: t.adminShortDomains, icon: Globe },
    { key: 'RULES_AUDIT', label: t.adminRulesAudit, shortLabel: t.adminShortRules, icon: Shield },
    {
      key: 'QUARANTINE',
      label: t.adminQuarantineQueue,
      shortLabel: t.adminShortQuarantine,
      icon: ShieldAlert,
      badgeCount: quarantinedCount,
    },
    { key: 'COMPLIANCE', label: t.navCompliance, shortLabel: t.adminShortCompliance, icon: Scale },
    { key: 'TRANSPORT', label: t.adminTransport, shortLabel: t.adminShortTransport, icon: Server },
    { key: 'MCP', label: t.adminMcp, shortLabel: t.adminShortMcp, icon: Plug },
    { key: 'SETUP', label: t.adminSetup, shortLabel: t.adminShortSetup, icon: Rocket },
    { key: 'ARCHITECTURE', label: t.adminArchitecture, shortLabel: t.adminShortArchitecture, icon: Layers },
  ];

  const activeLabel = navItems.find((n) => n.key === section)?.label ?? t.adminOverview;

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f5f5] dark:bg-[#141414] text-[#242424] dark:text-[#f5f5f5]">
      {/* Dedicated System Administration Suite Header (Charcoal Admin Chrome) */}
      <header className="sticky top-0 z-30 h-[52px] md:h-12 bg-[#201f1e] dark:bg-[#0d0d0d] text-white px-3 md:px-6 flex items-center justify-between gap-2 md:gap-4 shrink-0 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <span className="font-display text-sm md:text-[15px] font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            <span className="sm:hidden">{t.adminBrandShort}</span>
            <span className="hidden sm:inline">{t.adminBrand}</span>
          </span>
        </div>

        <nav aria-label={t.adminBrand} className="hidden lg:flex items-center gap-3 overflow-x-auto">
          {navItems.slice(0, 9).map((item) => {
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`h-12 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'border-[#479ef5] text-white font-semibold'
                    : 'border-transparent text-white/75 hover:text-white'
                }`}
              >
                <span>{item.shortLabel}</span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-600 text-white leading-none tabular-nums">
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div ref={notificationsRef} className="flex items-center gap-1.5 md:gap-2 shrink-0 min-w-0 relative">
          <div className="hidden md:flex">
            <AuthSessionControl
              locale={locale}
              organizationId={activeOrgId}
              session={activeSession}
              users={tenantUsers}
              onSessionUpdated={(nextSession, nextUsers) => {
                setActiveSession(nextSession);
                if (nextUsers) setTenantUsers(nextUsers);
                void refreshWorkspace(activeOrgId);
              }}
              onOpenSignIn={() => setSignInModalOpen(true)}
              onOpenSecurityModal={() => setSecurityModalOpen(true)}
              variant="header-dark"
            />
          </div>
          <button
            type="button"
            onClick={() => setNotificationsOpen((prev) => !prev)}
            aria-label={t.notificationsTitle}
            className="min-h-[40px] md:min-h-0 p-2 md:px-2.5 md:py-1.5 rounded-lg md:rounded-md border border-white/20 bg-white/10 text-white inline-flex items-center gap-1.5"
          >
            <Bell className="w-4 h-4 md:w-3.5 md:h-3.5" />
            {unreadAdminNotifs > 0 && (
              <span className="text-[11px] font-semibold tabular-nums">
                {unreadAdminNotifs}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobilePrefsOpen(true)}
            aria-label={t.adminSettingsTitle}
            className="lg:hidden min-h-[40px] px-2.5 py-1.5 rounded-lg border border-white/20 bg-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 max-w-[120px] min-w-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span dir="ltr" className="truncate font-mono">
              {dataset.organization.primaryDomain}
            </span>
          </button>

          <Link
            href="/setup"
            className="hidden sm:inline-flex min-h-[40px] md:min-h-0 px-2.5 py-1.5 rounded-lg md:rounded-md border border-white/20 bg-white/10 hover:bg-white/15 text-white text-xs font-medium whitespace-nowrap shrink-0 items-center gap-1 transition-colors"
          >
            <Rocket className="w-3.5 h-3.5 shrink-0" />
            <span>{t.adminShortSetup}</span>
          </Link>

          <Link
            href="/"
            className="min-h-[40px] md:min-h-0 px-3 md:px-3.5 py-1.5 rounded-lg md:rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
          >
            <span className="sm:hidden">{t.openUserPortalShort}</span>
            <span className="hidden sm:inline">{t.openUserPortal}</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0 rtl:-scale-x-100" />
          </Link>

          {notificationsOpen && (
            <div
              role="dialog"
              aria-label={t.notificationsTitle}
              className="absolute top-12 end-0 w-72 sm:w-80 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] text-[#242424] dark:text-[#f5f5f5] shadow-xl p-3 z-50"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#ededed] dark:border-[#292929]">
                <span className="text-xs font-semibold">{t.notificationsTitle}</span>
                {unreadAdminNotifs > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkNotificationsRead}
                    className="text-[11px] font-semibold text-[#0f6cbd] dark:text-[#62abf5] hover:underline"
                  >
                    {t.markAllReadBtn}
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#ededed] dark:divide-[#292929] max-h-64 overflow-y-auto">
                {adminNotifications.length === 0 ? (
                  <p className="py-4 text-xs text-center text-[#616161] dark:text-[#adadad]">
                    {t.noNotifications}
                  </p>
                ) : (
                  adminNotifications.slice(0, 6).map((n) => (
                    <div key={n.id} className="py-2 text-xs">
                      <p
                        dir="auto"
                        className={`font-semibold ${
                          n.isRead ? 'text-[#616161] dark:text-[#adadad]' : 'text-[#242424] dark:text-white'
                        }`}
                      >
                        {n.title}
                      </p>
                      <p dir="auto" className="text-[11px] text-[#616161] dark:text-[#adadad] mt-0.5">
                        {n.body}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Split Admin Portal: Dedicated Left Sidebar + Operations Canvas */}
      <div className="flex-1 flex max-w-[1600px] w-full mx-auto">
        {/* Desktop Admin Sidebar (248px) */}
        <aside
          aria-label={t.adminBrand}
          className="hidden lg:flex w-[248px] shrink-0 border-e border-[#e0e0e0] dark:border-[#2e2e2e] bg-[#fafafa] dark:bg-[#1b1b1b] p-4 flex-col justify-between gap-6"
        >
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-[#616161] dark:text-[#adadad] inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.managedOrganization}</span>
              </label>
              <select
                dir="ltr"
                aria-label={t.managedOrganization}
                value={activeOrgId}
                onChange={(e) => handleSwitchTenant(e.target.value)}
                className="w-full px-2.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#f5f5f5] focus:outline-none focus:border-[#0f6cbd] dark:focus:border-[#479ef5]"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.primaryDomain})
                  </option>
                ))}
              </select>
              <p dir="ltr" className="text-[11px] font-mono text-[#616161] dark:text-[#adadad] px-0.5 text-start">
                {dataset.organization.id} · {dataset.organization.plan}
              </p>
            </div>

            <nav aria-label={t.adminBrand} className="flex flex-col gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSection(item.key)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full min-h-[38px] flex items-center justify-between gap-2 px-3 py-2 rounded-md text-[13px] transition-colors text-start ${
                      active
                        ? 'bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] font-semibold'
                        : 'text-[#424242] dark:text-[#d6d6d6] hover:bg-[#ededed] dark:hover:bg-[#292929]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#c50f1f] text-white leading-none tabular-nums shrink-0">
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="border-t border-[#e0e0e0] dark:border-[#2e2e2e] pt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
              className="w-full px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e] inline-flex items-center justify-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.switchLanguage}</span>
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="w-full px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#e0e0e0] hover:bg-[#f0f0f0] dark:hover:bg-[#2e2e2e] inline-flex items-center justify-center gap-1.5"
            >
              {darkMode ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#0f6cbd]" />
              )}
              <span>{darkMode ? t.lightMode : t.darkMode}</span>
            </button>
          </div>
        </aside>

        {/* Admin Operations Main Viewport */}
        <main className="flex-1 min-w-0 p-3 pb-20 lg:p-6">
          {/* Context Header Breadcrumb */}
          <div className="mb-4 pb-3 border-b border-[#e0e0e0] dark:border-[#2e2e2e] flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#616161] dark:text-[#adadad]">
                {dataset.organization.name} ·{' '}
                <span dir="ltr" className="font-mono">
                  {dataset.organization.primaryDomain}
                </span>
              </p>
              <h1 className="text-lg font-semibold text-[#242424] dark:text-white">
                {activeLabel}
              </h1>
            </div>
            <span className="text-xs tabular-nums text-[#616161] dark:text-[#adadad]">
              {dataset.mailboxes.length} {t.mailboxesCountWord} · {dataset.domains.length}{' '}
              {t.domainsCountWord}
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeOrgId}-${section}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
            >
              {section === 'TRANSPORT' ? (
                <SmtpTransportConsole
                  locale={locale}
                  organizationId={activeOrgId}
                  primaryDomain={dataset.organization.primaryDomain}
                  mailboxes={dataset.mailboxes}
                  deliveries={dataset.deliveries}
                  onRefreshWorkspace={() => refreshWorkspace(activeOrgId)}
                />
              ) : section === 'MCP' ? (
                <McpOAuthConsole
                  locale={locale}
                  organizationId={activeOrgId}
                  defaultActorEmail={
                    dataset.mailboxes.find((m) => m.type === 'USER')?.primaryAddress ??
                    dataset.mailboxes[0]?.primaryAddress ??
                    `admin@${dataset.organization.primaryDomain}`
                  }
                  onRefreshWorkspace={() => refreshWorkspace(activeOrgId)}
                />
              ) : section === 'SETUP' ? (
                <FirstSetupWizard
                  embeddedInAdmin
                  initialLocale={locale}
                  initialDarkMode={darkMode}
                  organizationId={activeOrgId}
                  onSetupComplete={() => refreshWorkspace(activeOrgId)}
                />
              ) : (
                <AdminCenterWorkspace
                  locale={locale}
                  organization={dataset.organization}
                  domains={dataset.domains}
                  mailboxes={dataset.mailboxes}
                  distributionGroups={dataset.distributionGroups}
                  rbacAssignments={dataset.rbacAssignments}
                  transportRules={dataset.transportRules}
                  auditLogs={dataset.auditLogs}
                  domainBoundaries={domainBoundaries}
                  activeTab={section}
                  quarantineVersion={quarantineVersion}
                  activeSession={activeSession}
                  tenantUsers={tenantUsers}
                  onAuthUpdated={(nextSession, nextUsers) => {
                    setActiveSession(nextSession);
                    if (nextUsers) setTenantUsers(nextUsers);
                  }}
                  onTabChange={(next) => setSection(next)}
                  onOpenTransport={() => setSection('TRANSPORT')}
                  hideHeader
                  onRefreshWorkspace={() => refreshWorkspace(activeOrgId)}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Navigation for Admin Portal */}
      <nav
        aria-label={t.adminBrand}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[60px] bg-white/95 dark:bg-[#1f1f1f]/95 backdrop-blur-md border-t border-[#e0e0e0] dark:border-[#2e2e2e] flex items-center gap-0.5 overflow-x-auto px-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSection(item.key)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`min-w-[54px] flex-1 min-h-[48px] relative flex flex-col items-center justify-center rounded-xl transition-colors shrink-0 ${
                active
                  ? 'bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#479ef5] font-semibold'
                  : 'text-[#616161] dark:text-[#adadad] hover:text-[#242424] dark:hover:text-[#f5f5f5]'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span className="absolute top-1 end-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[#c50f1f] text-white text-[9px] font-bold flex items-center justify-center leading-none tabular-nums">
                  {item.badgeCount}
                </span>
              )}
              <span className="text-[10px] leading-tight mt-0.5 truncate max-w-[56px]">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Admin Preferences Bottom Sheet */}
      {mobilePrefsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.adminSettingsTitle}
          className="fixed inset-0 z-50 lg:hidden flex items-end bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full rounded-t-3xl bg-white dark:bg-[#1f1f1f] border-t border-[#e0e0e0] dark:border-[#2e2e2e] p-5 flex flex-col gap-4">
            <div className="w-10 h-1.5 bg-[#d1d1d1] dark:bg-[#424242] rounded-full mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#242424] dark:text-[#f5f5f5]">
                {t.adminSettingsTitle}
              </h3>
              <button
                type="button"
                onClick={() => setMobilePrefsOpen(false)}
                aria-label={t.closeSettings}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#616161] dark:text-[#adadad] hover:bg-[#f0f0f0] dark:hover:bg-[#292929]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-[#424242] dark:text-[#d6d6d6]">
              <span>{t.managedOrganization}</span>
              <select
                dir="ltr"
                aria-label={t.managedOrganization}
                value={activeOrgId}
                onChange={async (e) => {
                  await handleSwitchTenant(e.target.value);
                  setMobilePrefsOpen(false);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm text-[#242424] dark:text-[#f5f5f5]"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.primaryDomain})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#f5f5f5] inline-flex items-center justify-center gap-2"
              >
                <Globe className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
                <span>{t.switchLanguage}</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((prev) => !prev)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-xs font-medium text-[#242424] dark:text-[#f5f5f5] inline-flex items-center justify-center gap-2"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-[#0f6cbd]" />
                )}
                <span>{darkMode ? t.lightMode : t.darkMode}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <SignInGateModal
        locale={locale}
        organizationId={activeOrgId}
        open={
          signInModalOpen ||
          Boolean(activeSession?.enforceLoginGate && !activeSession.authenticated)
        }
        requiredByGate={Boolean(activeSession?.enforceLoginGate && !activeSession.authenticated)}
        defaultEmail={tenantUsers[0]?.email ?? `admin@${dataset.organization.primaryDomain}`}
        onClose={() => setSignInModalOpen(false)}
        onSignedIn={(nextSession, nextUsers) => {
          setActiveSession(nextSession);
          if (nextUsers) setTenantUsers(nextUsers);
          void refreshWorkspace(activeOrgId);
        }}
      />

      {securityModalOpen && (
        <SecuritySessionsModal
          open={securityModalOpen}
          locale={locale}
          organizationId={activeOrgId}
          currentUserEmail={activeSession?.email ?? undefined}
          onClose={() => setSecurityModalOpen(false)}
          onStatusUpdated={() => {
            void refreshWorkspace(activeOrgId);
          }}
        />
      )}
    </div>
  );
}
