"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Search,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  Phone,
  Loader2,
  ArrowLeft,
  Crown,
  X,
} from "lucide-react";
import { formatCurrency, formatBusinessType } from "@/lib/utils";
import {
  getTenantsDirectory,
  switchStoreContext,
  overrideTenantSubscription,
  type TenantStoreSummary,
  type SubscriptionOverrideMode,
} from "@/app/actions/admin";

export default function AdminTenantsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [verticalFilter, setVerticalFilter] = useState("all");
  const [tenants, setTenants] = useState<TenantStoreSummary[]>([]);

  const [overrideTarget, setOverrideTarget] = useState<TenantStoreSummary | null>(null);
  const [overridePlan, setOverridePlan] = useState<"starter" | "growth" | "enterprise">("growth");
  const [overrideMode, setOverrideMode] = useState<SubscriptionOverrideMode>("waive_30d");
  const [overrideSaving, setOverrideSaving] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [loadError, setLoadError] = useState("");

  const [, startTransition] = useTransition();

  const loadTenants = async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const directoryData = await getTenantsDirectory();
      setTenants(directoryData);
    } catch (err) {
      console.error("[AdminTenants] Failed to load tenants:", err);
      setLoadError("Tenant directory could not be loaded. The list below may be empty or out of date — refresh to try again.");
    } finally {
      if (showSpinner) setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadTenants(true);
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    loadTenants(false);
  };

  const handleSwitchStore = (storeId: string, storeName: string) => {
    const reason = prompt(
      `Inspect "${storeName}" as superadmin? Enter a reason (recorded in the platform audit log):`
    );
    if (!reason || reason.trim().length < 8) {
      if (reason !== null) alert("A reason of at least 8 characters is required.");
      return;
    }
    startTransition(async () => {
      const res = await switchStoreContext(storeId, reason);
      if (res.success) {
        router.push("/");
        router.refresh();
      } else {
        alert(res.error || "Failed to switch store context.");
      }
    });
  };

  const filteredTenants = tenants.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.ownerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.ownerEmail.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.businessType.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesVertical =
      verticalFilter === "all" || t.businessType.toLowerCase() === verticalFilter.toLowerCase();

    return matchesSearch && matchesVertical;
  });

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 sm:p-6 lg:p-8 space-y-6">
      {loadError && (
        <div className="rounded-xl border border-amber-700 bg-amber-950/50 p-3 text-xs font-medium text-amber-200">
          {loadError}
        </div>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 pb-5">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Super Admin Overview</span>
          </Link>
          <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
            <Building2 className="h-6 w-6 text-emerald-400" />
            <span>Tenant Directory &amp; Billing ({tenants.length})</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Inspect tenant stores and override subscriptions. Every inspection and override needs a reason and is audit-logged.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing || loading}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          <span>Refresh Directory</span>
        </button>
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
          <span>Loading tenant directory...</span>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Search stores by name, owner, email, or vertical..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-800/80 py-2.5 pl-9 pr-4 text-xs font-medium text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none sm:text-sm"
              />
            </div>

            <select
              value={verticalFilter}
              onChange={(e) => setVerticalFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-800 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Verticals ({tenants.length})</option>
              <option value="provision">Provision / Supermarket</option>
              <option value="salon">Salon &amp; Barbershop</option>
              <option value="tailoring">Tailoring &amp; Fashion</option>
              <option value="repairs">Electronics &amp; Auto Repairs</option>
              <option value="laundry">Laundry &amp; Dry Cleaning</option>
              <option value="hybrid">Hybrid (Goods &amp; Services)</option>
              <option value="catering">Catering &amp; Food Service</option>
              <option value="other">Other / Custom</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-800/40 shadow-sm">
            {filteredTenants.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Building2 className="mx-auto h-10 w-10 text-slate-600 mb-2" />
                <h3 className="text-sm font-bold text-slate-200">No stores match your search</h3>
                <p className="text-xs text-slate-500 mt-1">Try another keyword or vertical filter.</p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-800/70 md:hidden">
                  {filteredTenants.map((store) => {
                    const isExpired =
                      store.subscriptionStatus === "cancelled" ||
                      store.subscriptionStatus === "past_due" ||
                      (store.subscriptionEndsAt
                        ? new Date(store.subscriptionEndsAt).getTime() < Date.now()
                        : false);
                    return (
                      <div key={store.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold text-xs">
                              {store.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-white">{store.name}</p>
                              <p className="truncate text-[11px] text-slate-400">
                                {store.ownerName} &bull; {store.ownerEmail}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              isExpired
                                ? "bg-red-500/15 text-red-400 border border-red-500/30"
                                : store.isWaived
                                ? "bg-purple-500/15 text-purple-300 border border-purple-500/30"
                                : store.subscriptionStatus === "active"
                                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                            }`}
                          >
                            {isExpired ? "Expired" : store.isWaived ? "Waived" : store.subscriptionStatus}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-900/70 p-2.5 text-center border border-slate-800">
                          <div>
                            <p className="text-[10px] text-slate-400">Plan</p>
                            <p className="text-xs font-bold text-slate-200 uppercase">{store.planTier}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400">SKUs / Tx</p>
                            <p className="text-xs font-bold text-slate-200">
                              {store.productsCount} / {store.transactionsCount}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400">GMV</p>
                            <p className="text-xs font-extrabold text-emerald-400">
                              {formatCurrency(store.totalRevenue, store.currency)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setOverrideTarget(store);
                              const tier =
                                store.planTier === "enterprise" || store.planTier === "growth" || store.planTier === "starter"
                                  ? store.planTier
                                  : "growth";
                              setOverridePlan(tier);
                              setOverrideMode("waive_30d");
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-600/25 hover:bg-purple-600 text-purple-200 hover:text-white py-2 text-xs font-bold border border-purple-500/40 transition-colors"
                          >
                            <Crown className="h-3.5 w-3.5" />
                            <span>Waive / Extend</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSwitchStore(store.id, store.name)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white py-2 text-xs font-bold border border-slate-700 transition-colors"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Inspect Store</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[920px] text-left text-xs sm:text-sm">
                    <thead className="border-b border-slate-800 bg-slate-800/80 text-xs font-semibold text-slate-300">
                      <tr>
                        <th className="px-4 py-3.5">Store / Business</th>
                        <th className="px-4 py-3.5">Model / Vertical</th>
                        <th className="px-4 py-3.5">Owner / Contact</th>
                        <th className="px-4 py-3.5">Subscription</th>
                        <th className="px-4 py-3.5 text-center">Catalog SKUs</th>
                        <th className="px-4 py-3.5 text-center">Tx Count</th>
                        <th className="px-4 py-3.5 text-right">Recorded GMV</th>
                        <th className="px-4 py-3.5 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {filteredTenants.map((store) => (
                        <tr key={store.id} className="hover:bg-slate-800/30 transition-colors">
                          <td className="px-4 py-3.5 font-bold text-white">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold text-xs">
                                {store.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-white">{store.name}</p>
                                <p className="truncate text-[10px] text-slate-400">ID: {store.id.slice(0, 8)}...</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300 border border-slate-700/60">
                              {formatBusinessType(store.businessType)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-200">{store.ownerName}</p>
                            <p className="text-[11px] text-slate-400">{store.ownerEmail}</p>
                            {store.phone && (
                              <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                                <Phone className="h-2.5 w-2.5" />
                                <span>{store.phone}</span>
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            {(() => {
                              const isExpired =
                                store.subscriptionStatus === "cancelled" ||
                                store.subscriptionStatus === "past_due" ||
                                (store.subscriptionEndsAt
                                  ? new Date(store.subscriptionEndsAt).getTime() < Date.now()
                                  : false);
                              return (
                                <div className="space-y-0.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                      isExpired
                                        ? "bg-red-500/15 text-red-400 border border-red-500/30"
                                        : store.isWaived
                                        ? "bg-purple-500/15 text-purple-300 border border-purple-500/30"
                                        : store.subscriptionStatus === "active"
                                        ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                        : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                    }`}
                                  >
                                    {isExpired
                                      ? "Expired"
                                      : store.isWaived
                                      ? "Waived"
                                      : store.subscriptionStatus}
                                    {" · "}
                                    {store.planTier}
                                  </span>
                                  {store.subscriptionEndsAt && (
                                    <p className="text-[10px] text-slate-500">
                                      {new Date(store.subscriptionEndsAt).getFullYear() > 2090
                                        ? "Lifetime"
                                        : `Until ${new Date(store.subscriptionEndsAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" })}`}
                                    </p>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="px-4 py-3.5 text-center font-bold text-slate-300">
                            {store.productsCount}
                          </td>
                          <td className="px-4 py-3.5 text-center font-medium text-slate-400">
                            {store.transactionsCount}
                          </td>
                          <td className="px-4 py-3.5 text-right font-extrabold text-emerald-400">
                            {formatCurrency(store.totalRevenue, store.currency)}
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrideTarget(store);
                                  const tier =
                                    store.planTier === "enterprise" || store.planTier === "growth" || store.planTier === "starter"
                                      ? store.planTier
                                      : "growth";
                                  setOverridePlan(tier);
                                  setOverrideMode("waive_30d");
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-purple-600/20 hover:bg-purple-600 text-purple-300 hover:text-white px-2.5 py-1.5 text-xs font-bold border border-purple-500/30 transition-all active:scale-95"
                              >
                                <Crown className="h-3.5 w-3.5" />
                                <span>Waive / Override</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSwitchStore(store.id, store.name)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 hover:text-white px-2.5 py-1.5 text-xs font-bold text-slate-200 border border-slate-700 transition-all active:scale-95"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>Inspect</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {overrideTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-purple-500/20 p-2 text-purple-400">
                  <Crown className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Waive / Override Subscription
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {overrideTarget.name} ({overrideTarget.ownerEmail})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Plan Tier to Grant
                </label>
                <select
                  value={overridePlan}
                  onChange={(e) => setOverridePlan(e.target.value as "starter" | "growth" | "enterprise")}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white focus:border-purple-500 focus:outline-none"
                >
                  <option value="starter">Starter Plan (₦4,500/mo)</option>
                  <option value="growth">Growth Plan (₦9,500/mo)</option>
                  <option value="enterprise">Enterprise Plan (₦24,500/mo)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Override Action
                </label>
                <select
                  value={overrideMode}
                  onChange={(e) => setOverrideMode(e.target.value as SubscriptionOverrideMode)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white focus:border-purple-500 focus:outline-none"
                >
                  <option value="waive_30d">Waive 1 Month (30 Days Free Access)</option>
                  <option value="waive_1y">Waive 1 Year (365 Days Free Access)</option>
                  <option value="waive_lifetime">Lifetime Comp Account (Waive Forever)</option>
                  <option value="extend_trial_7d">Extend Trial by 7 Days (never shortens)</option>
                  <option value="revoke">Revoke / Lock Tenant Immediately</option>
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-300 mb-1">
                Reason (required, audit-logged)
              </label>
              <textarea
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                rows={2}
                placeholder="e.g. Paid by bank transfer, Paystack confirmation delayed — ticket 123"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={overrideSaving || overrideReason.trim().length < 8}
                onClick={async () => {
                  setOverrideSaving(true);
                  const res = await overrideTenantSubscription({
                    storeId: overrideTarget.id,
                    mode: overrideMode,
                    planTier: overridePlan,
                    reason: overrideReason,
                  });
                  setOverrideSaving(false);
                  if (res.success) {
                    setOverrideTarget(null);
                    setOverrideReason("");
                    loadTenants(false);
                  } else {
                    alert(res.error || "Failed to override subscription.");
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-5 py-2 text-xs font-bold text-white shadow hover:bg-purple-500 disabled:opacity-50"
              >
                {overrideSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>Apply Override</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
