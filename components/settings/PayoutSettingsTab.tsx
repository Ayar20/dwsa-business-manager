"use client";

import React, { useState, useEffect, useTransition } from "react";
import {
  Building2,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Copy,
  Check,
  Wallet,
  Sparkles,
} from "lucide-react";
import { maskAccountNumber } from "@/lib/finance/csv";
import {
  getNigerianBanks,
  resolveBankAccount,
  getStorePayoutSettings,
  saveStorePayoutAccount,
  type NigerianBank,
  type StorePayoutSettings,
} from "@/app/actions/subaccounts";

const FALLBACK_BANKS: NigerianBank[] = [
  { name: "Access Bank", code: "044" },
  { name: "Guaranty Trust Bank (GTBank)", code: "058" },
  { name: "Zenith Bank", code: "057" },
  { name: "United Bank For Africa (UBA)", code: "033" },
  { name: "First Bank of Nigeria", code: "011" },
  { name: "Kuda Bank", code: "50211" },
  { name: "OPay Digital Services", code: "999992" },
  { name: "Moniepoint Microfinance Bank", code: "50515" },
  { name: "PalmPay", code: "999991" },
  { name: "Stanbic IBTC Bank", code: "221" },
  { name: "Fidelity Bank", code: "070" },
  { name: "FCMB", code: "214" },
  { name: "Union Bank of Nigeria", code: "032" },
  { name: "Sterling Bank", code: "232" },
  { name: "Wema Bank", code: "035" },
  { name: "Polaris Bank", code: "076" },
  { name: "Ecobank Nigeria", code: "050" },
  { name: "Providus Bank", code: "101" },
  { name: "Keystone Bank", code: "082" },
  { name: "Jaiz Bank", code: "301" },
];

