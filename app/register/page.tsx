"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Lock, Mail, User, Loader2, AlertCircle, Sparkles, Tag, CheckCircle2, Building2, Wallet } from "lucide-react";
import { registerStore, verifySetupCode, resendSetupCode } from "@/app/actions/auth";
import {
  getNigerianBanks,
  resolveBankAccount,
  saveStorePayoutAccount,
  type NigerianBank,
} from "@/app/actions/subaccounts";
import { validateReferralCode } from "@/app/actions/referrals";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

const POPULAR_BANKS: NigerianBank[] = [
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
  { name: "Taj Bank", code: "302" },
  { name: "Lotus Bank", code: "303" },
];

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [businessType, setBusinessType] = useState("provision");
  const [customBusinessType, setCustomBusinessType] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [referralAgentName, setReferralAgentName] = useState<string | null>(null);
  const [isCheckingRef, setIsCheckingRef] = useState(false);
  const [verifyStepEmail, setVerifyStepEmail] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [resendMessage, setResendMessage] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [payoutStep, setPayoutStep] = useState(false);
  const [banks, setBanks] = useState<NigerianBank[]>(POPULAR_BANKS);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [resolvedAccountName, setResolvedAccountName] = useState("");
  const [isResolvingBank, setIsResolvingBank] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    // Prefetch live banks list immediately on registration page load
    getNigerianBanks()
      .then((list) => {
        if (list && list.length > 0) setBanks(list);
      })
      .catch(() => {});
  }, []);

  // 30-second resend cooldown countdown (server enforces it too).
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(
      () => setResendCooldown((c) => (c > 0 ? c - 1 : 0)),
      1000
    );
    return () => clearInterval(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    // Returning unverified owner (sent here from login): jump to code entry.
    const verifyEmail = (params.get("verify") || "").trim().toLowerCase();
    if (verifyEmail.includes("@")) setVerifyStepEmail(verifyEmail);
    const urlRef = (params.get("ref") || params.get("agent") || "").trim().toUpperCase();
    const savedRef = localStorage.getItem("dwsa_ref_code") || "";
    const initialRef = urlRef || savedRef;

    if (initialRef) {
      setReferralCode(initialRef);
      if (urlRef) {
        localStorage.setItem("dwsa_ref_code", urlRef);
      }
      setIsCheckingRef(true);
      validateReferralCode(initialRef)
        .then((res) => {
          if (res.valid && res.agentName) {
            setReferralAgentName(res.agentName);
          } else {
            setReferralAgentName(null);
          }
        })
        .catch(() => {})
        .finally(() => setIsCheckingRef(false));
    }
  }, []);

  const handleReferralBlurOrChange = async (val: string) => {
    const clean = val.toUpperCase();
    setReferralCode(clean);
    if (!clean.trim()) {
      setReferralAgentName(null);
      if (typeof window !== "undefined") localStorage.removeItem("dwsa_ref_code");
      return;
    }
    setIsCheckingRef(true);
    try {
      const res = await validateReferralCode(clean);
      if (res.valid && res.agentName) {
        setReferralAgentName(res.agentName);
        if (typeof window !== "undefined") localStorage.setItem("dwsa_ref_code", res.cleanCode || clean);
      } else {
        setReferralAgentName(null);
      }
    } catch {
      setReferralAgentName(null);
    } finally {
      setIsCheckingRef(false);
    }
  };

  const handleRegister = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await registerStore(formData);
      if (res.success && res.requiresVerification && res.email) {
        setVerifyStepEmail(res.email);
        setResendCooldown(res.retryAfterSeconds ?? 0);
        if (!res.emailSent && res.error) {
          setError(res.error);
        }
      } else if (res.success) {
        router.push("/");
        router.refresh();
      } else {
        setError(res.error || "Registration failed.");
      }
    });
  };

  const handleVerifyCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyStepEmail) return;
    setError("");
    startTransition(async () => {
      const res = await verifySetupCode(verifyStepEmail, verificationCode);
      if (res.success) {
        setVerifyStepEmail(null);
        setPayoutStep(true);
        getNigerianBanks()
          .then((list) => setBanks(list))
          .catch(() => {});
      } else {
        setError(res.error || "Invalid verification code.");
      }
    });
  };

  useEffect(() => {
    const cleanNum = accountNumber.trim().replace(/[^0-9]/g, "");
    if (payoutStep && cleanNum.length === 10 && bankCode) {
      setIsResolvingBank(true);
      setError("");
      resolveBankAccount(cleanNum, bankCode)
        .then((res) => {
          if (res.success && res.accountName) {
            setResolvedAccountName(res.accountName);
          } else {
            setResolvedAccountName("");
            setError(res.error || "Could not verify bank account name.");
          }
        })
        .finally(() => setIsResolvingBank(false));
    } else if (cleanNum.length < 10) {
      setResolvedAccountName("");
    }
  }, [accountNumber, bankCode, payoutStep]);

  const handleSavePayout = (e: React.FormEvent) => {
    e.preventDefault();
    const bankObj = banks.find((b) => b.code === bankCode);
    if (!bankObj || !resolvedAccountName) {
      setError("Please select your bank and verify your 10-digit account number.");
      return;
    }
    setError("");
    startTransition(async () => {
      const res = await saveStorePayoutAccount({
        bankCode,
        bankName: bankObj.name,
        accountNumber: accountNumber.trim(),
        accountName: resolvedAccountName,
      });
      if (res.success) {
        router.push("/");
        router.refresh();
      } else {
        setError(res.error || "Failed to save payout settlement account.");
      }
    });
  };

  const handleResendCode = () => {
    if (!verifyStepEmail) return;
    setError("");
    setResendMessage("");
    startTransition(async () => {
      const res = await resendSetupCode(verifyStepEmail);
      if (res.retryAfterSeconds) setResendCooldown(res.retryAfterSeconds);
      if (res.success) {
        setVerificationCode("");
        setResendMessage("A new 6-digit code has been sent. It expires in 10 minutes — check your inbox and spam folder.");
      } else {
        setError(res.error || "Failed to resend code.");
      }
    });
  };

  return (
    <div className="relative flex min-h-[90vh] flex-col items-center justify-center px-4 py-8">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-lg space-y-6">
        {/* Brand Header */}
        <div className="text-center">
          <div className="mx-auto relative h-16 w-16 overflow-hidden rounded-2xl shadow-xl shadow-slate-900/10">
            <Image
              src="/icon-192.png"
              alt="DWSA Logo"
              fill
              sizes="64px"
              className="object-cover"
              priority
            />
          </div>

          {/* 7 Days Free Trial Tag */}
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-800 shadow-2xs">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Start a 7-Day Free Trial</span>
            <span className="text-emerald-400 dark:text-emerald-600">&bull;</span>
            <span className="font-medium text-emerald-700 dark:text-emerald-400">No Card Required</span>
          </div>

          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Register Your Business
          </h1>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Create your store account and confirm your email to start the 7-day free trial.
          </p>
        </div>

        {/* Registration Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          {/* 7-Day Trial Benefit Highlight */}
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/40">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white font-black text-xs shadow-2xs">
                7d
              </span>
              <div className="min-w-0">
                <p className="font-bold text-emerald-950 dark:text-emerald-200 leading-tight">
                  7-Day Free Trial Included
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                  Instant full access to POS counter, stock inventory &amp; reporting.
                </p>
              </div>
            </div>
            <span className="hidden sm:inline-flex shrink-0 items-center rounded-md bg-emerald-200/60 dark:bg-emerald-900/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              Free Trial
            </span>
          </div>

          {error && (
            <div className="mb-5 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              <AlertCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{error}</span>
            </div>
          )}

          {payoutStep ? (
            <form onSubmit={handleSavePayout} className="space-y-4">
              <div className="text-center space-y-1">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                  <Wallet className="h-6 w-6" />
                </div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Set Up Payout Settlement Account
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Where should Paystack settle your POS Card, Bank Transfer &amp; Debt Link payments? (You can replace this anytime in Settings.)
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Select Bank *
                </label>
                <div className="relative">
                  <Building2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <select
                    required
                    value={bankCode}
                    onChange={(e) => setBankCode(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                  >
                    <option value="">-- Choose Nigerian Bank --</option>
                    {banks.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  10-Digit Account Number *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
                    placeholder="0123456789"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm tracking-wider text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  {isResolvingBank && (
                    <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-emerald-600" />
                  )}
                </div>
              </div>

              {resolvedAccountName && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                    Verified Account Name
                  </span>
                  <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                    {resolvedAccountName}
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={isPending || !resolvedAccountName}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{isPending ? "Saving Settlement Account..." : "Activate Payouts & Enter Store"}</span>
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    router.push("/");
                    router.refresh();
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Skip for now &rarr; Enter Store Dashboard
                </button>
              </div>
            </form>
          ) : verifyStepEmail ? (
            <form onSubmit={handleVerifyCode} className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                <Mail className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Enter 6-Digit Verification Code
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Enter the setup confirmation code sent to{" "}
                  <strong className="text-slate-900 dark:text-slate-200">{verifyStepEmail}</strong>.
                  Codes expire after 10 minutes — resend if yours has expired.
                </p>
              </div>

              {resendMessage && (
                <div className="rounded-xl bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  {resendMessage}
                </div>
              )}

              <div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  className="w-full rounded-xl border-2 border-slate-200 bg-white py-3 text-center font-mono text-2xl font-black tracking-[0.5em] text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={isPending || verificationCode.length < 6}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-60 sm:text-sm"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{isPending ? "Verifying..." : "Verify Code & Enter Store"}</span>
              </button>

              <button
                type="button"
                disabled={isPending || resendCooldown > 0}
                onClick={handleResendCode}
                className="text-xs font-semibold text-emerald-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline dark:text-emerald-400"
              >
                {resendCooldown > 0
                  ? `Didn't receive the code? Resend in ${resendCooldown}s`
                  : "Didn't receive the code? Resend Email"}
              </button>
            </form>
          ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            {/* Store Information Section */}
            <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                1. Store Information
              </h2>
            </div>

            <div>
              <label htmlFor="reg-store-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Business / Store Name *
              </label>
              <input
                id="reg-store-name"
                name="storeName"
                type="text"
                required
                placeholder="e.g. Mama Chidinma Provisions"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-business-type" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Business Category
                </label>
                <select
                  id="reg-business-type"
                  name="businessType"
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                >
                  <option value="provision">Provision Store / Supermarket</option>
                  <option value="boutique">Boutique &amp; Fashion</option>
                  <option value="grains">Grain &amp; Food Commodity Merchant</option>
                  <option value="children_shop">Children &amp; Baby Essentials</option>
                  <option value="salon">Salon &amp; Barbershop</option>
                  <option value="tailoring">Tailoring &amp; Fashion Design</option>
                  <option value="laundry">Laundry &amp; Dry Cleaning</option>
                  <option value="repairs">Electronics &amp; Auto Repairs</option>
                  <option value="catering">Catering &amp; Event Food</option>
                  <option value="service">General Service &amp; Labour Agency</option>
                  <option value="hybrid">⭐ Hybrid (Products &amp; Services)</option>
                  <option value="other">✍️ Other / Not Listed (Type below...)</option>
                </select>
              </div>

              <div>
                <label htmlFor="reg-currency" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Store Currency
                </label>
                <select
                  id="reg-currency"
                  name="currency"
                  defaultValue="NGN"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                >
                  <option value="NGN">Nigerian Naira (₦ / NGN)</option>
                  <option value="GHS">Ghanaian Cedi (GH₵ / GHS)</option>
                  <option value="KES">Kenyan Shilling (KSh / KES)</option>
                  <option value="USD">US Dollar ($ / USD)</option>
                </select>
              </div>
            </div>

            {/* Custom Business Category Input if Not Listed */}
            {businessType === "other" && (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5 dark:border-emerald-950/40 dark:bg-emerald-950/20">
                <label htmlFor="reg-custom-business-type" className="block text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                  Custom Business Category / Model *
                </label>
                <input
                  id="reg-custom-business-type"
                  name="customBusinessType"
                  type="text"
                  required
                  value={customBusinessType}
                  onChange={(e) => setCustomBusinessType(e.target.value)}
                  placeholder="e.g. Pharmacy &amp; Chemist, Photography Studio, Solar Energy..."
                  className="mt-1.5 w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  Enter your business category. You can sell physical inventory, billable services, or both.
                </p>
              </div>
            )}

            {/* Owner Account Section */}
            <div className="border-b border-slate-100 pb-3 pt-2 dark:border-slate-800">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                2. Owner Login Credentials
              </h2>
            </div>

            <div>
              <label htmlFor="reg-owner-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Full Name *
              </label>
              <div className="relative mt-1">
                <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-owner-name"
                  name="fullName"
                  type="text"
                  required
                  placeholder="e.g. Chidinma Okafor"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email Address *
              </label>
              <div className="relative mt-1">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-email"
                  name="email"
                  type="email"
                  required
                  placeholder="owner@mystore.com"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Create Password *
              </label>
              <div className="relative mt-1">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  placeholder="At least 10 characters"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            </div>

            {/* Optional Agent / Staff Referral Code */}
            <div>
              <label htmlFor="reg-referral" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Agent / Staff Referral Code <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <div className="relative mt-1">
                <Tag className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-referral"
                  name="referralCode"
                  type="text"
                  value={referralCode}
                  onChange={(e) => handleReferralBlurOrChange(e.target.value)}
                  placeholder="e.g. DWSA-AYAR"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-10 text-xs font-mono font-bold uppercase text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
                {isCheckingRef && (
                  <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-emerald-600" />
                )}
              </div>
              {referralAgentName && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>Referred by DWSA Agent: {referralAgentName}</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 disabled:opacity-60 transition-all sm:text-sm"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{isPending ? "Setting Up 7-Day Trial..." : "Start 7-Day Free Trial"}</span>
            </button>
            <p className="mt-1 text-center text-[11px] text-slate-500 dark:text-slate-400">
              7-day free trial on Starter (₦4,500/month after) &bull; No card required &bull; Confirm your email to activate
            </p>
          </form>
          )}

          {/* Footer */}
          <div className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
            <span>Already have an account? </span>
            <Link
              href="/login"
              className="font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
            >
              Sign in here &rarr;
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
