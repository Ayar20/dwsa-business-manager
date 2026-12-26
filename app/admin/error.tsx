"use client";

import { useEffect } from "react";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[AdminError Boundary]:", error);
  }, [error]);

  const hardReload = async () => {
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Reload anyway
    }
    window.location.reload();
  };

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
        Super Admin page could not load
      </h2>
      <p className="max-w-md text-sm text-slate-500 dark:text-slate-400">
        This is often a stale cached version after an update. Reloading with a
        cleared cache usually fixes it. Your platform data is safe.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Try Again
        </button>
        <button
          type="button"
          onClick={hardReload}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          Clear Cache &amp; Reload
        </button>
      </div>
    </div>
  );
}
