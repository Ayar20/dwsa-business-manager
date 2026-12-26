"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { assertCurrentSession } from "@/lib/auth/require";
import {
  getClientIp,
  checkRateLimit,
  recordAttempt,
  rateLimitKey,
} from "@/lib/auth/rate-limit";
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

export interface StoreSubscriptionView extends SubscriptionViewData {
  /** Only the store owner manages billing; staff see status only. */
  canManageBilling: boolean;
  viewerRole: string;
}

/**
 * Subscription governing the signed-in store. Paystack tokens/codes are
 * stripped before anything reaches the browser. SaaS licensing figures
 * (other tenants, commissions) are superadmin-only and never appear here
 * or in tenant finance.
 */
export async function getStoreSubscription(): Promise<StoreSubscriptionView | null> {
  const session = await getSession();
  if (!session?.storeId) {
    // Platform superadmin sessions have no store; that is not an error.
    return null;
  }
  const view = await getSubscriptionViewForStore(session.storeId);
  const subscription = view.subscription
    ? {
        ...view.subscription,
        paystack_customer_code: null,
        paystack_subscription_code: null,
        paystack_plan_code: null,
        paystack_email_token: null,
      }
    : null;
  return {
    ...view,
    subscription,
    canManageBilling: session.role === "owner" && !session.impersonatedStoreId,
    viewerRole: session.role,
  };
}

export interface CheckoutOptions {
  /** Independent Sales Executive code, when an agent sold this deal. */
  agentCode?: string;
  /** Add the one-time onboarding & training fee (annual plans only). */
  includeOnboarding?: boolean;
}

/**
 * Initializes Paystack checkout. Amount is computed server-side from
 * PLAN_PRICING (+ one-time onboarding for agent-sold annual) in NGN.
 *
 * Agent attribution is preserved: if the store registered with an agent
 * code and none is entered at checkout, the stored code is used. An
 * agent-sold annual plan always includes onboarding on the first annual
 * payment and never charges it twice. Unknown agent codes are rejected
 * before payment, not after.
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
  if (session.role !== "owner" || session.impersonatedStoreId) {
    return {
      success: false,
      error: "Only the store owner can manage billing and subscriptions.",
    };
  }
  try {
    await assertCurrentSession(session);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Please sign in again." };
  }

  const tier = normalizePlanTier(planTier);
  if (!tier) return { success: false, error: "Invalid plan selected." };
  if (interval !== "monthly" && interval !== "annually") {
    return { success: false, error: "Invalid billing interval." };
  }

  const billingStoreId = await resolveBillingStoreId(session.storeId);

  // Resolve agent attribution: entered code wins, else the code stored on
  // the store at registration.
  const enteredCode = options?.agentCode?.trim().toUpperCase().slice(0, 100) || null;
  let agentCode: string | null = enteredCode;
  let storeAttribution: string | null = null;
  try {
    const storeRows = await sql`
      SELECT referred_by_code FROM public.stores
      WHERE id = ${billingStoreId}::UUID LIMIT 1
    `;
    storeAttribution = storeRows[0]?.referred_by_code
      ? String(storeRows[0].referred_by_code).toUpperCase()
      : null;
    if (!agentCode) agentCode = storeAttribution;
    if (agentCode) {
      const agentRows = await sql`
        SELECT referral_code FROM public.referral_agents
        WHERE UPPER(referral_code) = ${agentCode} AND is_active = true
        LIMIT 1
      `;
      const recognised =
        agentRows.length > 0 || (storeAttribution !== null && storeAttribution === agentCode);
      if (!recognised) {
        return {
          success: false,
          error: "That agent code was not recognised. Check the code with your agent, or clear it to continue without one.",
        };
      }
      if (agentRows.length > 0) agentCode = String(agentRows[0].referral_code);
    }
  } catch (err) {
    console.error("[initializeSubscriptionCheckout] Attribution lookup failed:", err);
    return { success: false, error: "Unable to start checkout right now. Please try again." };
  }

  // Onboarding: one-time, annual only, mandatory on the first agent-sold
  // annual payment, never charged again after that.
  let includeOnboarding = Boolean(options?.includeOnboarding);
  if (includeOnboarding && interval !== "annually") {
    return {
      success: false,
      error: "Onboarding & training is available on annual plans. Please select annual billing.",
    };
  }
  if (interval === "annually" && agentCode) {
    const priorAgentAnnual = await sql`
      SELECT id FROM public.subscription_payments
      WHERE store_id = ${billingStoreId}::UUID
        AND sale_type = 'agent_annual' AND status = 'success'
      LIMIT 1
    `;
    includeOnboarding = priorAgentAnnual.length === 0;
  } else if (interval !== "annually") {
    includeOnboarding = false;
  }

  const saleType = includeOnboarding ? "agent_annual" : "self_serve";
  const onboardingFeeNaira = includeOnboarding ? ONBOARDING_FEES[tier] : 0;
  const planNaira =
    interval === "annually" ? PLAN_PRICING[tier].annually : PLAN_PRICING[tier].monthly;
  const amountKobo = (planNaira + onboardingFeeNaira) * 100;

  const appBaseUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz"
  ).replace(/\/$/, "");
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
      agent_code: agentCode || undefined,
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
 * Verifies a Paystack reference on return from checkout and activates via
 * the shared path (type/amount/currency checks + ledger idempotency).
 * Owner-only. Re-verifying a processed reference is a no-op success; a
 * failed/abandoned payment changes nothing and says so.
 */
export async function verifyAndActivateSubscription(
  reference: string
): Promise<{ success: boolean; alreadyProcessed?: boolean; error?: string }> {
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized session." };
  if (session.role !== "owner" || session.impersonatedStoreId) {
    return { success: false, error: "Only the store owner can manage billing and subscriptions." };
  }
  const cleanReference = (reference || "").trim().slice(0, 100);
  if (!cleanReference) return { success: false, error: "Missing payment reference." };

  const clientIp = await getClientIp();
  const limitKey = rateLimitKey("billing-verify", clientIp, session.userId);
  const limit = await checkRateLimit(limitKey, 20, 15, 15);
  if (!limit.allowed) {
    return { success: false, error: "Too many verification attempts. Please wait a few minutes." };
  }
  await recordAttempt(limitKey, 20, 15, 15);

  try {
    await assertCurrentSession(session);
    const verification = await verifyTransaction(cleanReference);
    if (!verification.status || !verification.data) {
      return {
        success: false,
        error:
          verification.message ||
          "We could not confirm this payment with Paystack yet. If you were charged, wait a minute and refresh — do not pay again.",
      };
    }
    if (verification.data.status !== "success") {
      return {
        success: false,
        error: `Paystack reports this payment as "${verification.data.status}", so your plan was not changed. If you were charged, contact DWSA support with reference ${cleanReference}.`,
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
      error:
        err instanceof Error && /sign in again|role has changed/.test(err.message)
          ? err.message
          : "An unexpected error occurred while activating your subscription. If you were charged, do not pay again — contact DWSA support with your payment reference.",
    };
  }
}
