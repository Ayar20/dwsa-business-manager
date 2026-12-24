"use server";

import { randomBytes, createHash } from "crypto";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { setSession, type SessionData } from "@/lib/auth/session";
import { requireSuperAdminSession } from "@/lib/auth/require";
import { hashPassword } from "@/app/actions/auth";
import { PLAN_PRICING, normalizePlanTier } from "@/lib/paystack";
import { sendAdminPasswordResetEmail } from "@/lib/email";
import {
  validateReason,
  writePlatformAudit,
  REASON_REQUIRED_ERROR,
  auditUnavailableError,
} from "@/lib/platform-audit";
import type { BusinessType } from "@/types/database";

/**
 * Superadmin platform operations (Group C).
 *
 * Rules enforced here:
 * - Role must be "superadmin" in the signed session AND still superadmin
 *   in the database (env superadmin excepted). Matching SUPERADMIN_EMAIL
 *   alone grants nothing.
 * - Every mutation requires a human reason (>= 8 chars) and writes a
 *   platform_audit_log row, atomically with the change where the change
 *   is SQL. If the audit log is unavailable (migration 22 pending) the
 *   mutation is NOT performed.
 * - Reads never invent numbers: failures throw so the UI can say so.
 * - SaaS licensing/subscription data lives here (superadmin) and in the
 *   store owner's own Billing tab — never in tenant finance/transactions.
 */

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
  /** "none" when the store has no subscription row yet. */
  subscriptionStatus: string;
  planTier: string;
  subscriptionEndsAt: string | null;
  isWaived: boolean;
  referredByCode: string | null;
}

export interface SecurityRateLimitRecord {
  key: string;
  attempts: number;
  lastAttempt: string;
  blockedUntil: string | null;
  isBlocked: boolean;
}

