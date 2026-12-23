"use client";

import React, { useState, useTransition } from "react";
import { X, CreditCard, Banknote, Building2, Loader2, Check } from "lucide-react";
import { recordSupplierPayment } from "@/app/actions/suppliers";
import type { SupplierInvoice } from "@/types/database";
import { formatCurrency } from "@/lib/utils";

interface SupplierPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: SupplierInvoice | null;
  onSuccess: (updated: SupplierInvoice) => void;
}

export function SupplierPaymentModal({
  isOpen,
  onClose,
  invoice,
  onSuccess,
}: SupplierPaymentModalProps) {
  const [amount, setAmount] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState("Bank Transfer");
  const [errorMsg, setErrorMsg] = useState("");
  const [isPending, startTransition] = useTransition();

  React.useEffect(() => {
    if (invoice) {
      const balance = Math.max(0, invoice.total_amount - invoice.paid_amount);
      setAmount(balance.toString());
    }
    setErrorMsg("");
  }, [invoice, isOpen]);

  if (!isOpen || !invoice) return null;

  const balance = Math.max(0, invoice.total_amount - invoice.paid_amount);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    const payVal = parseFloat(amount);
    if (!payVal || payVal <= 0) {
      setErrorMsg("Please enter a valid payment amount.");
      return;
    }

    startTransition(async () => {
      const res = await recordSupplierPayment(invoice.id, payVal, paymentMethod);
      if (res.success && res.data) {
        onSuccess(res.data);
        onClose();
      } else {
        setErrorMsg(res.error || "Failed to record payment.");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Pay Supplier Invoice
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              #{invoice.invoice_number} &bull; {invoice.supplier_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Invoice Summary */}
        <div className="mt-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Total Invoice:</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {formatCurrency(invoice.total_amount)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Already Paid:</span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {formatCurrency(invoice.paid_amount)}
            </span>
          </div>
          <div className="flex justify-between pt-1 border-t border-slate-200 dark:border-slate-700">
            <span className="font-bold text-slate-700 dark:text-slate-300">Remaining Balance:</span>
            <span className="font-bold text-amber-600 dark:text-amber-400">
              {formatCurrency(balance)}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-xl bg-red-50 p-2 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900/50">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Payment Amount (₦)
            </label>
            <input
              type="number"
              step="any"
              min="1"
              max={balance}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-bold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Payment Mode
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cash">Cash (Till)</option>
              <option value="POS Card">POS Card</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>

          <div className="mt-4 flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-md hover:bg-emerald-700 disabled:opacity-50"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Record Payment</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
