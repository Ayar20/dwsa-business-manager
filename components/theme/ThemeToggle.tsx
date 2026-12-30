"use client";

import React, { useEffect, useState } from "react";
import { Sun, Moon, Laptop } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export function ThemeToggle({ className, showLabel = false }: ThemeToggleProps) {
  const { theme, resolvedTheme, toggleTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    // Render placeholder with same dimensions to avoid layout shift
    return (
      <div
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white/50 text-slate-400 dark:border-slate-800 dark:bg-slate-900/50",
          className
        )}
        aria-hidden="true"
      >
        <span className="h-4 w-4 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse" />
      </div>
    );
  }

  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={cn(
        "relative inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 active:scale-95 transition-all dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white",
        showLabel && "gap-2 px-3",
        className
      )}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-emerald-400 transition-transform duration-200 hover:rotate-45" />
      ) : (
        <Moon className="h-4 w-4 text-slate-700 transition-transform duration-200 hover:-rotate-12" />
      )}
      {showLabel && (
        <span className="text-xs font-medium">
          {isDark ? "Light Mode" : "Dark Mode"}
        </span>
      )}
    </button>
  );
}

/**
 * Three-way Theme Selector for Settings Page:
 * Allows user to choose between Light, Dark, or System
 */
export function ThemeSelector() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const options = [
    { value: "light" as const, label: "Light", icon: Sun },
    { value: "dark" as const, label: "Dark", icon: Moon },
    { value: "system" as const, label: "System", icon: Laptop },
  ];

  return (
    <div className="grid grid-cols-3 gap-2.5 max-w-md">
      {options.map((opt) => {
        const Icon = opt.icon;
        const isSelected = theme === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => setTheme(opt.value)}
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-xl border p-3.5 text-center transition-all",
              isSelected
                ? "border-emerald-600 bg-emerald-50/70 text-emerald-900 font-semibold shadow-xs dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-800/60"
            )}
          >
            <Icon
              className={cn(
                "h-5 w-5",
                isSelected
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-400 dark:text-slate-500"
              )}
            />
            <span className="text-xs">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Compact segmented theme selector for the login top bar (SalesHub style):
 * dark / light / system, using the same ThemeProvider state and storage key.
 * The existing ThemeToggle and ThemeSelector above are unchanged.
 */
export function CompactThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const options = [
    { value: "dark" as const, label: "Dark", icon: Moon },
    { value: "light" as const, label: "Light", icon: Sun },
    { value: "system" as const, label: "System", icon: Laptop },
  ];

  if (!mounted) {
    // Same dimensions as the mounted control to avoid layout shift.
    return (
      <div
        className="inline-flex h-10 items-center gap-0.5 rounded-[10px] border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900"
        aria-hidden="true"
      >
        {options.map((opt) => (
          <span key={opt.value} className="inline-flex h-9 w-9 items-center justify-center">
            <span className="h-4 w-4 animate-pulse rounded-full bg-slate-300 dark:bg-slate-700" />
          </span>
        ))}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme selector"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-[10px] border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const isSelected = theme === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => setTheme(opt.value)}
            aria-pressed={isSelected}
            aria-label={`${opt.label} theme`}
            title={`${opt.label} theme`}
            className={cn(
              "inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
              isSelected
                ? "bg-[#15803D] text-white"
                : "text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