export interface PlatformAuditRecord {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string;
  createdAt: string;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireSuperAdmin(): Promise<SessionData> {
  return requireSuperAdminSession();
}

/** Platform-wide aggregates. Throws on failure instead of inventing data. */
export async function getPlatformOverview(): Promise<PlatformOverviewStats> {
  await requireSuperAdmin();
  const [storesCount, gmvRes, usersCount, productsCount, debtRes, breakdownRes] =
    await Promise.all([
      sql`SELECT COUNT(*)::int AS count FROM public.stores`,
      sql`SELECT
            COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS gmv,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses
          FROM public.transactions`,
      sql`SELECT COUNT(*)::int AS count FROM public.users`,
      sql`SELECT COUNT(*)::int AS count FROM public.products`,
      sql`SELECT COALESCE(SUM(amount_due - amount_paid), 0) AS debt
          FROM public.customer_credits WHERE status != 'settled'`,
      sql`SELECT business_type, COUNT(*)::int AS count
          FROM public.stores GROUP BY business_type ORDER BY count DESC`,
    ]);
  return {
    totalStores: Number(storesCount[0]?.count || 0),
    totalGMV: Number(gmvRes[0]?.gmv || 0),
    totalExpenses: Number(gmvRes[0]?.expenses || 0),
    totalUsers: Number(usersCount[0]?.count || 0),
    totalProducts: Number(productsCount[0]?.count || 0),
    totalOutstandingDebt: Number(debtRes[0]?.debt || 0),
    verticalBreakdown: breakdownRes.map((r) => ({
      type: String(r.business_type),
      count: Number(r.count),
    })),
  };
}

/**
 * Tenant directory: one row per store (earliest owner), honest
 * subscription state ("none" when no row exists), agent attribution shown.
 */
export async function getTenantsDirectory(
  searchTerm?: string
): Promise<TenantStoreSummary[]> {
  await requireSuperAdmin();
  const rows = await sql`
    SELECT
      s.id, s.name, s.business_type, s.currency, s.address, s.phone,
      s.created_at, s.referred_by_code,
      owner.full_name AS owner_name, owner.email AS owner_email,
      COALESCE(p.products_count, 0)::int AS products_count,
      COALESCE(t.transactions_count, 0)::int AS transactions_count,
      COALESCE(t.total_revenue, 0)::numeric AS total_revenue,
      sub.status AS subscription_status,
      sub.plan_tier AS plan_tier,
      sub.trial_ends_at, sub.current_period_end, sub.amount AS sub_amount,
      sub.last_payment_reference
    FROM public.stores s
    LEFT JOIN LATERAL (
      SELECT full_name, email FROM public.users
      WHERE store_id = s.id AND role = 'owner'
      ORDER BY created_at ASC LIMIT 1
    ) owner ON TRUE
    LEFT JOIN public.subscriptions sub ON sub.store_id = s.id
    LEFT JOIN (
      SELECT store_id, COUNT(*) AS products_count
      FROM public.products GROUP BY store_id
    ) p ON p.store_id = s.id
    LEFT JOIN (
      SELECT store_id, COUNT(*) AS transactions_count,
             SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS total_revenue
      FROM public.transactions GROUP BY store_id
    ) t ON t.store_id = s.id
    ORDER BY s.created_at DESC
    LIMIT 500
  `;

  const mapped: TenantStoreSummary[] = rows.map((r) => {
    const subStatus = r.subscription_status ? String(r.subscription_status) : "none";
    const rawEnd = subStatus === "trialing" ? r.trial_ends_at : r.current_period_end;
    const lastRef = String(r.last_payment_reference || "");
    return {
      id: String(r.id),
      name: String(r.name),
      businessType: (r.business_type as BusinessType) || "provision",
      currency: String(r.currency || "NGN"),
      address: (r.address as string) || null,
      phone: (r.phone as string) || null,
      createdAt: r.created_at ? new Date(r.created_at as string).toISOString() : "",
      ownerName: (r.owner_name as string) || "No owner on record",
      ownerEmail: (r.owner_email as string) || "N/A",
      productsCount: Number(r.products_count || 0),
      transactionsCount: Number(r.transactions_count || 0),
      totalRevenue: Number(r.total_revenue || 0),
      subscriptionStatus: subStatus,
      planTier: r.plan_tier ? String(r.plan_tier) : "none",
      subscriptionEndsAt: rawEnd ? new Date(rawEnd as string).toISOString() : null,
      isWaived: lastRef.startsWith("SUPERADMIN_") || (subStatus === "active" && Number(r.sub_amount ?? -1) === 0),
      referredByCode: (r.referred_by_code as string) || null,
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
}

/** Recent rate-limit records. Keys are hashed; no raw emails/IPs stored. */
export async function getSecurityAuditFeed(): Promise<SecurityRateLimitRecord[]> {
  await requireSuperAdmin();
  const rows = await sql`
    SELECT key, attempts, last_attempt, blocked_until
    FROM public.auth_rate_limits
    ORDER BY last_attempt DESC
    LIMIT 50
  `;
  const now = Date.now();
  return rows.map((r) => {
    const blockedUntilStr = r.blocked_until ? String(r.blocked_until) : null;
    return {
      key: String(r.key),
      attempts: Number(r.attempts || 0),
      lastAttempt: r.last_attempt ? new Date(r.last_attempt as string).toISOString() : "",
      blockedUntil: blockedUntilStr,
      isBlocked: blockedUntilStr ? new Date(blockedUntilStr).getTime() > now : false,
    };
  });
}

/** Recent superadmin audit entries (empty with a clear error pre-migration). */
export async function getPlatformAuditFeed(): Promise<PlatformAuditRecord[]> {
  await requireSuperAdmin();
  const rows = await sql`
    SELECT id, actor_email, action, target_type, target_id, reason, created_at
    FROM public.platform_audit_log
    ORDER BY created_at DESC
    LIMIT 50
  `;
  return rows.map((r) => ({
    id: String(r.id),
    actorEmail: String(r.actor_email),
    action: String(r.action),
    targetType: String(r.target_type),
    targetId: r.target_id ? String(r.target_id) : null,
    reason: String(r.reason),
    createdAt: r.created_at ? new Date(r.created_at as string).toISOString() : "",
  }));
}

export async function unblockRateLimitKey(
  key: string,
  reasonInput: string
): Promise<ActionResult<boolean>> {
  const session = await requireSuperAdmin();
  const reason = validateReason(reasonInput);
  if (!reason) return { success: false, error: REASON_REQUIRED_ERROR };
  if (!key) return { success: false, error: "Rate-limit key is required." };
  try {
    await sql`
      WITH deleted AS (
        DELETE FROM public.auth_rate_limits WHERE key = ${key} RETURNING key
      )
      INSERT INTO public.platform_audit_log (
        actor_user_id, actor_email, actor_role, action, target_type, target_id, reason, metadata
      ) VALUES (
        ${session.userId}, ${session.email}, ${session.role},
        'rate_limit.unblock', 'auth_rate_limit', ${key}, ${reason},
        '{}'::JSONB
      )
    `;
    revalidatePath("/admin");
    return { success: true, data: true };
  } catch (err) {
    console.error("[unblockRateLimitKey] Error:", err);
    return { success: false, error: auditUnavailableError(err) };
  }
}

/**
 * Switches the superadmin session into a tenant store for inspection.
 * Reason + audit required; the session is marked as impersonating so
 * billing checkout stays blocked while inspecting.
 */
export async function switchStoreContext(
  targetStoreId: string,
  reasonInput: string
): Promise<ActionResult<boolean>> {
  const session = await requireSuperAdmin();
  const reason = validateReason(reasonInput);
  if (!reason) return { success: false, error: REASON_REQUIRED_ERROR };
  if (!UUID_RE.test(targetStoreId || "")) {
    return { success: false, error: "Invalid store id." };
  }
  try {
    const stores = await sql`
      SELECT id, name, business_type, currency, address, phone, logo_url
      FROM public.stores WHERE id = ${targetStoreId}::UUID LIMIT 1
    `;
    if (stores.length === 0) return { success: false, error: "Target store not found." };
    const targetStore = stores[0];

    await writePlatformAudit(session, {
      action: "tenant.inspect_start",
      targetType: "store",
      targetId: targetStoreId,
      reason,
      metadata: { storeName: String(targetStore.name) },
    });

    await setSession({
      ...session,
      storeId: String(targetStore.id),
      storeName: String(targetStore.name),
      businessType: targetStore.business_type as BusinessType,
      currency: String(targetStore.currency || "NGN"),
      address: (targetStore.address as string) || undefined,
      phone: (targetStore.phone as string) || undefined,
      logoUrl: (targetStore.logo_url as string) || "/icon-192.png",
      impersonatedStoreId: String(targetStore.id),
    });
    revalidatePath("/");
    revalidatePath("/admin");
    return { success: true, data: true };
  } catch (err) {
    console.error("[switchStoreContext] Error:", err);
    return { success: false, error: auditUnavailableError(err) };
  }
}

/** Returns an inspecting superadmin to the unbound platform context. */
export async function exitStoreContext(): Promise<ActionResult<boolean>> {
  const session = await requireSuperAdmin();
  try {
    await writePlatformAudit(session, {
      action: "tenant.inspect_end",
      targetType: "store",
      targetId: session.impersonatedStoreId || session.storeId || null,
      reason: "Superadmin ended tenant inspection and returned to platform context.",
    });
  } catch (err) {
    // Leaving an inspection must never be blocked by the audit write.
    console.error("[exitStoreContext] Audit failed:", err);
  }
  await setSession({
    ...session,
    storeId: "",
    storeName: "DWSA Platform",
    businessType: "provision",
    currency: "NGN",
    address: undefined,
    phone: undefined,
    logoUrl: "/icon-192.png",
    impersonatedStoreId: undefined,
  });
  revalidatePath("/");
  revalidatePath("/admin");
  return { success: true, data: true };
}

/**
 * Provisions a tenant store + owner. The owner sets their own password via
 * an emailed reset link (7 days); no shared/known password is created.
 * The store starts on the standard 7-day Starter trial — any longer or
 * higher-tier access must go through overrideTenantSubscription with its
 * own reason and audit entry.
 */
export async function createTenantStoreAsAdmin(input: {
  storeName: string;
  businessType: string;
  currency: string;
  ownerName: string;
  ownerEmail: string;
  address?: string;
  phone?: string;
  reason: string;
}): Promise<ActionResult<{ storeId: string; userId: string; inviteEmailSent: boolean }>> {
  const session = await requireSuperAdmin();
  const reason = validateReason(input.reason);
  if (!reason) return { success: false, error: REASON_REQUIRED_ERROR };

  const storeName = (input.storeName || "").trim().slice(0, 120);
  const ownerName = (input.ownerName || "").trim().slice(0, 120);
  const ownerEmail = (input.ownerEmail || "").toLowerCase().trim();
  const businessType = (input.businessType || "provision").trim().slice(0, 80) || "provision";
  const currency = ["NGN", "GHS", "KES", "USD"].includes((input.currency || "NGN").toUpperCase())
    ? (input.currency || "NGN").toUpperCase()
    : "NGN";
  if (!storeName || !ownerName || !EMAIL_RE.test(ownerEmail)) {
    return { success: false, error: "Store name, owner name and a valid owner email are required." };
  }

  try {
    const existing = await sql`
      SELECT id FROM public.users WHERE LOWER(email) = ${ownerEmail} LIMIT 1
    `;
    if (existing.length > 0) {
      return { success: false, error: "A user with this email address already exists." };
    }

    // Unguessable placeholder hash; the owner replaces it via the invite link.
    const placeholderHash = await hashPassword(randomBytes(32).toString("hex"));
    const inviteToken = randomBytes(32).toString("hex");
    const inviteTokenHash = createHash("sha256").update(inviteToken).digest("hex");

    const rows = await sql`
      WITH new_store AS (
        INSERT INTO public.stores (name, business_type, currency, address, phone)
        VALUES (${storeName}, ${businessType}, ${currency},
                ${input.address?.trim().slice(0, 300) || null},
                ${input.phone?.trim().slice(0, 40) || null})
        RETURNING id
      ), new_owner AS (
        INSERT INTO public.users (
          store_id, email, password_hash, full_name, role,
          email_verified, password_reset_token, password_reset_expires
        )
        SELECT id, ${ownerEmail}, ${placeholderHash}, ${ownerName}, 'owner',
               FALSE, ${inviteTokenHash}, NOW() + INTERVAL '7 days'
        FROM new_store
        RETURNING id, store_id
      ), membership AS (
        INSERT INTO public.store_members (user_id, store_id, role)
        SELECT id, store_id, 'owner' FROM new_owner
        ON CONFLICT (user_id, store_id) DO NOTHING
        RETURNING user_id
      ), trial AS (
        INSERT INTO public.subscriptions (
          store_id, plan_tier, status, interval, amount, currency,
          trial_ends_at, current_period_end
        )
        SELECT store_id, 'starter', 'trialing', 'monthly',
               ${PLAN_PRICING.starter.monthly}, 'NGN',
               NOW() + INTERVAL '7 days', NOW() + INTERVAL '7 days'
        FROM new_owner
        ON CONFLICT (store_id) DO NOTHING
        RETURNING store_id
      ), audit AS (
        INSERT INTO public.platform_audit_log (
          actor_user_id, actor_email, actor_role, action, target_type, target_id, reason, metadata
        )
        SELECT ${session.userId}, ${session.email}, ${session.role},
               'tenant.provision', 'store', store_id::TEXT, ${reason},
               ${JSON.stringify({ storeName, ownerEmail, plan: "starter-trial-7d" })}::JSONB
        FROM new_owner
        RETURNING id
      )
      SELECT store_id, id AS user_id FROM new_owner
    `;
    const storeId = String(rows[0].store_id);
    const userId = String(rows[0].user_id);

    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz").replace(/\/$/, "");
    const mailRes = await sendAdminPasswordResetEmail(
      ownerEmail,
      ownerName,
      `${baseUrl}/reset-password?token=${inviteToken}`
    ).catch(() => ({ success: false, error: "Email delivery error" }));

    revalidatePath("/admin");
    return {
      success: true,
      data: { storeId, userId, inviteEmailSent: mailRes.success },
      error: mailRes.success
        ? undefined
        : "Store created on a 7-day Starter trial, but the owner invite email could not be sent. Ask the owner to use “Forgot password” with their email, or check the email service configuration.",
    };
  } catch (err) {
    console.error("[createTenantStoreAsAdmin] Error:", err);
    const message = err instanceof Error ? err.message : "";
    if (/duplicate key|unique/i.test(message)) {
      return { success: false, error: "A user with this email address already exists." };
    }
    return { success: false, error: auditUnavailableError(err) };
  }
}

export type SubscriptionOverrideMode =
  | "waive_30d"
  | "waive_1y"
  | "waive_lifetime"
  | "extend_trial_7d"
  | "revoke";

const OVERRIDE_MODES: SubscriptionOverrideMode[] = [
  "waive_30d", "waive_1y", "waive_lifetime", "extend_trial_7d", "revoke",
];

/**
 * Waives/extends/revokes a tenant subscription. Reason + audit required,
 * applied atomically. The previous subscription state is captured in the
 * audit metadata; last_payment_reference is left untouched so the payment
 * trail is never overwritten by an override.
 */
export async function overrideTenantSubscription(input: {
  storeId: string;
  mode: SubscriptionOverrideMode;
  planTier: "starter" | "growth" | "enterprise";
  reason: string;
}): Promise<ActionResult<boolean>> {
  const session = await requireSuperAdmin();
  const reason = validateReason(input.reason);
  if (!reason) return { success: false, error: REASON_REQUIRED_ERROR };
  if (!UUID_RE.test(input.storeId || "")) return { success: false, error: "Invalid store id." };
  if (!OVERRIDE_MODES.includes(input.mode)) return { success: false, error: "Invalid override mode." };
  const planTier = normalizePlanTier(input.planTier);
  if (!planTier) return { success: false, error: "Invalid plan tier." };

  const statusMap: Record<SubscriptionOverrideMode, string> = {
    waive_30d: "active",
    waive_1y: "active",
    waive_lifetime: "active",
    extend_trial_7d: "trialing",
    revoke: "cancelled",
  };
  const daysMap: Record<SubscriptionOverrideMode, number> = {
    waive_30d: 30,
    waive_1y: 365,
    waive_lifetime: 36500,
    extend_trial_7d: 7,
    revoke: -1,
  };
  const nextStatus = statusMap[input.mode];
  const endDate = new Date(Date.now() + daysMap[input.mode] * 86400000).toISOString();
  const interval = input.mode === "waive_1y" || input.mode === "waive_lifetime" ? "annually" : "monthly";

  try {
    const stores = await sql`
      SELECT id FROM public.stores WHERE id = ${input.storeId}::UUID LIMIT 1
    `;
    if (stores.length === 0) return { success: false, error: "Target store not found." };

    const previousRows = await sql`
      SELECT plan_tier, status, current_period_end, amount
      FROM public.subscriptions WHERE store_id = ${input.storeId}::UUID LIMIT 1
    `;
    const previous = previousRows[0]
      ? {
          planTier: String(previousRows[0].plan_tier),
          status: String(previousRows[0].status),
          currentPeriodEnd: previousRows[0].current_period_end
            ? new Date(previousRows[0].current_period_end as string).toISOString()
            : null,
          amount: Number(previousRows[0].amount || 0),
        }
      : null;

    await sql`
      WITH upserted AS (
        INSERT INTO public.subscriptions (
          store_id, plan_tier, status, interval, amount, currency,
          trial_ends_at, current_period_start, current_period_end, updated_at
        ) VALUES (
          ${input.storeId}::UUID, ${planTier}, ${nextStatus}, ${interval},
          0, 'NGN', ${endDate}::TIMESTAMPTZ, NOW(), ${endDate}::TIMESTAMPTZ, NOW()
        )
        ON CONFLICT (store_id) DO UPDATE SET
          plan_tier = EXCLUDED.plan_tier,
          status = EXCLUDED.status,
          interval = EXCLUDED.interval,
          amount = 0,
          trial_ends_at = CASE
            WHEN EXCLUDED.status = 'trialing'
              THEN GREATEST(subscriptions.trial_ends_at, EXCLUDED.trial_ends_at)
            ELSE subscriptions.trial_ends_at END,
          current_period_start = CASE
            WHEN EXCLUDED.status = 'trialing' THEN subscriptions.current_period_start
            ELSE NOW() END,
          current_period_end = CASE
            WHEN EXCLUDED.status = 'trialing'
              THEN GREATEST(subscriptions.current_period_end, EXCLUDED.current_period_end)
            ELSE EXCLUDED.current_period_end END,
          updated_at = NOW()
        RETURNING store_id
      )
      INSERT INTO public.platform_audit_log (
        actor_user_id, actor_email, actor_role, action, target_type, target_id, reason, metadata
      ) VALUES (
        ${session.userId}, ${session.email}, ${session.role},
        ${`subscription.override.${input.mode}`}, 'store', ${input.storeId}, ${reason},
        ${JSON.stringify({ planTier, nextStatus, endDate, previous })}::JSONB
      )
    `;
    revalidatePath("/admin");
    revalidatePath("/");
    revalidatePath("/settings");
    return { success: true, data: true };
  } catch (err) {
    console.error("[overrideTenantSubscription] Error:", err);
    return { success: false, error: auditUnavailableError(err) };
  }
}
