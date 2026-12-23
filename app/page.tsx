"use client";

import React, { useState, useEffect } from "react";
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
  Clock
} from "lucide-react";
import { formatCurrency, formatBusinessType } from "@/lib/utils";
import type { Product, Transaction } from "@/types/database";
import { getTransactions } from "@/app/actions/transactions";
import { getProducts } from "@/app/actions/products";
import { getStoreSettings, type StoreSettings } from "@/app/actions/settings";

export default function DashboardPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      getTransactions({ limit: 10 }),
      getProducts(),
      getStoreSettings(),
    ])
      .then(([txs, prods, storeData]) => {
        if (active) {
          setTransactions(Array.isArray(txs) ? txs : []);
          setProducts(Array.isArray(prods) ? prods : []);
          setStore(storeData || null);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("[Dashboard] Error loading data:", err);
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const safeTransactions = Array.isArray(transactions) ? transactions : [];
  const safeProducts = Array.isArray(products) ? products : [];

  const today = new Date().toISOString().split("T")[0];

  const getTxDateStr = (dateVal: unknown): string => {
    if (!dateVal) return "";
    if (typeof dateVal === "string") return dateVal.split("T")[0];
    if (dateVal instanceof Date) return dateVal.toISOString().split("T")[0];
    return String(dateVal);
  };

  const todayIncome = safeTransactions
    .filter((t) => t && t.type === "income" && getTxDateStr(t.date) === today)
    .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

  const todayExpense = safeTransactions
    .filter((t) => t && t.type === "expense" && getTxDateStr(t.date) === today)
    .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

  const netProfit = todayIncome - todayExpense;
  const profitMargin = todayIncome > 0 ? Math.round((netProfit / todayIncome) * 100) : 0;

  const lowStockItems = safeProducts.filter(
    (p) => p && !p.is_service && (Number(p.quantity) || 0) <= (Number(p.reorder_threshold) || 5)
  );

  /** Total monetary value of all stock: Σ(quantity × unit_price) */
  const inventoryValue = safeProducts.reduce(
    (sum, p) => sum + (Number(p.quantity) || 0) * (Number(p.unit_price) || 0),
    0
  );

  const recentTransactions = safeTransactions.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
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
              {store?.address ? `${store.address} • ` : ""}Real-time daily profit, expense audit, and low stock monitoring.
            </p>
          </div>

          {/* Rapid Action Buttons for Cashier / Shopkeeper */}
          <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
            <Link
              href="/pos"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-emerald-900 shadow hover:bg-emerald-50 active:scale-95 transition-all"
            >
              <span>🛒 Fast POS Counter</span>
            </Link>
            <Link
              href="/debtors"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900/60 border border-emerald-400/40 px-3 py-2 text-xs font-bold text-white shadow hover:bg-emerald-900/80 active:scale-95 transition-all"
            >
              <span>👥 Debtors Book</span>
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
      ) : (
        /* KPI Stat Cards Grid */
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
          {/* Today's Sales */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Today&apos;s Income
              </span>
              <div className="rounded-lg bg-emerald-100 p-2 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
              {formatCurrency(todayIncome)}
            </div>
            <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>Live ledger inflow</span>
            </div>
          </div>

          {/* Today's Expenses */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Today&apos;s Expenses
              </span>
              <div className="rounded-lg bg-slate-100 p-2 text-slate-900 dark:bg-slate-800 dark:text-white">
                <TrendingDown className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
              {formatCurrency(todayExpense)}
            </div>
            <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Operating costs logged</span>
            </div>
          </div>

          {/* Net Profit */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Today&apos;s Net Profit
              </span>
              <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                <DollarSign className="h-4 w-4" />
              </div>
            </div>
            <div className={`mt-2 text-lg font-bold sm:text-2xl ${netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-white"}`}>
              {formatCurrency(netProfit)}
            </div>
            <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>{profitMargin}% profit margin</span>
            </div>
          </div>

          {/* Inventory Value (live stock worth) */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Stock Value
              </span>
              <div className="rounded-lg bg-slate-100 p-2 text-slate-900 dark:bg-slate-800 dark:text-white">
                <Package className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </div>
            </div>
            <div className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
              {formatCurrency(inventoryValue)}
            </div>
            <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {lowStockItems.length > 0 ? (
                <Link
                  href="/inventory"
                  className="text-slate-900 font-semibold hover:underline dark:text-white inline-flex items-center gap-0.5"
                >
                  <AlertTriangle className="h-3 w-3 text-slate-900 dark:text-white" />
                  <span>{lowStockItems.length} items low — restock</span>
                </Link>
              ) : (
                <span>{products.length} SKUs · fully stocked</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Grid: Recent Bookkeeping vs Low Stock Inventory */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Transactions List (2 columns wide on desktop) */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Recent Bookkeeping Entries
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time income and expense log
              </p>
            </div>
            <Link
              href="/transactions"
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
            >
              View All ({transactions.length})
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No recent transactions recorded today.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentTransactions.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 ${
                        tx.type === "income"
                          ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400"
                          : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white"
                      }`}
                    >
                      {tx.type === "income" ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : (
                        <ArrowDownRight className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                        {tx.description || tx.category}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {tx.category}
                        </span>
                        <span>&bull;</span>
                        <span className="inline-flex items-center gap-0.5 text-[11px]">
                          <Clock className="h-3 w-3" />
                          {getTxDateStr(tx.date)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-bold ${
                        tx.type === "income"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-900 dark:text-white font-black"
                      }`}
                    >
                      {tx.type === "income" ? "+" : "-"}
                      {formatCurrency(Number(tx.amount))}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low Stock Items Sidebar Widget */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Low Stock Warning
              </h2>
            </div>
            <Link
              href="/inventory"
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
            >
              Manage ({products.length})
            </Link>
          </div>

          <div className="mt-3 space-y-3">
            {lowStockItems.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                All inventory items are well-stocked!
              </p>
            ) : (
              lowStockItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/40"
                >
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {item.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.category || "General"} &bull; Sell @ {formatCurrency(item.unit_price)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block rounded-full bg-black text-white px-2 py-0.5 text-xs font-bold dark:bg-white dark:text-black">
                      {item.quantity} left
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
