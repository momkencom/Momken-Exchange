export { AdminPortalShell } from '@/components/admin/AdminPortalShell';

export const ADMIN_PORTAL_APP_CONFIG = {
  appId: 'vanguard-admin',
  routeBase: '/admin',
  defaultPort: 3001,
  modules: ['OVERVIEW', 'MAILBOXES', 'DOMAINS', 'RULES_AUDIT', 'TRANSPORT', 'ARCHITECTURE'] as const,
} as const;
