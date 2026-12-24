"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { 
  PlusCircle, 
  ArrowUpRight, 
  ArrowDownRight, 
  Calendar,
  Loader2,
  Receipt,
  Trash2
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import type { Transaction } from "@/types/database";
import type { ReceiptData, ReceiptContext, PaymentMethod } from "@/types/receipt";
import { getTransactionsResult, voidTransaction } from "@/app/actions/transactions";
import { formatLagosDate, formatLagosTime } from "@/lib/lagos-date";
import { getReceiptContext } from "@/app/actions/settings";
import { ReceiptModal } from "@/components/receipt/ReceiptModal";

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [error, setError] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<"all" | "income" | "expense">("all");
  const [filterPaymentMethod, setFilterPaymentMethod] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<string>("");

  // Receipt Modal State
  const [receiptContext, setReceiptContext] = useState<ReceiptContext | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getReceiptContext().then((ctx) => {
      if (active) setReceiptContext(ctx);
    });

    getTransactionsResult({ limit: 200 }).then((res) => {
      if (!active) return;
      setIsOwner(res.isOwner);
      if (res.success) {
        setTransactions(res.data);
        setTruncated(Boolean(res.truncated));
      }
      else setError(res.error || "Could not load ledger entries.");
      setLoading(false);
    }).catch(() => {
      if (active) {
        setError("Could not load ledger entries. Check your connection and try again.");
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const openReceiptForTransaction = (tx: Transaction) => {
    if (!tx.receipt_number) return;
    const amountNum = Number(tx.amount);
    const items = tx.items_json && tx.items_json.length > 0
      ? tx.items_json
      : [{ name: tx.description || tx.category, quantity: 1, unitPrice: amountNum, total: amountNum }];
    const subtotal = items.reduce((sum, i) => sum + Number(i.total || 0), 0);
    const receipt: ReceiptData = {
      receiptNumber: tx.receipt_number,
      date: formatLagosDate(tx.date),
      time: formatLagosTime(tx.created_at),
      storeName: receiptContext?.storeName || "Store",
      storeAddress: receiptContext?.address,
      storePhone: receiptContext?.phone,
      storeEmail: receiptContext?.email,
      storeLogo: receiptContext?.logoUrl || "/icon-192.png",
      currency: receiptContext?.currency || "NGN",
      cashierName: receiptContext?.cashierName || "Store Cashier",
      paymentMethod: (tx.payment_method as PaymentMethod) || "Cash",
      items,
      subtotal: Math.max(subtotal, amountNum),
      discount: Math.max(0, subtotal - amountNum),
      total: amountNum,
    };
    setSelectedReceipt(receipt);
    setIsReceiptOpen(true);
  };

  const filtered = transactions.filter((tx) => {
    const matchesType = filterType === "all" || tx.type === filterType;
    const txDateStr = tx.date
      ? typeof tx.date === "string"
        ? tx.date.split("T")[0]
        : new Date(tx.date).toISOString().split("T")[0]
      : "";
    const matchesDate = !selectedDate || txDateStr === selectedDate;
    const matchesPayment =
      filterPaymentMethod === "all" ||
      (tx.payment_method || "Cash").toLowerCase() === filterPaymentMethod.toLowerCase();
    return matchesType && matchesDate && matchesPayment;
  });

  const handleVoid = async (id: string, description: string) => {
    if (!confirm(`Are you sure you want to void this transaction entry: "${description}"?`)) {
      return;
    }
    setError("");
    const res = await voidTransaction(id).catch(() => null);
    if (res?.success) {
      setTransactions((prev) => prev.filter((t) => t.id !== id));
    } else {
      setError(res?.error || "Entry was not voided. Please try again.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
            Daily Bookkeeping
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Record every sale and store expense with automatic P&amp;L calculation.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <Link
            href="/transactions/new?type=income"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 sm:px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all text-center"
          >
            <PlusCircle className="h-4 w-4 shrink-0" />
            <span>Record Income</span>
          </Link>
          <Link
            href="/transactions/new?type=expense"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 sm:px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-black dark:bg-white dark:text-black dark:hover:bg-slate-100 active:scale-95 transition-all text-center"
          >
            <PlusCircle className="h-4 w-4 shrink-0" />
            <span>Record Expense</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Filter Tabs & Date Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-3 sm:flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800 text-center">
          <button
            onClick={() => setFilterType("all")}
            className={`rounded-lg px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition-all ${
              filterType === "all"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
            }`}
          >
            All loaded ({transactions.length})
          </button>
          <button
            onClick={() => setFilterType("income")}
            className={`rounded-lg px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition-all ${
              filterType === "income"
                ? "bg-white text-emerald-700 shadow-sm dark:bg-slate-700 dark:text-emerald-400"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
            }`}
          >
            Income
          </button>
          <button
            onClick={() => setFilterType("expense")}
            className={`rounded-lg px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition-all ${
              filterType === "expense"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
            }`}
          >
            Expenses
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          {/* Payment Method Filter */}
          <select
            value={filterPaymentMethod}
            onChange={(e) => setFilterPaymentMethod(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white py-1.5 px-2.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <option value="all">All Payment Methods</option>
            <option value="Cash">Cash Only</option>
            <option value="POS / Card">POS / Card Only</option>
            <option value="Bank Transfer">Bank Transfer Only</option>
            <option value="Paystack">Paystack Only</option>
            <option value="Credit">Credit Only</option>
          </select>

          <div className="relative flex items-center w-full sm:w-auto">
            <Calendar className="absolute left-3 h-4 w-4 text-slate-400 pointer-events-none" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            />
          </div>
          {selectedDate && (
            <button
              onClick={() => setSelectedDate("")}
              className="text-xs text-emerald-600 hover:underline shrink-0"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {truncated && !error && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-semibold text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          Showing the most recent 200 entries. Use the date filter or the Reports export for older periods.
        </div>
      )}

      {/* Transactions List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            <span>Loading ledger entries...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <Receipt className="h-12 w-12 text-slate-300 dark:text-slate-600" />
            <h3 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
              No transactions found
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {filterType !== "all" || selectedDate
                ? "Try clearing the active filters or selecting another date."
                : "You haven't recorded any income or expense yet today."}
            </p>
            <Link
              href="/transactions/new"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-emerald-700"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Record First Transaction</span>
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between p-3 sm:p-4 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 pr-2">
                  <div
                    className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl shrink-0 ${
                      tx.type === "income"
                        ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400"
                        : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white"
                    }`}
                  >
                    {tx.type === "income" ? (
                      <ArrowUpRight className="h-4 w-4 sm:h-5 sm:w-5" />
                    ) : (
                      <ArrowDownRight className="h-4 w-4 sm:h-5 sm:w-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {tx.description || tx.category}
                    </h3>
                    <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                      <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
                        {tx.category}
                      </span>
                      <span>&bull;</span>
                      <span className="shrink-0">
                        {formatLagosDate(tx.date)}
                      </span>
                      {tx.payment_method && (
                        <>
                          <span>&bull;</span>
                          <span className={`inline-flex items-center rounded-md px-1.5 py-0.2 text-[10px] font-bold ${
                            tx.payment_method === "Cash"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                              : tx.payment_method === "POS / Card"
                              ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                              : tx.payment_method === "Bank Transfer"
                              ? "bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800"
                              : tx.payment_method === "Paystack"
                              ? "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800"
                              : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                          }`}>
                            {tx.payment_method}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <span
                      className={`text-sm font-bold sm:text-base ${
                        tx.type === "income"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-900 dark:text-white font-black"
                      }`}
                    >
                      {tx.type === "income" ? "+" : "-"}
                      {formatCurrency(Number(tx.amount))}
                    </span>
                    <p className="text-[10px] text-slate-400 capitalize">
                      {tx.type}
                    </p>
                  </div>

                  {tx.type === "income" && tx.receipt_number && (
                    <button
                      type="button"
                      onClick={() => openReceiptForTransaction(tx)}
                      title="Generate & Print Receipt / WhatsApp Share"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition-colors"
                    >
                      <Receipt className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="hidden sm:inline">Receipt</span>
                    </button>
                  )}

                  {isOwner && !tx.items_json && (
                  <button
                    type="button"
                    onClick={() => handleVoid(tx.id, tx.description || tx.category)}
                    title="Void entry"
                    className="rounded-lg p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Thermal Print Slip & WhatsApp Share Modal */}
      <ReceiptModal
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
        receipt={selectedReceipt}
      />
    </div>
  );
}
