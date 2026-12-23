"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import type { Customer, VipTier } from "@/types/database";

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

function calculateVipTier(totalSpend: number): VipTier {
  if (totalSpend >= 1000000) return "Platinum";
  if (totalSpend >= 400000) return "Gold";
  if (totalSpend >= 150000) return "Silver";
  if (totalSpend >= 50000) return "Bronze";
  return "Regular";
}

function normalizeCustomer(raw: unknown): Customer {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const totalSpend = Number(r.total_spend || 0);
  return {
    id: String(r.id),
    store_id: String(r.store_id),
    full_name: String(r.full_name || "Customer"),
    phone: String(r.phone || ""),
    email: r.email ? String(r.email) : null,
    address: r.address ? String(r.address) : null,
    total_spend: totalSpend,
    visits_count: Number(r.visits_count || 0),
    loyalty_points: Number(r.loyalty_points || 0),
    vip_tier: (r.vip_tier as VipTier) || calculateVipTier(totalSpend),
    notes: r.notes ? String(r.notes) : null,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  };
}

/**
 * Looks up customer profile and loyalty tier by phone number for POS checkout.
 */
export async function lookupCustomerByPhone(phone: string): Promise<Customer | null> {
  const session = await getSession();
  if (!session?.storeId) return null;

  const cleanPhone = phone.trim().replace(/[^0-9+]/g, "");
  if (!cleanPhone || cleanPhone.length < 5) return null;

  try {
    return await withStore<Customer | null>(session.storeId, async (client) => {
      const res = await client.query(
        `SELECT * FROM public.customers 
         WHERE store_id = $1 AND phone = $2 
         LIMIT 1`,
        [session.storeId, cleanPhone]
      );
      if (res.rows.length === 0) return null;
      return normalizeCustomer(res.rows[0]);
    });
  } catch (err) {
    console.warn("[lookupCustomerByPhone] Notice:", err);
    return null;
  }
}

/**
 * Returns customers list for directory and VIP loyalty management.
 */
export async function getCustomers(limit = 100): Promise<Customer[]> {
  const session = await getSession();
  if (!session?.storeId) return [];

  try {
    return await withStore<Customer[]>(session.storeId, async (client) => {
      const res = await client.query(
        `SELECT * FROM public.customers 
         WHERE store_id = $1 
         ORDER BY total_spend DESC LIMIT $2`,
        [session.storeId, limit]
      );
      return res.rows.map(normalizeCustomer);
    });
  } catch (err) {
    console.warn("[getCustomers] Error:", err);
    return [];
  }
}

/**
 * Called automatically after a POS sale or manually to update customer stats and loyalty points.
 * Rule: 1 Loyalty Point per ₦100 spent.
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

  const cleanPhone = phone.trim().replace(/[^0-9+]/g, "");
  if (!cleanPhone) return { success: false, error: "Phone number required" };

  const cleanAmount = Math.max(0, Number(amountSpent) || 0);
  const earnedPoints = Math.floor(cleanAmount / 100);
  const customerName = name?.trim() || "Customer";

  try {
    const customer = await withStore<Customer>(session.storeId, async (client) => {
      const existing = await client.query(
        `SELECT * FROM public.customers WHERE store_id = $1 AND phone = $2 LIMIT 1`,
        [session.storeId, cleanPhone]
      );

      if (existing.rows.length > 0) {
        const cur = normalizeCustomer(existing.rows[0]);
        const newSpend = cur.total_spend + cleanAmount;
        const newVisits = cur.visits_count + 1;
        const newPoints = cur.loyalty_points + earnedPoints;
        const newTier = calculateVipTier(newSpend);

        const updateRes = await client.query(
          `UPDATE public.customers
           SET full_name = CASE WHEN $1 <> 'Customer' THEN $1 ELSE full_name END,
               total_spend = $2,
               visits_count = $3,
               loyalty_points = $4,
               vip_tier = $5,
               updated_at = NOW()
           WHERE id = $6 AND store_id = $7
           RETURNING *`,
          [customerName, newSpend, newVisits, newPoints, newTier, cur.id, session.storeId]
        );
        return normalizeCustomer(updateRes.rows[0]);
      } else {
        const newTier = calculateVipTier(cleanAmount);
        const insertRes = await client.query(
          `INSERT INTO public.customers (
             store_id, full_name, phone, total_spend, visits_count, loyalty_points, vip_tier
           ) VALUES ($1, $2, $3, $4, 1, $5, $6)
           RETURNING *`,
          [session.storeId, customerName, cleanPhone, cleanAmount, earnedPoints, newTier]
        );
        return normalizeCustomer(insertRes.rows[0]);
      }
    });

    revalidatePath("/customers");
    return { success: true, data: customer };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to record customer loyalty";
    return { success: false, error: msg };
  }
}

/**
 * Redeems customer loyalty points for a discount (e.g. 100 points = ₦500).
 */
export async function redeemCustomerPoints(
  customerId: string,
  pointsToRedeem: number
): Promise<ActionResult<Customer>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };

  const cleanPoints = Math.max(1, Math.floor(Number(pointsToRedeem) || 0));

  try {
    const updated = await withStore<Customer>(session.storeId, async (client) => {
      const res = await client.query(
        `SELECT * FROM public.customers WHERE id = $1 AND store_id = $2`,
        [customerId, session.storeId]
      );
      if (res.rows.length === 0) throw new Error("Customer not found.");
      const cur = normalizeCustomer(res.rows[0]);

      if (cur.loyalty_points < cleanPoints) {
        throw new Error(
          `Customer only has ${cur.loyalty_points} points available to redeem.`
        );
      }

      const newPoints = cur.loyalty_points - cleanPoints;
      const updateRes = await client.query(
        `UPDATE public.customers
         SET loyalty_points = $1,
             updated_at = NOW()
         WHERE id = $2 AND store_id = $3
         RETURNING *`,
        [newPoints, customerId, session.storeId]
      );

      return normalizeCustomer(updateRes.rows[0]);
    });

    revalidatePath("/customers");
    return { success: true, data: updated };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to redeem points";
    return { success: false, error: msg };
  }
}
