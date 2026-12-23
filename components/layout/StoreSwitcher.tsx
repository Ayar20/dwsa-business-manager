"use client";

import React, { useState, useEffect, useTransition, useRef } from "react";
import {
  Building2,
  ChevronDown,
  Check,
  Plus,
  Loader2,
  MapPin,
  Store,
  X,
} from "lucide-react";
import {
  getUserStores,
  switchStore,
  createBranch,
  type UserStoreBranch,
} from "@/app/actions/branches";
import type { BusinessType } from "@/types/database";
import { cn } from "@/lib/utils";

interface StoreSwitcherProps {
  currentStoreName?: string;
  className?: string;
}

export function StoreSwitcher({ currentStoreName, className }: StoreSwitcherProps) {
  const [stores, setStores] = useState<UserStoreBranch[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isNewBranchModalOpen, setIsNewBranchModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const dropdownRef = useRef<HTMLDivElement>(null);

  // New Branch Form
  const [newBranchName, setNewBranchName] = useState("");
  const [newBranchType, setNewBranchType] = useState<BusinessType>("provision");
  const [newBranchAddress, setNewBranchAddress] = useState("");
  const [newBranchPhone, setNewBranchPhone] = useState("");
  const [createError, setCreateError] = useState("");

  useEffect(() => {
    getUserStores().then(setStores);
  }, []);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const currentStore = stores.find((s) => s.isCurrent);
  const displayName = currentStore?.name || currentStoreName || "Select Store";

  const handleSelectStore = (storeId: string) => {
    if (storeId === currentStore?.id) {
      setIsOpen(false);
      return;
    }
    startTransition(async () => {
      const res = await switchStore(storeId);
      if (res.success && res.data) {
        setStores((prev) =>
          prev.map((s) => ({ ...s, isCurrent: s.id === storeId }))
        );
        setIsOpen(false);
        // Force full page reload to refresh all store session states
        window.location.reload();
      }
    });
  };

  const handleCreateBranch = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError("");

    if (!newBranchName.trim()) {
      setCreateError("Branch name is required.");
      return;
    }

    startTransition(async () => {
      const res = await createBranch({
        name: newBranchName.trim(),
        businessType: newBranchType,
        address: newBranchAddress.trim() || undefined,
        phone: newBranchPhone.trim() || undefined,
      });

      if (res.success && res.data) {
        setIsNewBranchModalOpen(false);
        window.location.reload();
      } else {
        setCreateError(res.error || "Failed to create branch.");
      }
    });
  };

  return (
    <div className={cn("relative", className)} ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 transition-all max-w-[170px] sm:max-w-[210px]"
        title="Switch Branch / Location"
      >
        <Building2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span className="truncate">{displayName}</span>
        {isPending ? (
          <Loader2 className="h-3 w-3 animate-spin text-emerald-600 shrink-0" />
        ) : (
          <ChevronDown className="h-3 w-3 text-slate-400 shrink-0 ml-auto" />
        )}
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl dark:border-slate-800 dark:bg-slate-900 z-50 animate-in fade-in zoom-in-95 duration-100">
          <div className="px-2 py-1.5 border-b border-slate-100 dark:border-slate-800">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Your Branches ({stores.length})
            </p>
          </div>

          <div className="mt-1 space-y-1 max-h-52 overflow-y-auto">
            {stores.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={isPending}
                onClick={() => handleSelectStore(s.id)}
                className={cn(
                  "w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors",
                  s.isCurrent
                    ? "bg-emerald-50 text-emerald-900 font-bold dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                )}
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate font-semibold">{s.name}</p>
                  <p className="text-[10px] text-slate-400 capitalize truncate">
                    {s.businessType} &bull; {s.role}
                  </p>
                </div>
                {s.isCurrent && (
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
              </button>
            ))}
          </div>

          <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setIsNewBranchModalOpen(true);
              }}
              className="w-full flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add New Branch...</span>
            </button>
          </div>
        </div>
      )}

      {/* New Branch Modal */}
      {isNewBranchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <Store className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Add New Store Branch
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Open a 2nd outlet or warehouse
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewBranchModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div className="mt-3 rounded-xl bg-red-50 p-2 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900/50">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateBranch} className="mt-3 space-y-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Branch Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="e.g. DWSA Supermarket - Gwarinpa"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Business Category
                </label>
                <select
                  value={newBranchType}
                  onChange={(e) => setNewBranchType(e.target.value as BusinessType)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="provision">Supermarket / Grocery / Provisions</option>
                  <option value="boutique">Fashion / Boutique</option>
                  <option value="grains">Grains &amp; Foodstuff</option>
                  <option value="repairs">Electronics &amp; Phone Repairs</option>
                  <option value="salon">Salon &amp; Spa</option>
                  <option value="catering">Bakery &amp; Catering</option>
                  <option value="service">General Services</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Location / Address
                </label>
                <input
                  type="text"
                  value={newBranchAddress}
                  onChange={(e) => setNewBranchAddress(e.target.value)}
                  placeholder="e.g. Plot 12, 3rd Avenue, Gwarinpa"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Branch Phone Number
                </label>
                <input
                  type="tel"
                  value={newBranchPhone}
                  onChange={(e) => setNewBranchPhone(e.target.value)}
                  placeholder="0802 000 0000"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="mt-4 flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsNewBranchModalOpen(false)}
                  className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white shadow-md hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Open Branch</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
