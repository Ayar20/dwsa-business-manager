import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { PLAN_PRICING, ONBOARDING_FEES, TRIAL_DAYS } from "@/lib/paystack";

/**
 * Public pricing, rendered from the same PLAN_PRICING constants checkout
 * charges from — the page can never drift from the price actually billed.
 * Monthly, annual (10 monthly payments) and one-time agent onboarding
 * fees are all shown; renewal is manual, nothing auto-charges.
 */

const TIERS = [
  {
    key: "starter" as const,
    name: "Starter",
    description: "For a single-counter shop, boutique or service studio.",
    featured: false,
  },
  {
    key: "growth" as const,
    name: "Growth",
    description: "For multi-staff stores and businesses with up to 3 branches.",
    featured: true,
  },
  {
    key: "enterprise" as const,
    name: "Enterprise",
    description: "For chains that need more branches and consolidated reporting.",
    featured: false,
  },
];

function naira(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`;
}

export function PricingPlans() {
  return (
    <div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {TIERS.map((tier) => {
          const plan = PLAN_PRICING[tier.key];
          return (
            <div
              key={tier.key}
              className={`flex flex-col justify-between rounded-3xl border p-6 ${
                tier.featured
                  ? "border-emerald-500 bg-slate-900 text-white shadow-xl"
                  : "border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
              }`}
            >
              <div>
                <h3 className="text-lg font-bold">{tier.name}</h3>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-black">{naira(plan.monthly)}</span>
                  <span className={`text-xs ${tier.featured ? "text-slate-400" : "text-slate-500"}`}>
                    /month
                  </span>
                </div>
                <p className={`mt-1 text-xs ${tier.featured ? "text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>
                  or {naira(plan.annually)}/year (10 monthly payments — 2 months free)
                </p>
                <p className={`mt-2 text-xs ${tier.featured ? "text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>
                  {tier.description}
                </p>
                <ul className="mt-6 space-y-2.5 text-xs">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <p className={`mt-5 border-t pt-4 text-[11px] leading-relaxed ${tier.featured ? "border-slate-700 text-slate-300" : "border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400"}`}>
                  Agent-sold annual plans add one-time onboarding &amp; training
                  of {naira(ONBOARDING_FEES[tier.key])} to the first annual
                  payment (total {naira(plan.annually + ONBOARDING_FEES[tier.key])}).
                  Self-serve monthly/annual has no onboarding fee.
                </p>
              </div>
              <Link
                href="/register"
                className={`mt-8 inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-3 text-xs font-bold transition-all ${
                  tier.featured
                    ? "bg-emerald-600 text-white hover:bg-emerald-500"
                    : "bg-slate-900 text-white hover:bg-black dark:bg-white dark:text-slate-900"
                }`}
              >
                <span>Start {TRIAL_DAYS}-day free trial</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        })}
      </div>
      <p className="mx-auto mt-8 max-w-3xl text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        New stores start with a {TRIAL_DAYS}-day free trial on Starter — no
        card required. Subscription payments are charged in Nigerian naira
        (NGN) through Paystack. Renewal is manual: DWSA does not store your
        card and nothing auto-charges at the end of a period. After a paid
        period ends there is a 3-day grace period before access is paused;
        your business data is kept. See our{" "}
        <Link href="/terms" className="font-semibold text-emerald-600 hover:underline">Terms</Link>{" "}
        and{" "}
        <Link href="/privacy" className="font-semibold text-emerald-600 hover:underline">Privacy Policy</Link>.
      </p>
    </div>
  );
}
