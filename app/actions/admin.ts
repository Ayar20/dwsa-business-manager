"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { getSession, setSession, type SessionData } from "@/lib/auth/session";
import { hashPassword } from "@/app/actions/auth";
import { PLAN_PRICING } from "@/lib/paystack";
import type { BusinessType } from "@/types/database";

export interface PlatformOverviewStats {
  totalStores: number;
  totalGMV: number;
  totalExpenses: number;
  totalUsers: number;
  totalProducts: number;
  totalOutstandingDebt: number;
  verticalBreakdown: { type: string; count: number }[];
}

export interface TenantStoreSummary {
  id: string;
  name: string;
  businessType: BusinessType;
  currency: string;
  address: string | null;
  phone: string | null;
  createdAt: string;
  ownerName: string;
  ownerEmail: string;
  productsCount: number;
  transactionsCount: number;
  totalRevenue: number;
  subscriptionStatus: string;
  planTier: string;
  subscriptionEndsAt: string | null;
  isWaived: boolean;
}

export interface SecurityRateLimitRecord {
  key: string;
  attempts: number;
  lastAttempt: string;
  blockedUntil: string | null;
  isBlocked: boolean;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Enforces Super Administrator role on all admin operations.
 * Fails closed if session is missing or lacks superadmin authority.
 */
async function requireSuperAdmin(): Promise<SessionData> {
  const session = await getSession();
  if (!session?.userId) {
    throw new Error("Unauthorized: Please log in to access the Super Admin Portal.");
  }

  const isSuperAdmin =
    session.role === "superadmin" ||
    Boolean(process.env.SUPERADMIN_EMAIL && session.email === process.env.SUPERADMIN_EMAIL);

  if (!isSuperAdmin) {
    throw new Error("Forbidden: Super Administrator privileges required.");
  }

  return session;
}

/**
 * Returns platform-wide aggregate metrics across all tenant stores.
 */
export async function getPlatformOverview(): Promise<PlatformOverviewStats> {
  await requireSuperAdmin();

  try {
    const [storesCount, gmvRes, usersCount, productsCount, debtRes, breakdownRes] =
      await Promise.all([
        sql`SELECT COUNT(*)::int as count FROM public.stores`,
        sql`SELECT 
              COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) as gmv,
              COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) as expenses
            FROM public.transactions`,
        sql`SELECT COUNT(*)::int as count FROM public.users`,
        sql`SELECT COUNT(*)::int as count FROM public.products`,
        sql`SELECT COALESCE(SUM(amount_due - amount_paid), 0) as debt 
            FROM public.customer_credits WHERE status != 'settled'`,
        sql`SELECT business_type, COUNT(*)::int as count 
            FROM public.stores 
            GROUP BY business_type 
            ORDER BY count DESC`,
      ]);

    return {
      totalStores: storesCount[0]?.count || 0,
      totalGMV: Number(gmvRes[0]?.gmv || 0),
      totalExpenses: Number(gmvRes[0]?.expenses || 0),
      totalUsers: usersCount[0]?.count || 0,
      totalProducts: productsCount[0]?.count || 0,
      totalOutstandingDebt: Number(debtRes[0]?.debt || 0),
      verticalBreakdown: breakdownRes.map((r) => ({
        type: String(r.business_type),
        count: Number(r.count),
      })),
    };
  } catch (err) {
    console.error("[getPlatformOverview] Error:", err);
    return {
      totalStores: 1,
      totalGMV: 0,
      totalExpenses: 0,
      totalUsers: 1,
      totalProducts: 0,
      totalOutstandingDebt: 0,
      verticalBreakdown: [{ type: "provision", count: 1 }],
    };
  }
}

/**
 * Returns full tenant directory with per-store metrics.
 */
export async function getTenantsDirectory(
  searchTerm?: string
): Promise<TenantStoreSummary[]> {
  await requireSuperAdmin();

  try {
    const rows = await sql`
      SELECT 
        s.id,
        s.name,
        s.business_type,
        s.currency,
        s.address,
        s.phone,
        s.created_at,
        u.full_name as owner_name,
        u.email as owner_email,
        COALESCE(p.products_count, 0)::int as products_count,
        COALESCE(t.transactions_count, 0)::int as transactions_count,
        COALESCE(t.total_revenue, 0)::numeric as total_revenue,
        sub.status as subscription_status,
        sub.plan_tier as plan_tier,
        sub.trial_ends_at as trial_ends_at,
        sub.current_period_end as current_period_end,
        sub.last_payment_reference as last_payment_reference
      FROM public.stores s
      LEFT JOIN (
        SELECT store_id, full_name, email 
        FROM public.users 
        WHERE role = 'owner' OR role = 'superadmin'
        ORDER BY created_at ASC
      ) u ON s.id = u.store_id
      LEFT JOIN public.subscriptions sub ON s.id = sub.store_id
      LEFT JOIN (
        SELECT store_id, COUNT(*) as products_count 
        FROM public.products 
        GROUP BY store_id
      ) p ON s.id = p.store_id
      LEFT JOIN (
        SELECT 
          store_id, 
          COUNT(*) as transactions_count,
          SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as total_revenue
        FROM public.transactions 
        GROUP BY store_id
      ) t ON s.id = t.store_id
      ORDER BY s.created_at DESC
    `;

    const mapped: TenantStoreSummary[] = rows.map((r) => {
      const subStatus = String(r.subscription_status || "trialing");
      const rawEnd = subStatus === "trialing" ? r.trial_ends_at : r.current_period_end;
      const lastRef = String(r.last_payment_reference || "");
      return {
        id: String(r.id),
        name: String(r.name),
        businessType: (r.business_type as BusinessType) || "provision",
        currency: String(r.currency || "NGN"),
        address: (r.address as string) || null,
        phone: (r.phone as string) || null,
        createdAt: r.created_at ? new Date(r.created_at as string).toISOString() : new Date().toISOString(),
        ownerName: (r.owner_name as string) || "Store Owner",
        ownerEmail: (r.owner_email as string) || "N/A",
        productsCount: Number(r.products_count || 0),
        transactionsCount: Number(r.transactions_count || 0),
        totalRevenue: Number(r.total_revenue || 0),
        subscriptionStatus: subStatus,
        planTier: String(r.plan_tier || "starter"),
        subscriptionEndsAt: rawEnd ? new Date(rawEnd as string).toISOString() : null,
        isWaived: lastRef.startsWith("SUPERADMIN_WAIVE"),
      };
    });

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return mapped.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.ownerName.toLowerCase().includes(q) ||
          s.ownerEmail.toLowerCase().includes(q) ||
          s.businessType.toLowerCase().includes(q)
      );
    }

