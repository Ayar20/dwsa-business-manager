"use client";

import React, { useState, useEffect, useTransition } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { 
  Bell, 
  User, 
  ShieldAlert, 
  MapPin, 
  Menu, 
  X,
  LayoutDashboard,
  ShoppingCart,
  Package,
  ArrowLeftRight,
  Users,
  BarChart3,
  Settings,
  PlusCircle,
  Truck,
  Crown,
  Wrench,
  LogOut,
  Loader2,
  Building2,
  Award,
  Plus
} from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { StoreSwitcher } from "@/components/layout/StoreSwitcher";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { OfflineSyncBanner } from "@/components/pos/OfflineSyncBanner";
import { logoutUser } from "@/app/actions/auth";
import { clearOfflineData } from "@/lib/offline/db";
import { cn } from "@/lib/utils";

const mobileNavLinks = [
  { label: "Dashboard Overview", href: "/", icon: LayoutDashboard },
  { label: "Fast POS Counter", href: "/pos", icon: ShoppingCart },
  { label: "Stock Inventory", href: "/inventory", icon: Package },
  { label: "Services & Labour", href: "/inventory?type=services", icon: Wrench },
  { label: "Suppliers & Restock", href: "/suppliers", icon: Truck },
  { label: "VIP Loyalty & Customers", href: "/customers", icon: Crown },
  { label: "Daily Bookkeeping", href: "/transactions", icon: ArrowLeftRight },
  { label: "Customer Debtors", href: "/debtors", icon: Users },
  { label: "Profit & Loss Reports", href: "/reports", icon: BarChart3 },
  { label: "Store Settings & Staff", href: "/settings", icon: Settings },
];

interface TopHeaderProps {
  storeName?: string;
  businessType?: string;
  currency?: string;
  userName?: string;
  userRole?: string;
  address?: string;
  logoUrl?: string;
}

