"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Wifi, WifiOff, RefreshCw, CheckCircle2 } from "lucide-react";
import {
  getPendingOfflineSales,
  removeSyncedSale,
  type QueuedOfflineSale,
} from "@/lib/offline/db";
import { checkoutPOS } from "@/app/actions/pos";

export function OfflineSyncBanner() {
  const [isOnline, setIsOnline] = useState(true);
  const [pendingSales, setPendingSales] = useState<QueuedOfflineSale[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncedCount, setSyncedCount] = useState<number | null>(null);
  const [syncError, setSyncError] = useState("");

  const refreshPending = useCallback(async () => {
    const list = await getPendingOfflineSales();
    setPendingSales(list);
  }, []);

  const flushQueue = useCallback(async () => {
    if (syncing) return;
    const list = await getPendingOfflineSales();
    if (list.length === 0) return;

    setSyncing(true);
    setSyncError("");
    let successCount = 0;
    let firstError = "";

    for (const item of list) {
      try {
        // Replay with the original receipt reference so the server dedupes
        // a sale that was actually recorded before the connection dropped.
        const res = await checkoutPOS({
          ...item.input,
          clientReceiptNumber: item.input.clientReceiptNumber || item.receiptNumber,
        });
        if (res.success) {
          await removeSyncedSale(item.id);
          successCount++;
        } else if (!firstError) {
          firstError = res.error || "A queued sale could not be recorded.";
        }
      } catch (err) {
        console.warn("[Offline Sync] Failed to sync order:", item.id, err);
        if (!firstError) firstError = "Still offline or connection dropped during sync.";
      }
    }
    if (firstError) setSyncError(firstError);

    setSyncing(false);
    await refreshPending();

    if (successCount > 0) {
      setSyncedCount(successCount);
      setTimeout(() => setSyncedCount(null), 4000);
    }
  }, [syncing, refreshPending]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);
    refreshPending();

    const handleOnline = () => {
      setIsOnline(true);
      flushQueue();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Periodic check for unsynced sales every 30 seconds
    const interval = setInterval(() => {
      if (navigator.onLine) {
        flushQueue();
      } else {
        refreshPending();
      }
    }, 30000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearInterval(interval);
    };
  }, [flushQueue, refreshPending]);

  return (
    <div className="flex items-center gap-2">
      {syncError && pendingSales.length > 0 && (
        <span className="max-w-[220px] truncate rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200 dark:border-red-900" title={syncError}>
          Sync issue: {syncError}
        </span>
      )}
      {syncedCount !== null && (
        <div className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 animate-in fade-in">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Synced {syncedCount} sale(s)</span>
        </div>
      )}

      {!isOnline ? (
        <div className="flex items-center gap-1.5 rounded-full bg-black px-2.5 py-1 text-xs font-bold text-white dark:bg-white dark:text-black border border-slate-700">
          <WifiOff className="h-3.5 w-3.5 text-white dark:text-black animate-pulse" />
          <span>Offline Mode ({pendingSales.length} queued)</span>
        </div>
      ) : pendingSales.length > 0 ? (
        <button
          type="button"
          onClick={flushQueue}
          disabled={syncing}
          className="flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-white border border-slate-300 dark:border-slate-700 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-emerald-600 ${syncing ? "animate-spin" : ""}`} />
          <span>{syncing ? "Syncing..." : `Sync (${pendingSales.length})`}</span>
        </button>
      ) : (
        <div className="hidden sm:flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          <Wifi className="h-3 w-3 text-emerald-500" />
          <span>Online</span>
        </div>
      )}
    </div>
  );
}
