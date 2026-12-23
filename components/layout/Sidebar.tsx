"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { 
  LayoutDashboard, 
  Package, 
  ArrowLeftRight, 
  BarChart3, 
  Settings, 
  PlusCircle,
  MapPin,
  ShoppingCart,
  Users,
  ShieldAlert,
  Truck,
  Crown,
  Wrench,
  LogOut,
  Loader2,
  Building2,
  Award,
  Plus
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { logoutUser } from "@/app/actions/auth";
import { clearOfflineData } from "@/lib/offline/db";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const mainNavItems: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Fast POS Counter", href: "/pos", icon: ShoppingCart },
  { label: "Stock Inventory", href: "/inventory", icon: Package },
  { label: "Services & Labour", href: "/inventory?type=services", icon: Wrench },
  { label: "Suppliers & Restock", href: "/suppliers", icon: Truck },
  { label: "VIP Loyalty & Customers", href: "/customers", icon: Crown },
  { label: "Daily Bookkeeping", href: "/transactions", icon: ArrowLeftRight },
  { label: "Customer Debtors", href: "/debtors", icon: Users },
  { label: "Profit & Loss Reports", href: "/reports", icon: BarChart3 },
  { label: "Store Settings", href: "/settings", icon: Settings },
];

interface SidebarProps {
  storeName?: string;
  address?: string;
  logoUrl?: string;
  userRole?: string;
}

export function Sidebar({
  storeName = "DWSA Business Manager",
  address,
  logoUrl = "/icon-192.png",
  userRole,
}: SidebarProps) {
  const pathname = usePathname();
  const isAdminPortal = pathname.startsWith("/admin") && userRole === "superadmin";
  const [isSigningOut, startSignOut] = useTransition();

  const handleSignOut = () => {
    startSignOut(async () => {
      try {
        await Promise.race([
          clearOfflineData(),
          new Promise((resolve) => setTimeout(resolve, 800)),
        ]);
      } catch {
        // Ignore IndexedDB lock
      }
      try {
        await logoutUser();
      } catch {
        // Continue to hard redirect
      }
      window.location.href = "/login?signed_out=1";
    });
  };

  return (
    <aside className="hidden md:flex md:w-64 md:flex-col md:inset-y-0 fixed z-40 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Brand & Store Switcher Header */}
      <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5 dark:border-slate-800">
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl shadow-md border border-slate-100 dark:border-slate-800">
          <Image
            src={isAdminPortal ? "/icon-192.png" : logoUrl || "/icon-192.png"}
            alt={isAdminPortal ? "DWSA Platform Logo" : "Client Logo"}
            fill
            sizes="40px"
            className="object-cover"
            priority
            unoptimized={Boolean(!isAdminPortal && logoUrl && (logoUrl.startsWith("data:") || logoUrl.startsWith("/api/")))}
          />
        </div>
        <div className="min-w-0 flex-1">
          <h1
            className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug truncate"
            title={isAdminPortal ? "DWSA Platform" : storeName}
          >
            {isAdminPortal ? "DWSA Platform" : storeName}
          </h1>
          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            {isAdminPortal ? "Super Admin Control" : "Micro-Business Suite"}
          </p>
        </div>
      </div>

      {isAdminPortal ? (
        <nav className="flex-1 space-y-1.5 px-3 py-4 overflow-y-auto">
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Super Admin Menu
          </div>
          <Link
            href="/admin"
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
              pathname === "/admin"
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                : "text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/70"
            )}
          >
            <LayoutDashboard className="h-4 w-4 text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <span className="block leading-tight">Overview</span>
              <span className="block text-[10px] font-normal text-slate-400 truncate">Platform KPIs &amp; menu</span>
            </div>
          </Link>

          <Link
            href="/admin/tenants"
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
              pathname.startsWith("/admin/tenants")
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                : "text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/70"
            )}
          >
            <Building2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <span className="block leading-tight">Tenant Directory</span>
              <span className="block text-[10px] font-normal text-slate-400 truncate">Stores, billing &amp; overrides</span>
            </div>
          </Link>

          <Link
            href="/admin/referrals"
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
              pathname.startsWith("/admin/referrals")
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                : "text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/70"
            )}
          >
            <Award className="h-4 w-4 text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <span className="block leading-tight">Agent Referrals</span>
              <span className="block text-[10px] font-normal text-slate-400 truncate">Agents, codes &amp; commissions</span>
            </div>
          </Link>

          <Link
            href="/admin/security"
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
              pathname.startsWith("/admin/security")
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                : "text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/70"
            )}
          >
            <ShieldAlert className="h-4 w-4 text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <span className="block leading-tight">Security &amp; Rate Limits</span>
              <span className="block text-[10px] font-normal text-slate-400 truncate">Lockouts &amp; IP unblock</span>
            </div>
          </Link>

          <Link
            href="/admin/provision"
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
              pathname.startsWith("/admin/provision")
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                : "text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/70"
            )}
          >
            <Plus className="h-4 w-4 text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <span className="block leading-tight">Provision New Tenant</span>
              <span className="block text-[10px] font-normal text-slate-400 truncate">Create store &amp; owner</span>
            </div>
          </Link>

          {storeName && storeName !== "DWSA Platform" && (
            <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Tenant Inspection
              </div>
              <Link
                href="/"
                className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200 transition-colors"
              >
                <LayoutDashboard className="h-5 w-5 text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300" />
                <div className="min-w-0">
                  <span className="block leading-tight">Open Store View</span>
                  <span className="block text-[10px] text-slate-400 truncate">{storeName}</span>
                </div>
              </Link>
            </div>
          )}
        </nav>
      ) : (
        <>
          {/* Primary Action Button */}
          <div className="p-4">
            <Link
              href="/transactions/new"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 active:scale-[0.99] transition-all"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Record Transaction</span>
            </Link>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 space-y-1 px-3 py-2">
            {mainNavItems.map((item) => {
              const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 font-semibold"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-5 w-5 transition-colors",
                      isActive
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                    )}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            {userRole === "superadmin" && (
              <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Platform Admin
                </div>
                <Link
                  href="/admin"
                  className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800 transition-all"
                >
                  <ShieldAlert className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <span>Super Admin Portal</span>
                </Link>
              </div>
            )}
          </nav>
        </>
      )}

      {/* Footer Info & Client Address */}
      <div className="border-t border-slate-200 p-4 dark:border-slate-800 space-y-3">
        {!isAdminPortal && address && (
          <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600 mt-0.5" />
            <span className="line-clamp-2 leading-tight">{address}</span>
          </div>
        )}

        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Appearance</span>
          <ThemeToggle showLabel className="h-8 py-1 px-2.5 text-xs" />
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/30 dark:hover:text-red-300 transition-colors disabled:opacity-50"
            title="Sign out of your store session"
          >
            {isSigningOut ? (
              <Loader2 className="h-4 w-4 animate-spin text-red-500" />
            ) : (
              <LogOut className="h-4 w-4 text-slate-400 group-hover:text-red-600 dark:text-slate-500 dark:group-hover:text-red-400 transition-colors" />
            )}
            <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
