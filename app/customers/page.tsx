"use client";

import React, { useState, useEffect } from "react";
import {
  Users,
  Search,
  Phone,
  Crown,
  DollarSign,
  MessageCircle,
  Loader2,
  Sparkles,
} from "lucide-react";
import { getCustomersResult, type CustomersResult } from "@/app/actions/customers";
import { formatLagosDate } from "@/lib/lagos-date";
import { normalizeWhatsAppNumber } from "@/lib/receipt";
import type { Customer, VipTier } from "@/types/database";
import { formatCurrency, cn } from "@/lib/utils";

const VIP_TIER_COLORS: Record<VipTier, { bg: string; text: string; border: string }> = {
  Regular: {
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-700 dark:text-slate-300",
    border: "border-slate-200 dark:border-slate-700",
  },
  Bronze: {
    bg: "bg-amber-100 dark:bg-amber-950/60",
    text: "text-amber-800 dark:text-amber-300",
    border: "border-amber-300 dark:border-amber-800",
  },
  Silver: {
    bg: "bg-slate-200 dark:bg-slate-700",
    text: "text-slate-900 dark:text-slate-100",
    border: "border-slate-400 dark:border-slate-600",
  },
  Gold: {
    bg: "bg-yellow-100 dark:bg-yellow-950/60",
    text: "text-yellow-800 dark:text-yellow-300",
    border: "border-yellow-400 dark:border-yellow-700",
  },
  Platinum: {
    bg: "bg-purple-100 dark:bg-purple-950/60",
    text: "text-purple-800 dark:text-purple-300",
    border: "border-purple-300 dark:border-purple-800",
  },
};

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [totals, setTotals] = useState<CustomersResult["totals"] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTier, setSelectedTier] = useState<string>("all");

  useEffect(() => {
    getCustomersResult(200)
      .then((res) => {
        if (res.success) {
          setCustomers(res.data);
          setTotals(res.totals);
        } else {
          setError(res.error || "Could not load customers.");
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Could not load customers. Check your connection and try again.");
        setLoading(false);
      });
  }, []);

  const totalSpendAll = totals?.lifetimeSpend ?? 0;
  const totalPointsAll = totals?.loyaltyPoints ?? 0;

  const filtered = customers.filter((c) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      c.full_name.toLowerCase().includes(term) ||
      c.phone.includes(term) ||
      (c.email && c.email.toLowerCase().includes(term));
    const matchesTier = selectedTier === "all" || c.vip_tier === selectedTier;
    return matchesSearch && matchesTier;
  });

  return (
    <div className="space-y-4 pb-20 md:pb-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="h-6 w-6 text-purple-600" />
            <span>Customer Purchase History &amp; VIP Loyalty</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Track repeat customer visits, lifetime values, and automated reward points
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-4 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          {error}
        </div>
      )}
      {!error && totals && totals.customers > customers.length && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Showing the top {customers.length} of {totals.customers} customers by lifetime spend. Totals above cover all customers.
        </p>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
            <Users className="h-4 w-4 text-blue-500" />
            <span>Total Customers</span>
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            {totals?.customers ?? customers.length}
          </p>
          <span className="text-[10px] text-slate-400">Recorded at POS register</span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
            <Crown className="h-4 w-4 text-amber-500" />
            <span>VIP Members</span>
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            {totals?.vipMembers ?? 0}
          </p>
          <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
            Bronze &bull; Silver &bull; Gold &bull; Platinum
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
            <DollarSign className="h-4 w-4 text-emerald-500" />
            <span>Lifetime Spend</span>
          </div>
          <p className="mt-1 text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
            {formatCurrency(totalSpendAll)}
          </p>
          <span className="text-[10px] text-slate-400">Total customer receipts</span>
        </div>

        <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-3.5 dark:border-purple-900/40 dark:bg-purple-950/20 shadow-xs">
          <div className="flex items-center gap-2 text-purple-700 dark:text-purple-400 text-xs font-semibold">
            <Sparkles className="h-4 w-4 text-purple-600" />
            <span>Active Loyalty Pts</span>
          </div>
          <p className="mt-1 text-lg sm:text-xl font-black text-purple-700 dark:text-purple-400 truncate">
            {totalPointsAll.toLocaleString()} pts
          </p>
          <span className="text-[10px] text-purple-600 dark:text-purple-400">
            Valued at {formatCurrency(totalPointsAll * 5)}
          </span>
        </div>
      </div>

      {/* Filter & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name, phone..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-purple-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {["all", "Platinum", "Gold", "Silver", "Bronze", "Regular"].map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setSelectedTier(tier)}
              className={cn(
                "rounded-xl px-3 py-1.5 text-xs font-bold transition-all shrink-0",
                selectedTier === tier
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                  : "bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-400 border border-slate-200 dark:border-slate-800"
              )}
            >
              {tier === "all" ? "All Customers" : tier}
            </button>
          ))}
        </div>
      </div>

      {/* Customer Cards Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-purple-600" />
        </div>
      ) : error ? null : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
          <Users className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-200">
            {searchTerm ? "No customers match your search" : "No customers registered yet"}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Customers will automatically be enrolled when you checkout with their phone number in the POS counter!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((customer) => {
            const tierStyle =
              VIP_TIER_COLORS[customer.vip_tier] || VIP_TIER_COLORS.Regular;

            return (
              <div
                key={customer.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 shadow-xs flex flex-col justify-between hover:border-purple-500/40 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {customer.full_name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {customer.phone}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[10px] font-black border",
                        tierStyle.bg,
                        tierStyle.text,
                        tierStyle.border
                      )}
                    >
                      {customer.vip_tier}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 text-center rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Visits</span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {customer.visits_count}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Spend</span>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(customer.total_spend)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Points</span>
                      <span className="text-xs font-black text-purple-600 dark:text-purple-400">
                        {customer.loyalty_points}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">
                    Enrolled {formatLagosDate(customer.created_at)}
                  </span>
                  <div className="flex items-center gap-1">
                    <a
                      href={`tel:${customer.phone}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
                      title="Call customer"
                    >
                      <Phone className="h-4 w-4" />
                    </a>
                    <a
                      href={`https://wa.me/${normalizeWhatsAppNumber(customer.phone)}?text=Hello%20${encodeURIComponent(customer.full_name)},%20thank%20you%20for%20shopping%20with%20us!`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-400 transition-colors"
                      title="WhatsApp customer"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
