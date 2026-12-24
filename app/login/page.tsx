"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Lock, Mail, Loader2, ShieldCheck, AlertCircle, CheckCircle2, X } from "lucide-react";
import { loginUser, verifyTwoFactorLogin } from "@/app/actions/auth";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [signedOutToast, setSignedOutToast] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [needsVerification, setNeedsVerification] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("signed_out") === "1" || params.get("signed_out") === "true") {
        setSignedOutToast(true);
        // Clean URL cleanly without reload
        const newUrl = window.location.pathname;
        window.history.replaceState({}, "", newUrl);

        // Auto-dismiss after 4.5 seconds
        const timer = setTimeout(() => {
          setSignedOutToast(false);
        }, 4500);
        return () => clearTimeout(timer);
      }
    }
  }, []);

  const handleLogin = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await loginUser(formData);
      if (res.success && res.requiresTwoFactor) {
        setNeedsTwoFactor(true);
      } else if (res.success) {
        router.push(res.redirectTo || "/");
        router.refresh();
      } else {
        setNeedsVerification(Boolean(res.requiresVerification));
        setError(res.error || "Login failed.");
      }
    });
  };

  const handleTwoFactor = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const res = await verifyTwoFactorLogin(twoFactorCode);
      if (res.success) {
        router.push(res.redirectTo || "/");
        router.refresh();
      } else {
        setError(res.error || "Incorrect code.");
      }
    });
  };

  return (
    <div className="relative flex min-h-[85vh] flex-col items-center justify-center px-4 py-8">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md space-y-6">
        {/* Sign Out Success Toast */}
        {signedOutToast && (
          <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 shadow-md dark:border-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200 animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>You have been signed out successfully.</span>
            </div>
            <button
              type="button"
              onClick={() => setSignedOutToast(false)}
              className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-400 dark:hover:text-emerald-200 p-0.5 rounded-lg transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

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
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            DWSA Business Manager
          </h1>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Sign in to manage your stock, log sales &amp; monitor profits.
          </p>
        </div>

        {/* Form Container */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              <AlertCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{error}</span>
            </div>
          )}

          {needsVerification && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Your email is not confirmed yet.{" "}
              <Link href="/register" className="font-bold underline">
                Go to registration to enter or resend your 6-digit code
              </Link>
              .
            </div>
          )}

          {needsTwoFactor ? (
            <form onSubmit={handleTwoFactor} className="space-y-4">
              <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Two-factor authentication is on for this account. Enter the
                  6-digit code from your authenticator app, or one of your
                  recovery codes.
                </span>
              </div>
              <div>
                <label htmlFor="login-2fa-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Authenticator or recovery code
                </label>
                <input
                  id="login-2fa-code"
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value)}
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  placeholder="123456"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium tracking-widest text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={isPending || !twoFactorCode.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-xs font-bold text-white shadow hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 sm:text-sm"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{isPending ? "Verifying..." : "Verify and Sign In"}</span>
              </button>
              <button
                type="button"
                onClick={() => { setNeedsTwoFactor(false); setTwoFactorCode(""); setError(""); }}
                className="w-full text-center text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
              >
                Back to email and password
              </button>
            </form>
          ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email Address
              </label>
              <div className="relative mt-1">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  required
                  placeholder="shopkeeper@store.com"
                  autoComplete="email"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative mt-1">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  required
                  placeholder="Your password"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-xs font-bold text-white shadow hover:bg-slate-800 active:scale-95 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white transition-all sm:text-sm"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{isPending ? "Authenticating..." : "Sign In to Store"}</span>
            </button>
          </form>
          )}

          {/* Footer Navigation */}
          <div className="mt-5 space-y-2 text-center text-xs text-slate-500 dark:text-slate-400">
            <div>
              <span>New business owner? </span>
              <Link
                href="/register"
                className="font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
              >
                Register your store &rarr;
              </Link>
            </div>
            <div>
              <Link href="/pricing" className="font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                Pricing
              </Link>
              <span className="mx-2">•</span>
              <Link href="/terms" className="font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                Terms
              </Link>
              <span className="mx-2">•</span>
              <Link href="/privacy" className="font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                Privacy
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
