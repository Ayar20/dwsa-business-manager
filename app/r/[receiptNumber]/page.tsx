import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { CheckCircle2, ShieldCheck, ShieldAlert, ArrowLeft } from "lucide-react";
import { sql } from "@/lib/db";
import { formatCurrency } from "@/lib/utils";
import { formatLagosDate } from "@/lib/lagos-date";
import { getClientIp, checkRateLimit } from "@/lib/auth/rate-limit";

interface PageProps {
  params: Promise<{ receiptNumber: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { receiptNumber } = await params;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";
  return {
    title: `Digital Receipt #${receiptNumber} | DWSA Business Manager`,
    description: `Retail receipt #${receiptNumber} on DWSA Business Manager. Open to verify.`,
    openGraph: {
      title: `Digital Receipt #${receiptNumber}`,
      description: `Retail receipt #${receiptNumber} on DWSA Business Manager. Open to verify.`,
      url: `${baseUrl}/r/${receiptNumber}`,
      siteName: "DWSA Business Manager",
      type: "website",
    },
  };
}

/** Helper to mask sensitive customer name for privacy (NDPR compliance) */
function maskCustomerName(name: string): string {
  if (!name) return "";
  const parts = name.trim().split(" ");
  return parts
    .map((part) => {
      if (part.length <= 2) return part;
      return `${part.slice(0, 2)}${"*".repeat(Math.max(1, part.length - 2))}`;
    })
    .join(" ");
}

/** Helper to mask phone numbers */
function maskPhoneNumber(phone?: string | null): string {
  if (!phone) return "";
  const clean = phone.trim();
  if (clean.length < 7) return clean;
  return `${clean.slice(0, 4)} *** ${clean.slice(-3)}`;
}

export default async function PublicReceiptPage({ params }: PageProps) {
  const { receiptNumber } = await params;

  // Rate Limiting to prevent automated receipt enumeration (30 requests per minute)
  const clientIp = await getClientIp();
  const rateLimitKey = `receipt_lookup:${clientIp}`;
  const rateLimit = await checkRateLimit(rateLimitKey, 30, 1, 5);

  if (!rateLimit.allowed) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-800 text-center p-6 space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-900">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Request Limit Exceeded</h2>
          <p className="text-xs text-slate-500">
            Too many verification requests from this network. Please wait a moment before trying again.
          </p>
        </div>
      </div>
    );
  }

  let receiptFound = false;
  let lookupFailed = false;
  let balanceOwing: number | null = null;
  let lineItems: Array<{ name: string; quantity: number; total: number }> = [];
  let storeName = "";
  let storeAddress = "";
  let storePhone = "";
  let storeCurrency = "NGN";
  let storeLogo = "";
  let amount = 0;
  let date = "";
  let description = "";
  let customerName: string | null = null;
  let customerPhone: string | null = null;
  let status = "Verified";
  let paymentMethodLabel: string | null = null;
  let loyaltyEarned = 0;

  try {
    // 1. Check transactions table first (covers all Cash, POS, Transfer, Paystack, and Credit POS sales)
    const txRows = await sql`
      SELECT t.*, s.id as store_id, s.name as store_name, s.address, s.phone, s.currency, s.logo_url
      FROM public.transactions t
      JOIN public.stores s ON t.store_id = s.id
      WHERE t.receipt_number = ${receiptNumber}
      LIMIT 1
    `;

    if (txRows.length > 0) {
      receiptFound = true;
      const t = txRows[0] as Record<string, unknown>;
      storeName = String(t.store_name || "Retail Store");
      storeAddress = String(t.address || "");
      storePhone = String(t.phone || "");
      storeCurrency = String(t.currency || "NGN");
      storeLogo = String(t.logo_url || (t.store_id ? `/api/store/logo?storeId=${t.store_id}` : "/icon-192.png"));
      amount = Number(t.amount || 0);
      date = t.date ? formatLagosDate(String(t.date).split("T")[0]) : "";
      description = String(t.description || "");
      if (Array.isArray(t.items_json)) {
        lineItems = (t.items_json as Array<Record<string, unknown>>).map((i) => ({
          name: String(i.name || "Item"),
          quantity: Number(i.quantity || 1),
          total: Number(i.total || 0),
        }));
      }
      customerPhone = t.customer_phone ? maskPhoneNumber(String(t.customer_phone)) : null;
      paymentMethodLabel = t.payment_method ? String(t.payment_method) : null;
      loyaltyEarned = Number(t.loyalty_points_earned || 0);
      status = paymentMethodLabel === "Credit" ? "Verified Credit Sale" : paymentMethodLabel ? `Paid (${paymentMethodLabel})` : "Verified Sale";
    } else {
      const credits = await sql`
        SELECT c.*, s.id as store_id, s.name as store_name, s.address, s.phone, s.currency, s.logo_url
        FROM public.customer_credits c
        JOIN public.stores s ON c.store_id = s.id
        WHERE c.receipt_number = ${receiptNumber}
        LIMIT 1
      `;

      if (credits.length > 0) {
        receiptFound = true;
        const c = credits[0];
        storeName = (c.store_name as string) || "Retail Store";
        storeAddress = (c.address as string) || "";
        storePhone = (c.phone as string) || "";
        storeCurrency = (c.currency as string) || "NGN";
        storeLogo = (c.logo_url as string) || (c.store_id ? `/api/store/logo?storeId=${c.store_id}` : "/icon-192.png");
        amount = Number(c.amount_due) || 0;
        balanceOwing = Math.max(0, amount - (Number(c.amount_paid) || 0));
        date = c.created_at ? formatLagosDate(String(c.created_at)) : "";
        description = (c.description as string) || "";
        customerName = c.customer_name ? maskCustomerName(String(c.customer_name)) : null;
        customerPhone = c.customer_phone ? maskPhoneNumber(String(c.customer_phone)) : null;
        status = (c.status as string) === "settled" ? "Paid in Full" : "Verified Credit Sale";
      }
    }
  } catch (err) {
    console.error("[PublicReceipt] Error querying receipt:", err);
    lookupFailed = true;
  }

  if (lookupFailed) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 p-6 text-center space-y-3">
          <ShieldAlert className="mx-auto h-8 w-8 text-slate-500" />
          <h1 className="text-base font-bold text-slate-900">Verification Temporarily Unavailable</h1>
          <p className="text-xs text-slate-500">
            We could not check receipt <span className="font-mono font-bold text-slate-800">#{receiptNumber}</span> right now.
            This does not mean the receipt is invalid — please try again shortly.
          </p>
        </div>
      </div>
    );
  }

  if (!receiptFound) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
          <div className="bg-slate-900 px-6 py-5 text-white flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-6 w-6 text-slate-400" />
              <div>
                <p className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                  Digital Verification
                </p>
                <h1 className="text-sm font-bold">Receipt Not Found</h1>
              </div>
            </div>
            <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-300 border border-slate-700">
              Unverified
            </span>
          </div>

          <div className="p-6 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
              <ShieldAlert className="h-8 w-8" />
            </div>

            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">
                Invalid or Unregistered Receipt
              </h2>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                No official retail record was found matching receipt number{" "}
                <span className="font-mono font-bold text-slate-800">#{receiptNumber}</span>.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5 text-left text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800 text-[11px]">Possible reasons:</p>
              <ul className="list-disc pl-4 text-[11px] space-y-0.5 text-slate-500">
                <li>The receipt number was mistyped or truncated.</li>
                <li>The transaction was processed offline and has not synced yet.</li>
                <li>The receipt was generated outside DWSA Business Manager.</li>
              </ul>
            </div>

            <Link
              href="/"
              className="inline-flex items-center justify-center gap-1.5 w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Return to DWSA Portal</span>
            </Link>
          </div>

          <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 text-center">
            <p className="text-[10px] text-slate-400">
              Powered by DWSA Micro-Business Manager • Digital Verification Gateway
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Verification Banner */}
        <div className="bg-emerald-600 px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-emerald-200" />
            <div>
              <p className="text-xs uppercase tracking-wider font-semibold text-emerald-100">
                Official Digital Receipt
              </p>
              <h1 className="text-sm font-bold">Verified by DWSA Manager</h1>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/40 px-2.5 py-1 text-[11px] font-bold text-white border border-emerald-400/40">
            {status}
          </span>
        </div>

        {/* Receipt Content */}
        <div className="p-6 space-y-6">
          {/* Merchant Info */}
          <div className="text-center pb-4 border-b border-dashed border-slate-200">
            {storeLogo && (
              <div className="flex justify-center mb-2.5">
                <div className="relative h-14 w-14 rounded-full overflow-hidden border border-slate-200 bg-white shadow-xs">
                  <Image
                    src={storeLogo}
                    alt={storeName}
                    fill
                    sizes="56px"
                    className="object-contain p-1"
                    unoptimized={storeLogo.startsWith("data:") || storeLogo.startsWith("/api/")}
                  />
                </div>
              </div>
            )}
            <h2 className="text-lg font-extrabold text-slate-900">{storeName}</h2>
            {storeAddress && <p className="text-xs text-slate-500 mt-0.5">{storeAddress}</p>}
            {storePhone && <p className="text-xs text-slate-500">Tel: {storePhone}</p>}
          </div>

          {/* Meta Information */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
              <span className="text-slate-400 block text-[10px] uppercase font-semibold">Receipt Number</span>
              <span className="font-mono font-bold text-slate-800 text-xs">#{receiptNumber}</span>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
              <span className="text-slate-400 block text-[10px] uppercase font-semibold">Date of Purchase</span>
              <span className="font-bold text-slate-800">{date || "Not recorded"}</span>
            </div>
            {customerName && (
              <div className="col-span-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Customer (Privacy Protected)</span>
                <span className="font-bold text-slate-800">
                  {customerName} {customerPhone ? `(${customerPhone})` : ""}
                </span>
              </div>
            )}
          </div>

          {/* Summary */}
          <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 space-y-2">
            <div className="flex justify-between items-center text-xs text-slate-600">
              <span>Items / Particulars:</span>
            </div>
            {lineItems.length > 0 ? (
              <ul className="space-y-1">
                {lineItems.map((item, idx) => (
                  <li key={idx} className="flex justify-between gap-2 text-xs text-slate-800">
                    <span>{item.quantity} x {item.name}</span>
                    <span className="font-semibold">{formatCurrency(item.total, storeCurrency)}</span>
                  </li>
                ))}
              </ul>
            ) : description ? (
              <p className="text-xs font-medium text-slate-800">{description}</p>
            ) : (
              <p className="text-xs text-slate-500">No item details recorded for this sale.</p>
            )}
            <div className="border-t border-dashed border-slate-200 pt-3 flex justify-between items-center">
              <span className="text-xs font-bold text-slate-700 uppercase">Total Amount</span>
              <span className="text-lg font-black text-emerald-600">{formatCurrency(amount, storeCurrency)}</span>
            </div>
            {balanceOwing !== null && balanceOwing > 0 && (
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-red-600 uppercase">Balance Owing</span>
                <span className="text-sm font-black text-red-600">{formatCurrency(balanceOwing, storeCurrency)}</span>
              </div>
            )}
            {loyaltyEarned > 0 && (
              <p className="text-[11px] text-purple-600 font-semibold">Loyalty points earned: {loyaltyEarned}</p>
            )}
          </div>

          {/* Footer Guarantee */}
          <div className="text-center pt-2 space-y-2">
            <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-700 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              <span>Genuine Purchase Authenticated</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Thank you for shopping with us!
            </p>
          </div>
        </div>

        {/* Action Link */}
        <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 text-center">
          <Link
            href="/"
            className="text-xs font-bold text-emerald-600 hover:text-emerald-700 transition-colors"
          >
            Powered by DWSA Micro-Business Manager
          </Link>
        </div>
      </div>
    </div>
  );
}
