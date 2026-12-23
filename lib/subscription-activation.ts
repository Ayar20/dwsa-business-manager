import { sql } from "@/lib/db";
import {
  PLAN_PRICING,
  ONBOARDING_FEES,
  normalizePlanTier,
  expectedSubscriptionAmountKobo,
} from "@/lib/paystack";
import { resolveBillingStoreId } from "@/lib/subscription";

/**
 * Shared subscription activation for the verify action and the Paystack
 * webhook. This is the ONLY path that extends a subscription from a payment.
 *
 * Integrity rules (P0 fixes):
 * - Transaction must be successful, currency NGN, metadata.type ===
 *   'subscription' (POS/debt payments can never activate a plan).
 * - Amount must exactly equal the server-side expected price for the
 *   tier/interval/sale type (annual + onboarding fee for agent_annual).
 * - The payments ledger (unique reference) is inserted first; a conflict
 *   means the reference was already processed — return without extending.
 *   Replays, duplicate webhooks, and verify-after-webhook are no-ops.
 * - Period extension stacks from GREATEST(current_period_end, NOW()), so
 *   early renewals and trial conversions keep remaining paid/trial days.
 *
 * Agent commission (pending, reconciled/paid via SalesHub):
 * - First agent_annual purchase for a store+agent: 40% of first total
 *   payment (annual + onboarding).
 * - Later agent-attributed payments within 12 months of the first agent
 *   payment: 5% of the subscription amount (excluding onboarding).
 */

export interface PaystackTransactionData {
  status: string;
  reference: string;
  amount: number; // kobo
  currency: string;
  paid_at?: string;
  customer?: { customer_code?: string } | null;
  metadata?: Record<string, unknown> | string | null;
}

export interface ActivationResult {
  success: boolean;
  alreadyProcessed?: boolean;
  error?: string;
}

