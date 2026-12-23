"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Award } from "lucide-react";
import { AgentReferralsTab } from "@/components/admin/AgentReferralsTab";

export default function AdminReferralsPage() {
  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="border-b border-slate-800 pb-5">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Super Admin Overview</span>
        </Link>
        <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
          <Award className="h-6 w-6 text-emerald-400" />
          <span>Agent Referrals &amp; Payouts</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
          Create sales agents, manage referral codes, track referred stores, and settle commissions.
        </p>
      </div>

      <AgentReferralsTab />
    </div>
  );
}
