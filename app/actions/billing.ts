"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import {
  initializeTransaction,
  verifyTransaction,
  PLAN_PRICING,
} from "@/lib/paystack";
import type { Subscription, PlanTier, SubscriptionInterval } from "@/types/database";

export interface SubscriptionViewData {
  subscription: Subscription | null;
  isTrial: boolean;
  trialDaysLeft: number;
  isExpired: boolean;
  isActive: boolean;
  canAccessFeatures: boolean;
}

/**
 * Retrieves the subscription and billing telemetry for the currently logged-in store.
 */
export async function getStoreSubscription(): Promise<SubscriptionViewData> {
  const session = await getSession();
  if (!session?.storeId) {
    throw new Error("Unauthorized: Active store session required.");
  }

  // Bypass RLS safely via direct storeId constraint
  const rows = await sql`
    SELECT 
      id,
      store_id,
      plan_tier,
      status,
      interval,
      amount,
      currency,
      paystack_customer_code,
      paystack_subscription_code,
      paystack_plan_code,
      paystack_email_token,
      last_payment_reference,
      trial_ends_at,
      current_period_start,
      current_period_end,
      created_at,
      updated_at
    FROM public.subscriptions
    WHERE store_id = ${session.storeId}
    LIMIT 1
  `;

  if (rows.length === 0) {
    // If no record exists yet, automatically create a 7-day starter trial
    const inserted = await sql`
      INSERT INTO public.subscriptions (
        store_id, plan_tier, status, interval, amount, currency, trial_ends_at, current_period_end
      ) VALUES (
        ${session.storeId}, 'starter', 'trialing', 'monthly', 4500.00, 'NGN',
        NOW() + INTERVAL '7 days', NOW() + INTERVAL '7 days'
      )
      RETURNING *
    `;
    const sub = inserted[0] as unknown as Subscription;
    return computeSubscriptionView(sub);
  }

  const sub = rows[0] as unknown as Subscription;
  return computeSubscriptionView(sub);
}

function computeSubscriptionView(sub: Subscription): SubscriptionViewData {
  const now = new Date();
  const trialEnds = new Date(sub.trial_ends_at);
  const periodEnds = new Date(sub.current_period_end);

  const isTrial = sub.status === "trialing";
  const trialDiffMs = trialEnds.getTime() - now.getTime();
  const rawDaysLeft = Math.max(0, Math.ceil(trialDiffMs / (1000 * 60 * 60 * 24)));
  // Free trial period is strictly 7 days max
  const trialDaysLeft = isTrial ? Math.min(rawDaysLeft, 7) : rawDaysLeft;

  const periodDiffMs = periodEnds.getTime() - now.getTime();
  const periodDaysLeft = Math.max(0, Math.ceil(periodDiffMs / (1000 * 60 * 60 * 24)));

  const isExpired =
    (isTrial && trialDaysLeft <= 0) ||
    (sub.status === "past_due") ||
    (sub.status === "cancelled") ||
    (!isTrial && periodDaysLeft <= 0);

  const isActive = sub.status === "active" && periodDaysLeft > 0;
  const canAccessFeatures = !isExpired;

  return {
    subscription: sub,
    isTrial,
    trialDaysLeft,
    isExpired,
    isActive,
    canAccessFeatures,
  };
}

/**
 * Initializes a Paystack checkout session for the store owner.
 */
