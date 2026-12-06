export { UserMailShell } from '@/components/exchange/UserMailShell';

export const USER_WEB_APP_CONFIG = {
  appId: 'vanguard-web',
  routeBase: '/',
  defaultPort: 3000,
  modules: ['MAIL', 'CALENDAR', 'CONTACTS', 'TASKS'] as const,
} as const;
