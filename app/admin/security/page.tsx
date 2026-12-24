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
  getPlatformAuditFeed,
  unblockRateLimitKey,
  type SecurityRateLimitRecord,
  type PlatformAuditRecord,
} from "@/app/actions/admin";

export default function AdminSecurityPage() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rateLimits, setRateLimits] = useState<SecurityRateLimitRecord[]>([]);
  const [auditFeed, setAuditFeed] = useState<PlatformAuditRecord[]>([]);
  const [auditError, setAuditError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [, startTransition] = useTransition();

  const loadSecurityFeed = async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const securityData = await getSecurityAuditFeed();
      setRateLimits(securityData);
      setLoadError("");
    } catch (err) {
      console.error("[AdminSecurity] Failed to load security feed:", err);
      setLoadError("Rate-limit feed could not be loaded — an empty list here does not mean there were no attempts.");
    }
    try {
      setAuditFeed(await getPlatformAuditFeed());
      setAuditError("");
    } catch (err) {
      console.error("[AdminSecurity] Failed to load platform audit feed:", err);
      setAuditError("Platform audit log unavailable. If migration 22 has not been applied in Neon, superadmin mutations are blocked until it is.");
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
    const reason = prompt("Reason for unblocking (recorded in the platform audit log):");
    if (!reason || reason.trim().length < 8) {
      if (reason !== null) alert("A reason of at least 8 characters is required.");
      return;
    }
    startTransition(async () => {
      const res = await unblockRateLimitKey(key, reason);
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
            Rate-limit records for sign-in, registration and reset flows. Keys are hashed — no raw emails or IPs are stored. Unblocking needs a reason and is audit-logged.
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

      {loadError && (
        <div className="rounded-xl border border-amber-700 bg-amber-950/50 p-3 text-xs font-medium text-amber-200">
          {loadError}
        </div>
      )}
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
              <h3 className="text-sm font-bold text-slate-200">No Rate-Limit Records</h3>
              <p className="text-xs text-slate-500 mt-1">
                No attempts are currently recorded in the rate-limit table.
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

      {/* Platform audit log */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-800/40 shadow-sm">
        <div className="border-b border-slate-800 px-4 py-3">
          <h2 className="text-sm font-bold text-white">Superadmin Platform Audit Log</h2>
          <p className="text-[11px] text-slate-400">
            Every superadmin mutation (overrides, provisioning, inspection,
            unblocks, agent changes) with its recorded reason.
          </p>
        </div>
        {auditError ? (
          <p className="p-4 text-xs font-medium text-amber-200">{auditError}</p>
        ) : auditFeed.length === 0 ? (
          <p className="p-4 text-xs text-slate-400">No superadmin actions recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-800/70">
            {auditFeed.map((entry) => (
              <li key={entry.id} className="px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono font-semibold text-emerald-300">{entry.action}</span>
                  <span className="text-slate-400">{entry.actorEmail}</span>
                  <span className="text-slate-500">
                    {entry.createdAt ? new Date(entry.createdAt).toLocaleString("en-GB") : ""}
                  </span>
                </div>
                <p className="mt-1 text-slate-300">{entry.reason}</p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                  {entry.targetType}{entry.targetId ? ` · ${entry.targetId}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
