import type { Metadata } from 'next';
import Script from 'next/script';
import { LOCALE_STORAGE_KEY, THEME_STORAGE_KEY } from '@/lib/i18n';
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

const preferenceBootstrap = `(() => {
  try {
    const readCookie = (name) => {
      const prefix = name + '=';
      const entry = document.cookie
        .split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith(prefix));
      return entry ? decodeURIComponent(entry.slice(prefix.length)) : '';
    };

    const locale = readCookie('${LOCALE_STORAGE_KEY}') === 'ar' ? 'ar' : 'en';
    const theme = readCookie('${THEME_STORAGE_KEY}');

    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.classList.toggle('dark', theme === 'dark');
  } catch {}
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <body
        className="bg-[#f5f5f5] text-[#242424] dark:bg-[#141414] dark:text-[#f5f5f5] antialiased selection:bg-[#0f6cbd] selection:text-white"
        suppressHydrationWarning
      >
        <Script id="vanguard-preferences" strategy="beforeInteractive">
          {preferenceBootstrap}
        </Script>
        {children}
      </body>
    </html>
  );
}
