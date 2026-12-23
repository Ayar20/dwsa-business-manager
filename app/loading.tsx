import Image from "next/image";
import { getSession } from "@/lib/auth/session";
import { getClientBranding } from "@/lib/branding";

export default async function GlobalLoading() {
  const session = await getSession();
  const brand = getClientBranding();

  const storeName = session?.storeName || brand.clientName || "Business Manager";
  const logoUrl = session?.logoUrl || brand.logoPath || "/icon-192.png";
  const address = session?.address || brand.address;

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
      {/* Animated Company Logo Loading Container */}
      <div className="relative flex h-20 w-20 items-center justify-center">
        {/* Subtle glowing animated background ring */}
        <div className="absolute inset-0 rounded-full border-4 border-slate-200 dark:border-slate-800" />
        <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-emerald-500 border-r-emerald-500 animate-spin" />
        {/* Company Logo in Center */}
        <div className="relative h-14 w-14 overflow-hidden rounded-full shadow-md bg-white border border-slate-100 dark:border-slate-800">
          <Image
            src={logoUrl}
            alt={storeName}
            fill
            sizes="56px"
            className="object-cover"
            priority
            unoptimized={logoUrl.startsWith("data:") || logoUrl.startsWith("/api/")}
          />
        </div>
      </div>

      <div className="space-y-1">
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 tracking-wide">
          {storeName}
        </h3>
        {address && (
          <p className="text-[11px] text-slate-400 dark:text-slate-500 line-clamp-1 max-w-xs mx-auto">
            {address}
          </p>
        )}
        <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 animate-pulse">
          Loading store data…
        </p>
      </div>
    </div>
  );
}
