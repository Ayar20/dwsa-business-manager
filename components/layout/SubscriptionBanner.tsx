"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, ArrowRight, X } from "lucide-react";
import { getStoreSubscription, type StoreSubscriptionView } from "@/app/actions/billing";

export function SubscriptionBanner() {
  const [subData, setSubData] = useState<StoreSubscriptionView | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    getStoreSubscription()
      .then((data) => {
        if (active) setSubData(data);
      })
      .catch(() => {
        // Silently catch in case user is not logged in or session expired
      });
    return () => {
      active = false;
    };
  }, []);

  if (!subData) return null;

  // When expired or past due (never allow dismissing expired lock notice)
  if (subData.isExpired) {
    return (
      <div className="bg-slate-900 border-b border-emerald-500/40 text-white px-4 py-2.5 text-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-semibold text-slate-100">
              Subscription Expired:
            </span>
            <span className="text-slate-300">
              Your store trial or billing period has ended. Activate a plan to continue. Your business data is kept.
            </span>
          </div>
          {subData.canManageBilling ? (
            <Link
              href="/settings?tab=billing"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-500 transition-all text-xs"
            >
              <span>Activate via Paystack</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <span className="text-xs font-semibold text-slate-300">
              Please ask the store owner to renew in Settings → Billing.
            </span>
          )}
        </div>
      </div>
    );
  }

  // Grace period: period ended but access continues for a few days
  if (subData.isInGracePeriod) {
    return (
      <div className="bg-amber-950 border-b border-amber-800 text-amber-100 px-4 py-2 text-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="font-medium text-amber-200">
              Subscription ended — you are in a grace period with{" "}
              <strong className="text-white font-bold">
                {subData.graceDaysLeft} {subData.graceDaysLeft === 1 ? "day" : "days"} left
              </strong>
              . Renew now to avoid interruption.
            </span>
          </div>
          <Link
            href="/settings?tab=billing"
            className="inline-flex items-center gap-1 font-bold text-amber-300 hover:text-white underline underline-offset-4 text-xs"
          >
            <span>Renew Plan</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    );
  }

  // When trial is ending soon (within 3 days)
  if (!dismissed && subData.isTrial && subData.trialDaysLeft <= 3) {
    return (
      <div className="bg-emerald-950 border-b border-emerald-800 text-emerald-100 px-4 py-2 text-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span className="font-medium text-emerald-200">
              Free Trial: Only <strong className="text-white font-bold">{subData.trialDaysLeft} {subData.trialDaysLeft === 1 ? "day" : "days"} remaining</strong>. Upgrade now to ensure continuous business continuity.
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/settings?tab=billing"
              className="inline-flex items-center gap-1 font-bold text-emerald-300 hover:text-white underline underline-offset-4 text-xs"
            >
              <span>View Plans</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
            <button
              onClick={() => setDismissed(true)}
              className="text-emerald-400 hover:text-white transition-colors"
              aria-label="Dismiss banner"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
