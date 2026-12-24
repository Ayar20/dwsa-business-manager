/**
 * Paystack Payment Gateway & Subscription Utility for DWSA Business Manager
 * Supports Card, Bank Transfer (Virtual Account), and USSD.
 */

export interface PaystackInitializeOptions {
  email: string;
  amountKobo: number;
  currency?: string;
  callbackUrl: string;
  metadata: {
    type: string;
    store_id: string;
    store_name: string;
    plan_tier: string;
    interval: string;
    user_id: string;
    sale_type?: string;
    agent_code?: string;
    onboarding_fee?: number; // naira
  };
  channels?: string[];
}

export interface PaystackInitResponse {
  status: boolean;
  message: string;
  data?: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

export interface PaystackVerifyResponse {
  status: boolean;
  message: string;
  data?: {
    id: number;
    status: string; // 'success' | 'failed' | 'abandoned'
    reference: string;
    amount: number;
    currency: string;
    paid_at: string;
    channel: string;
    customer: {
      id: number;
      customer_code: string;
      email: string;
    };
    authorization?: {
      authorization_code: string;
      bin: string;
      last4: string;
      exp_month: string;
      exp_year: string;
      card_type: string;
      bank: string;
      brand: string;
      reusable: boolean;
    };
    metadata?: {
      type?: string;
      store_id?: string;
      store_name?: string;
      plan_tier?: string;
      interval?: string;
      user_id?: string;
      sale_type?: string;
      agent_code?: string;
      onboarding_fee?: number | string;
    };
  };
}

/**
 * Approved DWSA Business Manager pricing (single source of truth — every
 * public page, checkout and activation check reads from here):
 *   Starter    ₦4,500/mo   ₦45,000/yr   onboarding ₦20,000 once
 *   Growth     ₦9,500/mo   ₦95,000/yr   onboarding ₦30,000 once
 *   Enterprise ₦24,500/mo  ₦245,000/yr  onboarding ₦75,000 once
 * Annual = 10 monthly payments (2 months free). 7-day free trial on
 * Starter for new stores, no card required. Onboarding applies to
 * agent-sold annual plans and is added to the first annual payment.
 * Subscription charges are always in NGN via Paystack and renew manually
 * (no card is stored and nothing auto-charges).
 */
export const TRIAL_DAYS = 7;

export const PLAN_PRICING = {
  starter: {
    name: "Starter Plan",
    monthly: 4500, // NGN 4,500/mo
    annually: 45000, // NGN 45,000/yr (10 monthly payments)
    features: [
      "1 store (primary counter)",
      "POS counter with barcode & QR scanning",
      "Stock tracking and barcode label printing",
      "Digital receipts (WhatsApp/web link)",
      "Cashier shift close & Z-report",
      "Debtors book & customer credit tracking",
      "Paystack card/transfer checkout where configured",
    ],
  },
  growth: {
    name: "Growth Plan",
    monthly: 9500, // NGN 9,500/mo
    annually: 95000, // NGN 95,000/yr (10 monthly payments)
    features: [
      "Everything in Starter, plus:",
      "Staff & cashier accounts",
      "Up to 3 stores/branches on one subscription",
      "Supplier management & restock invoices",
      "Smart reorder suggestions",
      "Customer loyalty & purchase history",
      "Profit, COGS & margin reports",
    ],
  },
  enterprise: {
    name: "Enterprise Plan",
    monthly: 24500, // NGN 24,500/mo
    annually: 245000, // NGN 245,000/yr (10 monthly payments)
    features: [
      "Everything in Growth, plus:",
      "No software cap on branches",
      "Consolidated multi-branch reporting",
      "Staff accounts across branches",
      "Onboarding & training available (see one-time fee)",
    ],
  },
  pro: {
    name: "Growth Plan (Legacy Pro)",
    monthly: 9500,
    annually: 95000,
    features: [
      "Staff & cashier accounts",
      "Supplier management & restock invoices",
      "Smart reorder suggestions",
      "Customer loyalty & purchase history",
      "Up to 3 stores/branches on one subscription",
      "Profit, COGS & margin reports",
    ],
  },
} as const;

/**
 * One-time onboarding & training fee (naira) for agent-sold annual plans.
 * Added to the annual price in the first total payment; never waived by agents.
 */
export const ONBOARDING_FEES = {
  starter: 20000,
  growth: 30000,
  enterprise: 75000,
} as const;

export type PaidPlanTier = keyof typeof ONBOARDING_FEES;

/** Normalises legacy 'pro' rows to 'growth'; returns null for unknown tiers. */
export function normalizePlanTier(tier: string | null | undefined): PaidPlanTier | null {
  if (tier === "pro") return "growth";
  if (tier === "starter" || tier === "growth" || tier === "enterprise") return tier;
  return null;
}

/** Expected subscription charge in kobo for a tier/interval/sale type. */
export function expectedSubscriptionAmountKobo(
  tier: PaidPlanTier,
  interval: "monthly" | "annually",
  saleType: "self_serve" | "agent_annual"
): number {
  const planNaira = interval === "annually" ? PLAN_PRICING[tier].annually : PLAN_PRICING[tier].monthly;
  const onboardingNaira = saleType === "agent_annual" ? ONBOARDING_FEES[tier] : 0;
  return (planNaira + onboardingNaira) * 100;
}

export function getPaystackSecretKey(): string | null {
  return process.env.PAYSTACK_SECRET_KEY || null;
}

export function getPaystackPublicKey(): string {
  return (
    process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY ||
    process.env.PAYSTACK_PUBLIC_KEY ||
    "pk_test_sample_dwsa_key"
  );
}

/**
 * Initializes a Paystack checkout transaction.
 * Returns the authorization URL to redirect the user to Paystack.
 */
export async function initializeTransaction(
  options: PaystackInitializeOptions
): Promise<PaystackInitResponse> {
  const secretKey = getPaystackSecretKey();

  // If secret key is not configured: reject in production, allow simulation only in dev
  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      return {
        status: false,
        message: "Payment gateway error: PAYSTACK_SECRET_KEY is not configured.",
      };
    }
    const mockRef = `sim_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return {
      status: true,
      message: "Simulation mode (No PAYSTACK_SECRET_KEY set in environment)",
      data: {
        authorization_url: `${options.callbackUrl}&reference=${mockRef}&simulated=true`,
        access_code: "mock_access_code",
        reference: mockRef,
      },
    };
  }

  const response = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: options.email,
      amount: options.amountKobo,
      currency: options.currency || "NGN",
      callback_url: options.callbackUrl,
      metadata: options.metadata,
      channels: options.channels || ["card", "bank", "ussd", "qr", "bank_transfer"],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("[Paystack] Initialize transaction error:", errorText);
    return {
      status: false,
      message: `Paystack error: ${response.statusText}`,
    };
  }

  const data = (await response.json()) as PaystackInitResponse;
  return data;
}

/**
 * Verifies a transaction reference directly with Paystack.
 */
export async function verifyTransaction(
  reference: string
): Promise<PaystackVerifyResponse> {
  const secretKey = getPaystackSecretKey();

  // Handle simulation mode: strictly blocked in production
  if (reference.startsWith("sim_")) {
    if (process.env.NODE_ENV === "production") {
      return {
        status: false,
        message: "Simulated payment references are rejected in production.",
      };
    }
    return {
      status: true,
      message: "Simulated verification successful (Development Mode)",
      data: {
        id: 999999,
        status: "success",
        reference,
        amount: 450000,
        currency: "NGN",
        paid_at: new Date().toISOString(),
        channel: "card",
        customer: {
          id: 1,
          customer_code: "CUS_simulated",
          email: "owner@store.com",
        },
      },
    };
  }

  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      return {
        status: false,
        message: "PAYSTACK_SECRET_KEY is not configured.",
      };
    }
    return {
      status: true,
      message: "Simulated verification successful (No Secret Key)",
      data: {
        id: 999999,
        status: "success",
        reference,
        amount: 450000,
        currency: "NGN",
        paid_at: new Date().toISOString(),
        channel: "card",
        customer: {
          id: 1,
          customer_code: "CUS_simulated",
          email: "owner@store.com",
        },
      },
    };
  }

  const response = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error("[Paystack] Verification error:", errorText);
    return {
      status: false,
      message: `Failed to verify reference: ${response.statusText}`,
    };
  }

  const data = (await response.json()) as PaystackVerifyResponse;
  return data;
}
