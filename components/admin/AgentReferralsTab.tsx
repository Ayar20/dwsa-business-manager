"use client";

import React, { useState, useEffect, useTransition } from "react";
import {
  Users,
  Plus,
  Copy,
  Check,
  Link as LinkIcon,
  Award,
  TrendingUp,
  Loader2,
  Building2,
  ChevronDown,
  ChevronUp,
  Power,
  Tag,
} from "lucide-react";
import {
  getReferralAgents,
  createReferralAgent,
  toggleReferralAgentStatus,
  getStoresByAgent,
  type ReferralAgent,
  type ReferredStoreDetail,
} from "@/app/actions/referrals";
import { formatCurrency } from "@/lib/utils";

export function AgentReferralsTab() {
  const [agents, setAgents] = useState<ReferralAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create form
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [customCode, setCustomCode] = useState("");
  const [createReason, setCreateReason] = useState("");
  const [loadError, setLoadError] = useState("");
  const [formMsg, setFormMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Expanded agent stores
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);
  const [agentStores, setAgentStores] = useState<Record<string, ReferredStoreDetail[]>>({});
  const [loadingStoresId, setLoadingStoresId] = useState<string | null>(null);

  const [isPending, startTransition] = useTransition();

  const loadAgents = async () => {
    try {
      const list = await getReferralAgents();
      setAgents(list);
    } catch (err) {
      console.error("[AgentReferralsTab] Load failed:", err);
      setLoadError("Agent list could not be loaded — an empty list here may not mean there are no agents.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgents();
  }, []);

  const getReferralLink = (code: string) => {
    const base =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://www.dwsabizmanager.xyz";
    return `${base}/register?ref=${encodeURIComponent(code)}`;
  };

  const handleCopyLink = (agent: ReferralAgent) => {
    navigator.clipboard.writeText(getReferralLink(agent.referralCode));
    setCopiedId(agent.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCreateAgent = (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);
    startTransition(async () => {
      const res = await createReferralAgent({
        fullName,
        phone,
        email,
        referralCode: customCode || undefined,
        reason: createReason,
      });

      if (res.success && res.data) {
        setAgents((prev) => [res.data!, ...prev]);
        setFormMsg({
          type: "success",
          text: `Agent "${res.data.fullName}" created! Code: ${res.data.referralCode}`,
        });
        setFullName("");
        setPhone("");
        setEmail("");
        setCustomCode("");
        setCreateReason("");
      } else {
        setFormMsg({ type: "error", text: res.error || "Failed to create agent." });
      }
    });
  };

  const handleToggleStatus = (agent: ReferralAgent) => {
    const reason = prompt(
      `${agent.isActive ? "Pause" : "Activate"} agent ${agent.fullName}? Reason (audit-logged):`
    );
    if (!reason || reason.trim().length < 8) {
      if (reason !== null) alert("A reason of at least 8 characters is required.");
      return;
    }
    startTransition(async () => {
      const res = await toggleReferralAgentStatus(agent.id, !agent.isActive, reason);
      if (res.success) {
        setAgents((prev) =>
          prev.map((a) => (a.id === agent.id ? { ...a, isActive: !a.isActive } : a))
        );
      } else {
        alert(res.error || "Failed to update agent status.");
      }
    });
  };

  const handleToggleStores = async (agentId: string) => {
    if (expandedAgentId === agentId) {
      setExpandedAgentId(null);
      return;
    }
    setExpandedAgentId(agentId);
    if (!agentStores[agentId]) {
      setLoadingStoresId(agentId);
      const stores = await getStoresByAgent(agentId);
      setAgentStores((prev) => ({ ...prev, [agentId]: stores }));
      setLoadingStoresId(null);
    }
  };

  const totalSignups = agents.reduce((acc, a) => acc + a.referredStoresCount, 0);
  const totalReferredGmv = agents.reduce((acc, a) => acc + a.totalGmv, 0);
  const topAgent = [...agents].sort((a, b) => b.referredStoresCount - a.referredStoresCount)[0];

  if (loading) {
    return (
      <div className="flex h-48 items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-slate-800/40">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
        <span className="text-xs text-slate-400">Loading agent referral telemetry...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-amber-700 bg-amber-950/50 p-3 text-xs font-medium text-amber-200">
          {loadError}
        </div>
      )}
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Active Agents</span>
            <Users className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">
            {agents.filter((a) => a.isActive).length}{" "}
            <span className="text-xs font-normal text-slate-400">/ {agents.length} total</span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Referred Signups</span>
            <Award className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-400">{totalSignups}</p>
          <span className="text-[10px] text-slate-400">
            {topAgent && topAgent.referredStoresCount > 0
              ? `Top: ${topAgent.fullName} (${topAgent.referredStoresCount})`
              : "Share agent links to track signups"}
          </span>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-800/60 p-4">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Referred Store GMV</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">{formatCurrency(totalReferredGmv, "NGN")}</p>
        </div>
      </div>

      {/* Create New Agent Form */}
      <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Plus className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Register New Marketing Agent / Staff</h3>
        </div>

        {formMsg && (
          <div
            className={`mb-4 rounded-xl border p-3 text-xs font-semibold ${
              formMsg.type === "success"
                ? "border-emerald-500/40 bg-emerald-950/60 text-emerald-300"
                : "border-red-500/40 bg-red-950/60 text-red-300"
            }`}
          >
            {formMsg.text}
          </div>
        )}

        <form onSubmit={handleCreateAgent} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Agent Full Name *"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone (e.g. 0803...)"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (optional)"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="text"
            value={customCode}
            onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
            placeholder="Custom Code (auto if blank)"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs uppercase text-white placeholder:font-sans placeholder:normal-case placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="text"
            required
            minLength={8}
            value={createReason}
            onChange={(e) => setCreateReason(e.target.value)}
            placeholder="Reason (required, audit-logged) *"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none sm:col-span-2 lg:col-span-4"
          />
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60 transition-all"
          >
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            <span>Generate Code &amp; Link</span>
          </button>
        </form>
      </div>

      {/* Agents Directory Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-800/40 overflow-hidden">
        <div className="border-b border-slate-800 px-5 py-3.5 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Agent Referral Directory &amp; Signups
          </h3>
          <span className="text-[11px] text-slate-400">{agents.length} agents</span>
        </div>

        {agents.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No marketing agents registered yet. Add your first staff/agent above to generate a tracking link.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {agents.map((agent) => (
              <div key={agent.id} className="p-4 hover:bg-slate-800/40 transition-colors">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  {/* Agent Info */}
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-white">{agent.fullName}</span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-950 border border-emerald-700/60 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                        <Tag className="h-3 w-3" />
                        {agent.referralCode}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          agent.isActive
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-slate-700 text-slate-400"
                        }`}
                      >
                        {agent.isActive ? "Active" : "Paused"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {[agent.phone, agent.email].filter(Boolean).join(" • ") || "No contact info"}
                    </p>
                  </div>

                  {/* Stats & Actions */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-center">
                      <span className="block text-[10px] text-slate-400 uppercase font-semibold">Signups</span>
                      <span className="text-sm font-black text-emerald-400">{agent.referredStoresCount}</span>
                    </div>

                    <div className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-center">
                      <span className="block text-[10px] text-slate-400 uppercase font-semibold">Store GMV</span>
                      <span className="text-sm font-bold text-white">{formatCurrency(agent.totalGmv, "NGN")}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyLink(agent)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 hover:border-emerald-500 hover:text-emerald-300 transition-all"
                      title={getReferralLink(agent.referralCode)}
                    >
                      {copiedId === agent.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Link Copied!</span>
                        </>
                      ) : (
                        <>
                          <LinkIcon className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Copy Staff Link</span>
                          <Copy className="h-3 w-3 opacity-60" />
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStores(agent.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span>Stores</span>
                      {expandedAgentId === agent.id ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStatus(agent)}
                      className="rounded-xl bg-slate-900 border border-slate-700 p-2 text-slate-400 hover:text-white"
                      title={agent.isActive ? "Pause referral code" : "Activate referral code"}
                    >
                      <Power className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Expanded Referred Stores List */}
                {expandedAgentId === agent.id && (
                  <div className="mt-3 rounded-xl border border-slate-700/80 bg-slate-900/70 p-3">
                    {loadingStoresId === agent.id ? (
                      <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                        <span>Loading referred stores...</span>
                      </div>
                    ) : (agentStores[agent.id] || []).length === 0 ? (
                      <p className="text-xs text-slate-400 py-1">
                        No stores have signed up using code <strong>{agent.referralCode}</strong> yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Businesses Onboarded by {agent.fullName}
                        </p>
                        {(agentStores[agent.id] || []).map((st) => (
                          <div
                            key={st.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-800/80 px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-bold text-white">{st.name}</span>
                              <span className="ml-2 text-[11px] text-slate-400">
                                ({st.ownerName} • {st.ownerEmail})
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-semibold text-emerald-400">
                                {formatCurrency(st.totalGmv, "NGN")} GMV
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(st.createdAt).toLocaleDateString("en-NG")}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
