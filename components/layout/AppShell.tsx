"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Lock, ArrowRight, LogOut, ShieldCheck } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopHeader } from "@/components/layout/TopHeader";
import { MobileNav } from "@/components/layout/MobileNav";
import { SubscriptionBanner } from "@/components/layout/SubscriptionBanner";
import { getStoreSubscription, type SubscriptionViewData } from "@/app/actions/billing";
import { logoutUser } from "@/app/actions/auth";
import { clearOfflineData } from "@/lib/offline/db";

interface AppShellProps {
  children: React.ReactNode;
  storeName?: string;
  businessType?: string;
  currency?: string;
  userName?: string;
  userRole?: string;
  address?: string;
  logoUrl?: string;
}

export function AppShell({
  children,
  storeName,
  businessType,
  currency,
  userName,
  userRole,
  address,
  logoUrl,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [subData, setSubData] = useState<SubscriptionViewData | null>(null);

  useEffect(() => {
    if (userRole === "superadmin") return;
    let active = true;
    getStoreSubscription()
      .then((data) => {
        if (active) setSubData(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname, userRole]);

  const isAdminPortal = pathname.startsWith("/admin") && userRole === "superadmin";

  const isLockedOut =
    Boolean(subData?.isExpired) &&
    userRole !== "superadmin" &&
    !pathname.startsWith("/settings");

  const handleSignOut = async () => {
    try {
      await Promise.race([
        clearOfflineData(),
        new Promise((resolve) => setTimeout(resolve, 800)),
      ]);
    } catch {
      // Never block logout if IndexedDB is unavailable
    }
    try {
      await logoutUser();
    } catch {
      // Proceed to hard redirect even if network flickers
    }
    window.location.href = "/login?signed_out=1";
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 antialiased">
      {/* Desktop Persistent Sidebar */}
      <Sidebar 
        storeName={storeName} 
        address={address} 
        logoUrl={logoUrl} 
        userRole={userRole}
      />

      {/* Main Content Area */}
      <div className="flex flex-col min-h-screen md:pl-64">
        {/* Subscription Status Banner (hidden inside Super Admin Portal) */}
        {!isAdminPortal && <SubscriptionBanner />}

        {/* Top Header */}
        <TopHeader
          storeName={storeName}
          businessType={businessType}
          currency={currency}
          userName={userName}
          userRole={userRole}
          address={address}
          logoUrl={logoUrl}
        />

        {/* Dynamic Page Content with generous bottom safe area for mobile fixed navigation */}
        <main
          className={`flex-1 px-4 py-5 sm:px-6 sm:py-6 ${
            isAdminPortal ? "pb-10" : "pb-36 md:pb-10"
          } max-w-7xl w-full mx-auto`}
        >
          {isLockedOut ? (
            <div className="mx-auto max-w-lg my-10 rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-5">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <Lock className="h-8 w-8" />
              </div>

              <div className="space-y-2">
                <span className="inline-block rounded-full bg-red-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-700 dark:bg-red-950 dark:text-red-300">
                  {subData?.isTrial ? "7-Day Free Trial Expired" : "Subscription Expired"}
                </span>
                <h1 className="text-2xl font-black text-slate-900 dark:text-white">
                  Activate Your Plan to Continue
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {userRole === "staff"
                    ? `The trial or billing period for ${storeName || "this store"} has ended. Please ask your Store Owner to activate a subscription plan in Settings → Billing.`
                    : `Your 7-day free trial for ${storeName || "your store"} has ended. All your products, sales history, and debtor records are safely preserved — activate a plan via Paystack to unlock full access.`}
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-left text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200 flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Your inventory, receipts, customer loyalty points, and financial reports are 100% safe and will resume immediately after activation.
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                {userRole !== "staff" && (
                  <Link
                    href="/settings?tab=billing"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 transition-all"
                  >
                    <span>Activate Plan via Paystack</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (hidden in Super Admin Portal) */}
      {!isLockedOut && !isAdminPortal && <MobileNav />}
    </div>
  );
}
