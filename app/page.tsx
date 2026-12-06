import { cookies } from 'next/headers';
import { getExchangeStore, getTenantDataset } from '@/lib/exchange-store';
import { LOCALE_STORAGE_KEY, THEME_STORAGE_KEY, type Locale } from '@/lib/i18n';
import { UserMailShell } from '@/components/exchange/UserMailShell';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const cookieStore = await cookies();
  const initialLocale: Locale =
    cookieStore.get(LOCALE_STORAGE_KEY)?.value === 'ar' ? 'ar' : 'en';
  const initialDarkMode = cookieStore.get(THEME_STORAGE_KEY)?.value === 'dark';

  const store = getExchangeStore();
  const initialDataset = getTenantDataset('org_meridian')!;

  const organizations = Object.values(store).map((entry) => ({
    id: entry.organization.id,
    name: entry.organization.name,
    primaryDomain: entry.organization.primaryDomain,
    plan: entry.organization.plan,
  }));

  return (
    <UserMailShell
      initialOrganizations={organizations}
      initialDataset={initialDataset}
      initialLocale={initialLocale}
      initialDarkMode={initialDarkMode}
    />
  );
}
