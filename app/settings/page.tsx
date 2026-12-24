"use client";

import React, { useState, useEffect, useTransition, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { 
  Building2, 
  Users, 
  ShieldCheck, 
  Save, 
  UserPlus, 
  Trash2,
  CheckCircle2,
  Loader2,
  MapPin,
  Phone,
  CreditCard,
  Landmark,
  Sparkles,
  ArrowRight,
  Upload,
  X,
  LogOut
} from "lucide-react";
import { logoutUser } from "@/app/actions/auth";
import { clearOfflineData } from "@/lib/offline/db";
import { 
  getStoreSettings, 
  updateStoreSettings, 
  getTeamMembers, 
  removeStaffMember, 
  type StaffMember 
} from "@/app/actions/settings";
import { getStoreSubscription, type SubscriptionViewData } from "@/app/actions/billing";
import type { BusinessType } from "@/types/database";
import { AddStaffModal } from "@/components/settings/AddStaffModal";
import { BillingTab } from "@/components/settings/BillingTab";
import { PayoutSettingsTab } from "@/components/settings/PayoutSettingsTab";
import { ThemeSelector } from "@/components/theme/ThemeToggle";

const PREDEFINED_TYPES = [
  "provision",
  "boutique",
  "grains",
  "children_shop",
  "salon",
  "tailoring",
  "laundry",
  "repairs",
  "catering",
  "service",
  "hybrid",
];

export default function SettingsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"profile" | "staff" | "payouts" | "billing">("profile");

  const [storeName, setStoreName] = useState("");
  const [selectedCategoryType, setSelectedCategoryType] = useState("provision");
  const [customCategoryType, setCustomCategoryType] = useState("");
  const [currency, setCurrency] = useState("NGN");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [logoUrl, setLogoUrl] = useState("/icon-192.png");
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [staffError, setStaffError] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isLoggingOut, startLogout] = useTransition();
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const confirmLogout = () => {
    startLogout(async () => {
      try {
        await Promise.race([
          clearOfflineData(),
          new Promise((resolve) => setTimeout(resolve, 800)),
        ]);
      } catch {
        // Never block logout if IndexedDB is unavailable or locked
      }
      try {
        await logoutUser();
      } catch {
        // Proceed to hard redirect even if server action network call flickers
      }
      window.location.href = "/login?signed_out=1";
    });
  };

  const [subData, setSubData] = useState<SubscriptionViewData | null>(null);
  const [teamMembers, setTeamMembers] = useState<StaffMember[]>([]);
  const [isAddStaffOpen, setIsAddStaffOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState("");

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
      setLogoError("Please select a PNG, JPG, WebP, or GIF image. SVG logos are not supported.");
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setLogoError("Logo file size exceeds 5MB. Please choose a smaller image.");
      e.target.value = "";
      return;
    }

    setLogoUploading(true);
    setLogoError("");

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new window.Image();
      img.onload = () => {
        // Optimize and resize client-side to max 320x320 for crisp display with minimal footprint
        const canvas = document.createElement("canvas");
        const maxDim = 320;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/png");
          setLogoUrl(dataUrl);
          setLogoUploading(false);
        } else {
          setLogoError("Unable to process the image file. Try a PNG or JPG.");
          setLogoUploading(false);
        }
      };
      img.onerror = () => {
        setLogoError("Unable to process the image file.");
        setLogoUploading(false);
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => {
      setLogoError("Error reading image file.");
      setLogoUploading(false);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  useEffect(() => {
    let active = true;

    // Check URL query param for initial tab
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "payout") setActiveTab("payouts");
      else if (
        tabParam === "billing" ||
        tabParam === "staff" ||
        tabParam === "payouts" ||
        tabParam === "profile"
      ) {
        setActiveTab(tabParam);
      }
    }

    Promise.all([
      getStoreSettings().catch((err) => {
        console.error("[Settings] Failed to load store settings:", err);
        return null;
      }),
      getTeamMembers().catch((err) => {
        console.error("[Settings] Failed to load team members:", err);
        return [];
      }),
      getStoreSubscription().catch((err) => {
        console.error("[Settings] Failed to load subscription:", err);
        return null;
      }),
    ])
      .then(([settings, members, subView]) => {
        if (!active) return;
        if (settings) {
          setStoreName(settings.name);
          const bType = String(settings.businessType || "provision");
          if (PREDEFINED_TYPES.includes(bType)) {
            setSelectedCategoryType(bType);
            setCustomCategoryType("");
          } else {
            setSelectedCategoryType("other");
            setCustomCategoryType(bType);
          }
          setCurrency(settings.currency);
          setAddress(settings.address || "");
          setPhone(settings.phone || "");
          setLogoUrl(settings.logoUrl || "/icon-192.png");
        }
        setTeamMembers(Array.isArray(members) ? members : []);
        setSubData(subView);
      })
      .catch((err) => {
        console.error("[Settings] Unexpected error loading settings:", err);
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const selectTab = (tab: "profile" | "staff" | "payouts" | "billing") => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState(null, "", url.toString());
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const finalBusinessType = (
      selectedCategoryType === "other"
        ? customCategoryType.trim() || "other"
        : selectedCategoryType
    ) as BusinessType;

    setSaveError("");
    setSaved(false);
    startTransition(async () => {
      const res = await updateStoreSettings({
        name: storeName.trim(),
        businessType: finalBusinessType,
        currency,
        address: address.trim(),
        phone: phone.trim(),
        logoUrl: logoUrl.trim() || "/icon-192.png",
      });

      if (res.success) {
        setSaved(true);
        router.refresh();
        setTimeout(() => setSaved(false), 3000);
      } else {
        setSaveError(res.error || "Could not save. Nothing was changed — please try again.");
      }
    });
  };

  const handleStaffAdded = (newStaff: StaffMember) => {
    setTeamMembers((prev) => [...prev, newStaff]);
  };

  const handleRemoveStaff = async (memberId: string, memberName: string) => {
    if (!confirm(`Remove "${memberName}"? They will lose access to this store immediately.`)) {
      return;
    }
    setStaffError("");
    setRemovingId(memberId);
    const previous = teamMembers;
    setTeamMembers((prev) => prev.filter((m) => m.id !== memberId));
    try {
      const res = await removeStaffMember(memberId);
      if (!res.success) {
        setTeamMembers(previous);
        setStaffError(res.error || "Could not remove staff member.");
      }
    } catch {
      setTeamMembers(previous);
      setStaffError("Could not remove staff member. Please try again.");
    } finally {
      setRemovingId(null);
    }
  };

  const hasTeamAccess =
    subData?.subscription?.plan_tier === "growth" ||
    subData?.subscription?.plan_tier === "enterprise" ||
    subData?.subscription?.plan_tier === "pro";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
            Store Settings &amp; Client Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Customize company identity, official address, staff access permissions, and Paystack billing.
          </p>
        </div>

        {/* Prominent Header Sign Out Action */}
        <button
          type="button"
          onClick={handleLogout}
          disabled={isLoggingOut}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 transition-all active:scale-95 disabled:opacity-50 shadow-2xs"
          title="Sign out of your store session"
        >
          {isLoggingOut ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-red-500" />
          ) : (
            <LogOut className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
          )}
          <span>{isLoggingOut ? "Signing Out..." : "Sign Out"}</span>
        </button>
      </div>

      {/* Settings: vertical nav on desktop, scrollable row on mobile */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:items-start">
      <nav aria-label="Settings sections" className="flex lg:flex-col gap-1 sm:gap-2 overflow-x-auto no-scrollbar lg:overflow-visible lg:rounded-xl lg:border lg:border-slate-200 lg:bg-white lg:p-2 lg:shadow-sm lg:dark:border-slate-800 lg:dark:bg-slate-900 lg:sticky lg:top-4">
        <button
          type="button"
          onClick={() => selectTab("profile")}
          aria-current={activeTab === "profile" ? "page" : undefined}
          className={`inline-flex items-center gap-2 rounded-xl px-3 sm:px-4 py-2.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 lg:w-full ${
            activeTab === "profile"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <Building2 className="h-4 w-4" />
          <span>Store Profile &amp; Branding</span>
        </button>

        <button
          type="button"
          onClick={() => selectTab("staff")}
          aria-current={activeTab === "staff" ? "page" : undefined}
          className={`inline-flex items-center gap-2 rounded-xl px-3 sm:px-4 py-2.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 lg:w-full ${
            activeTab === "staff"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Staff &amp; Access Control</span>
        </button>

        <button
          type="button"
          onClick={() => selectTab("payouts")}
          aria-current={activeTab === "payouts" ? "page" : undefined}
          className={`inline-flex items-center gap-2 rounded-xl px-3 sm:px-4 py-2.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 lg:w-full ${
            activeTab === "payouts"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <Landmark className="h-4 w-4" />
          <span>Bank Settlement &amp; POS</span>
        </button>

        <button
          type="button"
          onClick={() => selectTab("billing")}
          aria-current={activeTab === "billing" ? "page" : undefined}
          className={`inline-flex items-center gap-2 rounded-xl px-3 sm:px-4 py-2.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 lg:w-full ${
            activeTab === "billing"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <CreditCard className="h-4 w-4" />
          <span>Billing &amp; Subscription</span>
        </button>
        <Link
          href="/settings/security"
          className="inline-flex items-center gap-2 rounded-xl px-3 sm:px-4 py-2.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 lg:w-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Security</span>
        </Link>
      </nav>
      <div className="min-w-0">
      {loading ? (
        <div className="flex h-48 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          <span className="text-xs text-slate-500">Loading store settings...</span>
        </div>
      ) : activeTab === "billing" ? (
        <BillingTab />
      ) : activeTab === "payouts" ? (
        <PayoutSettingsTab />
      ) : activeTab === "staff" ? (
        /* Staff & Access Control Tab */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Staff Members &amp; Roles
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsAddStaffOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 transition-all active:scale-95"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add Staff</span>
              </button>
            </div>

            {!hasTeamAccess && (
              <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300">
                  <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>Starter Plan:</strong> 1 Owner Station. Upgrade to <strong>Growth Plan (₦9,500/mo)</strong> to invite cashiers &amp; staff.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => selectTab("billing")}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700 transition-all text-xs self-start sm:self-auto shrink-0 shadow-xs"
                >
                  <span>Upgrade to Growth</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}

            {staffError && (
              <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                {staffError}
              </div>
            )}
            {teamMembers.length === 0 && (
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                No team members loaded. If you are the owner and expected to see staff here, refresh the page.
              </p>
            )}
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {teamMembers.map((member) => (
                <div key={member.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 sm:text-sm">
                      {member.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {member.email}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                        member.role === "owner"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700"
                      }`}
                    >
                      {member.role}
                    </span>
                    {member.role !== "owner" && (
                      <button
                        type="button"
                        onClick={() => handleRemoveStaff(member.id, member.name)}
                        disabled={removingId === member.id}
                        aria-label={`Remove ${member.name}`}
                        className="rounded p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                        title="Deactivate staff member"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 h-fit">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-100 pb-3 dark:border-slate-800">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Data Protection &amp; Privacy</span>
            </div>
            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              All sales records, POS checkouts, inventory stock, and customer debtor accounts are strictly private, encrypted, and isolated to your store.
            </p>
            <div className="mt-4 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-400 border border-slate-100 dark:border-slate-800">
              <p className="font-semibold text-slate-800 dark:text-slate-200">Role Permissions:</p>
              <ul className="mt-2 space-y-1 list-disc list-inside">
                <li><strong className="text-emerald-600">Owner:</strong> Full access to settings, staff, billing, and reports.</li>
                <li><strong className="text-slate-700 dark:text-slate-300">Staff / Cashier:</strong> Fast POS counter, receipts, and inventory lookups.</li>
              </ul>
            </div>
          </div>
        </div>
      ) : (
        /* Company Profile Tab */
        <div className="max-w-3xl rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <Building2 className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Company &amp; Client Identity
            </h2>
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSave}>
            {saveError && (
              <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                {saveError}
              </div>
            )}
            {saved && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Company branding &amp; store profile updated successfully!</span>
              </div>
            )}

            {/* Logo Preview & Custom Upload */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Company / Business Logo
              </label>
              <div className="mt-2 flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-2xl border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-dashed border-emerald-500/40 bg-white dark:bg-slate-950 shadow-xs flex items-center justify-center">
                  <Image
                    src={logoUrl || "/icon-192.png"}
                    alt="Company Logo Preview"
                    fill
                    sizes="64px"
                    className="object-contain p-1"
                    unoptimized={Boolean(logoUrl && (logoUrl.startsWith("data:") || logoUrl.startsWith("/api/")))}
                    onError={() => setLogoUrl("/icon-192.png")}
                  />
                </div>

                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleLogoFileChange}
                      accept="image/png, image/jpeg, image/webp, image/gif"
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={logoUploading}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all disabled:opacity-50"
                    >
                      {logoUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>{logoUrl && logoUrl !== "/icon-192.png" ? "Replace Logo" : "Upload Business Logo"}</span>
                    </button>

                    {logoUrl && logoUrl !== "/icon-192.png" && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl("/icon-192.png")}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition-colors"
                      >
                        <X className="h-3.5 w-3.5 text-slate-500" />
                        <span>Reset to Default</span>
                      </button>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Supports PNG, JPG, WebP, or GIF. Your custom logo automatically brands the app header, sidebar, loading screens, and thermal/digital receipts.
                  </p>

                  {logoError && (
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {logoError}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Company / Store Name */}
            <div>
              <label htmlFor="businessName" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Company / Store Name *
              </label>
              <input
                id="businessName"
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g. Mama Chidinma Provisions"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
              />
            </div>

            {/* Business Address */}
            <div>
              <label htmlFor="businessAddress" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Business Physical Address
              </label>
              <div className="relative mt-1">
                <MapPin className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <textarea
                  id="businessAddress"
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. Plot 12 Commercial Avenue, Yaba, Lagos, Nigeria"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-400">
                Printed on exported P&amp;L reports, statements, and receipts.
              </p>
            </div>

            {/* Contact Phone / WhatsApp */}
            <div>
              <label htmlFor="businessPhone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Phone / WhatsApp Contact
              </label>
              <div className="relative mt-1">
                <Phone className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  id="businessPhone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +234 802 345 6789"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            </div>

            {/* Vertical & Currency */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="businessCategory" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Business Vertical
                </label>
                <select
                  id="businessCategory"
                  value={selectedCategoryType}
                  onChange={(e) => setSelectedCategoryType(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                >
                  <option value="provision">Provision Store / Supermarket</option>
                  <option value="boutique">Boutique / Fashion Store</option>
                  <option value="grains">Grain &amp; Food Commodity</option>
                  <option value="children_shop">Children &amp; Baby Essentials</option>
                  <option value="salon">Salon &amp; Barbershop</option>
                  <option value="tailoring">Tailoring &amp; Fashion Design</option>
                  <option value="laundry">Laundry &amp; Dry Cleaning</option>
                  <option value="repairs">Electronics &amp; Auto Repairs</option>
                  <option value="catering">Catering &amp; Event Food</option>
                  <option value="service">General Service &amp; Labour Agency</option>
                  <option value="hybrid">⭐ Hybrid (Products &amp; Services)</option>
                  <option value="other">✍️ Other / Not Listed (Type below...)</option>
                </select>
              </div>

              <div>
                <label htmlFor="currency" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Store Currency
                </label>
                <select
                  id="currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                >
                  <option value="NGN">Nigerian Naira (₦ / NGN)</option>
                  <option value="GHS">Ghanaian Cedi (GH₵ / GHS)</option>
                  <option value="KES">Kenyan Shilling (KSh / KES)</option>
                  <option value="USD">US Dollar ($ / USD)</option>
                </select>
              </div>
            </div>

            {/* Custom Business Vertical Input */}
            {selectedCategoryType === "other" && (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5 dark:border-emerald-950/40 dark:bg-emerald-950/20">
                <label htmlFor="customCategoryInput" className="block text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                  Custom Business Vertical / Speciality *
                </label>
                <input
                  id="customCategoryInput"
                  type="text"
                  required
                  value={customCategoryType}
                  onChange={(e) => setCustomCategoryType(e.target.value)}
                  placeholder="e.g. Solar Installation &amp; Parts, Pharmacy &amp; Patent Medicine..."
                  className="mt-1.5 w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  Save your custom business category. It will appear on store receipts and header reports.
                </p>
              </div>
            )}

            {/* Appearance & Theme Selector */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Display Theme &amp; Mode
              </label>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Choose your preferred interface appearance. Switch between clean light mode, battery-saving dark mode, or match your device system settings.
              </p>
              <div className="mt-3">
                <ThemeSelector />
              </div>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-700 active:scale-95 disabled:opacity-60 transition-all"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>{isPending ? "Saving Changes..." : "Save Company Profile"}</span>
            </button>
          </form>
        </div>
      )}

      </div>
      </div>

      {/* Add Staff Modal */}
      <AddStaffModal
        isOpen={isAddStaffOpen}
        onClose={() => setIsAddStaffOpen(false)}
        onAdded={handleStaffAdded}
        isPro={hasTeamAccess}
        onUpgradeClick={() => setActiveTab("billing")}
      />

      {/* In-App Sign Out Confirmation Modal (Eliminates browser URL alert popups) */}
      {showLogoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in"
            onClick={() => !isLoggingOut && setShowLogoutModal(false)}
          />
          <div className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-in zoom-in-95 duration-150">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400 mx-auto mb-4">
              <LogOut className="h-6 w-6" />
            </div>

            <div className="text-center">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Sign Out?
              </h3>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Are you sure you want to exit your store session? You will be returned to the sign-in screen.
              </p>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => setShowLogoutModal(false)}
                className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 active:scale-95 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={confirmLogout}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white shadow-md hover:bg-red-700 active:scale-95 disabled:opacity-60 transition-all"
              >
                {isLoggingOut ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Signing Out...</span>
                  </>
                ) : (
                  <span>Sign Out</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
