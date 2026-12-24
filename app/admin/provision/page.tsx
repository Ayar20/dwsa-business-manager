"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import {
  Plus,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import { createTenantStoreAsAdmin } from "@/app/actions/admin";

export default function AdminProvisionPage() {
  const [newStoreName, setNewStoreName] = useState("");
  const [newBusinessType, setNewBusinessType] = useState("provision");
  const [newCurrency, setNewCurrency] = useState("NGN");
  const [newOwnerName, setNewOwnerName] = useState("");
  const [newOwnerEmail, setNewOwnerEmail] = useState("");
  const [provisionReason, setProvisionReason] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [provisionMessage, setProvisionMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [isPending, startTransition] = useTransition();

  const handleProvisionStore = (e: React.FormEvent) => {
    e.preventDefault();
    setProvisionMessage(null);

    startTransition(async () => {
      const res = await createTenantStoreAsAdmin({
        storeName: newStoreName,
        businessType: newBusinessType,
        currency: newCurrency,
        ownerName: newOwnerName,
        ownerEmail: newOwnerEmail,
        reason: provisionReason,
        phone: newPhone || undefined,
        address: newAddress || undefined,
      });

      if (res.success) {
        setProvisionMessage({
          type: "success",
          text: res.data?.inviteEmailSent
            ? `Store "${newStoreName}" created on a 7-day Starter trial. An invite email was sent to ${newOwnerEmail} so the owner can set their own password.`
            : `Store "${newStoreName}" created on a 7-day Starter trial, but the invite email could not be sent. Ask the owner to use "Forgot password" with ${newOwnerEmail}.`,
        });
        setNewStoreName("");
        setNewOwnerName("");
        setNewOwnerEmail("");
        setProvisionReason("");
        setNewPhone("");
        setNewAddress("");
      } else {
        setProvisionMessage({
          type: "error",
          text: res.error || "Failed to provision tenant store.",
        });
      }
    });
  };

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
          <Plus className="h-6 w-6 text-emerald-400" />
          <span>Provision New Tenant Store</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
          Creates a store on the standard 7-day Starter trial. The owner sets their own password from an emailed invite link — no shared password is created. Reason required and audit-logged.
        </p>
      </div>

      <div className="max-w-2xl rounded-3xl border border-slate-800 bg-slate-800/40 p-6 space-y-5">
        {provisionMessage && (
          <div
            className={`flex items-center gap-2 rounded-xl p-3 text-xs font-medium border ${
              provisionMessage.type === "success"
                ? "bg-emerald-950/40 border-emerald-500/30 text-emerald-300"
                : "bg-black border-slate-700 text-white"
            }`}
          >
            {provisionMessage.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-white" />
            )}
            <span>{provisionMessage.text}</span>
          </div>
        )}

        <form onSubmit={handleProvisionStore} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Business / Store Name *
              </label>
              <input
                type="text"
                required
                value={newStoreName}
                onChange={(e) => setNewStoreName(e.target.value)}
                placeholder="e.g. Adeolu Mega Pharmacy"
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Business Vertical *
              </label>
              <select
                value={newBusinessType}
                onChange={(e) => setNewBusinessType(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="provision">Provision / Supermarket</option>
                <option value="salon">Salon &amp; Barbershop</option>
                <option value="tailoring">Tailoring &amp; Fashion</option>
                <option value="repairs">Electronics &amp; Auto Repairs</option>
                <option value="laundry">Laundry &amp; Dry Cleaning</option>
                <option value="hybrid">Hybrid (Products &amp; Services)</option>
                <option value="catering">Catering &amp; Food Service</option>
                <option value="other">Other / Custom</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Store Currency
              </label>
              <select
                value={newCurrency}
                onChange={(e) => setNewCurrency(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="NGN">Nigerian Naira (₦ / NGN)</option>
                <option value="GHS">Ghanaian Cedi (GH₵ / GHS)</option>
                <option value="KES">Kenyan Shilling (KSh / KES)</option>
                <option value="USD">US Dollar ($ / USD)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Phone / WhatsApp Contact
              </label>
              <input
                type="text"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="e.g. +234 802 345 6789"
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Store Physical Address
            </label>
            <input
              type="text"
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              placeholder="e.g. 15 Allen Avenue, Ikeja, Lagos"
              className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="border-t border-slate-800 pt-4">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">
              Store Owner
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Owner Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={newOwnerName}
                  onChange={(e) => setNewOwnerName(e.target.value)}
                  placeholder="e.g. Adeolu Williams"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Owner Email *
                </label>
                <input
                  type="email"
                  required
                  value={newOwnerEmail}
                  onChange={(e) => setNewOwnerEmail(e.target.value)}
                  placeholder="e.g. adeolu@pharmacy.com"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Reason for provisioning (required, audit-logged) *
              </label>
              <textarea
                required
                minLength={8}
                rows={2}
                value={provisionReason}
                onChange={(e) => setProvisionReason(e.target.value)}
                placeholder="e.g. Onboarding call with owner, agent DWSA-XXXX sale"
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white hover:bg-emerald-500 active:scale-95 transition-all shadow-md disabled:opacity-50"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Provisioning Tenant...</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                <span>Provision Store &amp; Email Owner Invite</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
