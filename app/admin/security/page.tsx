"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import {
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Unlock,
  Lock,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import {
  getSecurityAuditFeed,
  unblockRateLimitKey,
  type SecurityRateLimitRecord,
} from "@/app/actions/admin";

export default function AdminSecurityPage() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rateLimits, setRateLimits] = useState<SecurityRateLimitRecord[]>([]);
  const [, startTransition] = useTransition();

  const loadSecurityFeed = async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const securityData = await getSecurityAuditFeed();
      setRateLimits(securityData);
    } catch (err) {
      console.error("[AdminSecurity] Failed to load security feed:", err);
    } finally {
      if (showSpinner) setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadSecurityFeed(true);
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    loadSecurityFeed(false);
  };

  const handleUnblock = (key: string) => {
    startTransition(async () => {
      const res = await unblockRateLimitKey(key);
      if (res.success) {
        setRateLimits((prev) => prev.filter((r) => r.key !== key));
      } else {
        alert(res.error || "Failed to unblock key.");
      }
    });
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 sm:p-6 lg:p-8 space-y-6">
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
            <ShieldAlert className="h-6 w-6 text-emerald-400" />
            <span>Security &amp; Rate Limits ({rateLimits.length})</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Live brute-force mitigation ledger. Accounts or IPs exceeding 5 failed attempts are automatically blocked.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing || loading}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          <span>Refresh Audit Feed</span>
        </button>
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
          <span>Loading security audit feed...</span>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-800/40 shadow-sm">
          {rateLimits.length === 0 ? (
            <div className="p-12 text-center text-slate-400">
              <ShieldCheck className="mx-auto h-10 w-10 text-emerald-400 mb-2" />
              <h3 className="text-sm font-bold text-slate-200">Zero Active Threats or Locked Keys</h3>
              <p className="text-xs text-slate-500 mt-1">
                No failed login attempts recorded in the last 24 hours.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="divide-y divide-slate-800/70 md:hidden">
                {rateLimits.map((record) => (
                  <div key={record.key} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-mono text-xs font-semibold text-white break-all">{record.key}</p>
                      {record.isBlocked ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-black px-2 py-0.5 text-[10px] font-bold text-white border border-slate-700">
                          <Lock className="h-3 w-3" />
                          <span>Locked</span>
                        </span>
                      ) : (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400 border border-emerald-500/20">
                          <ShieldCheck className="h-3 w-3" />
                          <span>Monitoring</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Attempts: <strong className="text-white">{record.attempts}</strong></span>
                      <span>Last: {new Date(record.lastAttempt).toLocaleString("en-GB")}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnblock(record.key)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-emerald-600 px-3 py-2 text-xs font-bold text-slate-200 border border-slate-700 hover:text-white transition-all"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      <span>Unblock Identifier</span>
                    </button>
                  </div>
                ))}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[800px] text-left text-xs sm:text-sm">
                  <thead className="border-b border-slate-800 bg-slate-800/80 text-xs font-semibold text-slate-300">
                    <tr>
                      <th className="px-4 py-3.5">Target Identifier / Key</th>
                      <th className="px-4 py-3.5 text-center">Attempts</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Last Attempt</th>
                      <th className="px-4 py-3.5">Blocked Until</th>
                      <th className="px-4 py-3.5 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {rateLimits.map((record) => (
                      <tr key={record.key} className="hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-white">
                          {record.key}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${
                              record.attempts >= 5
                                ? "bg-black text-white border border-slate-700"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {record.attempts}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          {record.isBlocked ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-black px-2 py-0.5 text-xs font-bold text-white border border-slate-700">
                              <Lock className="h-3 w-3" />
                              <span>Active Lockout</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-400 border border-emerald-500/20">
                              <ShieldCheck className="h-3 w-3" />
                              <span>Monitoring</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-400 text-xs">
                          {new Date(record.lastAttempt).toLocaleString("en-GB")}
                        </td>
                        <td className="px-4 py-3.5 text-slate-400 text-xs">
                          {record.blockedUntil
                            ? new Date(record.blockedUntil).toLocaleString("en-GB")
                            : "—"}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleUnblock(record.key)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-emerald-600 px-2.5 py-1 text-xs font-bold text-slate-200 border border-slate-700 hover:text-white transition-all active:scale-95"
                          >
                            <Unlock className="h-3 w-3" />
                            <span>Unblock</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
