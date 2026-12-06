import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plus-jakarta',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
});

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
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
