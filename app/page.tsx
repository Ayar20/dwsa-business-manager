"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Plus,
  Package,
  Loader2,
  Clock,
  ShoppingCart,
  Users,
} from "lucide-react";
import { formatCurrency, formatBusinessType } from "@/lib/utils";
import { formatLagosDate } from "@/lib/lagos-date";
import { getDashboardSummary, type DashboardSummary } from "@/app/actions/dashboard";
import { getStoreSettings, type StoreSettings } from "@/app/actions/settings";

export default function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [res, storeData] = await Promise.all([
      getDashboardSummary().catch(() => null),
      getStoreSettings().catch(() => null),
    ]);
    if (res?.success && res.data) {
      setSummary(res.data);
    } else {
      setSummary(null);
      setError(res?.error || "Could not load today's figures. Check your connection and try again.");
    }
    setStore(storeData || null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const profitMargin =
    summary && summary.todayNet !== null && summary.todayIncome > 0
      ? Math.round((summary.todayNet / summary.todayIncome) * 100)
      : null;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-emerald-700 via-emerald-800 to-teal-800 p-5 text-white shadow-lg">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-emerald-200">
                {store?.name || "Active Store"}
              </span>
              {store?.businessType && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-900/60 px-2 py-0.5 text-[11px] font-semibold text-emerald-100 border border-emerald-400/20">
                  {formatBusinessType(store.businessType)}
                </span>
              )}
            </div>
            <h1 className="mt-1 text-xl font-bold sm:text-2xl">
              {store?.name ? `${store.name} Overview` : "Today's Store Overview"}
            </h1>
            <p className="text-xs text-emerald-100 sm:text-sm">
              {store?.address ? `${store.address} • ` : ""}
              {summary
                ? `Figures for ${formatLagosDate(summary.date)} (Lagos time).`
                : "Daily sales, expenses and low-stock monitoring."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
            <Link
              href="/pos"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-emerald-900 shadow hover:bg-emerald-50 active:scale-95 transition-all"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>Fast POS Counter</span>
            </Link>
            <Link
              href="/debtors"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900/60 border border-emerald-400/40 px-3 py-2 text-xs font-bold text-white shadow hover:bg-emerald-900/80 active:scale-95 transition-all"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Debtors Book</span>
            </Link>
            <Link
              href="/transactions/new"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900/40 border border-emerald-400/30 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/60 active:scale-95 transition-all"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-300" />
              <span>Record Expense</span>
            </Link>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex h-36 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          <span className="text-xs text-slate-500">Loading store metrics...</span>
        </div>
      ) : error || !summary ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-center dark:border-red-900/60 dark:bg-red-950/30">
          <AlertTriangle className="mx-auto h-6 w-6 text-red-500" />
          <p className="mt-2 text-sm font-semibold text-red-800 dark:text-red-200">{error}</p>
          <p className="mt-1 text-xs text-red-600 dark:text-red-300">
            Figures are not shown rather than showing wrong totals.
          </p>
          <button
            type="button"
            onClick={load}
            className="mt-3 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Today&apos;s Income</span>
                <div className="rounded-lg bg-emerald-100 p-2 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                  <TrendingUp className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
                {formatCurrency(summary.todayIncome)}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {summary.todayTransactionCount} ledger {summary.todayTransactionCount === 1 ? "entry" : "entries"} today
              </div>
            </div>

            {summary.todayExpense !== null && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Today&apos;s Expenses</span>
                  <div className="rounded-lg bg-slate-100 p-2 text-slate-900 dark:bg-slate-800 dark:text-white">
                    <TrendingDown className="h-4 w-4" />
                  </div>
                </div>
                <div className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
                  {formatCurrency(summary.todayExpense)}
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Operating costs logged today
                </div>
              </div>
            )}

            {summary.todayNet !== null && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Today&apos;s Net (Income − Expenses)</span>
                  <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                    <DollarSign className="h-4 w-4" />
                  </div>
                </div>
                <div className={`mt-2 text-lg font-bold sm:text-2xl ${summary.todayNet >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                  {formatCurrency(summary.todayNet)}
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {profitMargin !== null ? `${profitMargin}% of today's income` : "No income recorded yet today"}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {summary.stockRetailValue !== null ? "Stock Value (at selling price)" : "Products in Catalog"}
                </span>
                <div className="rounded-lg bg-slate-100 p-2 text-slate-900 dark:bg-slate-800 dark:text-white">
                  <Package className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
              </div>
              <div className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
                {summary.stockRetailValue !== null
                  ? formatCurrency(summary.stockRetailValue)
                  : summary.skuCount}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {summary.lowStockCount > 0 ? (
                  <Link href="/inventory" className="font-semibold text-amber-600 hover:underline dark:text-amber-400 inline-flex items-center gap-0.5">
                    <AlertTriangle className="h-3 w-3" />
                    <span>{summary.lowStockCount} item{summary.lowStockCount === 1 ? "" : "s"} low — restock</span>
                  </Link>
                ) : summary.skuCount === 0 ? (
                  <span>No products yet — add your first in Inventory</span>
                ) : (
                  <span>{summary.skuCount} SKUs · none at low-stock level</span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Recent Bookkeeping Entries</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {summary.isOwner ? "Latest income and expense entries" : "Latest income entries"}
                  </p>
                </div>
                <Link href="/transactions" className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400">
                  View All
                </Link>
              </div>

              {summary.recentTransactions.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No bookkeeping entries yet. Record a sale at the POS counter or add an entry.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {summary.recentTransactions.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 ${tx.type === "income" ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400" : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white"}`}>
                          {tx.type === "income" ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                            {tx.description || tx.category}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            <span className="font-medium text-slate-600 dark:text-slate-300">{tx.category}</span>
                            <span>&bull;</span>
                            <span className="inline-flex items-center gap-0.5 text-[11px]">
                              <Clock className="h-3 w-3" />
                              {formatLagosDate(tx.date)}
                            </span>
                            {tx.receipt_number && (
                              <>
                                <span>&bull;</span>
                                <span className="font-mono text-[11px]">{tx.receipt_number}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className={`shrink-0 text-sm font-bold ${tx.type === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-white"}`}>
                        {tx.type === "income" ? "+" : "-"}{formatCurrency(Number(tx.amount))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Low Stock Warning</h2>
                </div>
                <Link href="/inventory" className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400">
                  Manage ({summary.skuCount})
                </Link>
              </div>

              <div className="mt-3 space-y-3">
                {summary.lowStockItems.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    {summary.skuCount === 0
                      ? "No products in the catalog yet."
                      : "No items are at or below their low-stock level."}
                  </p>
                ) : (
                  <>
                    {summary.lowStockItems.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/40">
                        <div className="min-w-0">
                          <h3 className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">{item.name}</h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.category || "General"} &bull; Sell @ {formatCurrency(item.unit_price)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-black text-white px-2 py-0.5 text-xs font-bold dark:bg-white dark:text-black">
                          {item.quantity} left
                        </span>
                      </div>
                    ))}
                    {summary.lowStockCount > summary.lowStockItems.length && (
                      <Link href="/inventory" className="block text-center text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400">
                        +{summary.lowStockCount - summary.lowStockItems.length} more low-stock items
                      </Link>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
