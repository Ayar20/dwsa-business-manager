"use client";

import React, { useState, useEffect, useTransition } from "react";
import { 
  CreditCard, 
  CheckCircle2, 
  Clock, 
  ShieldCheck, 
  Loader2, 
  Sparkles, 
  ArrowRight, 
  Calendar, 
  AlertCircle,
  RefreshCw,
  Zap
} from "lucide-react";
import { 
  getStoreSubscription, 
  initializeSubscriptionCheckout, 
  verifyAndActivateSubscription,
  type StoreSubscriptionView 
} from "@/app/actions/billing";
import { PLAN_PRICING, ONBOARDING_FEES } from "@/lib/paystack";
import type { PlanTier, SubscriptionInterval } from "@/types/database";

export function BillingTab() {
  const [subData, setSubData] = useState<StoreSubscriptionView | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedInterval, setSelectedInterval] = useState<SubscriptionInterval>("monthly");
  const [checkoutPending, setCheckoutPending] = useState<string | null>(null);
  const [agentCode, setAgentCode] = useState("");
  const [includeOnboarding, setIncludeOnboarding] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isVerifying, startVerifyTransition] = useTransition();

  const loadSubscription = async () => {
    try {
      const data = await getStoreSubscription();
      setSubData(data);
    } catch (err) {
      console.error("Failed to load store subscription:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubscription();

    // Handle return from Paystack checkout callback (?tab=billing&verify=true&reference=xxx)
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const isVerify = params.get("verify") === "true";
      const reference = params.get("reference");

      if (isVerify && !reference) {
        setVerifyStatus({
          type: "error",
          message:
            "You returned from checkout without a payment reference, so nothing was changed. If you paid, check your Paystack receipt for the reference and contact DWSA support — do not pay again.",
        });
      } else if (isVerify && reference) {
        startVerifyTransition(async () => {
          const res = await verifyAndActivateSubscription(reference);
          if (res.success) {
            setVerifyStatus({
              type: "success",
              message: res.alreadyProcessed
                ? "This payment was already confirmed earlier — your subscription is active and this check did not charge you again."
                : "Payment confirmed with Paystack. Your subscription is now active.",
            });
            // Clean up query params from URL without reload
            const newUrl = window.location.pathname + "?tab=billing";
            window.history.replaceState({}, "", newUrl);
            await loadSubscription();
          } else {
            setVerifyStatus({
              type: "error",
              message: res.error || "Could not verify your payment. Please contact support.",
            });
          }
        });
      }
    }
  }, []);

  const agentCodeEntered = agentCode.trim().length > 0;
  const effectiveOnboarding =
    selectedInterval === "annually" && (includeOnboarding || agentCodeEntered);

  const handleSubscribe = async (tier: PlanTier) => {
    setCheckoutPending(tier);
    setVerifyStatus(null);

    try {
      const res = await initializeSubscriptionCheckout(tier, selectedInterval, {
        agentCode: agentCode.trim() || undefined,
        includeOnboarding: effectiveOnboarding,
      });
      if (res.success && res.authorizationUrl) {
        window.location.href = res.authorizationUrl;
      } else {
        setVerifyStatus({
          type: "error",
          message: res.error || "Failed to initialize Paystack checkout. Please try again.",
        });
        setCheckoutPending(null);
      }
    } catch (err) {
      setVerifyStatus({
        type: "error",
        message: "An unexpected network error occurred. Please try again.",
      });
      setCheckoutPending(null);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        <span className="text-xs text-slate-500">Loading subscription and billing data...</span>
      </div>
    );
  }

  const sub = subData?.subscription;
  const isStarter = sub?.plan_tier === "starter";
  const isGrowth = sub?.plan_tier === "growth" || sub?.plan_tier === "pro";
  const isEnterprise = sub?.plan_tier === "enterprise";

  if (subData && !subData.canManageBilling) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
          <CreditCard className="h-5 w-5 text-emerald-600" /> Subscription
        </h2>
        <p className="mt-2">
          This store is on the{" "}
          <strong className="capitalize">{sub?.plan_tier || "Starter"}</strong> plan
          {subData.accessEndsAt
            ? ` until ${new Date(subData.accessEndsAt).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}`
            : ""}
          . Only the store owner can view pricing, agent details or pay for
          the subscription.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Verification notification banner */}
      {isVerifying && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600 shrink-0" />
          <span>Verifying transaction with Paystack secure payment engine...</span>
        </div>
      )}

      {verifyStatus && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-xs ${
            verifyStatus.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-slate-800 bg-slate-900 text-slate-100"
          }`}
        >
          {verifyStatus.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="flex-1">
            <p className="font-semibold">{verifyStatus.message}</p>
          </div>
        </div>
      )}

      {/* Subscription Status Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Subscription &amp; Billing Status
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Manage your plan and pay manually via Paystack. Nothing auto-charges — DWSA does not store your card.
            </p>
          </div>

          {/* Current Status Badge */}
          <div className="flex items-center gap-2">
            {subData?.isActive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Active Plan ({sub?.plan_tier?.toUpperCase()})
              </span>
            ) : subData?.isTrial ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-300 px-3 py-1 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                <Clock className="h-3.5 w-3.5 text-emerald-600" />
                7-Day Free Trial ({subData.trialDaysLeft} {subData.trialDaysLeft === 1 ? "day" : "days"} left)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 border border-emerald-500/40 px-3 py-1 text-xs font-bold text-white">
                <AlertCircle className="h-3.5 w-3.5 text-emerald-400" />
                Expired / Past Due
              </span>
            )}
          </div>
        </div>

        {/* Details Grid */}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Current Plan</span>
            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 capitalize">
              {sub?.plan_tier || "Starter"} Tier
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Billing Cadence</span>
            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 capitalize">
              {sub?.interval || "Monthly"}
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {subData?.isTrial ? "Trial Ends On" : "Access Paid Until"}
            </span>
            <div className="mt-1 flex items-center gap-1 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Calendar className="h-3.5 w-3.5 text-emerald-600" />
              <span>
                {sub?.current_period_end
                  ? new Date(sub.current_period_end).toLocaleDateString("en-NG", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "N/A"}
              </span>
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Payment Engine</span>
            <div className="mt-1 flex items-center gap-1 text-sm font-bold text-emerald-600">
              <Zap className="h-3.5 w-3.5" />
              <span>Paystack Secured</span>
            </div>
          </div>
        </div>

        {sub?.last_payment_reference && (
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Last Reference: <code className="text-slate-700 dark:text-slate-300 font-mono">{sub.last_payment_reference}</code></span>
            <button
              onClick={() => loadSubscription()}
              className="inline-flex items-center gap-1 hover:text-emerald-600 transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Refresh Status</span>
            </button>
          </div>
        )}
      </div>

      {/* Plan Selection Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Upgrade or Renew Plan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pay via Paystack (card, transfer, USSD and other channels Paystack offers). Access updates after Paystack confirms payment.
            </p>
          </div>

          {/* Monthly / Annually Toggle */}
          <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setSelectedInterval("monthly")}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                selectedInterval === "monthly"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setSelectedInterval("annually")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                selectedInterval === "annually"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              <span>Annually</span>
              <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[9px] font-extrabold text-white">
                SAVE ~17%
              </span>
            </button>
          </div>
        </div>

        {/* Agent-sold annual: optional agent code + onboarding & training */}
        {selectedInterval === "annually" && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="flex-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                Agent code (if an agent helped you)
                <input
                  type="text"
                  value={agentCode}
                  onChange={(e) => setAgentCode(e.target.value.toUpperCase())}
                  placeholder="e.g. DWSA-AGENT-001"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="flex items-start gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 sm:max-w-xs">
                <input
                  type="checkbox"
                  checked={effectiveOnboarding}
                  disabled={agentCodeEntered}
                  onChange={(e) => setIncludeOnboarding(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-600"
                />
                <span>
                  Add onboarding &amp; training (one-time)
                  <span className="block font-normal text-slate-500 dark:text-slate-400">
                    Starter ₦{ONBOARDING_FEES.starter.toLocaleString()} · Growth ₦{ONBOARDING_FEES.growth.toLocaleString()} · Enterprise ₦{ONBOARDING_FEES.enterprise.toLocaleString()}, Required once on the first agent-sold annual payment; never charged twice. If your store registered with an agent, that attribution is kept even if you leave the code blank.
                  </span>
                </span>
              </label>
            </div>
            {effectiveOnboarding && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Totals due today: Starter ₦{(PLAN_PRICING.starter.annually + ONBOARDING_FEES.starter).toLocaleString()} · Growth ₦{(PLAN_PRICING.growth.annually + ONBOARDING_FEES.growth).toLocaleString()} · Enterprise ₦{(PLAN_PRICING.enterprise.annually + ONBOARDING_FEES.enterprise).toLocaleString()} (annual plan + onboarding).
              </p>
            )}
          </div>
        )}

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* 1. Starter Plan Card */}
          <div className={`relative flex flex-col justify-between rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-900 transition-all ${
            isStarter && subData?.isActive
              ? "border-emerald-500 ring-2 ring-emerald-500/20"
              : "border-slate-200 dark:border-slate-800"
          }`}>
            <div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Starter Plan
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Essential POS, stock tracking &amp; digital receipts.
                  </p>
                </div>
                {isStarter && subData?.isActive && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                    Current Plan
                  </span>
                )}
              </div>

              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                  ₦{selectedInterval === "annually" 
                    ? PLAN_PRICING.starter.annually.toLocaleString() 
                    : PLAN_PRICING.starter.monthly.toLocaleString()}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  /{selectedInterval === "annually" ? "year" : "month"}
                </span>
              </div>

              <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 dark:border-slate-800">
                {PLAN_PRICING.starter.features.map((feature, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              disabled={checkoutPending !== null}
              onClick={() => handleSubscribe("starter")}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-slate-900 hover:bg-slate-100 active:scale-95 disabled:opacity-60 transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {checkoutPending === "starter" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                  <span>Preparing Paystack Checkout...</span>
                </>
              ) : (
                <>
                  <span>{isStarter && subData?.isActive ? "Renew Starter Plan" : "Choose Starter Plan"}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          {/* 2. Growth Plan Card */}
          <div className={`relative flex flex-col justify-between rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-900 transition-all ${
            isGrowth && subData?.isActive
              ? "border-emerald-500 ring-2 ring-emerald-500/20"
              : "border-emerald-600 dark:border-emerald-500"
          }`}>
            <div className="absolute -top-3 right-5 rounded-full bg-emerald-600 px-3 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
              MULTI-STAFF & BRANCHES
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Growth Plan
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Multi-staff, restock invoices, reorder engine &amp; loyalty.
                  </p>
                </div>
                {isGrowth && subData?.isActive && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                    Current Plan
                  </span>
                )}
              </div>

              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                  ₦{selectedInterval === "annually" 
                    ? PLAN_PRICING.growth.annually.toLocaleString() 
                    : PLAN_PRICING.growth.monthly.toLocaleString()}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  /{selectedInterval === "annually" ? "year" : "month"}
                </span>
              </div>

              <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 dark:border-slate-800">
                {PLAN_PRICING.growth.features.map((feature, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              disabled={checkoutPending !== null}
              onClick={() => handleSubscribe("growth")}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-500 active:scale-95 disabled:opacity-60 transition-all"
            >
              {checkoutPending === "growth" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                  <span>Opening Paystack Checkout...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{isGrowth && subData?.isActive ? "Renew Growth Plan" : "Upgrade to Growth"}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          {/* 3. Enterprise Plan Card */}
          <div className={`relative flex flex-col justify-between rounded-xl border bg-slate-900 p-6 text-white shadow-md transition-all ${
            isEnterprise && subData?.isActive
              ? "border-emerald-400 ring-2 ring-emerald-400/30"
              : "border-slate-800"
          }`}>
            <div className="absolute -top-3 right-5 rounded-full bg-slate-800 border border-emerald-500/40 px-3 py-0.5 text-[10px] font-extrabold text-emerald-300 shadow-xs">
              MULTI-STORE &amp; CHAINS
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold text-white">
                    Enterprise Plan
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-300">
                    Chains, no software branch cap &amp; consolidated reporting.
                  </p>
                </div>
                {isEnterprise && subData?.isActive && (
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
                    Current Plan
                  </span>
                )}
              </div>

              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-2xl sm:text-3xl font-extrabold text-white">
                  ₦{selectedInterval === "annually" 
                    ? PLAN_PRICING.enterprise.annually.toLocaleString() 
                    : PLAN_PRICING.enterprise.monthly.toLocaleString()}
                </span>
                <span className="text-xs text-slate-400">
                  /{selectedInterval === "annually" ? "year" : "month"}
                </span>
              </div>

              <ul className="mt-5 space-y-2.5 border-t border-slate-800 pt-5">
                {PLAN_PRICING.enterprise.features.map((feature, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-200">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              disabled={checkoutPending !== null}
              onClick={() => handleSubscribe("enterprise")}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-xs font-bold text-slate-900 shadow-sm hover:bg-slate-100 active:scale-95 disabled:opacity-60 transition-all"
            >
              {checkoutPending === "enterprise" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-slate-900" />
                  <span>Opening Paystack Checkout...</span>
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{isEnterprise && subData?.isActive ? "Renew Enterprise Plan" : "Choose Enterprise"}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Trust & Payment Security Footer Card */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Checkout hosted by Paystack
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                You enter payment details on Paystack, not on DWSA. If a payment succeeds but your plan does not update, do not pay again — contact DWSA support with the payment reference.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="rounded bg-white dark:bg-slate-800 px-2 py-1 border border-slate-200 dark:border-slate-700">Mastercard</span>
            <span className="rounded bg-white dark:bg-slate-800 px-2 py-1 border border-slate-200 dark:border-slate-700">Visa</span>
            <span className="rounded bg-white dark:bg-slate-800 px-2 py-1 border border-slate-200 dark:border-slate-700">Verve</span>
            <span className="rounded bg-white dark:bg-slate-800 px-2 py-1 border border-slate-200 dark:border-slate-700">Transfer</span>
          </div>
        </div>
      </div>
    </div>
  );
}
