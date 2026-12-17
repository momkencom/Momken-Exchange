import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTenantDataset, listOrganizations } from '@/lib/exchange-store';
import { NEST_DOMAIN_BOUNDARIES } from '@/apps/api/src/domain-boundaries';
import { LOCALE_STORAGE_KEY, THEME_STORAGE_KEY, type Locale } from '@/lib/i18n';
import { AdminPortalShell } from '@/components/admin/AdminPortalShell';

export const dynamic = 'force-dynamic';

export default async function AdminPortalPage() {
  const cookieStore = await cookies();
  const initialLocale: Locale =
    cookieStore.get(LOCALE_STORAGE_KEY)?.value === 'ar' ? 'ar' : 'en';
  const initialDarkMode = cookieStore.get(THEME_STORAGE_KEY)?.value === 'dark';

  const organizations = await listOrganizations();
  if (organizations.length === 0) {
    redirect('/setup');
  }

  const initialDataset = await getTenantDataset(organizations[0].id);
  if (!initialDataset) {
    redirect('/setup');
  }

  return (
    <AdminPortalShell
      initialOrganizations={organizations}
      initialDataset={initialDataset}
      domainBoundaries={NEST_DOMAIN_BOUNDARIES}
      initialLocale={initialLocale}
      initialDarkMode={initialDarkMode}
    />
  );
}