    return mapped;
  } catch (err) {
    console.error("[getTenantsDirectory] Error:", err);
    return [];
  }
}

/**
 * Returns active security rate-limit records (brute force audit log).
 */
export async function getSecurityAuditFeed(): Promise<SecurityRateLimitRecord[]> {
  await requireSuperAdmin();

  try {
    const rows = await sql`
      SELECT key, attempts, last_attempt, blocked_until
      FROM public.auth_rate_limits
      ORDER BY last_attempt DESC
      LIMIT 50
    `;

    const now = Date.now();
    return rows.map((r) => {
      const blockedUntilStr = r.blocked_until ? String(r.blocked_until) : null;
      const isBlocked = blockedUntilStr ? new Date(blockedUntilStr).getTime() > now : false;

      return {
        key: String(r.key),
        attempts: Number(r.attempts || 0),
        lastAttempt: r.last_attempt ? new Date(r.last_attempt as string).toISOString() : new Date().toISOString(),
        blockedUntil: blockedUntilStr,
        isBlocked,
      };
    });
  } catch (err) {
    console.error("[getSecurityAuditFeed] Error:", err);
    return [];
  }
}

/**
 * Allows the Super Admin to immediately unblock / reset rate limit for a locked IP or user.
 */
export async function unblockRateLimitKey(key: string): Promise<ActionResult<boolean>> {
  await requireSuperAdmin();

  try {
    await sql`DELETE FROM public.auth_rate_limits WHERE key = ${key}`;
    revalidatePath("/admin");
    return { success: true, data: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to unblock key";
    return { success: false, error: message };
  }
}

/**
 * Allows the Super Admin to switch their active session store context to inspect a tenant store.
 */
export async function switchStoreContext(targetStoreId: string): Promise<ActionResult<boolean>> {
  const session = await requireSuperAdmin();

  try {
    const stores = await sql`
      SELECT id, name, business_type, currency, address, phone, logo_url
      FROM public.stores
      WHERE id = ${targetStoreId}
      LIMIT 1
    `;

    if (stores.length === 0) {
      return { success: false, error: "Target store not found." };
    }

    const targetStore = stores[0];

    await setSession({
      ...session,
      storeId: targetStore.id as string,
      storeName: targetStore.name as string,
      businessType: targetStore.business_type as BusinessType,
      currency: targetStore.currency as string,
      address: (targetStore.address as string) || undefined,
      phone: (targetStore.phone as string) || undefined,
      logoUrl: (targetStore.logo_url as string) || "/icon-192.png",
    });

    revalidatePath("/");
    revalidatePath("/admin");
    return { success: true, data: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to switch store context";
    return { success: false, error: message };
  }
}

/**
 * Onboards a new tenant store and owner directly from the Super Admin dashboard.
 */
export async function createTenantStoreAsAdmin(input: {
  storeName: string;
  businessType: string;
  currency: string;
  ownerName: string;
  ownerEmail: string;
  password?: string;
  address?: string;
  phone?: string;
}): Promise<ActionResult<{ storeId: string; userId: string }>> {
  await requireSuperAdmin();

  const storeName = input.storeName.trim();
  const ownerName = input.ownerName.trim();
  const ownerEmail = input.ownerEmail.toLowerCase().trim();
  const rawPassword = input.password?.trim() || `dwsa-${randomBytes(4).toString("hex")}`;

  if (!storeName || !ownerName || !ownerEmail) {
    return { success: false, error: "Please fill in all required fields." };
  }

  try {
    const existing = await sql`
      SELECT id FROM public.users WHERE LOWER(email) = ${ownerEmail} LIMIT 1
    `;
    if (existing.length > 0) {
      return { success: false, error: "A user with this email address already exists." };
    }

    const passwordHash = await hashPassword(rawPassword);

    const storeRows = await sql`
      INSERT INTO public.stores (name, business_type, currency, address, phone)
      VALUES (${storeName}, ${input.businessType}, ${input.currency || "NGN"}, ${input.address || null}, ${input.phone || null})
      RETURNING id
    `;
    const newStoreId = String(storeRows[0].id);

    const userRows = await sql`
      INSERT INTO public.users (store_id, email, password_hash, full_name, role)
      VALUES (${newStoreId}, ${ownerEmail}, ${passwordHash}, ${ownerName}, 'owner')
      RETURNING id
    `;
    const newUserId = String(userRows[0].id);

    await sql`
      INSERT INTO public.store_members (user_id, store_id, role)
      VALUES (${newUserId}::UUID, ${newStoreId}::UUID, 'owner')
      ON CONFLICT (user_id, store_id) DO NOTHING
    `;

    // Automatically provision active Growth subscription for admin-onboarded stores
    await sql`
      INSERT INTO public.subscriptions (
        store_id, plan_tier, status, interval, amount, currency, trial_ends_at, current_period_end
      ) VALUES (
        ${newStoreId}, 'growth', 'active', 'monthly', ${PLAN_PRICING.growth.monthly}, 'NGN',
        NOW() + INTERVAL '30 days', NOW() + INTERVAL '30 days'
      )
      ON CONFLICT (store_id) DO NOTHING
    `;

    revalidatePath("/admin");
    return { success: true, data: { storeId: newStoreId, userId: newUserId } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to provision store";
    return { success: false, error: message };
  }
}

export type SubscriptionOverrideMode =
  | "waive_30d"
  | "waive_1y"
  | "waive_lifetime"
  | "extend_trial_7d"
  | "revoke";

/**
 * Allows the Superadmin to waive, extend, upgrade, or revoke a tenant's subscription.
 */
export async function overrideTenantSubscription(input: {
  storeId: string;
  mode: SubscriptionOverrideMode;
  planTier: "starter" | "growth" | "enterprise";
}): Promise<ActionResult<boolean>> {
  await requireSuperAdmin();

  const { storeId, mode, planTier } = input;
  if (!storeId) return { success: false, error: "Store ID is required." };

  const statusMap: Record<SubscriptionOverrideMode, string> = {
    waive_30d: "active",
    waive_1y: "active",
    waive_lifetime: "active",
    extend_trial_7d: "trialing",
    revoke: "cancelled",
  };

  const refMap: Record<SubscriptionOverrideMode, string> = {
    waive_30d: "SUPERADMIN_WAIVE_30D",
    waive_1y: "SUPERADMIN_WAIVE_1Y",
    waive_lifetime: "SUPERADMIN_WAIVE_LIFETIME",
    extend_trial_7d: "SUPERADMIN_TRIAL_EXT_7D",
    revoke: "SUPERADMIN_REVOKED",
  };

  const daysMap: Record<SubscriptionOverrideMode, number> = {
    waive_30d: 30,
    waive_1y: 365,
    waive_lifetime: 36500,
    extend_trial_7d: 7,
    revoke: -1,
  };

  const nextStatus = statusMap[mode];
  const nextRef = refMap[mode];
  const endDate = new Date(Date.now() + daysMap[mode] * 86400000).toISOString();

  try {
    await sql`
      INSERT INTO public.subscriptions (
        store_id, plan_tier, status, interval, amount, currency,
        last_payment_reference, trial_ends_at, current_period_start, current_period_end, updated_at
      ) VALUES (
        ${storeId}::UUID,
        ${planTier},
        ${nextStatus},
        ${mode === "waive_1y" ? "annually" : "monthly"},
        0,
        'NGN',
        ${nextRef},
        ${endDate}::TIMESTAMPTZ,
        NOW(),
        ${endDate}::TIMESTAMPTZ,
        NOW()
      )
      ON CONFLICT (store_id) DO UPDATE SET
        plan_tier = EXCLUDED.plan_tier,
        status = EXCLUDED.status,
        interval = EXCLUDED.interval,
        amount = 0,
        last_payment_reference = EXCLUDED.last_payment_reference,
        trial_ends_at = CASE WHEN EXCLUDED.status = 'trialing' THEN EXCLUDED.trial_ends_at ELSE subscriptions.trial_ends_at END,
        current_period_start = NOW(),
        current_period_end = EXCLUDED.current_period_end,
        updated_at = NOW()
    `;

    revalidatePath("/admin");
    revalidatePath("/");
    revalidatePath("/settings");
    return { success: true, data: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to override subscription";
    return { success: false, error: message };
  }
}
