"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession, type SessionData } from "@/lib/auth/session";
import { sanitizeString } from "@/lib/validation";
import {
  canonicalCustomerPhone,
  customerPhoneVariants,
  isPlausiblePhone,
} from "@/lib/customer-phone";
import type { Customer, VipTier } from "@/types/database";

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

function isOwner(session: SessionData | null): boolean {
  return session?.role === "owner" || session?.role === "superadmin";
}

function calculateVipTier(totalSpend: number): VipTier {
  if (totalSpend >= 1_000_000) return "Platinum";
  if (totalSpend >= 400_000) return "Gold";
  if (totalSpend >= 150_000) return "Silver";
  if (totalSpend >= 50_000) return "Bronze";
  return "Regular";
}

/**
 * Staff sessions get only what the POS counter needs (name, tier, points,
 * visits). Lifetime spend, email, address and notes are owner-only.
 */
function normalizeCustomer(raw: unknown, fullAccess: boolean): Customer {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const totalSpend = Number(r.total_spend || 0);
  return {
    id: String(r.id),
    store_id: String(r.store_id),
    full_name: String(r.full_name || "Customer"),
    phone: String(r.phone || ""),
    email: fullAccess && r.email ? String(r.email) : null,
    address: fullAccess && r.address ? String(r.address) : null,
    total_spend: fullAccess ? totalSpend : 0,
    visits_count: Number(r.visits_count || 0),
    loyalty_points: Number(r.loyalty_points || 0),
    vip_tier: (r.vip_tier as VipTier) || calculateVipTier(totalSpend),
    notes: fullAccess && r.notes ? String(r.notes) : null,
    created_at: r.created_at ? String(r.created_at) : "",
    updated_at: r.updated_at ? String(r.updated_at) : "",
  };
}

/** POS lookup by phone, matching legacy stored formats of the same number. */
export async function lookupCustomerByPhone(phone: string): Promise<Customer | null> {
  const session = await getSession();
  if (!session?.storeId || !isPlausiblePhone(phone)) return null;
  try {
    return await withStore<Customer | null>(session.storeId, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.customers
         WHERE store_id = $1 AND phone = ANY($2::TEXT[])
         ORDER BY created_at ASC LIMIT 1`,
        [session.storeId, customerPhoneVariants(phone)]
      );
      if (res.rows.length === 0) return null;
      return normalizeCustomer(res.rows[0], isOwner(session));
    });
  } catch (err) {
    console.error("[lookupCustomerByPhone] Error:", err);
    return null;
  }
}

export interface CustomersResult {
  success: boolean;
  data: Customer[];
  error?: string;
  isOwner: boolean;
  /** Store-wide totals across ALL customers, not just the page returned. */
  totals: { customers: number; vipMembers: number; lifetimeSpend: number; loyaltyPoints: number };
}

const EMPTY_TOTALS = { customers: 0, vipMembers: 0, lifetimeSpend: 0, loyaltyPoints: 0 };

/** Customer directory is owner-only: it exposes every customer's phone and spend. */
export async function getCustomersResult(limit = 200): Promise<CustomersResult> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, data: [], isOwner: false, totals: EMPTY_TOTALS, error: "Please sign in again." };
  }
  if (!isOwner(session)) {
    return {
      success: false,
      data: [],
      isOwner: false,
      totals: EMPTY_TOTALS,
      error: "The customer directory is only available to the store owner. You can still look a customer up by phone at the POS counter.",
    };
  }
  const safeLimit = Math.min(500, Math.max(1, Math.floor(Number(limit) || 200)));
  try {
    const { data, totals } = await withStore(session.storeId, async (client) => {
      const agg = await client.query<Record<string, unknown>>(
        `SELECT COUNT(*) AS customers,
                COUNT(*) FILTER (WHERE COALESCE(vip_tier, 'Regular') <> 'Regular') AS vip,
                COALESCE(SUM(total_spend), 0) AS spend,
                COALESCE(SUM(loyalty_points), 0) AS points
         FROM public.customers WHERE store_id = $1`,
        [session.storeId]
      );
      const res = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.customers
         WHERE store_id = $1
         ORDER BY total_spend DESC, created_at ASC
         LIMIT $2`,
        [session.storeId, safeLimit]
      );
      const a = agg.rows[0] ?? {};
      return {
        data: res.rows.map((r) => normalizeCustomer(r, true)),
        totals: {
          customers: Number(a.customers || 0),
          vipMembers: Number(a.vip || 0),
          lifetimeSpend: Number(a.spend || 0),
          loyaltyPoints: Number(a.points || 0),
        },
      };
    });
    return { success: true, data, isOwner: true, totals };
  } catch (err) {
    console.error("[getCustomers] Error:", err);
    return {
      success: false,
      data: [],
      isOwner: true,
      totals: EMPTY_TOTALS,
      error: "Could not load customers. Check your connection and try again.",
    };
  }
}

