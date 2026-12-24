import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — DWSA Business Manager",
  description:
    "What data DWSA Business Manager collects, why, which processors handle it, and how to contact DWSA about your data.",
};

const SECTIONS: { heading: string; body: string[] }[] = [
  {
    heading: "What we collect",
    body: [
      "Account data: your name, email address, store name and details, and a hashed password (never the password itself). If you enable two-factor authentication, we store an encrypted authenticator secret and hashed recovery codes.",
      "Business data you enter: products, stock, sales, expenses, supplier records, and customer names, phone numbers and credit balances that you record for your store.",
      "Payment metadata: when you pay for a subscription or a customer pays your store, Paystack processes the payment. We receive references, amounts, status and channel; we do not receive or store full card numbers.",
      "Technical data: sign-in and rate-limit records used to protect accounts from brute-force attacks, and standard server logs.",
    ],
  },
  {
    heading: "Why we use it",
    body: [
      "To run your store account and subscription, send verification, password-reset and billing-related emails, protect accounts from abuse, reconcile agent-sold subscriptions, and support you when you contact us. We do not sell your data.",
    ],
  },
  {
    heading: "Processors",
    body: [
      "We use Paystack for payments, Resend for transactional email, Neon for the database, and Vercel for hosting. Each processes data only to provide its service to DWSA. Messages you send to your own customers (for example WhatsApp receipt or debt-reminder links) are sent at your direction and contain the details you choose to share.",
    ],
  },
  {
    heading: "Access inside DWSA",
    body: [
      "DWSA platform administrators can view tenant and subscription records to operate the service and support customers. Superadmin actions such as subscription overrides and tenant inspection require a recorded reason and are written to an audit log.",
    ],
  },
  {
    heading: "Keeping and deleting data",
    body: [
      "Business records are kept while your account exists, including while a subscription is paused, so you can resume where you left off. To ask about exporting or deleting your store's data, contact us at the address below and we will explain what can be removed and what must be retained for payment or legal records.",
    ],
  },
  {
    heading: "Your choices and contact",
    body: [
      "You can update store and staff details in Settings, change your password, and enable or disable two-factor authentication in Settings → Security. For privacy questions or requests, contact ayar.japheth@dwsaltd.xyz.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <main className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        <Link href="/welcome" className="text-xs font-bold text-emerald-600 hover:underline">
          ← DWSA Business Manager
        </Link>
        <h1 className="mt-4 text-3xl font-black tracking-tight">Privacy Policy</h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Last updated 24 December 2026. See also our{" "}
          <Link href="/terms" className="font-semibold text-emerald-600 hover:underline">Terms of Service</Link>.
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