export function TopHeader({
  storeName = "My Business Store",
  businessType = "provision",
  currency = "NGN (₦)",
  userName = "Store Owner",
  userRole = "owner",
  address,
  logoUrl = "/icon-192.png",
}: TopHeaderProps) {
  const pathname = usePathname();
  const isAdminPortal = pathname.startsWith("/admin") && userRole === "superadmin";
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isSigningOut, startSignOut] = useTransition();

  const handleSignOut = () => {
    startSignOut(async () => {
      try {
        await Promise.race([
          clearOfflineData(),
          new Promise((resolve) => setTimeout(resolve, 800)),
        ]);
      } catch {}
      try {
        await logoutUser();
      } catch {}
      window.location.href = "/login?signed_out=1";
    });
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  const formatBusinessType = (type: string) => {
    switch (type) {
      case "provision":
        return "Provision / Supermarket";
      case "boutique":
        return "Boutique / Fashion";
      case "grains":
        return "Grain / Food Commodities";
      case "children_shop":
        return "Children / Baby Shop";
      default:
        return "Micro-Business";
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white/95 px-3 sm:px-6 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        {/* Mobile Brand & Menu Trigger */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {/* Mobile Hamburger Trigger */}
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className="md:hidden -ml-1 p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Open Navigation Menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg shadow-sm border border-slate-100 dark:border-slate-800 md:hidden">
            <Image
              src={isAdminPortal ? "/icon-192.png" : logoUrl || "/icon-192.png"}
              alt={isAdminPortal ? "DWSA Platform Logo" : "Client Logo"}
              fill
              sizes="36px"
              className="object-cover"
              priority
              unoptimized={Boolean(!isAdminPortal && logoUrl && (logoUrl.startsWith("data:") || logoUrl.startsWith("/api/")))}
            />
          </div>

          {isAdminPortal ? (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  DWSA Platform Administration
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-emerald-400 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-500/30">
                  <ShieldAlert className="h-3 w-3" />
                  <span>Super Admin</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Multi-Tenant Oversight, Billing Overrides &amp; Security Audit
              </p>
            </div>
          ) : (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <StoreSwitcher currentStoreName={storeName} />
                <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-50 px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60">
                  {currency}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                <span className="capitalize truncate max-w-[120px] sm:max-w-none">{formatBusinessType(businessType)}</span>
                {address && (
                  <>
                    <span className="hidden sm:inline">&bull;</span>
                    <span className="hidden sm:inline-flex items-center gap-1 text-[11px] truncate max-w-xs">
                      <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                      <span className="truncate">{address}</span>
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right User / Action Bar */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {userRole === "superadmin" && !isAdminPortal && (
            <Link
              href="/admin"
              className="hidden sm:flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-1 text-xs font-semibold text-emerald-400 dark:bg-black dark:text-emerald-300 border border-emerald-500/40 hover:bg-black hover:border-emerald-400 transition-colors shadow-xs"
              title="Back to Super Admin Platform Portal"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-emerald-400" />
              <span>Admin Portal</span>
            </Link>
          )}

          {!isAdminPortal && <OfflineSyncBanner />}

          <ThemeToggle />

          {isAdminPortal ? (
            <div
              className="flex items-center gap-1.5 rounded-full p-0.5 sm:px-2 sm:py-1 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700"
              title="Signed in as Platform Superadmin"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-emerald-400 font-bold text-xs">
                S
              </div>
              <span className="hidden text-xs font-semibold text-slate-700 dark:text-slate-200 lg:inline-block pr-1">
                Superadmin
              </span>
            </div>
          ) : (
            <>
              {/* User profile / Avatar linking directly to Settings */}
              <Link
                href="/settings"
                title="Store Settings & Profile"
                className="flex items-center gap-1.5 rounded-full p-0.5 sm:px-1.5 sm:py-1 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  {userName ? userName.charAt(0).toUpperCase() : <User className="h-4 w-4" />}
                </div>
                <span className="hidden text-xs font-medium text-slate-700 dark:text-slate-300 lg:inline-block">
                  {userName}
                </span>
              </Link>

              {/* Notification Bell: Placed at the FAR RIGHT at the top */}
              <NotificationBell />
            </>
          )}
        </div>
      </header>

      {/* Mobile Full-Screen Navigation Drawer via Portal (100% Solid & Opaque, Mounted to Body) */}
      {isDrawerOpen && mounted && createPortal(
        <div className="fixed inset-0 z-[99999] md:hidden">
          {/* Dark solid backdrop overlay */}
          <div 
            className="fixed inset-0 bg-black/70 transition-opacity" 
            onClick={() => setIsDrawerOpen(false)} 
            aria-hidden="true"
          />

          {/* Solid 100% Opaque Drawer Sidebar */}
          <div 
            className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl flex flex-col z-[100000] border-r border-slate-200 dark:border-slate-800"
            style={{
              backgroundColor: "var(--color-bg-drawer, #ffffff)",
              opacity: 1,
            }}
          >
            {/* Drawer Header */}
            <div 
              className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 p-4"
              style={{ backgroundColor: "var(--color-bg-drawer, #ffffff)" }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-100 dark:border-slate-800">
                  <Image 
                    src={isAdminPortal ? "/icon-192.png" : logoUrl || "/icon-192.png"} 
                    alt="Logo" 
                    fill 
                    sizes="36px" 
                    className="object-cover" 
                    unoptimized={Boolean(!isAdminPortal && logoUrl && (logoUrl.startsWith("data:") || logoUrl.startsWith("/api/")))} 
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                    {isAdminPortal ? "DWSA Platform" : storeName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize truncate">
                    {isAdminPortal ? "Super Admin Control" : formatBusinessType(businessType)}
                  </p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setIsDrawerOpen(false)} 
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Close Navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!isAdminPortal && (
              <div 
                className="p-3 border-b border-slate-100 dark:border-slate-800"
                style={{ backgroundColor: "var(--color-bg-drawer, #ffffff)" }}
              >
                <Link 
                  href="/transactions/new" 
                  onClick={() => setIsDrawerOpen(false)} 
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>Record Sale / Expense</span>
                </Link>
              </div>
            )}

            {/* Navigation Links */}
            <nav 
              className="flex-1 overflow-y-auto p-3 space-y-1"
              style={{ backgroundColor: "var(--color-bg-drawer, #ffffff)" }}
            >
              {isAdminPortal ? (
                <>
                  <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Super Admin Menu
                  </div>
                  <Link
                    href="/admin"
                    onClick={() => setIsDrawerOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-semibold",
                      pathname === "/admin"
                        ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    )}
                  >
                    <LayoutDashboard className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span>Overview</span>
                  </Link>
                  <Link
                    href="/admin/tenants"
                    onClick={() => setIsDrawerOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-semibold",
                      pathname.startsWith("/admin/tenants")
                        ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    )}
                  >
                    <Building2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span>Tenant Directory &amp; Billing</span>
                  </Link>
                  <Link
                    href="/admin/referrals"
                    onClick={() => setIsDrawerOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-semibold",
                      pathname.startsWith("/admin/referrals")
                        ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    )}
                  >
                    <Award className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span>Agent Referrals</span>
                  </Link>
                  <Link
                    href="/admin/security"
                    onClick={() => setIsDrawerOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-semibold",
                      pathname.startsWith("/admin/security")
                        ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    )}
                  >
                    <ShieldAlert className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span>Security &amp; Rate Limits</span>
                  </Link>
                  <Link
                    href="/admin/provision"
                    onClick={() => setIsDrawerOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-semibold",
                      pathname.startsWith("/admin/provision")
                        ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    )}
                  >
                    <Plus className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span>Provision New Tenant</span>
                  </Link>
                  {storeName && storeName !== "DWSA Platform" && (
                    <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800">
                      <Link
                        href="/"
                        onClick={() => setIsDrawerOpen(false)}
                        className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <LayoutDashboard className="h-4 w-4 shrink-0 text-slate-400" />
                        <span>Open Store View ({storeName})</span>
                      </Link>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {mobileNavLinks.map((item) => {
                    const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                    const Icon = item.icon;
                    return (
                      <Link 
                        key={item.href} 
                        href={item.href} 
                        onClick={() => setIsDrawerOpen(false)} 
                        className={cn(
                          "flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-medium transition-colors", 
                          isActive 
                            ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold" 
                            : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        )}
                      >
                        <Icon className={cn("h-4 w-4 sm:h-5 sm:w-5 shrink-0", isActive ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400")} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}

                  {userRole === "superadmin" && (
                    <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800">
                      <Link
                        href="/admin"
                        onClick={() => setIsDrawerOpen(false)}
                        className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-emerald-600 bg-slate-900 dark:bg-black dark:text-emerald-300"
                      >
                        <ShieldAlert className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span>Super Admin Portal</span>
                      </Link>
                    </div>
                  )}
                </>
              )}
            </nav>

            {/* Drawer Footer with Theme & Settings/Sign Out */}
            <div 
              className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
              style={{ backgroundColor: "var(--color-bg-drawer, #ffffff)" }}
            >
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">Display Theme</span>
                <ThemeToggle />
              </div>
              <div className={isAdminPortal ? "pt-1" : "grid grid-cols-2 gap-2 pt-1"}>
                {!isAdminPortal && (
                  <Link
                    href="/settings"
                    onClick={() => setIsDrawerOpen(false)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/80 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shadow-2xs"
                  >
                    <Settings className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Settings</span>
                  </Link>
                )}

                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/40 py-2.5 text-xs font-bold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors disabled:opacity-50"
                  title="Sign out"
                >
                  {isSigningOut ? (
                    <Loader2 className="h-4 w-4 animate-spin text-red-500" />
                  ) : (
                    <LogOut className="h-4 w-4 text-red-600 dark:text-red-400" />
                  )}
                  <span>{isSigningOut ? "Signing Out..." : "Sign Out"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