export async function getCustomers(limit = 100): Promise<Customer[]> {
  const res = await getCustomersResult(limit);
  return res.data;
}

/**
 * Manual loyalty adjustment. Owner-only: as a plain server action this was
 * callable by any staff session to inflate spend/points without a sale.
 * Normal POS sales update loyalty inside checkoutPOS.
 */
export async function upsertCustomerOnSale(
  phone: string,
  name?: string,
  amountSpent = 0
): Promise<ActionResult<Customer>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };
  if (!isOwner(session)) {
    return { success: false, error: "Forbidden: Only the store owner can adjust customer loyalty manually." };
  }
  if (!isPlausiblePhone(phone)) return { success: false, error: "Enter a valid phone number." };
  const amount = Number(amountSpent);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) {
    return { success: false, error: "Amount spent cannot be negative." };
  }
  const cleanAmount = Math.round(amount * 100) / 100;
  const earnedPoints = Math.floor(cleanAmount / 100);
  const canonical = canonicalCustomerPhone(phone);
  const customerName = sanitizeString(name, 120);

  try {
    const customer = await withStore<Customer>(session.storeId, async (client) => {
      const existing = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.customers
         WHERE store_id = $1 AND phone = ANY($2::TEXT[])
         ORDER BY created_at ASC LIMIT 1 FOR UPDATE`,
        [session.storeId, customerPhoneVariants(phone)]
      );
      if (existing.rows.length > 0) {
        const cur = normalizeCustomer(existing.rows[0], true);
        const newSpend = Math.round((cur.total_spend + cleanAmount) * 100) / 100;
        const res = await client.query<Record<string, unknown>>(
          `UPDATE public.customers
           SET phone = $1,
               full_name = CASE WHEN $2 <> '' THEN $2 ELSE full_name END,
               total_spend = $3,
               visits_count = visits_count + 1,
               loyalty_points = loyalty_points + $4,
               vip_tier = $5,
               updated_at = NOW()
           WHERE id = $6 AND store_id = $7
           RETURNING *`,
          [canonical, customerName, newSpend, earnedPoints, calculateVipTier(newSpend), cur.id, session.storeId]
        );
        return normalizeCustomer(res.rows[0], true);
      }
      const res = await client.query<Record<string, unknown>>(
        `INSERT INTO public.customers
           (store_id, full_name, phone, total_spend, visits_count, loyalty_points, vip_tier)
         VALUES ($1,$2,$3,$4,1,$5,$6) RETURNING *`,
        [session.storeId, customerName || "Customer", canonical, cleanAmount, earnedPoints, calculateVipTier(cleanAmount)]
      );
      return normalizeCustomer(res.rows[0], true);
    });
    revalidatePath("/customers");
    return { success: true, data: customer };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to record customer loyalty" };
  }
}

/** Owner-only manual redemption, atomic against the real balance. */
export async function redeemCustomerPoints(
  customerId: string,
  pointsToRedeem: number
): Promise<ActionResult<Customer>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };
  if (!isOwner(session)) {
    return { success: false, error: "Forbidden: Only the store owner can redeem points manually. Staff redeem points during POS checkout." };
  }
  const points = Number(pointsToRedeem);
  if (!Number.isInteger(points) || points < 1) {
    return { success: false, error: "Points to redeem must be a whole number of at least 1." };
  }
  try {
    const updated = await withStore<Customer>(session.storeId, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `UPDATE public.customers
         SET loyalty_points = loyalty_points - $1, updated_at = NOW()
         WHERE id = $2 AND store_id = $3 AND loyalty_points >= $1
         RETURNING *`,
        [points, customerId, session.storeId]
      );
      if (res.rows.length === 0) {
        const cur = await client.query<{ loyalty_points: number }>(
          `SELECT loyalty_points FROM public.customers WHERE id = $1 AND store_id = $2`,
          [customerId, session.storeId]
        );
        if (cur.rows.length === 0) throw new Error("Customer not found in your store.");
        throw new Error(`Customer only has ${cur.rows[0].loyalty_points} points available to redeem.`);
      }
      return normalizeCustomer(res.rows[0], true);
    });
    revalidatePath("/customers");
    return { success: true, data: updated };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to redeem points" };
  }
}
