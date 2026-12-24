import { sql } from "@/lib/db";
import { PLAN_PRICING } from "@/lib/paystack";
import { getSession, type SessionData } from "@/lib/auth/session";
import type { Subscription } from "@/types/database";

/**
 * Subscription resolution, view computation, and server-side expiry guard.
 *
 * Billing model: one subscription per owner, held on the owner's primary
 * store (the earliest-created store where the user is an 'owner' member).
 * Branches inherit the primary store's subscription — a branch never gets
 * its own trial. This closes the branch-creation billing bypass.
 */

/** Grace after a PAID period ends (not after the free trial). */
export const GRACE_PERIOD_DAYS = 3;

export interface SubscriptionViewData {
  subscription: Subscription | null;
  /** Store that actually holds the subscription (primary store). */
  billingStoreId: string;
  isTrial: boolean;
  trialDaysLeft: number;
  isExpired: boolean;
  isActive: boolean;
  canAccessFeatures: boolean;
  isInGracePeriod: boolean;
  graceDaysLeft: number;
  /** When access ends (trial or paid period end), ISO string if known. */
  accessEndsAt: string | null;
}

/**
 * Resolves the store whose subscription governs `storeId`.
 * Finds an owner of the given store, then that owner's earliest-created
 * owner store. Falls back to the store itself when no owner membership
 * exists (legacy/demo rows).
 */
export async function resolveBillingStoreId(storeId: string): Promise<string> {
  try {
    const rows = await sql`
      SELECT primary_store.id AS billing_store_id
      FROM public.store_members branch_owner
      JOIN public.store_members owner_stores
        ON owner_stores.user_id = branch_owner.user_id
       AND owner_stores.role = 'owner'
      JOIN public.stores primary_store
        ON primary_store.id = owner_stores.store_id
      WHERE branch_owner.store_id = ${storeId}::UUID
        AND branch_owner.role = 'owner'
      ORDER BY primary_store.created_at ASC, primary_store.id ASC
      LIMIT 1
    `;
    if (rows.length > 0) return String(rows[0].billing_store_id);

    // Legacy fallback: owner user row points at the primary store.
    const ownerRows = await sql`
      SELECT store_id FROM public.users
      WHERE store_id = ${storeId}::UUID AND role = 'owner'
      ORDER BY created_at ASC
      LIMIT 1
    `;
    if (ownerRows.length > 0) return String(ownerRows[0].store_id);
  } catch (err) {
    console.warn("[resolveBillingStoreId] Falling back to store itself:", err);
  }
  return storeId;
}

async function fetchSubscriptionRow(billingStoreId: string) {
  const rows = await sql`
    SELECT
      id, store_id, plan_tier, status, interval, amount, currency,
      paystack_customer_code, paystack_subscription_code, paystack_plan_code,
      paystack_email_token, last_payment_reference, trial_ends_at,
      current_period_start, current_period_end, created_at, updated_at
    FROM public.subscriptions
    WHERE store_id = ${billingStoreId}::UUID
    LIMIT 1
  `;
  return rows.length > 0 ? (rows[0] as unknown as Subscription) : null;
}

/**
 * Returns the governing subscription for a store. A 7-day starter trial is
 * auto-created only on the primary (billing) store when none exists —
 * never per branch.
 */
export async function getSubscriptionViewForStore(
  storeId: string
): Promise<SubscriptionViewData> {
  const billingStoreId = await resolveBillingStoreId(storeId);
  let sub = await fetchSubscriptionRow(billingStoreId);

  if (!sub) {
    // Anchor an auto-created trial to the store's creation date so a
    // missing/deleted subscription row can never mint a fresh 7 days.
    const inserted = await sql`
      INSERT INTO public.subscriptions (
        store_id, plan_tier, status, interval, amount, currency, trial_ends_at, current_period_end
      )
      SELECT id, 'starter', 'trialing', 'monthly',
             ${PLAN_PRICING.starter.monthly}, 'NGN',
             created_at + INTERVAL '7 days', created_at + INTERVAL '7 days'
      FROM public.stores WHERE id = ${billingStoreId}::UUID
      ON CONFLICT (store_id) DO NOTHING
      RETURNING *
    `;
    sub =
      inserted.length > 0
        ? (inserted[0] as unknown as Subscription)
        : await fetchSubscriptionRow(billingStoreId);
  }

  return computeSubscriptionView(sub, billingStoreId);
}

