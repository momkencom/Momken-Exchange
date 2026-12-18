import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LOCALE_STORAGE_KEY, THEME_STORAGE_KEY, type Locale } from '@/lib/i18n';
import './globals.css';

export const metadata: Metadata = {
  title: 'Vanguard Exchange — Enterprise Messaging & Collaboration',
  description:
    'Enterprise multi-tenant email, calendar, contacts, tasks, and SMTP mail transport platform.',
  openGraph: {
    title: 'Vanguard Exchange — Enterprise Messaging & Collaboration',
    description:
      'Enterprise multi-tenant email, calendar, contacts, tasks, and SMTP mail transport platform.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Vanguard Exchange — Enterprise Messaging & Collaboration',
    description:
      'Enterprise multi-tenant email, calendar, contacts, tasks, and SMTP mail transport platform.',
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const localeCookie = cookieStore.get(LOCALE_STORAGE_KEY)?.value;
  const themeCookie = cookieStore.get(THEME_STORAGE_KEY)?.value;
  const initialLocale: Locale = localeCookie === 'ar' ? 'ar' : 'en';
  const isDark = themeCookie === 'dark';

  return (
    <html
      lang={initialLocale}
      dir={initialLocale === 'ar' ? 'rtl' : 'ltr'}
      className={isDark ? 'dark' : undefined}
      suppressHydrationWarning
    >
      <body
        className="bg-[#f5f5f5] text-[#242424] dark:bg-[#141414] dark:text-[#f5f5f5] antialiased selection:bg-[#0f6cbd] selection:text-white"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