export async function initializeSubscriptionCheckout(
  planTier: PlanTier,
  interval: SubscriptionInterval
): Promise<{ success: boolean; authorizationUrl?: string; reference?: string; error?: string }> {
  const session = await getSession();
  if (!session?.storeId || !session?.userId) {
    return { success: false, error: "Please log in to upgrade your subscription." };
  }

  if (session.role !== "owner" && session.role !== "superadmin") {
    return { success: false, error: "Only the store owner can manage billing and subscriptions." };
  }

  const pricing = PLAN_PRICING[planTier as keyof typeof PLAN_PRICING];
  if (!pricing) {
    return { success: false, error: "Invalid plan selected." };
  }

  const amountNaira = interval === "annually" ? pricing.annually : pricing.monthly;
  const amountKobo = amountNaira * 100;

  // Build the return URL to bring user back to Settings -> Billing tab
  const appBaseUrl =
    process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";
  const callbackUrl = `${appBaseUrl}/settings?tab=billing&verify=true`;

  const response = await initializeTransaction({
    email: session.email,
    amountKobo,
    currency: session.currency || "NGN",
    callbackUrl,
    metadata: {
      store_id: session.storeId,
      store_name: session.storeName,
      plan_tier: planTier,
      interval,
      user_id: session.userId,
    },
  });

  if (!response.status || !response.data?.authorization_url) {
    return {
      success: false,
      error: response.message || "Failed to initialize Paystack checkout.",
    };
  }

  return {
    success: true,
    authorizationUrl: response.data.authorization_url,
    reference: response.data.reference,
  };
}

/**
 * Verifies Paystack reference and activates the store's subscription.
 */
export async function verifyAndActivateSubscription(
  reference: string
): Promise<{ success: boolean; error?: string }> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized session." };
  }

  try {
    const verification = await verifyTransaction(reference);

    if (!verification.status || verification.data?.status !== "success") {
      return {
        success: false,
        error: "Payment verification failed or was not completed.",
      };
    }

    const paystackData = verification.data;
    const metadata = paystackData.metadata;

    // Strict Multi-Tenant Binding: Verify payment metadata matches the calling store
    if (metadata?.store_id && metadata.store_id !== session.storeId) {
      console.warn(
        `[verifyAndActivateSubscription] Store ID mismatch: metadata=${metadata.store_id}, session=${session.storeId}`
      );
      return {
        success: false,
        error: "This payment reference does not belong to your store account.",
      };
    }

    // Replay Protection: Ensure reference has not been redeemed by a different store
    const existingRef = await sql`
      SELECT store_id FROM public.subscriptions
      WHERE last_payment_reference = ${reference} AND store_id != ${session.storeId}
      LIMIT 1
    `;
    if (existingRef.length > 0) {
      return {
        success: false,
        error: "This payment reference has already been activated for another account.",
      };
    }

    const planTier: PlanTier = (metadata?.plan_tier as PlanTier) || "starter";
    const interval: SubscriptionInterval = (metadata?.interval as SubscriptionInterval) || "monthly";
    const amount = Number(paystackData.amount) / 100;
    const customerCode = paystackData.customer?.customer_code || null;

    await sql`
      INSERT INTO public.subscriptions (
        store_id,
        plan_tier,
        status,
        interval,
        amount,
        currency,
        paystack_customer_code,
        last_payment_reference,
        current_period_start,
        current_period_end,
        updated_at
      ) VALUES (
        ${session.storeId},
        ${planTier},
        'active',
        ${interval},
        ${amount},
        ${paystackData.currency || "NGN"},
        ${customerCode},
        ${reference},
        NOW(),
        CASE WHEN ${interval} = 'annually' THEN NOW() + INTERVAL '1 year' ELSE NOW() + INTERVAL '1 month' END,
        NOW()
      )
      ON CONFLICT (store_id) DO UPDATE SET
        plan_tier = EXCLUDED.plan_tier,
        status = 'active',
        interval = EXCLUDED.interval,
        amount = EXCLUDED.amount,
        currency = EXCLUDED.currency,
        paystack_customer_code = COALESCE(EXCLUDED.paystack_customer_code, subscriptions.paystack_customer_code),
        last_payment_reference = EXCLUDED.last_payment_reference,
        current_period_start = NOW(),
        current_period_end = CASE WHEN ${interval} = 'annually' THEN NOW() + INTERVAL '1 year' ELSE NOW() + INTERVAL '1 month' END,
        updated_at = NOW();
    `;

    revalidatePath("/settings");
    revalidatePath("/");
    revalidatePath("/admin");

    return { success: true };
  } catch (err) {
    console.error("[verifyAndActivateSubscription] Error:", err);
    return {
      success: false,
      error: "An unexpected error occurred while activating your subscription.",
    };
  }
}