export function computeSubscriptionView(
  sub: Subscription | null,
  billingStoreId: string
): SubscriptionViewData {
  if (!sub) {
    return {
      subscription: null,
      billingStoreId,
      isTrial: false,
      trialDaysLeft: 0,
      isExpired: true,
      isActive: false,
      canAccessFeatures: false,
      isInGracePeriod: false,
      graceDaysLeft: 0,
      accessEndsAt: null,
    };
  }

  const now = Date.now();
  const dayMs = 1000 * 60 * 60 * 24;
  const isTrial = sub.status === "trialing";
  const trialEnds = new Date(sub.trial_ends_at).getTime();
  const periodEnds = new Date(sub.current_period_end).getTime();

  const trialDaysLeft = isTrial
    ? Math.min(7, Math.max(0, Math.ceil((trialEnds - now) / dayMs)))
    : Math.max(0, Math.ceil((trialEnds - now) / dayMs));

  // Access runs to the later of trial end / period end (stacked renewals
  // extend period end beyond trial end; admin trial extensions move both).
  const accessEnds = Math.max(periodEnds, isTrial ? trialEnds : 0);
  const graceEnds = accessEnds + GRACE_PERIOD_DAYS * dayMs;

  // Only trialing/active (and past_due inside its paid period or grace)
  // grant access. Cancelled, suspended or unknown statuses never do,
  // even if a future period end is still on the row.
  const knownStatus =
    isTrial || sub.status === "active" || sub.status === "past_due";
  const withinPeriod = knownStatus && now <= accessEnds;
  const isInGracePeriod =
    (sub.status === "active" || sub.status === "past_due") &&
    !withinPeriod &&
    now <= graceEnds;
  const graceDaysLeft = isInGracePeriod
    ? Math.max(0, Math.ceil((graceEnds - now) / dayMs))
    : 0;

  const isExpired = !withinPeriod && !isInGracePeriod;
  const isActive = withinPeriod && !isTrial;

  return {
    subscription: sub,
    billingStoreId,
    isTrial,
    trialDaysLeft,
    isExpired,
    isActive,
    canAccessFeatures: !isExpired,
    isInGracePeriod,
    graceDaysLeft,
    accessEndsAt: Number.isFinite(accessEnds)
      ? new Date(accessEnds).toISOString()
      : null,
  };
}

export class SubscriptionExpiredError extends Error {
  constructor() {
    super(
      "Your DWSA Business Manager subscription has expired. Please renew in Settings > Billing to continue. Your business data is safe."
    );
    this.name = "SubscriptionExpiredError";
  }
}

/**
 * Server-side expiry guard for mutating actions. Allows active/trialing
 * stores and stores inside the 3-day grace period; throws
 * SubscriptionExpiredError beyond grace or when cancelled.
 * Superadmin sessions bypass (platform operations).
 */
export async function requireActiveSubscription(
  session: SessionData
): Promise<SubscriptionViewData> {
  if (session.role === "superadmin") {
    return {
      subscription: null,
      billingStoreId: session.storeId,
      isTrial: false,
      trialDaysLeft: 0,
      isExpired: false,
      isActive: true,
      canAccessFeatures: true,
      isInGracePeriod: false,
      graceDaysLeft: 0,
      accessEndsAt: null,
    };
  }
  const view = await getSubscriptionViewForStore(session.storeId);
  if (!view.canAccessFeatures) {
    throw new SubscriptionExpiredError();
  }
  return view;
}

/**
 * Convenience guard for server actions: returns an error message when the
 * current session's subscription blocks mutations, otherwise null.
 * Unauthenticated sessions return null so each action's own auth check
 * produces its existing error.
 */
export async function checkActiveSubscription(): Promise<string | null> {
  const session = await getSession();
  if (!session?.storeId) return null;
  try {
    await requireActiveSubscription(session);
    return null;
  } catch (err) {
    if (err instanceof SubscriptionExpiredError) return err.message;
    throw err;
  }
}
