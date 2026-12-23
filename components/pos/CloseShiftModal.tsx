"use client";

import React, { useState, useEffect, useTransition } from "react";
import {
  X,
  Lock,
  Loader2,
  AlertTriangle,
  Banknote,
  Receipt,
  Calendar,
  EyeOff,
  Calculator,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { getLiveShiftSummary, closeShift, type LiveShiftSummary } from "@/app/actions/shifts";
import type { CashierShift } from "@/types/database";
import { formatCurrency } from "@/lib/utils";

interface CloseShiftModalProps {
  isOpen: boolean;
  onClose: () => void;
  shiftId: string;
  onShiftClosed: (closedShift: CashierShift, summary: LiveShiftSummary) => void;
}

const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10] as const;

export function CloseShiftModal({
  isOpen,
  onClose,
  shiftId,
  onShiftClosed,
}: CloseShiftModalProps) {
  const [summary, setSummary] = useState<LiveShiftSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [actualCash, setActualCash] = useState("");
  const [closingNotes, setClosingNotes] = useState("");
  const [showDenomCounter, setShowDenomCounter] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, string>>({});
  const [coinsAmount, setCoinsAmount] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (isOpen && shiftId) {
      setLoading(true);
      setError("");
      // Blind Close: Never pre-fill actualCash with expectedCash
      setActualCash("");
      setClosingNotes("");
      setDenomCounts({});
      setCoinsAmount("");
      setShowDenomCounter(false);

      getLiveShiftSummary(shiftId)
        .then((data) => {
          setSummary(data);
          setLoading(false);
        })
        .catch(() => {
          setError("Failed to load shift summary.");
          setLoading(false);
        });
    }
  }, [isOpen, shiftId]);

  const handleDenomChange = (denom: number, value: string) => {
    const nextCounts = { ...denomCounts, [denom]: value };
    setDenomCounts(nextCounts);
    recalcFromDenominations(nextCounts, coinsAmount);
  };

  const handleCoinsChange = (value: string) => {
    setCoinsAmount(value);
    recalcFromDenominations(denomCounts, value);
  };

  const recalcFromDenominations = (counts: Record<number, string>, coins: string) => {
    let total = 0;
    for (const d of DENOMINATIONS) {
      const qty = parseInt(counts[d] || "0", 10);
      if (!isNaN(qty) && qty > 0) {
        total += d * qty;
      }
    }
    const c = parseFloat(coins || "0");
    if (!isNaN(c) && c > 0) {
      total += c;
    }
    setActualCash(total > 0 ? String(total) : "");
  };

  if (!isOpen) return null;

  const countedCashNum = parseFloat(actualCash);
  const isValidCount = actualCash.trim() !== "" && !isNaN(countedCashNum) && countedCashNum >= 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary) return;
    if (!isValidCount) {
      setError("Please enter the physical cash counted in your drawer.");
      return;
    }

    setError("");
    startTransition(async () => {
      const res = await closeShift(shiftId, countedCashNum, closingNotes);
      if (res.success && res.data) {
        onShiftClosed(res.data, summary);
        onClose();
      } else {
        setError(res.error || "Failed to close shift.");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 max-h-[92vh] overflow-y-auto flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-slate-900 p-2 text-white dark:bg-white dark:text-black">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Blind Shift Close &amp; Cash Count
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Anti-theft blind drawer reconciliation
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
            <span>Preparing blind drawer count...</span>
          </div>
        ) : !summary ? (
          <div className="py-8 text-center text-xs text-red-500">
            {error || "Could not retrieve shift data."}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
            {error && (
              <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300 border border-red-200 dark:border-red-900">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Blind Audit Notice */}
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-900 text-white dark:bg-slate-800">
              <EyeOff className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-relaxed">
                <strong className="text-emerald-400">Blind Count Active:</strong> Expected drawer
                totals are hidden until you submit your physical cash count. The full Z-Report &amp;
                Over/Short audit will appear immediately after closing.
              </div>
            </div>

            {/* Shift Metadata Banner */}
            <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-[11px]">
              <div>
                <span className="text-slate-400 block">Cashier</span>
                <strong className="text-slate-900 dark:text-slate-100">{summary.shift.cashier_name}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-400 block">Started</span>
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                  <Calendar className="h-3 w-3 text-slate-400" />
                  {new Date(summary.shift.start_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Opening Float</span>
                <strong className="text-slate-700 dark:text-slate-300">{formatCurrency(summary.shift.opening_cash)}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-400 block">Bills / Drops</span>
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                  <Receipt className="h-3 w-3 text-slate-400" />
                  {summary.transactionsCount} bills
                  {summary.cashDropsTotal > 0 ? ` • -${formatCurrency(summary.cashDropsTotal)} drops` : ""}
                </span>
              </div>
            </div>

            {/* Actual Cash Count Input */}
            <div className="p-4 rounded-2xl border-2 border-emerald-500/40 bg-emerald-50/30 dark:bg-emerald-950/20 space-y-3">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Banknote className="h-4 w-4 text-emerald-600" />
                  <span>Counted Physical Cash in Drawer (₦) *</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowDenomCounter((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-emerald-700 border border-emerald-200 hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-400 dark:border-emerald-800"
                >
                  <Calculator className="h-3 w-3" />
                  <span>Denomination Counter</span>
                  {showDenomCounter ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
              </div>

              {showDenomCounter && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  {DENOMINATIONS.map((denom) => (
                    <div key={denom} className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-500">
                        ₦{denom.toLocaleString()} notes
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={denomCounts[denom] || ""}
                        onChange={(e) => handleDenomChange(denom, e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                  ))}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-500">
                      Coins / Other (₦)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={coinsAmount}
                      onChange={(e) => handleCoinsChange(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={actualCash}
                onChange={(e) => setActualCash(e.target.value)}
                placeholder="Count drawer cash and enter exact total..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 px-3.5 text-base font-black text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            {/* Closing Remarks / Notes */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Cashier Closing Notes / Explanations
              </label>
              <textarea
                rows={2}
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="e.g. ₦1,000 kept in till for tomorrow's morning change float..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {/* Submit Action */}
            <button
              type="submit"
              disabled={isPending || !isValidCount}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3.5 text-xs sm:text-sm font-bold text-white shadow-lg hover:bg-black active:scale-95 disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-slate-100 transition-all"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Closing Register &amp; Auditing...</span>
                </>
              ) : (
                <span>Submit Blind Count &amp; Generate Z-Report</span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
