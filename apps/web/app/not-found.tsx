import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#f5f5f5] px-6 text-[#242424] dark:bg-[#141414] dark:text-[#f5f5f5]">
      <section className="w-full max-w-lg rounded-2xl border border-[#e0e0e0] bg-white p-8 text-center shadow-sm dark:border-[#2e2e2e] dark:bg-[#1f1f1f]">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#0f6cbd] dark:text-[#62abf5]">404</p>
        <h1 className="mt-3 text-2xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-[#616161] dark:text-[#adadad]">
          The page you requested does not exist or may have moved.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex rounded-md bg-[#0f6cbd] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115ea3]"
        >
          Return to Exchange
        </Link>
      </section>
    </main>
  );
}