export function PayoutSettingsTab() {
  const [banks, setBanks] = useState<NigerianBank[]>(FALLBACK_BANKS);
  const [payoutSettings, setPayoutSettings] = useState<StorePayoutSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Form State
  const [selectedBankCode, setSelectedBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [resolvedAccountName, setResolvedAccountName] = useState("");
  const [isResolving, setIsResolving] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [copied, setCopied] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getNigerianBanks().catch(() => FALLBACK_BANKS),
      getStorePayoutSettings().catch(() => {
        if (mounted) setLoadError("Could not load current settlement account. Refresh before making changes.");
        return null;
      }),
    ])
      .then(([banksList, settings]) => {
        if (mounted) {
          setBanks(banksList && banksList.length > 0 ? banksList : FALLBACK_BANKS);
          setPayoutSettings(settings);
          // Only pre-fill if no active settlement account exists yet;
          // when active, keep inputs blank so the owner enters a new account to replace it.
          if (!settings?.isActive) {
            if (settings?.bankCode) setSelectedBankCode(settings.bankCode);
            if (settings?.accountNumber) setAccountNumber(settings.accountNumber);
            if (settings?.accountName) setResolvedAccountName(settings.accountName);
          }
        }
      })
      .catch((err) => {
        console.error("[PayoutSettingsTab] Load error:", err);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Auto-resolve account name when 10 digits are typed
  useEffect(() => {
    const cleanNum = accountNumber.trim().replace(/[^0-9]/g, "");
    let cancelled = false;
    if (cleanNum.length === 10 && selectedBankCode) {
      setIsResolving(true);
      setResolveError("");
      resolveBankAccount(cleanNum, selectedBankCode)
        .then((res) => {
          if (cancelled) return; // stale response for an old number/bank
          setIsResolving(false);
          if (res.success && res.accountName) {
            setResolvedAccountName(res.accountName);
            setResolveError("");
          } else {
            setResolvedAccountName("");
            setResolveError(res.error || "Could not verify account name.");
          }
        })
        .catch(() => {
          if (!cancelled) {
            setIsResolving(false);
            setResolvedAccountName("");
            setResolveError("Could not verify account name. Check your connection.");
          }
        });
    } else {
      if (cleanNum.length < 10) {
        setResolvedAccountName("");
        setResolveError("");
      }
    }
    return () => {
      cancelled = true;
    };
  }, [accountNumber, selectedBankCode]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError("");
    setSaveSuccess(false);

    const bankObj = banks.find((b) => b.code === selectedBankCode);
    if (!bankObj) {
      setSaveError("Please select a valid bank.");
      return;
    }
    if (!resolvedAccountName) {
      setSaveError("Account name must be verified before saving.");
      return;
    }

    startTransition(async () => {
      const res = await saveStorePayoutAccount({
        bankCode: selectedBankCode,
        bankName: bankObj.name,
        accountNumber: accountNumber.trim(),
        accountName: resolvedAccountName,
      });

      if (res.success && res.data) {
        setPayoutSettings(res.data);
        setSelectedBankCode("");
        setAccountNumber("");
        setResolvedAccountName("");
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 4000);
      } else {
        setSaveError(res.error || "Failed to configure payout subaccount.");
      }
    });
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setSaveError("Copy failed — long-press the code to copy it manually.");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
      </div>
    );
  }

  const selectedBankObj = banks.find((b) => b.code === selectedBankCode);

  return (
    <div className="space-y-5">
      {/* Overview Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Wallet className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span>Direct Bank Payout &amp; Settlement</span>
                {payoutSettings?.isActive && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                    Active ✓
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configure your store&apos;s settlement bank. All live POS card &amp; transfer payments settle here.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>Paystack Subaccount Protocol</span>
          </div>
        </div>

        {/* Status Callout if already active */}
        {payoutSettings?.isActive && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>Direct Settlements Enabled for this Store</span>
                </p>
                <p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-300/80">
                  Customer payments made via <strong>Paystack Live (Card / Bank Transfer / USSD)</strong> are automatically routed 100% to:
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                  <span className="rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1 border border-emerald-200 dark:border-emerald-900">
                    {payoutSettings.bankName}
                  </span>
                  <span className="inline-flex items-center gap-2 rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1 border border-emerald-200 dark:border-emerald-900 font-mono">
                    {showAccount
                      ? payoutSettings.accountNumber
                      : maskAccountNumber(payoutSettings.accountNumber)}
                    <button
                      type="button"
                      onClick={() => setShowAccount((v) => !v)}
                      aria-pressed={showAccount}
                      className="font-sans text-[10px] font-bold text-emerald-700 hover:underline dark:text-emerald-300"
                    >
                      {showAccount ? "Hide" : "Show"}
                    </button>
                  </span>
                  <span className="rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1 border border-emerald-200 dark:border-emerald-900 uppercase">
                    {payoutSettings.accountName}
                  </span>
                </div>
              </div>

              {payoutSettings.subaccountCode && (
                <div className="text-right shrink-0">
                  <span className="text-[10px] text-slate-400 block font-semibold">Subaccount Code</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(payoutSettings.subaccountCode!)}
                    className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:text-emerald-600"
                    title="Copy Subaccount Code"
                  >
                    <span>{payoutSettings.subaccountCode}</span>
                    {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Configuration Form Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Building2 className="h-4 w-4 text-emerald-600" />
          <span>{payoutSettings?.isActive ? "Replace Current Settlement Account" : "Connect Payout Bank Account"}</span>
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {payoutSettings?.isActive
            ? "Enter a new Nigerian bank account below to replace your current settlement account for all future Paystack payouts."
            : "Enter your official Nigerian corporate or business bank account details below."}
        </p>

        {loadError && (
          <div role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 border border-amber-200 dark:border-amber-900">
            {loadError}
          </div>
        )}
        {saveSuccess && (
          <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
            ✓ Payout Bank Account &amp; Paystack Subaccount successfully configured!
          </div>
        )}

        {saveError && (
          <div className="mt-3 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900">
            {saveError}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Bank Select */}
            <div>
              <label htmlFor="payout-bank" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Settlement Bank <span className="text-red-500">*</span>
              </label>
              <select
                id="payout-bank"
                value={selectedBankCode}
                onChange={(e) => {
                  setSelectedBankCode(e.target.value);
                  setResolvedAccountName("");
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">-- Select Your Bank --</option>
                {banks.map((b, idx) => (
                  <option key={`${b.code}-${idx}`} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Account Number */}
            <div>
              <label htmlFor="payout-account" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                NUBAN Account Number <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="payout-account"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={10}
                  value={accountNumber}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, "");
                    setAccountNumber(val);
                  }}
                  placeholder="0123456789"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm tracking-wider text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                {isResolving && (
                  <Loader2 className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-emerald-600" />
                )}
              </div>
            </div>
          </div>

          {/* Account Name Verification Result */}
          {resolvedAccountName && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/40 dark:bg-emerald-950/30 animate-in fade-in">
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 block uppercase tracking-wider">
                Verified Account Name
              </span>
              <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                {resolvedAccountName}
              </p>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-1 font-semibold">
                <CheckCircle2 className="h-3 w-3" />
                <span>Verified with NIBSS &amp; {selectedBankObj?.name}</span>
              </span>
            </div>
          )}

          {resolveError && (
            <div className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-900 flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{resolveError}</span>
            </div>
          )}

          {/* How Settlements Work Info */}
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <p className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-purple-600" />
              <span>Zero Middleman Payouts:</span>
            </p>
            <p>
              DWSA Business Manager automatically provisions a <strong>Paystack Subaccount</strong> mapped to your bank account. 100% of customer funds are paid directly to you by Paystack on standard settlement cycles (T+1).
            </p>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isPending || !resolvedAccountName}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 transition-all disabled:opacity-50"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{payoutSettings?.isActive ? "Replace Settlement Account" : "Activate Direct Bank Settlements"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
