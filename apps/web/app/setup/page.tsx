import { cookies } from 'next/headers';
import { LOCALE_STORAGE_KEY, THEME_STORAGE_KEY, type Locale } from '@/lib/i18n';
import { FirstSetupWizard } from '@/components/exchange/FirstSetupWizard';

export const dynamic = 'force-dynamic';

export default async function FirstSetupPage() {
  const cookieStore = await cookies();
  const initialLocale: Locale =
    cookieStore.get(LOCALE_STORAGE_KEY)?.value === 'ar' ? 'ar' : 'en';
  const initialDarkMode = cookieStore.get(THEME_STORAGE_KEY)?.value === 'dark';

  return (
    <FirstSetupWizard
      initialLocale={initialLocale}
      initialDarkMode={initialDarkMode}
    />
  );
}