function parseMetadata(
  metadata: PaystackTransactionData["metadata"]
): Record<string, unknown> {
  if (!metadata) return {};
  if (typeof metadata === "string") {
    try {
      const parsed = JSON.parse(metadata);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return metadata;
}

export async function activateSubscriptionPayment(
  data: PaystackTransactionData,
  options?: { expectedStoreId?: string }
): Promise<ActivationResult> {
  const reference = String(data.reference || "");
  if (!reference) return { success: false, error: "Missing payment reference." };
  if (data.status !== "success") {
    return { success: false, error: "Payment was not successful." };
  }
  if (String(data.currency || "").toUpperCase() !== "NGN") {
    return { success: false, error: "Subscription payments must be in NGN." };
  }

  const metadata = parseMetadata(data.metadata);
  if (metadata.type !== "subscription") {
    return {
      success: false,
      error:
        "This payment is not a subscription payment and cannot activate a plan.",
    };
  }

  const metadataStoreId = metadata.store_id ? String(metadata.store_id) : null;
  if (!metadataStoreId) {
    return { success: false, error: "Payment is not bound to a store." };
  }
  // Payments are bound to the billing (primary) store at checkout; resolve
  // defensively so a branch-bound reference still lands on the primary.
  const billingStoreId = await resolveBillingStoreId(metadataStoreId);
  if (options?.expectedStoreId) {
    const expectedBilling = await resolveBillingStoreId(options.expectedStoreId);
    if (expectedBilling !== billingStoreId) {
      return {
        success: false,
        error: "This payment reference does not belong to your store account.",
      };
    }
  }

  const tier = normalizePlanTier(
    metadata.plan_tier ? String(metadata.plan_tier) : null
  );
  if (!tier) return { success: false, error: "Invalid plan tier on payment." };

  const interval = metadata.interval === "annually" ? "annually" : "monthly";
  const saleType =
    metadata.sale_type === "agent_annual" ? "agent_annual" : "self_serve";
  if (saleType === "agent_annual" && interval !== "annually") {
    return {
      success: false,
      error: "Agent onboarding pricing applies to annual plans only.",
    };
  }

  const onboardingFeeNaira =
    saleType === "agent_annual" ? ONBOARDING_FEES[tier] : 0;
  const declaredOnboarding = Number(metadata.onboarding_fee || 0);
  if (declaredOnboarding !== onboardingFeeNaira) {
    return { success: false, error: "Onboarding fee on payment does not match the plan." };
  }

  const expectedKobo = expectedSubscriptionAmountKobo(tier, interval, saleType);
  const paidKobo = Math.round(Number(data.amount));
  if (!Number.isFinite(paidKobo) || paidKobo !== expectedKobo) {
    return {
      success: false,
      error: `Payment amount does not match the ${tier} ${interval} plan price.`,
    };
  }

  const agentCode = metadata.agent_code
    ? String(metadata.agent_code).trim().toUpperCase().slice(0, 100) || null
    : null;
  const planAmountNaira =
    interval === "annually" ? PLAN_PRICING[tier].annually : PLAN_PRICING[tier].monthly;
  const customerCode = data.customer?.customer_code || null;
  const paidAt = data.paid_at || new Date().toISOString();

  // 1. Ledger insert — the idempotency gate. Conflict = already processed.
  const ledger = await sql`
    INSERT INTO public.subscription_payments (
      store_id, reference, plan_tier, interval, amount_kobo, currency,
      onboarding_fee_kobo, agent_code, sale_type, status, paid_at, metadata
    ) VALUES (
      ${billingStoreId}::UUID, ${reference}, ${tier}, ${interval},
      ${paidKobo}, 'NGN', ${onboardingFeeNaira * 100}, ${agentCode},
      ${saleType}, 'success', ${paidAt}::TIMESTAMPTZ,
      ${JSON.stringify(metadata)}::JSONB
    )
    ON CONFLICT (reference) DO NOTHING
    RETURNING id
  `;
  if (ledger.length === 0) {
    return { success: true, alreadyProcessed: true };
  }
  const paymentId = String(ledger[0].id);

  // 2. Extend subscription with stacking.
  await sql`
    INSERT INTO public.subscriptions (
      store_id, plan_tier, status, interval, amount, currency,
      paystack_customer_code, last_payment_reference,
      current_period_start, current_period_end, updated_at
    ) VALUES (
      ${billingStoreId}::UUID, ${tier}, 'active', ${interval},
      ${planAmountNaira}, 'NGN', ${customerCode}, ${reference},
      NOW(),
      CASE WHEN ${interval} = 'annually'
        THEN NOW() + INTERVAL '1 year' ELSE NOW() + INTERVAL '1 month' END,
      NOW()
    )
    ON CONFLICT (store_id) DO UPDATE SET
      plan_tier = EXCLUDED.plan_tier,
      status = 'active',
      interval = EXCLUDED.interval,
      amount = EXCLUDED.amount,
      currency = 'NGN',
      paystack_customer_code = COALESCE(EXCLUDED.paystack_customer_code, subscriptions.paystack_customer_code),
      last_payment_reference = EXCLUDED.last_payment_reference,
      current_period_start = CASE
        WHEN subscriptions.current_period_end > NOW()
          THEN subscriptions.current_period_start
        ELSE NOW()
      END,
      current_period_end =
        GREATEST(subscriptions.current_period_end, NOW())
        + CASE WHEN ${interval} = 'annually'
            THEN INTERVAL '1 year' ELSE INTERVAL '1 month' END,
      updated_at = NOW()
  `;

  // 3. Agent commission record (pending SalesHub reconciliation).
  if (agentCode) {
    const prior = await sql`
      SELECT MIN(paid_at) AS first_paid_at, COUNT(*)::int AS prior_count
      FROM public.subscription_payments
      WHERE store_id = ${billingStoreId}::UUID
        AND agent_code = ${agentCode}
        AND id != ${paymentId}::UUID
    `;
    const priorCount = Number(prior[0]?.prior_count || 0);
    const firstPaidAt = prior[0]?.first_paid_at
      ? new Date(String(prior[0].first_paid_at)).getTime()
      : null;
    const within12Months =
      firstPaidAt !== null &&
      Date.now() - firstPaidAt <= 365 * 24 * 60 * 60 * 1000;

    let commissionType: "initial" | "recurring" | null = null;
    let baseKobo = 0;
    let rate = 0;
    if (saleType === "agent_annual" && priorCount === 0) {
      commissionType = "initial";
      baseKobo = paidKobo; // annual + onboarding (first total payment)
      rate = 0.4;
    } else if (within12Months) {
      commissionType = "recurring";
      baseKobo = planAmountNaira * 100; // subscription only, no onboarding
      rate = 0.05;
    }

    if (commissionType) {
      await sql`
        INSERT INTO public.agent_commissions (
          subscription_payment_id, store_id, agent_code, commission_type,
          base_amount_kobo, rate, commission_amount_kobo, status
        ) VALUES (
          ${paymentId}::UUID, ${billingStoreId}::UUID, ${agentCode},
          ${commissionType}, ${baseKobo}, ${rate},
          ${Math.round(baseKobo * rate)}, 'pending'
        )
        ON CONFLICT (subscription_payment_id) DO NOTHING
      `;
    }
  }

  return { success: true };
}
