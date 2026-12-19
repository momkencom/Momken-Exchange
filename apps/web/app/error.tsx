'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[vanguard-web] Unhandled route error:', error.digest || error.message);
  }, [error]);

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#f5f5f5] dark:bg-[#141414] p-6">
      <div className="max-w-md w-full rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-6 text-center shadow-sm">
        <div className="mx-auto w-11 h-11 rounded-full bg-amber-100 dark:bg-amber-950/50 flex items-center justify-center mb-4">
          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400" />
        </div>
        <h1 className="text-base font-semibold text-[#242424] dark:text-white mb-2">
          Something went wrong
        </h1>
        <p className="text-xs text-[#616161] dark:text-[#adadad] mb-5 leading-relaxed">
          An unexpected error interrupted this workspace view. Your data is safe—try reloading the section.
        </p>
        {error.digest ? (
          <p className="text-[11px] font-mono text-[#707070] dark:text-[#8f8f8f] mb-4">
            Ref: {error.digest}
          </p>
        ) : null}
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Try again</span>
        </button>
      </div>
    </main>
  );
}
