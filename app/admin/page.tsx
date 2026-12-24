"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Building2,
  Users,
  TrendingUp,
  Package,
  ShieldAlert,
  Plus,
  RefreshCw,
  Lock,
  Activity,
  Loader2,
  DollarSign,
  Award,
  ArrowRight,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import {
  getPlatformOverview,
  getSecurityAuditFeed,
  exitStoreContext,
  type PlatformOverviewStats,
} from "@/app/actions/admin";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export default function SuperAdminPage() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState<PlatformOverviewStats | null>(null);
  const [activeBlockedCount, setActiveBlockedCount] = useState(0);
  const [loadError, setLoadError] = useState("");

  const loadData = async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const [overviewData, securityData] = await Promise.all([
        getPlatformOverview(),
        getSecurityAuditFeed(),
      ]);

      setStats(overviewData);
      setActiveBlockedCount(securityData.filter((r) => r.isBlocked).length);
      setLoadError("");
    } catch (err) {
      console.error("[SuperAdmin] Failed to load admin telemetry:", err);
      setLoadError("Platform figures could not be loaded. Numbers below may be missing — refresh to try again.");
    } finally {
      if (showSpinner) setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData(true);
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData(false);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Super Admin Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-400 border border-emerald-500/30">
              <Lock className="h-3 w-3" />
              Super Admin
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-300 border border-emerald-500/30">
              <Activity className="h-3 w-3 text-emerald-400" />
              Audit-logged actions
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl tracking-tight">
            DWSA Platform Super Admin
          </h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            Tenant directory, store provisioning, subscription overrides and the security audit log. Mutations need a reason and are recorded.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 active:scale-95 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh Telemetry</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl border border-amber-700 bg-amber-950/50 p-3 text-xs font-medium text-amber-200">
          {loadError}
        </div>
      )}
      {loading ? (
        <div className="flex h-64 items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
          <span>Loading platform multi-tenant telemetry...</span>
        </div>
      ) : (
        <>
          {/* Super Admin Capabilities Menu (opens dedicated pages) */}
          <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Super Admin Menu &mdash; Platform Capabilities
              </span>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Open any module below to manage the platform
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Link
                href="/admin/tenants"
                className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-4 hover:border-emerald-500/60 hover:bg-slate-800/90 transition-all"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">Tenant Directory &amp; Billing</p>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      Inspect stores and waive/override subscriptions (reason + audit required).
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-1 text-[11px] font-bold text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                  <span>Open Tenant Directory</span>
                  <ArrowRight className="h-3 w-3" />
                </div>
              </Link>

              <Link
                href="/admin/referrals"
                className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-4 hover:border-emerald-500/60 hover:bg-slate-800/90 transition-all"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                    <Award className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">Agent Referrals &amp; Payouts</p>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      Create sales agents, track codes, &amp; settle commissions.
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-1 text-[11px] font-bold text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                  <span>Open Agent Referrals</span>
                  <ArrowRight className="h-3 w-3" />
                </div>
              </Link>

              <Link
                href="/admin/security"
                className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-4 hover:border-emerald-500/60 hover:bg-slate-800/90 transition-all"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                    <ShieldAlert className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">Security &amp; Rate Limits</p>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      Audit login lockouts &amp; unblock IP addresses or emails.
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-1 text-[11px] font-bold text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                  <span>Open Security Audit</span>
                  <ArrowRight className="h-3 w-3" />
                </div>
              </Link>

              <Link
                href="/admin/provision"
                className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-4 hover:border-emerald-500/60 hover:bg-slate-800/90 transition-all"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                    <Plus className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">Provision New Tenant</p>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      Create a store on a 7-day Starter trial; owner sets password by email invite.
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-1 text-[11px] font-bold text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                  <span>Open Store Provisioning</span>
                  <ArrowRight className="h-3 w-3" />
                </div>
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={async () => {
                await exitStoreContext();
                window.location.href = "/admin";
              }}
              className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 font-semibold text-slate-200 hover:bg-slate-700"
            >
              Exit tenant inspection (return to platform context)
            </button>
            <Link href="/settings/security" className="font-semibold text-emerald-400 hover:underline">
              Account security / two-factor authentication →
            </Link>
          </div>

          {/* 6 Executive KPI Metric Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-[11px] font-medium uppercase tracking-wider">Total Stores</span>
                <Building2 className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="text-2xl font-extrabold text-white">
                {stats?.totalStores ?? 0}
              </p>
              <span className="text-[10px] text-emerald-400 font-medium">Active Tenants</span>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-[11px] font-medium uppercase tracking-wider">Recorded Tenant Sales</span>
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="text-xl font-black text-emerald-400 truncate">
                {formatCurrency(stats?.totalGMV || 0, "NGN")}
              </p>
              <span className="text-[10px] text-slate-400">Cumulative Sales Volume</span>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-[11px] font-medium uppercase tracking-wider">Total Users</span>
                <Users className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="text-2xl font-extrabold text-white">
                {stats?.totalUsers ?? 0}
              </p>
              <span className="text-[10px] text-slate-400">Owners &amp; Staff Members</span>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-[11px] font-medium uppercase tracking-wider">Catalog SKUs</span>
                <Package className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="text-2xl font-extrabold text-white">
                {stats?.totalProducts ?? 0}
              </p>
              <span className="text-[10px] text-slate-400">Products &amp; Billable Services</span>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-[11px] font-medium uppercase tracking-wider">Network Debt</span>
                <DollarSign className="h-4 w-4 text-white" />
              </div>
              <p className="text-xl font-black text-white truncate">
                {formatCurrency(stats?.totalOutstandingDebt || 0, "NGN")}
              </p>
              <span className="text-[10px] text-slate-400">Owo Onigbese Across Stores</span>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-[11px] font-medium uppercase tracking-wider">Security Blocks</span>
                <ShieldAlert className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="text-2xl font-extrabold text-white">
                {activeBlockedCount}
              </p>
              <span className="text-[10px] text-slate-400">Active Rate Limit Lockouts</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
