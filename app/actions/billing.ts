"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import {
  initializeTransaction,
  verifyTransaction,
  PLAN_PRICING,
  ONBOARDING_FEES,
  normalizePlanTier,
} from "@/lib/paystack";
import {
  getSubscriptionViewForStore,
  resolveBillingStoreId,
  type SubscriptionViewData,
} from "@/lib/subscription";
import { activateSubscriptionPayment } from "@/lib/subscription-activation";
import type { PlanTier, SubscriptionInterval } from "@/types/database";

export type { SubscriptionViewData };

/**
 * Retrieves the subscription governing the currently logged-in store.
 * Branches resolve to the owner's primary-store subscription; a trial is
 * only ever auto-created on the primary store.
 */
export async function getStoreSubscription(): Promise<SubscriptionViewData> {
  const session = await getSession();
  if (!session?.storeId) {
    throw new Error("Unauthorized: Active store session required.");
  }
  return getSubscriptionViewForStore(session.storeId);
}

export interface CheckoutOptions {
  /** Independent Sales Executive code, when an agent sold this deal. */
  agentCode?: string;
  /** Add the one-time onboarding & training fee (annual plans only). */
  includeOnboarding?: boolean;
}

/**
 * Initializes a Paystack checkout session for the store owner.
 * Amount is computed server-side from PLAN_PRICING (+ onboarding fee for
 * agent-sold annual deals) and always charged in NGN.
 */
export async function initializeSubscriptionCheckout(
  planTier: PlanTier,
  interval: SubscriptionInterval,
  options?: CheckoutOptions
): Promise<{ success: boolean; authorizationUrl?: string; reference?: string; error?: string }> {
  const session = await getSession();
  if (!session?.storeId || !session?.userId) {
    return { success: false, error: "Please log in to upgrade your subscription." };
  }
  if (session.role !== "owner" && session.role !== "superadmin") {
    return { success: false, error: "Only the store owner can manage billing and subscriptions." };
  }

  const tier = normalizePlanTier(planTier);
  if (!tier) {
    return { success: false, error: "Invalid plan selected." };
  }
  if (interval !== "monthly" && interval !== "annually") {
    return { success: false, error: "Invalid billing interval." };
  }

  const agentCode = options?.agentCode?.trim().toUpperCase().slice(0, 100) || undefined;
  const includeOnboarding = Boolean(options?.includeOnboarding);
  if (includeOnboarding && interval !== "annually") {
    return {
      success: false,
      error: "Onboarding & training is available on annual plans. Please select annual billing.",
    };
  }
  const saleType = includeOnboarding ? "agent_annual" : "self_serve";
  const onboardingFeeNaira = includeOnboarding ? ONBOARDING_FEES[tier] : 0;
  const planNaira =
    interval === "annually" ? PLAN_PRICING[tier].annually : PLAN_PRICING[tier].monthly;
  const amountKobo = (planNaira + onboardingFeeNaira) * 100;

  // Bind payment to the billing (primary) store so branches share one plan.
  const billingStoreId = await resolveBillingStoreId(session.storeId);

  const appBaseUrl =
    process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";
  const callbackUrl = `${appBaseUrl}/settings?tab=billing&verify=true`;

  const response = await initializeTransaction({
    email: session.email,
    amountKobo,
    currency: "NGN",
    callbackUrl,
    metadata: {
      type: "subscription",
      store_id: billingStoreId,
      store_name: session.storeName,
      plan_tier: tier,
      interval,
      user_id: session.userId,
      sale_type: saleType,
      agent_code: agentCode,
      onboarding_fee: onboardingFeeNaira,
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
 * Verifies a Paystack reference and activates the subscription through the
 * shared activation path (type/amount/currency checks + ledger idempotency).
 * Owner-only. Re-verifying an already-processed reference is a no-op success.
 */
export async function verifyAndActivateSubscription(
  reference: string
): Promise<{ success: boolean; alreadyProcessed?: boolean; error?: string }> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized session." };
  }
  if (session.role !== "owner" && session.role !== "superadmin") {
    return { success: false, error: "Only the store owner can manage billing and subscriptions." };
  }
  if (!reference?.trim()) {
    return { success: false, error: "Missing payment reference." };
  }

  try {
    const verification = await verifyTransaction(reference.trim());
    if (!verification.status || !verification.data) {
      return {
        success: false,
        error: verification.message || "Payment verification failed.",
      };
    }

    const result = await activateSubscriptionPayment(verification.data, {
      expectedStoreId: session.storeId,
    });
    if (!result.success) return result;

    revalidatePath("/settings");
    revalidatePath("/");
    revalidatePath("/admin");
    return result;
  } catch (err) {
    console.error("[verifyAndActivateSubscription] Error:", err);
    return {
      success: false,
      error: "An unexpected error occurred while activating your subscription.",
    };
  }
}
