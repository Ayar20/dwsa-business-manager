"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Bell,
  AlertTriangle,
  Clock,
  Wallet,
  Package,
  Users,
  CheckCircle2,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import {
  getStoreNotifications,
  type StoreNotifications,
} from "@/app/actions/notifications";

export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<StoreNotifications | null>(null);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchAlerts = async () => {
    setLoading(true);
    try {
      const data = await getStoreNotifications();
      setNotifications(data);
    } catch (err) {
      console.warn("[NotificationBell] Failed to fetch alerts:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
    // Poll every 3 minutes, but not while the tab is hidden.
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") fetchAlerts();
    }, 180000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen]);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const totalAlerts = notifications?.totalAlertsCount ?? 0;
  const alertsError = notifications?.error;
  const alertsLoaded = notifications !== null && !alertsError;
  const lowStock = notifications?.lowStockItems ?? [];
  const expiring = notifications?.expiringItems ?? [];
  const noPayout = notifications ? !notifications.hasPayoutAccount : false;
  const hasDebtors = (notifications?.unpaidDebtorsCount ?? 0) > 0;

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={() => {
          setIsOpen((v) => !v);
          if (!isOpen) fetchAlerts();
        }}
        aria-label="Store Notifications & Stock Alerts"
        aria-expanded={isOpen}
        aria-haspopup="true"
        title={
          totalAlerts > 0
            ? `${totalAlerts} active store alerts`
            : "No active store alerts"
        }
        className="relative rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors focus:outline-none"
      >
        <Bell className="h-5 w-5" />
        {totalAlerts > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-black text-white shadow-xs animate-pulse">
            {totalAlerts > 9 ? "9+" : totalAlerts}
          </span>
        ) : alertsLoaded ? (
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-500" />
        ) : null}
      </button>

      {/* Dropdown Popover */}
      {isOpen && (
        <div className="absolute -right-2 sm:right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Store Alerts &amp; Tasks
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {totalAlerts > 0 && (
                <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-950/80 dark:text-red-300">
                  {totalAlerts} {totalAlerts === 1 ? "alert" : "alerts"}
                </span>
              )}
              <button
                type="button"
                onClick={fetchAlerts}
                disabled={loading}
                title="Refresh alerts"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-emerald-600" : ""}`} />
              </button>
            </div>
          </div>

          {/* Alerts List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 p-1">
            {/* 1. Missing Payout Settlement Account Warning */}
            {noPayout && (
              <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 rounded-xl my-1 mx-1 border border-amber-200/80 dark:border-amber-900/60">
                <div className="flex items-start gap-2.5">
                  <Wallet className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                      No Settlement Account Linked
                    </p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-300/80 mt-0.5">
                      Configure your Nigerian bank to automatically receive POS card and transfer payouts.
                    </p>
                    <Link
                      href="/settings?tab=payouts"
                      onClick={() => setIsOpen(false)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 dark:text-amber-300 hover:underline"
                    >
                      <span>Set Up Settlement Bank</span>
                      <ChevronRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* 2. Low Stock Alerts */}
            {lowStock.length > 0 && (
              <div className="p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Low Stock Items ({notifications?.lowStockTotal ?? lowStock.length})</span>
                  </div>
                  <Link
                    href="/inventory"
                    onClick={() => setIsOpen(false)}
                    className="text-[10px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    View All &rarr;
                  </Link>
                </div>
                <div className="space-y-1.5">
                  {lowStock.map((item) => {
                    const isZero = item.quantity <= 0;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Reorder point: {item.reorder_threshold} units
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            isZero
                              ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          }`}
                        >
                          {isZero ? "0 left (Out)" : `${item.quantity} left`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. Expiring Soon Alerts */}
            {expiring.length > 0 && (
              <div className="p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Expiring Goods ({notifications?.expiringTotal ?? expiring.length})</span>
                  </div>
                  <Link
                    href="/inventory"
                    onClick={() => setIsOpen(false)}
                    className="text-[10px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    View &rarr;
                  </Link>
                </div>
                <div className="space-y-1.5">
                  {expiring.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {item.name}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Expires: {item.expiry_date}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        {item.daysRemaining < 0
                          ? `Expired ${Math.abs(item.daysRemaining)}d ago`
                          : item.daysRemaining === 0
                          ? "Expires today"
                          : `${item.daysRemaining}d left`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. Debtors Alert */}
            {hasDebtors && (
              <div className="p-3">
                <Link
                  href="/debtors"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800 text-xs transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">
                        Customer Debtors
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {notifications?.unpaidDebtorsCount} customers have outstanding balances
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                </Link>
              </div>
            )}

            {(alertsError || !notifications) && (
              <div className="py-8 text-center px-4">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {alertsError ? "Alerts could not be loaded" : "Loading alerts..."}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {alertsError
                    ? "This does not mean everything is clear. Tap refresh to try again."
                    : "Checking stock, expiry and settlement status."}
                </p>
              </div>
            )}

            {/* Empty State */}
            {alertsLoaded && totalAlerts === 0 && !hasDebtors && (
              <div className="py-8 text-center px-4">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 mb-2">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  All Systems Clear!
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  No products are currently low on stock, expiring, or needing attention.
                </p>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 text-center dark:border-slate-800 dark:bg-slate-950">
            <Link
              href="/inventory"
              onClick={() => setIsOpen(false)}
              className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 inline-flex items-center gap-1"
            >
              <Package className="h-3 w-3" />
              <span>Manage Full Inventory</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
