"use client";

import React, { useState, useTransition, useEffect } from "react";
import { X, Loader2, AlertCircle, UserPlus, Sparkles, ArrowRight } from "lucide-react";
import { addStaffMember, type StaffMember } from "@/app/actions/settings";
import type { UserRole } from "@/types/database";

interface AddStaffModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdded: (member: StaffMember) => void;
  isPro?: boolean;
  onUpgradeClick?: () => void;
}

export function AddStaffModal({ 
  isOpen, 
  onClose, 
  onAdded, 
  isPro = true,
  onUpgradeClick 
}: AddStaffModalProps) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("staff");
  const [error, setError] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) {
      setError("Please fill in both name and email.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }

    setError("");
    startTransition(async () => {
      const res = await addStaffMember({
        fullName: fullName.trim(),
        email: email.trim(),
        role,
      });

      if (res.success && res.data) {
        onAdded(res.data);
        setFullName("");
        setEmail("");
        setRole("staff");
        if (res.data.temporaryPassword) {
          // Shown once: owner shares it with the staff member securely.
          setTemporaryPassword(res.data.temporaryPassword);
        } else {
          onClose();
        }
      } else {
        setError(res.error || "Failed to add staff user.");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-staff-title"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-emerald-600" />
            <h2 id="add-staff-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
              Add Store Staff Member
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {temporaryPassword ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <p className="font-bold text-emerald-900 dark:text-emerald-300">Staff member added</p>
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                Temporary password (shown once — share it securely and ask them to change it):
              </p>
              <p className="mt-2 font-mono text-sm font-bold text-slate-900 dark:text-slate-100 select-all">
                {temporaryPassword}
              </p>
            </div>
            <div className="flex items-center justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => { setTemporaryPassword(""); onClose(); }}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow hover:bg-emerald-700 active:scale-95 transition-all"
              >
                Done
              </button>
            </div>
          </div>
        ) : !isPro ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300 font-bold">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                <span>Growth Plan Feature</span>
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                Your store is currently on the <strong>Starter Plan</strong> (1 station for owner). Upgrade to the <strong>Growth Plan (₦9,500/mo)</strong> to invite cashiers, delegate daily counters, and configure multi-staff permissions.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onUpgradeClick?.();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow hover:bg-emerald-700 active:scale-95 transition-all"
              >
                <span>Upgrade to Growth Plan</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200" role="alert">
                <AlertCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="staff-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Staff Full Name *
                </label>
                <input
                  id="staff-name"
                  type="text"
                  autoComplete="name"
                  required
                  placeholder="e.g. Emeka Obi"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="staff-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Staff Email Address *
                </label>
                <input
                  id="staff-email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="emeka@store.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="staff-role" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Store Access Role
                </label>
                <select
                  id="staff-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                >
                  <option value="staff">Staff (Daily Bookkeeping &amp; Stock Check only)</option>
                  <option value="owner">Co-Owner (Full Admin, Staff Management &amp; Settings)</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isPending}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow hover:bg-emerald-700 active:scale-95 disabled:opacity-60 transition-all"
                >
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{isPending ? "Adding..." : "Add Staff Member"}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
