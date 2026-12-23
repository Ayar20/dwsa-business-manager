"use client";

import React, { useState, useTransition } from "react";
import { X, LockOpen, Loader2, Banknote, AlertCircle } from "lucide-react";
import { startShift } from "@/app/actions/shifts";
import type { CashierShift } from "@/types/database";

interface StartShiftModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShiftStarted: (shift: CashierShift) => void;
  cashierName?: string;
}

export function StartShiftModal({
  isOpen,
  onClose,
  onShiftStarted,
  cashierName = "Cashier",
}: StartShiftModalProps) {
  const [openingCash, setOpeningCash] = useState("0");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cash = parseFloat(openingCash);
    if (isNaN(cash) || cash < 0) {
      setError("Please enter a valid opening float amount (or 0).");
      return;
    }

    setError("");
    startTransition(async () => {
      const res = await startShift(cash);
      if (res.success && res.data) {
        onShiftStarted(res.data);
        onClose();
      } else {
        setError(res.error || "Failed to start shift");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-emerald-100 p-2 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
              <LockOpen className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Open Cash Drawer
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Start shift for {cashierName}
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
              Opening Cash Float in Drawer (₦)
            </label>
            <div className="relative">
              <Banknote className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="number"
                min="0"
                step="0.01"
                required
                placeholder="e.g. 5000 (starting change)"
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Starting cash for customer change. Leave 0 if drawer starts empty.
            </p>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 disabled:opacity-50 transition-all"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Opening Register...</span>
              </>
            ) : (
              <span>Start Shift &amp; Open Till</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
