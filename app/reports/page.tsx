"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Download, 
  PieChart,
  Loader2,
  Sparkles,
  ArrowRight,
  Lock,
  Banknote,
  CreditCard,
  Building2,
  Smartphone,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageCircle,
  BellRing,
  Send
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import type { Transaction, CashierShift } from "@/types/database";
import { getTransactionsResult } from "@/app/actions/transactions";
import { lagosPeriodRange, transactionDateString } from "@/lib/finance/period";
import { formatLagosTime } from "@/lib/lagos-date";
import { downloadCsv } from "@/lib/finance/csv";
import { getStoreSettings, type StoreSettings } from "@/app/actions/settings";
import { getStoreSubscription, type SubscriptionViewData } from "@/app/actions/billing";
import { getShiftHistory } from "@/app/actions/shifts";
import {
  getTodayOwnerBriefing,
  updateBriefingSettings,
  sendTestOwnerBriefing,
  type OwnerBriefingOverview,
} from "@/app/actions/briefing";
import { normalizeWhatsAppNumber } from "@/lib/receipt";

export default function ReportsPage() {
  const [period, setPeriod] = useState<"today" | "week" | "month">("month");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [shifts, setShifts] = useState<CashierShift[]>([]);
  const [briefingOverview, setBriefingOverview] = useState<OwnerBriefingOverview | null>(null);
  const [briefingEnabled, setBriefingEnabled] = useState(false);
  const [briefingEmail, setBriefingEmail] = useState("");
  const [briefingWhatsapp, setBriefingWhatsapp] = useState("");
  const [briefingSaving, setBriefingSaving] = useState(false);
  const [briefingMsg, setBriefingMsg] = useState("");
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [subData, setSubData] = useState<SubscriptionViewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    Promise.all([
      getTransactionsResult({ limit: 500 }),
      getStoreSettings(),
      getStoreSubscription().catch(() => null),
      getShiftHistory(15).catch(() => []),
      getTodayOwnerBriefing().catch(() => null)
    ])
      .then(([ledger, storeData, subView, shiftData, briefData]) => {
        if (active) {
          setTransactions(ledger.data);
          setTruncated(Boolean(ledger.truncated));
          if (!ledger.success) setLoadError(ledger.error || "Could not load report data.");
          setStore(storeData || null);
          setSubData(subView);
          setShifts(Array.isArray(shiftData) ? shiftData : []);
          if (briefData) {
            setBriefingOverview(briefData);
            setBriefingEnabled(briefData.settings.enabled);
            setBriefingEmail(briefData.settings.email);
            setBriefingWhatsapp(briefData.settings.whatsapp);
          }
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("[Reports] Error loading data:", err);
        if (active) {
          setLoadError("Could not load report data. Totals below are not complete.");
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const hasAdvancedAnalytics =
    subData?.subscription?.plan_tier === "growth" ||
    subData?.subscription?.plan_tier === "enterprise" ||
    subData?.subscription?.plan_tier === "pro";

  // Lagos calendar periods (week = Monday-start, month = calendar month).
  const range = lagosPeriodRange(period);
  const todayStr = range.end;

  const safeTransactions = Array.isArray(transactions) ? transactions : [];

  const periodTransactions = safeTransactions.filter((tx) => {
    if (!tx || !tx.date) return false;
    const txDateStr = transactionDateString(tx.date);
    return txDateStr >= range.start && txDateStr <= range.end;
  });

  const grossRevenue = periodTransactions
    .filter((t) => t && t.type === "income")
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const operatingExpenses = periodTransactions
    .filter((t) => t && t.type === "expense")
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  // No invented COGS: stock purchases are recorded as expenses, so net is
  // simply inflows minus recorded outflows for the period.
  const netProfit = grossRevenue - operatingExpenses;
  const profitMargin = grossRevenue > 0 ? Math.round((netProfit / grossRevenue) * 100) : 0;

  // Compute live expense distribution by category
  const expenseTransactions = periodTransactions.filter((t) => t.type === "expense");
  const expenseMap = new Map<string, number>();

  expenseTransactions.forEach((t) => {
    const cat = t.category || "Other Expense";
    expenseMap.set(cat, (expenseMap.get(cat) || 0) + (Number(t.amount) || 0));
  });

  const expenseBreakdown = Array.from(expenseMap.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      percent: operatingExpenses > 0 ? Math.round((amount / operatingExpenses) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Compute revenue breakdown by Payment Method
  const incomeTransactions = periodTransactions.filter((t) => t && t.type === "income");
  const paymentMethodMap = new Map<string, number>();
  incomeTransactions.forEach((t) => {
    const pm = t.payment_method || "Cash";
    paymentMethodMap.set(pm, (paymentMethodMap.get(pm) || 0) + (Number(t.amount) || 0));
  });

  const paymentMethodBreakdown = Array.from(paymentMethodMap.entries())
    .map(([method, amount]) => ({
      method,
      amount,
      percent: grossRevenue > 0 ? Math.round((amount / grossRevenue) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // CSV Export Handler (formula-injection-safe, Blob download)
  const handleExportCSV = () => {
    if (periodTransactions.length === 0) {
      alert("No transaction records to export for this period.");
      return;
    }
    const companyName = store?.name || "DWSA Business Manager";
    const rows: (string | number)[][] = [
      [`COMPANY STATEMENT: ${companyName}`],
      ...(store?.address ? [[`ADDRESS: ${store.address}`]] : []),
      ...(store?.phone ? [[`CONTACT: ${store.phone}`]] : []),
      [`REPORT PERIOD: ${range.label} (Africa/Lagos)`],
      ...(truncated
        ? [["NOTE: Export covers the most recent 500 ledger entries only; older entries in this period are not included."]]
        : []),
      [],
      ["Date", "Type", "Payment Method", "Category", "Description", "Amount (NGN)"],
      ...periodTransactions.map((t) => [
        transactionDateString(t.date),
        t.type.toUpperCase(),
        t.payment_method || "Cash",
        t.category || "",
        t.description || "",
        Number((Number(t.amount) || 0).toFixed(2)),
      ]),
      [],
      ["Summary", "", "", "", "Total Gross Inflows (NGN)", Number(grossRevenue.toFixed(2))],
      ["Summary", "", "", "", "Total Outflows (NGN)", Number(operatingExpenses.toFixed(2))],
      ["Summary", "", "", "", "Net (Inflows - Outflows) (NGN)", Number(netProfit.toFixed(2))],
    ];
    const safeStoreName = companyName.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    downloadCsv(`${safeStoreName}_PnL_${period}_${todayStr}.csv`, rows);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
            Profit &amp; Loss Analytics
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Computed from your recorded store transactions (Africa/Lagos dates). Stock purchases count as expenses.
          </p>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
          <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              onClick={() => setPeriod("today")}
              aria-pressed={period === "today"}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                period === "today"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              Today
            </button>
            <button
              onClick={() => setPeriod("week")}
              aria-pressed={period === "week"}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                period === "week"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              This Week
            </button>
            <button
              onClick={() => setPeriod("month")}
              aria-pressed={period === "month"}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                period === "month"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              This Month
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 shadow-xs active:scale-95 transition-all"
            title="Download CSV Statement"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          <span className="text-xs text-slate-500">Calculating statement analytics...</span>
        </div>
      ) : (
        <>
          {loadError && (
            <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
              <span>{loadError}</span>
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-700">
                Retry
              </button>
            </div>
          )}
          {truncated && !loadError && (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-semibold text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              Showing the most recent 500 ledger entries. If this period has older entries, totals are partial.
            </div>
          )}
          {/* Growth Upgrade Banner when on Starter Plan */}
          {!hasAdvancedAnalytics && (
            <div className="rounded-xl border border-emerald-500/40 bg-slate-900 p-4 text-white flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-emerald-500/20 p-2 text-emerald-400 shrink-0">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white sm:text-sm">
                    Unlock Comprehensive P&amp;L Intelligence &amp; Cost Analysis
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    You are currently viewing standard totals on the Starter Plan. Upgrade to Growth Plan (₦9,500/mo) for expense category breakdowns and deeper analysis.
                  </p>
                </div>
              </div>
              <Link
                href="/settings?tab=billing"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 transition-all shrink-0 shadow-sm"
              >
                <span>Upgrade to Growth</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {/* Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Total Sales Revenue</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {formatCurrency(grossRevenue)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Gross inflows from all sales</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Operating Expenses</span>
                <TrendingDown className="h-4 w-4 text-slate-900 dark:text-white" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {formatCurrency(operatingExpenses)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Fuel, logistics, and store overhead</div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex items-center justify-between text-xs font-medium text-emerald-800 dark:text-emerald-300">
                <span>Net Take-Home Profit</span>
                <DollarSign className="h-4 w-4 text-emerald-600" />
              </div>
              <div className={`mt-2 text-2xl font-bold ${netProfit >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
                {formatCurrency(netProfit)}
              </div>
              <div className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {profitMargin}% Net Margin
              </div>
            </div>
          </div>

          {/* P&L Statement breakdown */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 border-b border-slate-100 pb-3 dark:border-slate-800">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {store?.name || "Store"} Financial Summary ({period.toUpperCase()})
                </h2>
                {store?.address && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {store.address}
                  </p>
                )}
              </div>
              <div className="space-y-3 text-xs sm:text-sm">
                <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">Gross Sales</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(grossRevenue)}</span>
                </div>

                <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  Cost of goods is not estimated here. Record stock purchases as
                  expenses and they are included in operating expenses below.
                </p>

                <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">Daily Operating Expenses</span>
                  <span className="font-semibold text-slate-900 dark:text-white">-{formatCurrency(operatingExpenses)}</span>
                </div>
                <div className="flex justify-between py-3 rounded-lg bg-emerald-50 px-3 dark:bg-emerald-950/40 font-bold text-sm sm:text-base">
                  <span className="text-emerald-900 dark:text-emerald-200">Net Business Profit</span>
                  <span className={`${netProfit >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
                    {formatCurrency(netProfit)}
                  </span>
                </div>
              </div>
            </div>

            {/* Operating Expense Breakdown */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Operating Expense Distribution
                </h2>
                <PieChart className="h-4 w-4 text-slate-400" />
              </div>

              {hasAdvancedAnalytics ? (
                expenseBreakdown.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    No operating expenses logged for this period.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {expenseBreakdown.map((item) => (
                      <div key={item.category} className="space-y-1.5">
                        <div className="flex justify-between text-xs font-medium">
                          <span className="text-slate-700 dark:text-slate-300">{item.category}</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {formatCurrency(item.amount)} ({item.percent}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-slate-900 dark:bg-white"
                            style={{ width: `${Math.min(100, Math.max(5, item.percent))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <div className="flex flex-col items-center justify-center py-10 text-center space-y-3">
                  <div className="rounded-full bg-slate-100 dark:bg-slate-800 p-3 text-slate-500 dark:text-slate-400">
                    <Lock className="h-6 w-6 text-emerald-600" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 sm:text-sm">
                      Expense Category Breakdown is Locked
                    </h4>
                    <p className="mt-1 text-[11px] text-slate-500 max-w-xs mx-auto">
                      Upgrade to Growth (₦9,500/mo) to visualize cost drivers and expense allocation percentages.
                    </p>
                  </div>
                  <Link
                    href="/settings?tab=billing"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 transition-all shadow-xs"
                  >
                    <span>Upgrade to Growth</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Revenue by Payment Method (Cash Reconciliation) */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Revenue by Mode of Payment
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Daily cashier drawer reconciliation: sales split across Cash, POS / Card, Bank Transfer, Paystack, and Credit.
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 self-start sm:self-auto">
                <span>Total Inflows: {formatCurrency(grossRevenue)}</span>
              </div>
            </div>

            {paymentMethodBreakdown.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No revenue recorded for this period yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {paymentMethodBreakdown.map((item) => (
                  <div
                    key={item.method}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-800/40 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                          item.method === "Cash"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                            : item.method === "POS / Card"
                            ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
                            : item.method === "Bank Transfer"
                            ? "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-400"
                            : item.method === "Paystack"
                            ? "bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-400"
                            : "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200"
                        }`}>
                          {item.method === "Cash" && <Banknote className="h-4 w-4" />}
                          {item.method === "POS / Card" && <CreditCard className="h-4 w-4" />}
                          {item.method === "Bank Transfer" && <Building2 className="h-4 w-4" />}
                          {item.method === "Paystack" && <Smartphone className="h-4 w-4" />}
                          {item.method === "Credit" && <TrendingUp className="h-4 w-4" />}
                        </div>
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                          {item.method}
                        </span>
                      </div>
                      <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        {item.percent}%
                      </span>
                    </div>

                    <div className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100">
                      {formatCurrency(item.amount)}
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        className={`h-full rounded-full ${
                          item.method === "Cash"
                            ? "bg-emerald-600"
                            : item.method === "POS / Card"
                            ? "bg-blue-600"
                            : item.method === "Bank Transfer"
                            ? "bg-purple-600"
                            : item.method === "Paystack"
                            ? "bg-cyan-600"
                            : "bg-slate-600"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(5, item.percent))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Boss Mode: Nightly Owner Executive Briefing */}
          {briefingOverview && (
            <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-slate-900 to-slate-800 p-5 text-white shadow-lg dark:border-emerald-900/60">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-700/80 pb-4">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-emerald-500/20 p-2.5 text-emerald-400">
                    <BellRing className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-white">
                        &ldquo;Boss Mode&rdquo; Nightly Executive Briefing
                      </h2>
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                        Auto 9:00 PM WAT
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Automated daily closeout summary sent to the owner&apos;s Email or WhatsApp every night at closing.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const cleanPhone = normalizeWhatsAppNumber(briefingWhatsapp || "");
                      const url = cleanPhone
                        ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(briefingOverview.whatsappText)}`
                        : `https://wa.me/?text=${encodeURIComponent(briefingOverview.whatsappText)}`;
                      window.open(url, "_blank", "noopener,noreferrer");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition-colors"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Send Today&apos;s Briefing on WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setBriefingSaving(true);
                      setBriefingMsg("");
                      const res = await sendTestOwnerBriefing().catch(() => ({
                        success: false,
                        channel: undefined,
                        error: "Could not send briefing. Please try again.",
                      }));
                      setBriefingSaving(false);
                      setBriefingMsg(
                        res.success
                          ? `Sent live briefing via ${res.channel}!`
                          : res.error || "Could not send automated email."
                      );
                    }}
                    disabled={briefingSaving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-50 transition-colors"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Test Auto-Email</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                <div className="rounded-xl bg-slate-950/60 border border-slate-700/70 p-3.5 text-[11px] font-mono text-slate-200 whitespace-pre-wrap leading-relaxed max-h-52 overflow-y-auto">
                  {briefingOverview.whatsappText}
                </div>

                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between rounded-xl bg-white/5 px-3.5 py-2.5 border border-white/10">
                    <div>
                      <div className="font-bold text-white">Enable 9:00 PM Nightly Auto-Briefing</div>
                      <div className="text-[11px] text-slate-400">Runs automatically every night via cloud scheduler</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={briefingEnabled}
                      onChange={(e) => setBriefingEnabled(e.target.checked)}
                      className="h-4 w-4 accent-emerald-500 rounded cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="briefing-whatsapp" className="block text-[11px] text-slate-300 mb-1">Owner WhatsApp Number</label>
                      <input
                        id="briefing-whatsapp"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={briefingWhatsapp}
                        onChange={(e) => setBriefingWhatsapp(e.target.value)}
                        placeholder="+2348012345678"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="briefing-email" className="block text-[11px] text-slate-300 mb-1">Owner Briefing Email</label>
                      <input
                        id="briefing-email"
                        type="email"
                        autoComplete="email"
                        value={briefingEmail}
                        onChange={(e) => setBriefingEmail(e.target.value)}
                        placeholder="owner@store.com"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-emerald-300">{briefingMsg}</span>
                    <button
                      type="button"
                      disabled={briefingSaving}
                      onClick={async () => {
                        setBriefingSaving(true);
                        setBriefingMsg("");
                        const res = await updateBriefingSettings({
                          enabled: briefingEnabled,
                          time: briefingOverview.settings.time || "21:00",
                          email: briefingEmail,
                          whatsapp: briefingWhatsapp,
                          telegramChatId: briefingOverview.settings.telegramChatId,
                        }).catch(() => ({ success: false, error: "Save failed. Please try again." }));
                        setBriefingSaving(false);
                        setBriefingMsg(res.success ? "Briefing preferences saved!" : res.error || "Save failed");
                      }}
                      className="rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
                    >
                      {briefingSaving ? "Saving..." : "Save Briefing Settings"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Cashier Shift & Blind Reconciliation Audit */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-emerald-100 p-1.5 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Cashier Shift &amp; Blind Reconciliation Audit
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Anti-theft drawer closeout log showing expected vs. blind-counted cash and Over/Short variance.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Last {shifts.length} shifts
              </span>
            </div>

            {shifts.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No cashier shifts recorded yet. Open a shift from the POS terminal to track drawer reconciliations.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:border-slate-800">
                      <th className="py-2.5 pr-3">Cashier</th>
                      <th className="py-2.5 px-3">Date &amp; Time</th>
                      <th className="py-2.5 px-3 text-right">Float</th>
                      <th className="py-2.5 px-3 text-right">Drops</th>
                      <th className="py-2.5 px-3 text-right">Expected</th>
                      <th className="py-2.5 px-3 text-right">Counted</th>
                      <th className="py-2.5 pl-3 text-right">Variance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {shifts.map((s) => {
                      const variance = Number(s.cash_variance || 0);
                      const isOpen = s.status === "open";
                      const isBalanced = Math.abs(variance) < 0.01;
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-3 pr-3 font-bold text-slate-900 dark:text-slate-100">
                            <div>{s.cashier_name}</div>
                            {s.closing_notes && (
                              <div className="text-[10px] font-normal text-slate-400 truncate max-w-[160px]" title={s.closing_notes}>
                                {s.closing_notes}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            <div>{new Date(s.start_time).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "Africa/Lagos" })}</div>
                            <div className="text-[10px] text-slate-400">
                              {formatLagosTime(s.start_time)}
                              {s.end_time ? ` - ${formatLagosTime(s.end_time)}` : " (Active)"} WAT
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-slate-700 dark:text-slate-300">
                            {formatCurrency(s.opening_cash)}
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-amber-600 dark:text-amber-400">
                            {s.cash_drops > 0 ? `-${formatCurrency(s.cash_drops)}` : "—"}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-slate-800 dark:text-slate-200">
                            {isOpen ? "In Progress" : formatCurrency(s.expected_cash)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-white">
                            {isOpen ? "—" : formatCurrency(s.actual_cash)}
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap">
                            {isOpen ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                                <Clock className="h-3 w-3" />
                                Open
                              </span>
                            ) : isBalanced ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                Balanced
                              </span>
                            ) : variance < 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-950 dark:text-red-300">
                                <AlertTriangle className="h-3 w-3" />
                                {formatCurrency(variance)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                                +{formatCurrency(variance)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
