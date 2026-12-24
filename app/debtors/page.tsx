"use client";

import React, { useState, useEffect, useTransition } from "react";
import {
  Users,
  Plus,
  Search,
  Phone,
  Send,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  X,
  CreditCard,
  Link2,
  Check
} from "lucide-react";
import {
  getCustomerCreditsResult,
  createCustomerCredit,
  recordCreditPayment,
  deleteCustomerCredit,
  createDebtorPaymentLink,
} from "@/app/actions/credits";
import { getReceiptContext } from "@/app/actions/settings";
import type { CustomerCredit } from "@/types/database";
import type { ReceiptContext } from "@/types/receipt";
import { normalizeWhatsAppNumber } from "@/lib/receipt";
import { formatCurrency } from "@/lib/utils";

export default function DebtorsPage() {
  const [credits, setCredits] = useState<CustomerCredit[]>([]);
  const [error, setError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "unpaid" | "partially_paid" | "settled">("all");
  const [receiptContext, setReceiptContext] = useState<ReceiptContext | null>(null);

  // Add Debtor Modal State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newAmountDue, setNewAmountDue] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newDueDate, setNewDueDate] = useState("");

  // Payment Collection Modal State
  const [selectedCredit, setSelectedCredit] = useState<CustomerCredit | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [generatingLinkId, setGeneratingLinkId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let mounted = true;
    getReceiptContext().then((ctx) => {
      if (mounted) setReceiptContext(ctx);
    });

    getCustomerCreditsResult()
      .then((res) => {
        if (!mounted) return;
        if (res.success) setCredits(res.data);
        else setError(res.error || "Could not load the debtors book.");
        setLoading(false);
      })
      .catch(() => {
        if (mounted) {
          setError("Could not load the debtors book. Check your connection and try again.");
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const safeCredits = Array.isArray(credits) ? credits : [];

  // Filtered Debtors
  const filtered = safeCredits.filter((c) => {
    if (!c) return false;
    const name = c.customer_name || "";
    const phone = c.customer_phone || "";
    const desc = c.description || "";
    const matchesSearch =
      name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      phone.includes(searchTerm) ||
      desc.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = filterStatus === "all" || c.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  // KPI Calculations
  const totalDue = safeCredits.reduce((sum, c) => sum + (Number(c?.amount_due) || 0), 0);
  const totalPaid = safeCredits.reduce((sum, c) => sum + (Number(c?.amount_paid) || 0), 0);
  const totalOutstanding = Math.max(0, totalDue - totalPaid);
  const activeDebtorsCount = safeCredits.filter((c) => c && c.status !== "settled").length;

  // Add Debtor Handler
  const handleAddDebtor = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(newAmountDue);
    if (!newCustomerName.trim() || isNaN(amountNum) || amountNum <= 0) {
      alert("Please enter customer name and valid amount.");
      return;
    }

    startTransition(async () => {
      const res = await createCustomerCredit({
        customerName: newCustomerName,
        customerPhone: newCustomerPhone,
        amountDue: amountNum,
        description: newDescription,
        dueDate: newDueDate,
      });

      if (res.success && res.data) {
        setCredits((prev) => [res.data!, ...prev]);
        setError("");
        setIsAddOpen(false);
        setNewCustomerName("");
        setNewCustomerPhone("");
        setNewAmountDue("");
        setNewDescription("");
        setNewDueDate("");
      } else {
        setError(res.error || "Debtor record was not saved.");
        setIsAddOpen(false);
      }
    });
  };

  // Payment Collection Handler
  const handleCollectPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCredit) return;
    const amountNum = parseFloat(paymentAmount);
    const balance = Number(selectedCredit.amount_due) - Number(selectedCredit.amount_paid);
    if (isNaN(amountNum) || amountNum <= 0) {
      alert("Please enter a valid payment amount.");
      return;
    }
    if (amountNum > balance) {
      alert(`Payment cannot be more than the balance owing (${formatCurrency(balance)}).`);
      return;
    }

    startTransition(async () => {
      const res = await recordCreditPayment(selectedCredit.id, amountNum, paymentMethod);
      if (res.success && res.data) {
        setCredits((prev) =>
          prev.map((c) => (c.id === selectedCredit.id ? res.data! : c))
        );
        setError("");
        setIsPaymentOpen(false);
        setSelectedCredit(null);
        setPaymentAmount("");
      } else {
        setError(res.error || "Payment was not recorded.");
        setIsPaymentOpen(false);
      }
    });
  };

  // Delete Handler
  const handleDelete = (id: string, name: string) => {
    if (!confirm(`Are you sure you want to remove the debtor record for "${name}"?`)) {
      return;
    }
    startTransition(async () => {
      const res = await deleteCustomerCredit(id).catch(() => null);
      if (res?.success) {
        setCredits((prev) => prev.filter((c) => c.id !== id));
        setError("");
      } else {
        setError(res?.error || "Debtor record was not deleted.");
      }
    });
  };

  // WhatsApp Reminder Generator with 1-Click Paystack Payment Link
  const sendWhatsAppReminder = async (credit: CustomerCredit) => {
    setGeneratingLinkId(credit.id);
    let paymentUrl = "";
    try {
      const linkRes = await createDebtorPaymentLink(credit.id);
      if (linkRes.success && linkRes.data?.paymentUrl) {
        paymentUrl = linkRes.data.paymentUrl;
      }
    } catch {
      // Fallback to reminder without link if offline/unavailable
    } finally {
      setGeneratingLinkId(null);
    }

    const outstanding = Math.max(0, Number(credit.amount_due) - Number(credit.amount_paid));
    const store = receiptContext?.storeName || "Our Store";
    const phone = receiptContext?.phone || "";

    const message = [
      `👋 *Hello ${credit.customer_name},*`,
      `This is a friendly payment reminder from *${store}*.`,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `📋 *Details:* ${credit.description || "Store goods on credit"}`,
      `💰 *Total Amount:* ${formatCurrency(credit.amount_due)}`,
      `✅ *Amount Paid:* ${formatCurrency(credit.amount_paid)}`,
      `🔴 *Outstanding Balance: ${formatCurrency(outstanding)}*`,
      credit.due_date ? `📅 *Due Date:* ${credit.due_date}` : "",
      `━━━━━━━━━━━━━━━━━━━━━━`,
      paymentUrl ? `💳 *Pay Instantly Online (Card / Bank Transfer / USSD):*\n${paymentUrl}\n` : "",
      `Kindly arrange settlement at your earliest convenience. Thank you for your continued patronage! 🙏`,
      phone ? `📞 Contact: ${phone}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const cleanPhone = normalizeWhatsAppNumber(credit.customer_phone || "");
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;

    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleCopyPaymentLink = async (credit: CustomerCredit) => {
    setGeneratingLinkId(credit.id);
    try {
      const linkRes = await createDebtorPaymentLink(credit.id);
      if (linkRes.success && linkRes.data?.paymentUrl) {
        await navigator.clipboard.writeText(linkRes.data.paymentUrl);
        setCopiedLinkId(credit.id);
        setTimeout(() => setCopiedLinkId(null), 2500);
      } else {
        alert(linkRes.error || "Unable to generate payment link.");
      }
    } finally {
      setGeneratingLinkId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
            Customer Credit Book (Debtors)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Track customer debts, record partial payments, and send WhatsApp reminders.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-black dark:bg-white dark:text-black dark:hover:bg-slate-100 active:scale-95 transition-all"
        >
          <Plus className="h-4 w-4" />
          <span>Record New Debtor</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Outstanding Debt */}
        <div className="rounded-2xl border border-slate-300 bg-slate-100/70 p-5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-800 dark:text-slate-300">
              Total Outstanding Debt
            </span>
            <AlertTriangle className="h-5 w-5 text-slate-900 dark:text-white" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {formatCurrency(totalOutstanding)}
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            {activeDebtorsCount} active customers with unpaid balance
          </p>
        </div>

        {/* Recovered / Paid Debt */}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900/40 dark:bg-emerald-950/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-emerald-700 dark:text-emerald-400">
              Total Recovered / Paid
            </span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-black text-emerald-900 dark:text-emerald-100">
            {formatCurrency(totalPaid)}
          </p>
          <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
            Payments recorded against debts (POS credit sales were already counted as income at checkout)
          </p>
        </div>

        {/* Total Debts Recorded */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">
              Total Debtors
            </span>
            <Users className="h-5 w-5 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 dark:text-slate-100">
            {credits.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Total credit issued: {formatCurrency(totalDue)}
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="grid grid-cols-4 sm:flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800 text-center">
          {(
            [
              { id: "all", label: "All Records" },
              { id: "unpaid", label: "Unpaid" },
              { id: "partially_paid", label: "Partial" },
              { id: "settled", label: "Settled" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`rounded-lg px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition-all ${
                filterStatus === tab.id
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search debtor name, phone, item..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full sm:w-64 rounded-xl border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Debtors List */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            <span>Loading debtor records...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <Users className="h-10 w-10 text-slate-300 dark:text-slate-600" />
            <h3 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
              No debtor records found
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {searchTerm || filterStatus !== "all"
                ? "Try clearing the search or filters."
                : "No customer debts recorded yet. Great cashflow!"}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((credit) => {
              const due = Number(credit.amount_due);
              const paid = Number(credit.amount_paid);
              const remaining = Math.max(0, due - paid);
              const percentPaid = due > 0 ? Math.min(100, Math.round((paid / due) * 100)) : 0;

              return (
                <div
                  key={credit.id}
                  className="p-4 sm:p-5 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  {/* Left: Customer Info */}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {credit.customer_name}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          credit.status === "settled"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : credit.status === "partially_paid"
                            ? "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700"
                            : "bg-black text-white dark:bg-white dark:text-black"
                        }`}
                      >
                        {credit.status === "settled"
                          ? "Fully Settled"
                          : credit.status === "partially_paid"
                          ? `Partially Paid (${percentPaid}%)`
                          : "Unpaid"}
                      </span>
                    </div>

                    {credit.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                        {credit.description}
                      </p>
                    )}

                    <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                      {credit.customer_phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3 text-slate-400" />
                          <span>{credit.customer_phone}</span>
                        </span>
                      )}
                      {credit.due_date && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-slate-400" />
                          <span>
                            Due:{" "}
                            {typeof credit.due_date === "string"
                              ? credit.due_date.split("T")[0]
                              : new Date(credit.due_date).toISOString().split("T")[0]}
                          </span>
                        </span>
                      )}
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full max-w-xs pt-1">
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${percentPaid}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Middle: Financials */}
                  <div className="text-left md:text-right shrink-0">
                    <p className="text-xs text-slate-400">Balance Remaining</p>
                    <p className="text-lg font-black text-slate-900 dark:text-white">
                      {formatCurrency(remaining)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Total: {formatCurrency(due)} • Paid: {formatCurrency(paid)}
                    </p>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {credit.status !== "settled" && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCredit(credit);
                          setPaymentAmount(String(remaining));
                          setIsPaymentOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Collect Payment</span>
                      </button>
                    )}

                    {credit.status !== "settled" && (
                      <button
                        type="button"
                        disabled={generatingLinkId === credit.id}
                        onClick={() => sendWhatsAppReminder(credit)}
                        title="Send WhatsApp Debt Reminder with 1-Click Payment Link"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 transition-colors"
                      >
                        {generatingLinkId === credit.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                        ) : (
                          <Send className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                        <span>WhatsApp Pay Link</span>
                      </button>
                    )}

                    {credit.status !== "settled" && (
                      <button
                        type="button"
                        disabled={generatingLinkId === credit.id}
                        onClick={() => handleCopyPaymentLink(credit)}
                        title="Copy 1-Click Paystack Payment Link"
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {copiedLinkId === credit.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5 text-slate-500" />
                        )}
                        <span>{copiedLinkId === credit.id ? "Copied" : "Copy Link"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDelete(credit.id, credit.customer_name)}
                      title="Delete record"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL 1: Add New Debtor */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Record New Customer Debt
              </h2>
              <button onClick={() => setIsAddOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddDebtor} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Alhaji Musa"
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Customer WhatsApp Phone
                </label>
                <input
                  type="tel"
                  placeholder="e.g. 0803 123 4567"
                  value={newCustomerPhone}
                  onChange={(e) => setNewCustomerPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Amount Owed (₦) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="0.00"
                  value={newAmountDue}
                  onChange={(e) => setNewAmountDue(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Items / Description
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. 2x Semovita + 1 Peak Milk"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Agreed Due Date
                </label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
                />
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full rounded-xl bg-emerald-600 py-2.5 font-bold text-white hover:bg-emerald-700 active:scale-95 transition-all"
              >
                {isPending ? "Saving..." : "Save Debtor Record"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Collect Payment */}
      {isPaymentOpen && selectedCredit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Collect Payment
              </h2>
              <button onClick={() => setIsPaymentOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCollectPayment} className="mt-4 space-y-4 text-xs">
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Customer: {selectedCredit.customer_name}
                </p>
                <p className="text-slate-500">
                  Balance Remaining:{" "}
                  <strong className="text-slate-900 dark:text-white font-bold">
                    {formatCurrency(Number(selectedCredit.amount_due) - Number(selectedCredit.amount_paid))}
                  </strong>
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Amount Received (₦) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="0.00"
                  min="0.01"
                  max={Number(selectedCredit.amount_due) - Number(selectedCredit.amount_paid)}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs font-bold text-emerald-700 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  {selectedCredit.receipt_number
                    ? "This was a POS credit sale already counted as income at checkout, so this payment will not be counted again."
                    : "This will post as Customer Credit Payback income in your Daily Bookkeeping ledger."}
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Paid Via
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="POS / Card">POS / Card</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full rounded-xl bg-emerald-600 py-2.5 font-bold text-white hover:bg-emerald-700 active:scale-95 transition-all"
              >
                {isPending ? "Recording Payment..." : "Confirm Payment Received"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
