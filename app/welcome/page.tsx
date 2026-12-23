import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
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
  CheckCircle2,
  Store,
} from "lucide-react";

export const metadata: Metadata = {
  title: "DWSA Business Manager — Offline POS, Inventory & Debt Recovery Software",
  description:
    "Run your supermarket, pharmacy, boutique, or service business like a pro. 100% offline POS, instant bank transfer verification, WhatsApp debt recovery links, blind shift close, and AI invoice scanning.",
};

const FEATURES = [
  {
    icon: WifiOff,
    title: "100% Offline-First POS Counter",
    description:
      "Never lose a sale when mobile data drops. Ring up items, scan barcodes, and queue receipts locally — everything syncs automatically when connection returns.",
  },
  {
    icon: Building2,
    title: "Dynamic Bank Transfer on POS",
    description:
      "Stop waiting 10 minutes for bank alerts or falling for fake transfer screenshots. Display a one-time virtual account on screen that auto-confirms in seconds.",
  },
  {
    icon: ShieldCheck,
    title: "Blind Shift Close & Anti-Theft Audit",
    description:
      "Cashiers count physical cash with a built-in Naira denomination counter without seeing expected drawer totals. Over/Short variances are flagged in the Z-Report.",
  },
  {
    icon: MessageCircle,
    title: "WhatsApp 1-Click Debt Pay Links",
    description:
      "Replace paper credit books (Owo Onigbese). Send polite WhatsApp reminders with embedded Paystack payment links that auto-settle balances when paid.",
  },
  {
    icon: Sparkles,
    title: "AI Invoice OCR & Smart Restocking",
    description:
      "Snap a photo of any supplier invoice to auto-populate stock and cost prices. Get 30-day predictive runout warnings and 1-click WhatsApp purchase orders.",
  },
  {
    icon: CalendarClock,
    title: "Expiry Date Radar",
    description:
      "Track product expiration dates for pharmacies, food stores, and provisions. Spot items expiring within 30 days early to discount and prevent write-offs.",
  },
  {
    icon: BellRing,
    title: '"Boss Mode" Nightly Briefing',
    description:
      "Receive an automated 9:00 PM daily summary via Email or WhatsApp covering gross revenue, net cashflow, payment splits, shift variances, and low-stock alerts.",
  },
  {
    icon: Printer,
    title: "Thermal, WhatsApp, SMS & Web Receipts",
    description:
      "Print 58mm/80mm receipts via Web Bluetooth or Android RawBT, or send paperless verified digital receipts (/r/...) via WhatsApp and SMS.",
  },
  {
    icon: Award,
    title: "VIP Customer Loyalty & Multi-Branch",
    description:
      "Reward repeat buyers with automatic loyalty points and instant checkout redemption, while managing multiple store branches and staff roles from one dashboard.",
  },
  {
    icon: Barcode,
    title: "Barcode & QR Label Generator",
    description:
      "Scan packaging with your phone camera or USB scanner, and print custom price tags and sticky barcode labels directly from your inventory catalog.",
  },
];

const PLANS = [
  {
    name: "Starter",
    price: "₦4,500",
    period: "/month",
    description: "Perfect for single-counter shops, boutiques & service studios.",
    highlights: [
      "1 Owner Station & Offline POS",
      "Barcode & QR Scanner + Label Printer",
      "Dynamic Transfer & Paystack POS",
      "Thermal Bluetooth + WhatsApp/SMS Receipts",
      "Blind Shift Close & Debtors Book",
    ],
  },
  {
    name: "Growth",
    price: "₦9,500",
    period: "/month",
    featured: true,
    description: "Built for growing supermarkets, pharmacies & multi-staff stores.",
    highlights: [
      "Everything in Starter, plus:",
      "Up to 5 Staff & Cashier Accounts",
      "Up to 3 Store Branches",
      "AI Invoice OCR & Smart Reorder Engine",
      "VIP Loyalty & Full P&L Margin Analytics",
    ],
  },
  {
    name: "Enterprise",
    price: "₦24,500",
    period: "/month",
    description: "For high-volume retail chains and wholesale distributors.",
    highlights: [
      "Everything in Growth, plus:",
      "Unlimited Cashiers & Unlimited Branches",
      "Consolidated Multi-Branch Reporting",
      "Custom Subaccount Payout Splits",
      "Priority Onboarding & Dedicated Support",
    ],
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
            Sell Offline. Verify Transfers Instantly.{" "}
            <span className="text-emerald-600 dark:text-emerald-400">
              Stop Staff Theft &amp; Unpaid Debts.
            </span>
          </h1>

          <p className="mx-auto max-w-2xl text-sm text-slate-600 dark:text-slate-300 sm:text-base leading-relaxed">
            DWSA Business Manager combines an ultra-fast offline POS counter, Bluetooth thermal
            printing, dynamic bank transfer accounts, AI invoice scanning, blind cash reconciliation,
            and 1-click WhatsApp debt recovery in one lightweight app.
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
            No credit card required &bull; 60-second setup &bull; Works on Android, iPhone, Tablet &amp; PC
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
            Every tool is engineered to eliminate checkout delays, inventory shrinkage, and manual paperwork.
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
              Start Free for 7 Days, Upgrade as You Grow
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`rounded-3xl p-6 flex flex-col justify-between border ${
                  plan.featured
                    ? "border-emerald-500 bg-slate-900 text-white shadow-xl dark:bg-slate-900"
                    : "border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold">{plan.name}</h3>
                    {plan.featured && (
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/40">
                        Most Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-black">{plan.price}</span>
                    <span className={`text-xs ${plan.featured ? "text-slate-400" : "text-slate-500"}`}>
                      {plan.period}
                    </span>
                  </div>
                  <p className={`mt-2 text-xs ${plan.featured ? "text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>
                    {plan.description}
                  </p>

                  <ul className="mt-6 space-y-2.5 text-xs">
                    {plan.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/register"
                  className={`mt-8 inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-3 text-xs font-bold transition-all ${
                    plan.featured
                      ? "bg-emerald-600 text-white hover:bg-emerald-500"
                      : "bg-slate-900 text-white hover:bg-black dark:bg-white dark:text-slate-900"
                  }`}
                >
                  <span>Start 7-Day Free Trial</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <p className="font-semibold text-slate-700 dark:text-slate-300">
          DWSA Business Manager &mdash; Built for High-Performance Retail &amp; Service Operations
        </p>
        <div className="mt-2 flex items-center justify-center gap-4">
          <Link href="/login" className="hover:text-emerald-600">Sign In</Link>
          <span>&bull;</span>
          <Link href="/register" className="hover:text-emerald-600">Register Store</Link>
          <span>&bull;</span>
          <Link href="/forgot-password" className="hover:text-emerald-600">Admin Password Reset</Link>
        </div>
      </footer>
    </div>
  );
}
