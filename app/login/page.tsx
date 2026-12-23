"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Lock, Mail, Loader2, ArrowRight, Sparkles, AlertCircle, CheckCircle2, X } from "lucide-react";
import { loginUser, loginAsDemo } from "@/app/actions/auth";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [signedOutToast, setSignedOutToast] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isDemoPending, startDemoTransition] = useTransition();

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
      if (res.success) {
        router.push(res.redirectTo || "/");
        router.refresh();
      } else {
        setError(res.error || "Login failed.");
      }
    });
  };

  const handleDemoLogin = () => {
    startDemoTransition(async () => {
      const res = await loginAsDemo();
      if (res.success) {
        router.push("/");
        router.refresh();
      } else {
        setError(res.error || "Demo login failed.");
      }
    });
  };

  const isDevelopment = process.env.NODE_ENV !== "production";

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

        {/* 1-Click Demo Button (Development & Local Testing Only) */}
        {isDevelopment && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              <span>Fast Reviewer Preview</span>
            </div>
            <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
              Log in immediately with the pre-configured &ldquo;Mama Chidinma Provisions&rdquo; demo store.
            </p>
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={isDemoPending || isPending}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-700 active:scale-95 disabled:opacity-60 transition-all"
            >
              {isDemoPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              <span>1-Click Demo Sign-In</span>
            </button>
          </div>
        )}

        {/* Form Container */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              <AlertCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{error}</span>
            </div>
          )}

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
                  placeholder="••••••••"
                  defaultValue="password123"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isPending || isDemoPending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-xs font-bold text-white shadow hover:bg-slate-800 active:scale-95 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white transition-all sm:text-sm"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{isPending ? "Authenticating..." : "Sign In to Store"}</span>
            </button>
          </form>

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
              <Link
                href="/welcome"
                className="inline-block text-[11px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                Explore all features &amp; pricing &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
