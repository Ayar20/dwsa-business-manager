"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Loader2,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  X,
  Eye,
  EyeOff,
  WifiOff,
  MessageCircle,
} from "lucide-react";
import { loginUser, verifyTwoFactorLogin } from "@/app/actions/auth";
import { CompactThemeToggle } from "@/components/theme/ThemeToggle";

// Hero copy is the existing /welcome landing copy, reused verbatim.
const HERO_FEATURES = [
  {
    icon: WifiOff,
    title: "Offline-Capable POS Counter",
    text: "Keep selling when mobile data drops: ring up items and queue sales on the device, then sync when connection returns.",
  },
  {
    icon: ShieldCheck,
    title: "Blind Shift Close & Variance Report",
    text: "Cashiers count physical cash with a Naira denomination counter without seeing expected drawer totals.",
  },
  {
    icon: MessageCircle,
    title: "WhatsApp Debt Reminders & Pay Links",
    text: "Keep your credit book (Owo Onigbese) in the app and send WhatsApp reminders with a Paystack payment link where configured; confirmed payments update the balance.",
  },
];

const MOBILE_TRUST = [
  { icon: WifiOff, title: "Offline-capable POS" },
  { icon: ShieldCheck, title: "Blind shift close" },
  { icon: MessageCircle, title: "Debt book & reminders" },
];

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [signedOutToast, setSignedOutToast] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [needsVerification, setNeedsVerification] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
    <div className="bm-auth-shell">
      <header className="bm-auth-topbar">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/welcome" className="flex min-w-0 items-center gap-2.5" aria-label="DWSA Business Manager home">
            <Image
              src="/icon-192.png"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/20"
              priority
            />
            <span className="min-w-0 leading-tight">
              <span className="bm-auth-brand-name block truncate text-[13px] font-bold tracking-wide sm:text-sm">
                <span className="sm:hidden">DWSA</span>
                <span className="hidden sm:inline">Digital World Systems Africa</span>
              </span>
              <span className="bm-auth-brand-sub block truncate text-[11px]">Business Manager</span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <Link
              href="/pricing"
              className="bm-auth-navlink hidden rounded-lg px-3 py-2 text-[13px] font-semibold whitespace-nowrap sm:inline-block"
            >
              Pricing
            </Link>
            <Link
              href="/register"
              className="bm-auth-navlink rounded-lg px-2.5 py-2 text-xs font-semibold whitespace-nowrap sm:px-3 sm:text-[13px]"
            >
              <span className="sm:hidden">Register</span>
              <span className="hidden sm:inline">Register your store</span>
            </Link>
            <CompactThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-start px-4 pt-6 pb-28 sm:px-6 sm:py-10 lg:justify-center lg:py-14">
        <div className="mx-auto grid w-full max-w-md grid-cols-1 items-stretch gap-6 lg:max-w-none lg:grid-cols-2 lg:gap-10">
          {/* Desktop brand hero (existing /welcome copy) */}
          <section className="bm-auth-hero hidden flex-col justify-between p-10 lg:flex xl:p-12" aria-label="About DWSA Business Manager">
            <div>
              <p className="text-[11px] font-bold tracking-[0.22em] text-[#86EFAC] uppercase">
                DWSA Business Manager
              </p>
              <h1 className="mt-4 text-4xl leading-[1.08] font-bold tracking-tight text-balance xl:text-[44px]">
                Sell, track stock and keep your debt book in order.
              </h1>
              <p className="bm-auth-hero-muted mt-4 max-w-md text-[15px] leading-relaxed">
                DWSA Business Manager combines a POS counter that can queue sales
                offline, thermal receipt printing, stock tracking, blind cash
                reconciliation and a customer credit book in one web app.
              </p>
              <ul className="mt-9 space-y-4">
                {HERO_FEATURES.map(({ icon: Icon, title, text }) => (
                  <li key={title} className="flex items-start gap-3.5">
                    <span className="bm-auth-trust-chip inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                      <Icon className="h-5 w-5 text-[#86EFAC]" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-bold">{title}</span>
                      <span className="bm-auth-hero-muted mt-0.5 block text-[13px] leading-relaxed">{text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="bm-auth-hero-muted mt-10 border-t border-white/10 pt-6 text-xs leading-relaxed">
              7-day free trial &bull; No card required &bull; Runs in a web browser on phone, tablet or PC
            </p>
          </section>

          {/* Sign-in card: first on mobile */}
          <section className="bm-auth-card flex w-full flex-col justify-start p-6 sm:p-9 lg:justify-center" aria-label="Sign in">
            <div className="mb-4 flex justify-center lg:hidden">
              <Image
                src="/icon-192.png"
                alt="DWSA Logo"
                width={72}
                height={72}
                className="h-[72px] w-[72px] rounded-full object-cover ring-1 ring-black/10 dark:ring-white/20"
                priority
              />
            </div>
            <h2 className="text-center text-[26px] font-bold tracking-tight sm:text-3xl lg:text-left">
              Welcome back
            </h2>
            <p className="bm-auth-muted mt-2 text-center text-sm leading-relaxed lg:text-left">
              Sign in to manage your stock, log sales &amp; monitor profits.
            </p>

            {signedOutToast && (
              <div
                role="status"
                className="bm-auth-alert-success mt-5 flex items-center justify-between gap-2.5 px-4 py-3 text-[13px] leading-relaxed"
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>You have been signed out successfully.</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSignedOutToast(false)}
                  className="rounded-lg p-1"
                  aria-label="Dismiss notification"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {error && (
              <div id="login-error" role="alert" className="bm-auth-alert-error mt-5 flex items-start gap-2 px-4 py-3 text-sm leading-relaxed">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {needsVerification && (
              <div className="bm-auth-alert-notice mt-5 px-4 py-3 text-[13px] leading-relaxed">
                Your email is not confirmed yet.{" "}
                <Link href="/register" className="font-bold underline underline-offset-2">
                  Go to registration to enter or resend your 6-digit code
                </Link>
                .
              </div>
            )}

            {needsTwoFactor ? (
              <form onSubmit={handleTwoFactor} className="mt-7 space-y-5" aria-busy={isPending}>
                <div className="bm-auth-muted flex items-start gap-2 text-[13px] leading-relaxed">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" aria-hidden="true" />
                  <span>
                    Two-factor authentication is on for this account. Enter the
                    6-digit code from your authenticator app, or one of your
                    recovery codes.
                  </span>
                </div>
                <div>
                  <label htmlFor="login-2fa-code" className="bm-auth-label">
                    Authenticator or recovery code
                  </label>
                  <input
                    id="login-2fa-code"
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value)}
                    autoComplete="one-time-code"
                    autoCapitalize="none"
                    spellCheck={false}
                    autoFocus
                    required
                    placeholder="123456"
                    aria-describedby={error ? "login-error" : undefined}
                    aria-invalid={error ? true : undefined}
                    className="bm-auth-input tracking-widest"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isPending || !twoFactorCode.trim()}
                  className="bm-auth-cta"
                  aria-live="polite"
                >
                  {isPending && <Loader2 className="bm-auth-spinner h-5 w-5" aria-hidden="true" />}
                  <span>{isPending ? "Verifying..." : "Verify and Sign In"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setNeedsTwoFactor(false); setTwoFactorCode(""); setError(""); }}
                  className="bm-auth-muted w-full py-1 text-center text-[13px] font-semibold hover:underline hover:underline-offset-2"
                >
                  Back to email and password
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="mt-7 space-y-5" aria-busy={isPending}>
                <div>
                  <label htmlFor="login-email" className="bm-auth-label">
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    required
                    placeholder="shopkeeper@store.com"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-describedby={error ? "login-error" : undefined}
                    aria-invalid={error ? true : undefined}
                    className="bm-auth-input"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="login-password" className="bm-auth-label" style={{ marginBottom: 7 }}>
                      Password
                    </label>
                    <Link
                      href="/forgot-password"
                      className="bm-auth-link -my-1 mb-[3px] py-1 text-[13px]"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      placeholder="Your password"
                      autoComplete="current-password"
                      aria-describedby={error ? "login-error" : undefined}
                      aria-invalid={error ? true : undefined}
                      className="bm-auth-input"
                      style={{ paddingRight: 56 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      className="bm-auth-eye"
                    >
                      {showPassword ? (
                        <EyeOff className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-5 w-5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={isPending} className="bm-auth-cta" aria-live="polite">
                  {isPending && <Loader2 className="bm-auth-spinner h-5 w-5" aria-hidden="true" />}
                  <span>{isPending ? "Authenticating..." : "Sign In to Store"}</span>
                </button>
              </form>
            )}

            <div className="bm-auth-muted mt-6 space-y-2.5 text-center text-[13px] leading-relaxed">
              <p>
                New business owner?{" "}
                <Link href="/register" className="bm-auth-link">
                  Register your store &rarr;
                </Link>
              </p>
              <p className="bm-auth-faint text-xs">
                <Link href="/pricing" className="font-semibold hover:underline hover:underline-offset-2">
                  Pricing
                </Link>
                <span className="mx-2" aria-hidden="true">•</span>
                <Link href="/terms" className="font-semibold hover:underline hover:underline-offset-2">
                  Terms
                </Link>
                <span className="mx-2" aria-hidden="true">•</span>
                <Link href="/privacy" className="font-semibold hover:underline hover:underline-offset-2">
                  Privacy
                </Link>
              </p>
            </div>
          </section>

          <ul className="bm-auth-mobile-trust grid grid-cols-3 gap-2 px-3 py-4 lg:hidden" aria-label="Why DWSA Business Manager">
            {MOBILE_TRUST.map(({ icon: Icon, title }) => (
              <li key={title} className="flex flex-col items-center gap-1.5 px-1 text-center">
                <Icon className="h-5 w-5 text-[#22C55E]" aria-hidden="true" />
                <span className="text-[11px] leading-tight font-semibold">{title}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="bm-auth-footer mt-8 text-center text-xs leading-relaxed">
          Digital World Systems Africa Ltd &middot; Building Technology. Developing People. Transforming Organizations.
        </p>
      </main>
    </div>
  );
}
