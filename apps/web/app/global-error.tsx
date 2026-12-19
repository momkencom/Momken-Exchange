'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-[#f5f5f5] text-[#242424] p-6 font-sans">
        <div className="max-w-md w-full rounded-xl border border-[#e0e0e0] bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-semibold mb-2">Service temporarily unavailable</h1>
          <p className="text-xs text-[#616161] mb-4">
            Vanguard Exchange encountered an unexpected error while rendering the page.
          </p>
          {error.digest ? (
            <p className="text-[11px] font-mono text-[#707070] mb-4">Ref: {error.digest}</p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            className="px-4 py-2 rounded-md bg-[#0f6cbd] text-white text-xs font-semibold"
          >
            Reload workspace
          </button>
        </div>
      </body>
    </html>
  );
}
