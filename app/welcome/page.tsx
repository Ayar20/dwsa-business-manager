import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { PricingPlans } from "@/components/public/PricingPlans";
import {
  WifiOff,
  Printer,
  Building2,
  ShieldCheck,
  MessageCircle,
  Sparkles,
  BellRing,
  Award,
  Barcode,
  CalendarClock,
  ArrowRight,
  Store,
} from "lucide-react";

export const metadata: Metadata = {
  title: "DWSA Business Manager — POS, Inventory & Debt Book Software",
  description:
    "POS, stock tracking, customer credit book and bookkeeping for Nigerian retail and service businesses. Starter ₦4,500/month, Growth ₦9,500/month, Enterprise ₦24,500/month, with a 7-day free trial.",
};

const FEATURES = [
  {
    icon: WifiOff,
    title: "Offline-Capable POS Counter",
    description:
      "Keep selling when mobile data drops: ring up items and queue sales on the device, then sync when connection returns. Some features, like card payment confirmation, still need a connection.",
  },
  {
    icon: Building2,
    title: "Dynamic Bank Transfer on POS",
    description:
      "Where Paystack is configured, display a transfer account on screen and get payment confirmation in the app instead of relying on screenshots alone.",
  },
  {
    icon: ShieldCheck,
    title: "Blind Shift Close & Variance Report",
    description:
      "Cashiers count physical cash with a Naira denomination counter without seeing expected drawer totals. Over/short variances are shown in the Z-report for the owner to review.",
  },
  {
    icon: MessageCircle,
    title: "WhatsApp Debt Reminders & Pay Links",
    description:
      "Keep your credit book (Owo Onigbese) in the app and send WhatsApp reminders with a Paystack payment link where configured; confirmed payments update the balance.",
  },
  {
    icon: Sparkles,
    title: "Invoice Scanning & Restock Suggestions",
    description:
      "Photograph a supplier invoice to help populate stock and cost prices, and see low-stock and reorder suggestions based on your recorded sales.",
  },
  {
    icon: CalendarClock,
    title: "Expiry Date Radar",
    description:
      "Record product expiry dates for pharmacies, food stores and provisions, and see items approaching expiry so you can act before they become write-offs.",
  },
  {
    icon: BellRing,
    title: "Daily Business Summary",
    description:
      "See a daily summary of recorded revenue, expenses, payment splits, shift variances and low-stock items in the app.",
  },
  {
    icon: Printer,
    title: "Thermal, WhatsApp & Web Receipts",
    description:
      "Print 58mm/80mm receipts with a compatible Bluetooth printer, or share a digital receipt link by WhatsApp.",
  },
  {
    icon: Award,
    title: "VIP Customer Loyalty & Multi-Branch",
    description:
      "Track repeat buyers and loyalty points, and manage staff roles and branches (branch limits depend on your plan) from one dashboard.",
  },
  {
    icon: Barcode,
    title: "Barcode & QR Label Generator",
    description:
      "Scan packaging with your phone camera or a USB scanner, and print price tags and barcode labels from your inventory catalog.",
  },
];



export default function WelcomeLandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/welcome" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Image
                src="/icon-192.png"
                alt="DWSA Logo"
                width={36}
                height={36}
                className="h-9 w-9 rounded-xl object-cover"
              />
            </div>
            <div>
              <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-base">
                DWSA Business Manager
              </span>
              <span className="hidden sm:block text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Retail &amp; Service OS
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              href="/pricing"
              className="rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 sm:text-sm"
            >
              Pricing
            </Link>
            <Link
              href="/login"
              className="rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 sm:text-sm"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all sm:text-sm"
            >
              <span>Start Free Trial</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white px-4 py-14 sm:px-6 sm:py-20 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="mx-auto max-w-5xl text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Store className="h-3.5 w-3.5" />
            <span>Built for African Supermarkets, Pharmacies, Boutiques &amp; Service Businesses</span>
          </div>

          <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white sm:text-5xl leading-tight">
            Sell, track stock and{" "}
            <span className="text-emerald-600 dark:text-emerald-400">
              keep your debt book in order.
            </span>
          </h1>

          <p className="mx-auto max-w-2xl text-sm text-slate-600 dark:text-slate-300 sm:text-base leading-relaxed">
            DWSA Business Manager combines a POS counter that can queue sales
            offline, thermal receipt printing, stock tracking, blind cash
            reconciliation and a customer credit book in one web app.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              href="/register"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-7 py-3.5 text-sm font-bold text-white shadow-lg hover:bg-emerald-700 active:scale-95 transition-all"
            >
              <span>Start 7-Day Free Trial</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-7 py-3.5 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <span>Sign In to Existing Store</span>
            </Link>
          </div>

          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            7-day free trial &bull; No card required &bull; Runs in a web browser on phone, tablet or PC
          </p>
        </div>
      </section>

      {/* Complete Features Grid */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
            Everything You Need to Run &amp; Scale
          </p>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white sm:text-3xl">
            Powerful Features Built for Real-World Retail
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Tools for the daily work of a shop: selling, stock, staff shifts, debts and records.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs hover:border-emerald-300 transition-colors dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {feat.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                  {feat.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pricing Tiers */}
      <section className="border-t border-slate-200 bg-white px-4 py-14 sm:px-6 sm:py-20 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="mx-auto max-w-6xl">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Simple, Transparent Pricing
            </p>
            <h2 className="text-2xl font-black text-slate-900 dark:text-white sm:text-3xl">
              Start Free for 7 Days — Monthly or Annual
            </h2>
          </div>

          <PricingPlans />
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <p className="font-semibold text-slate-700 dark:text-slate-300">
          DWSA Business Manager &mdash; Digital World Systems Africa Ltd
        </p>
        <div className="mt-2 flex items-center justify-center gap-4">
          <Link href="/login" className="hover:text-emerald-600">Sign In</Link>
          <span>&bull;</span>
          <Link href="/register" className="hover:text-emerald-600">Register Store</Link>
          <span>&bull;</span>
          <Link href="/pricing" className="hover:text-emerald-600">Pricing</Link>
          <span>&bull;</span>
          <Link href="/terms" className="hover:text-emerald-600">Terms</Link>
          <span>&bull;</span>
          <Link href="/privacy" className="hover:text-emerald-600">Privacy</Link>
          <span>&bull;</span>
          <Link href="/forgot-password" className="hover:text-emerald-600">Password Reset</Link>
        </div>
      </footer>
    </div>
  );
}
