"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, Trash2 } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    console.error("[GlobalError Boundary]:", error);
  }, [error]);

  const handleHardReset = async () => {
    setClearing(true);
    try {
      // 1. Unregister any service workers that may have cached corrupted responses
      if ("serviceWorker" in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.unregister();
        }
      }

      // 2. Clear all CacheStorage
      if ("caches" in window) {
        const keys = await caches.keys();
        for (const key of keys) {
          await caches.delete(key);
        }
      }

      // 3. Clear sessionStorage and reload
      sessionStorage.clear();
      window.location.reload();
    } catch {
      window.location.reload();
    }
  };

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-black text-white dark:bg-white dark:text-black">
        <AlertTriangle className="h-8 w-8 text-white dark:text-black" />
      </div>
      <div className="max-w-md">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Something went wrong
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          An unexpected error occurred during page rendering. Your business data is safe.
        </p>
        {error.message && (
          <p className="mt-2 text-xs font-mono text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 p-2 rounded-lg border border-slate-300 dark:border-slate-700">
            {error.message}
          </p>
        )}
        {error.digest && (
          <p className="mt-1 font-mono text-[11px] text-slate-400 dark:text-slate-600">
            Error Digest: {error.digest}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={reset}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow hover:bg-emerald-700 active:scale-95 transition-all"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Try Again</span>
        </button>

        <button
          onClick={handleHardReset}
          disabled={clearing}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 active:scale-95 transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          <Trash2 className="h-4 w-4 text-slate-500" />
          <span>{clearing ? "Clearing..." : "Reset Cache & Reload"}</span>
        </button>
      </div>
    </div>
  );
}
