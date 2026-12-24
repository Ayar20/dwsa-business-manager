import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — DWSA Business Manager",
  description:
    "Terms for using DWSA Business Manager: 7-day trial, plan pricing, manual renewal, agent onboarding fees and account responsibilities.",
};

const SECTIONS: { heading: string; body: string[] }[] = [
  {
    heading: "The service",
    body: [
      "DWSA Business Manager is provided by Digital World Systems Africa Ltd (DWSA). It is a point-of-sale, inventory, customer-credit and bookkeeping tool for retail and service businesses. Some features depend on third-party services (for example Paystack for payments and Resend for email) and on your own devices, printers and internet connection.",
    ],
  },
  {
    heading: "Trial and plans",
    body: [
      "New stores receive a 7-day free trial on the Starter plan. No card is required for the trial, and the trial does not convert into a paid plan automatically.",
      "Paid plans are Starter ₦4,500/month or ₦45,000/year, Growth ₦9,500/month or ₦95,000/year, and Enterprise ₦24,500/month or ₦245,000/year. Annual pricing equals ten monthly payments. Prices are in Nigerian naira (NGN).",
      "When an annual plan is sold by a DWSA agent, a one-time onboarding and training fee is added to the first annual payment: ₦20,000 (Starter), ₦30,000 (Growth) or ₦75,000 (Enterprise). The total due is shown before you pay. Self-serve purchases do not include this fee unless you choose onboarding at checkout.",
    ],
  },
  {
    heading: "Payment and renewal",
    body: [
      "Subscription payments are processed by Paystack. DWSA does not store your card details and does not auto-charge you: each period is paid manually from Settings → Billing.",
      "Paying early adds the new period to your remaining time. Changing plan takes effect when the payment is confirmed. After a paid period ends, there is a 3-day grace period; after that, access to the app is paused until you renew. Your business data is kept while access is paused.",
      "If you believe you were charged in error, or a payment succeeded but your plan did not change, contact DWSA with the Paystack payment reference and do not pay again until we confirm what happened.",
    ],
  },
  {
    heading: "Your account",
    body: [
      "The store owner is responsible for the account, for staff accounts they create, and for keeping passwords and two-factor codes private. Tell us promptly if you believe your account has been accessed without permission.",
      "You are responsible for the accuracy of the business records you enter (prices, stock, debts, customer details) and for complying with the laws that apply to your business, including tax and consumer-protection rules.",
    ],
  },
  {
    heading: "Customer payments and payouts",
    body: [
      "Payments your customers make to your store through Paystack are settled according to your Paystack subaccount arrangement and Paystack's own terms and settlement schedule. DWSA Business Manager records those transactions; it is not a bank and does not hold your customers' money.",
    ],
  },
  {
    heading: "Availability and changes",
    body: [
      "We work to keep the service available, but we do not promise uninterrupted access. Features may change as the product improves; material changes to pricing will be shown in the app before they affect a new payment. Your current paid period is not repriced.",
    ],
  },
  {
    heading: "Contact",
    body: [
      "Questions about these terms or your subscription: ayar.japheth@dwsaltd.xyz.",
    ],
  },
];

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <main className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        <Link href="/welcome" className="text-xs font-bold text-emerald-600 hover:underline">
          ← DWSA Business Manager
        </Link>
        <h1 className="mt-4 text-3xl font-black tracking-tight">Terms of Service</h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Last updated 24 December 2026. See also our{" "}
          <Link href="/pricing" className="font-semibold text-emerald-600 hover:underline">Pricing</Link>{" "}
          and{" "}
          <Link href="/privacy" className="font-semibold text-emerald-600 hover:underline">Privacy Policy</Link>.
        </p>
        <div className="mt-10 space-y-8">
          {SECTIONS.map((section) => (
            <section key={section.heading}>
              <h2 className="text-base font-bold">{section.heading}</h2>
              {section.body.map((paragraph) => (
                <p key={paragraph.slice(0, 40)} className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
