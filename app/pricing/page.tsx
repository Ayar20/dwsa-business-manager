import type { Metadata } from "next";
import Link from "next/link";
import { PricingPlans } from "@/components/public/PricingPlans";

export const metadata: Metadata = {
  title: "Pricing — DWSA Business Manager",
  description:
    "DWSA Business Manager pricing: Starter ₦4,500/month, Growth ₦9,500/month, Enterprise ₦24,500/month. Annual plans are 10 monthly payments. 7-day free trial, no card required.",
};

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/welcome" className="text-sm font-extrabold tracking-tight">
            DWSA Business Manager
          </Link>
          <div className="flex items-center gap-3 text-sm font-bold">
            <Link href="/login" className="text-slate-700 hover:text-emerald-600 dark:text-slate-200">
              Sign In
            </Link>
            <Link
              href="/register"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-white hover:bg-emerald-700"
            >
              Start Free Trial
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
            Pricing
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight">
            Simple pricing in naira
          </h1>
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Start free for 7 days on Starter. Upgrade, renew or change plan
            from Settings → Billing inside the app.
          </p>
        </div>
        <PricingPlans />
      </main>

      <footer className="border-t border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <div className="flex items-center justify-center gap-4">
          <Link href="/welcome" className="hover:text-emerald-600">Home</Link>
          <span>•</span>
          <Link href="/terms" className="hover:text-emerald-600">Terms</Link>
          <span>•</span>
          <Link href="/privacy" className="hover:text-emerald-600">Privacy</Link>
          <span>•</span>
          <Link href="/login" className="hover:text-emerald-600">Sign In</Link>
        </div>
      </footer>
    </div>
  );
}
