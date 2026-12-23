"use client";

import React, { useState, useTransition } from "react";
import { X, ArrowDownRight, Loader2, AlertCircle } from "lucide-react";
import { recordCashDrop } from "@/app/actions/shifts";
import type { CashDrop } from "@/types/database";

interface CashDropModalProps {
  isOpen: boolean;
  onClose: () => void;
  shiftId: string;
  onDropRecorded: (drop: CashDrop) => void;
}

export function CashDropModal({
  isOpen,
  onClose,
  shiftId,
  onDropRecorded,
}: CashDropModalProps) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("Fuel / Generator expense");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cash = parseFloat(amount);
    if (isNaN(cash) || cash <= 0) {
      setError("Please enter a valid cash amount to remove.");
      return;
    }

    setError("");
    startTransition(async () => {
      const res = await recordCashDrop(shiftId, cash, reason);
      if (res.success && res.data) {
        onDropRecorded(res.data);
        onClose();
        setAmount("");
      } else {
        setError(res.error || "Failed to record cash drop");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-amber-100 p-2 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
              <ArrowDownRight className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Record Cash Drop / Payout
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Petty cash taken out of the drawer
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

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300 border border-red-200 dark:border-red-900">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Amount Removed (₦) *
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 px-3.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Reason / Purpose *
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="Fuel / Generator expense">Fuel / Generator expense</option>
              <option value="Store Supplies & Stationery">Store Supplies &amp; Stationery</option>
              <option value="Cash change transfer">Cash change transfer</option>
              <option value="Mid-day drop to Manager safe">Mid-day drop to Manager safe</option>
              <option value="Staff meal / Transport">Staff meal / Transport</option>
              <option value="Other payout">Other payout</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-600 py-3 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-amber-700 active:scale-95 disabled:opacity-50 transition-all"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Recording Drop...</span>
              </>
            ) : (
              <span>Confirm Cash Payout</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
