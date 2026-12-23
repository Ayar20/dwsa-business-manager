"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { 
  LayoutDashboard, 
  Package, 
  PlusCircle, 
  ShoppingCart, 
  Users 
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const leftNavItems: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "POS", href: "/pos", icon: ShoppingCart },
];

const rightNavItems: NavItem[] = [
  { label: "Debtors", href: "/debtors", icon: Users },
  { label: "Stock", href: "/inventory", icon: Package },
];

export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav 
      aria-label="Mobile Navigation"
      className="no-print fixed bottom-0 left-0 right-0 z-50 flex items-center justify-around border-t border-slate-200 bg-white/95 px-2 pb-[env(safe-area-inset-bottom,0px)] pt-1 h-[calc(4rem+env(safe-area-inset-bottom,0px))] backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden"
    >
      {leftNavItems.map((item) => {
        const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center justify-center py-1 text-xs font-medium transition-colors",
              isActive
                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            )}
          >
            <Icon className={cn("h-5 w-5 mb-0.5", isActive ? "stroke-[2.5]" : "stroke-[1.8]")} />
            <span className="text-[10px]">{item.label}</span>
          </Link>
        );
      })}

      {/* Central Quick Action Button for rapid daily logging */}
      <div className="flex -translate-y-3 flex-col items-center">
        <Link
          href="/transactions/new"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 transition-transform active:scale-95 hover:bg-emerald-700"
          title="Quick Record Sale / Expense"
        >
          <PlusCircle className="h-6 w-6" />
        </Link>
        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">Record</span>
      </div>

      {rightNavItems.map((item) => {
        const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center justify-center py-1 text-xs font-medium transition-colors",
              isActive
                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            )}
          >
            <Icon className={cn("h-5 w-5 mb-0.5", isActive ? "stroke-[2.5]" : "stroke-[1.8]")} />
            <span className="text-[10px]">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
