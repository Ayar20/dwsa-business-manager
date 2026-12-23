import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Map of ISO 4217 currency codes → BCP 47 locale tags for correct formatting */
const CURRENCY_LOCALES: Record<string, string> = {
  NGN: "en-NG",
  GHS: "en-GH",
  KES: "en-KE",
  USD: "en-US",
  GBP: "en-GB",
  EUR: "de-DE",
  ZAR: "en-ZA",
};

export function formatCurrency(amount: number, currency: string = "NGN"): string {
  const locale = CURRENCY_LOCALES[currency] ?? "en-NG";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatBusinessType(type?: string): string {
  if (!type) return "";
  const map: Record<string, string> = {
    provision: "Provisions & Supermarket",
    boutique: "Boutique & Fashion",
    grains: "Grain & Food Commodity",
    children_shop: "Children & Baby Essentials",
    salon: "Salon & Barbershop",
    tailoring: "Tailoring & Fashion",
    laundry: "Laundry & Dry Cleaning",
    repairs: "Electronics & Auto Repairs",
    catering: "Catering & Event Food",
    service: "Services & Labour Agency",
    hybrid: "Hybrid (Products & Services)",
  };
  return map[type] || type;
}
