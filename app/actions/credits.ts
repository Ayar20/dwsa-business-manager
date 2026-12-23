"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore, sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { getPaystackSecretKey } from "@/lib/paystack";
import { sanitizeString, sanitizeCurrencyAmount } from "@/lib/validation";
import type { CustomerCredit } from "@/types/database";

export interface CreateCustomerCreditInput {
  customerName: string;
  customerPhone?: string;
  amountDue: number;
  description?: string;
  dueDate?: string;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

const DEMO_STORE_ID = "00000000-0000-0000-0000-000000000001";

/**
 * Returns the authenticated store ID from the current session.
 * Throws if no valid session exists — prevents unauthenticated or IDOR access.
 */
async function requireStoreId(): Promise<string> {
  const session = await getSession();
  if (!session?.storeId) {
    throw new Error("Unauthorized: A valid store session is required.");
  }
  return session.storeId;
}

/**
 * Ensures the user has owner privileges for debt forgiveness or record deletion.
 */
async function requireOwnerRole(): Promise<string> {
  const session = await getSession();
  if (!session?.storeId) {
    throw new Error("Unauthorized: A valid store session is required.");
  }
  if (session.role !== "owner") {
    throw new Error("Forbidden: Only business owners can delete debtor records.");
  }
  return session.storeId;
}

function normalizeCustomerCredit(raw: unknown): CustomerCredit {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const dueDateVal = row.due_date;
  const dueDateStr =
    dueDateVal instanceof Date
      ? dueDateVal.toISOString().split("T")[0]
      : typeof dueDateVal === "string"
      ? dueDateVal.split("T")[0]
      : null;

  const createdAtVal = row.created_at;
  const createdAtStr =
    createdAtVal instanceof Date
      ? createdAtVal.toISOString()
      : typeof createdAtVal === "string"
      ? createdAtVal
      : new Date().toISOString();

  const updatedAtVal = row.updated_at;
  const updatedAtStr =
    updatedAtVal instanceof Date
      ? updatedAtVal.toISOString()
      : typeof updatedAtVal === "string"
      ? updatedAtVal
      : new Date().toISOString();

  return {
    id: String(row.id),
    store_id: String(row.store_id),
    customer_name: String(row.customer_name),
    customer_phone: (row.customer_phone as string | null) ?? null,
    amount_due: Number(row.amount_due),
    amount_paid: Number(row.amount_paid || 0),
    description: (row.description as string | null) ?? null,
    due_date: dueDateStr,
    status: row.status as CustomerCredit["status"],
    receipt_number: (row.receipt_number as string | null) ?? null,
    created_at: createdAtStr,
    updated_at: updatedAtStr,
  };
}

/**
 * Fetch all customer credit and debtor records for the active store.
 */
export async function getCustomerCredits(): Promise<CustomerCredit[]> {
  const session = await getSession();
  const storeId = session?.storeId || DEMO_STORE_ID;

  try {
    const credits = await withStore<CustomerCredit[]>(storeId, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.customer_credits 
         WHERE store_id = $1 
         ORDER BY 
           CASE WHEN status = 'unpaid' THEN 1 WHEN status = 'partially_paid' THEN 2 ELSE 3 END,
           created_at DESC`,
        [storeId]
      );
      return res.rows.map(normalizeCustomerCredit);
    });

    if (credits) {
      return credits;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "DB query error";
    console.warn("[getCustomerCredits] DB notice:", message);
  }

  // Fallback sample debtor records only for demo store in development when offline
  if (process.env.NODE_ENV !== "production" && storeId === DEMO_STORE_ID) {
    return [
      {
        id: "credit-1",
        store_id: storeId,
        customer_name: "Alhaji Musa (Shop 4)",
        customer_phone: "+2348031234567",
        amount_due: 14500,
        amount_paid: 5000,
        description: "2x Peak Milk Powder + 1x Devon King 5L (Balance remaining)",
        due_date: new Date(Date.now() + 5 * 86400000).toISOString().split("T")[0],
        status: "partially_paid",
        receipt_number: "REC-261111-9104",
        created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: "credit-2",
        store_id: storeId,
        customer_name: "Mrs. Blessing Tailor",
        customer_phone: "+2348029876543",
        amount_due: 6200,
        amount_paid: 0,
        description: "1x Sunlight Detergent + 2x Eva Water Pack",
        due_date: new Date(Date.now() + 2 * 86400000).toISOString().split("T")[0],
        status: "unpaid",
        receipt_number: "REC-261111-3829",
        created_at: new Date(Date.now() - 1 * 86400000).toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
  }

  return [];
}

/**
 * Creates a new customer credit / debt record.
 */
export async function createCustomerCredit(
  input: CreateCustomerCreditInput
): Promise<ActionResult<CustomerCredit>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  // Sanitize inputs before validation
  const customerName = sanitizeString(input.customerName, 120);
  const customerPhone = sanitizeString(input.customerPhone, 20) || undefined;
  const description = sanitizeString(input.description, 500) || undefined;
  const amountDue = sanitizeCurrencyAmount(input.amountDue);

  if (!customerName) {
    return { success: false, error: "Please enter a valid customer name." };
  }
  if (amountDue <= 0) {
    return { success: false, error: "Please enter a valid debt amount greater than zero." };
  }

  const storeId = await requireStoreId();

  try {
    const result = await withStore<CustomerCredit>(storeId, async (client) => {
      const res = await client.query<CustomerCredit>(
        `INSERT INTO public.customer_credits 
         (store_id, customer_name, customer_phone, amount_due, amount_paid, description, due_date, status)
         VALUES ($1, $2, $3, $4, 0, $5, $6, 'unpaid')
         RETURNING *`,
        [
          storeId,
          customerName,
          customerPhone || null,
          amountDue,
          description || null,
          input.dueDate || null,
        ]
      );
      return normalizeCustomerCredit(res.rows[0]);
    });

    revalidatePath("/debtors");
    return { success: true, data: result };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to record credit";
    console.warn("[createCustomerCredit] DB notice:", message);

    if (process.env.NODE_ENV === "production") {
      return { success: false, error: "Database error: unable to save credit record. Please try again." };
    }

    const fallback: CustomerCredit = {
      id: `credit-${Date.now()}`,
      store_id: storeId,
      customer_name: customerName,
      customer_phone: customerPhone || null,
      amount_due: amountDue,
      amount_paid: 0,
      description: description || null,
      due_date: input.dueDate || null,
      status: "unpaid",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    revalidatePath("/debtors");
    return { success: true, data: fallback };
  }
}

/**
 * Records a partial or full payment toward an outstanding customer debt.
 * Automatically posts an income entry to the store's bookkeeping ledger.
 */
export async function recordCreditPayment(
  creditId: string,
  paymentAmount: number
): Promise<ActionResult<CustomerCredit>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  if (paymentAmount <= 0) {
    return { success: false, error: "Payment amount must be greater than zero." };
  }

  const storeId = await requireStoreId();
  const txDate = new Date().toISOString().split("T")[0];

  try {
    const updated = await withStore<CustomerCredit>(storeId, async (client) => {
      // 1. Fetch current credit with row-level lock against concurrent payment race conditions
      const cur = await client.query<CustomerCredit>(
        `SELECT * FROM public.customer_credits WHERE id = $1 AND store_id = $2 FOR UPDATE`,
        [creditId, storeId]
      );

      if (cur.rows.length === 0) {
        throw new Error("Credit record not found.");
      }

      const row = cur.rows[0];
      const newPaid = Number(row.amount_paid) + paymentAmount;
      const newStatus = newPaid >= Number(row.amount_due) ? "settled" : "partially_paid";

      // 2. Update debt record
      const updateRes = await client.query<CustomerCredit>(
        `UPDATE public.customer_credits
         SET amount_paid = $1, status = $2, updated_at = NOW()
         WHERE id = $3 AND store_id = $4
         RETURNING *`,
        [newPaid, newStatus, creditId, storeId]
      );

      // 3. Log income transaction in daily ledger
      await client.query(
        `INSERT INTO public.transactions (store_id, type, category, amount, description, date)
         VALUES ($1, 'income', 'Sales', $2, $3, $4)`,
        [
          storeId,
          paymentAmount,
          `[DEBT RECOVERY] Payment from ${row.customer_name} (Owed ₦${Number(row.amount_due).toLocaleString()})`,
          txDate,
        ]
      );

      return normalizeCustomerCredit(updateRes.rows[0]);
    });

    revalidatePath("/debtors");
    revalidatePath("/transactions");
    revalidatePath("/");
    revalidatePath("/reports");

    return { success: true, data: updated };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to record payment";
    console.error("[recordCreditPayment] Error:", message);
    return { success: false, error: message };
  }
}

/**
 * Removes or voids a credit/debt record.
 * Strictly restricted to business owners (RBAC).
 */
export async function deleteCustomerCredit(creditId: string): Promise<ActionResult<boolean>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  try {
    const storeId = await requireOwnerRole();

    await withStore(storeId, async (client) => {
      await client.query(
        `DELETE FROM public.customer_credits WHERE id = $1 AND store_id = $2`,
        [creditId, storeId]
      );
    });

    revalidatePath("/debtors");
    return { success: true, data: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete debtor record";
    console.warn("[deleteCustomerCredit] Notice:", message);
    return { success: false, error: message };
  }
}

export interface DebtorPaymentLinkResult {
  paymentUrl: string;
  reference: string;
  amount: number;
}

/**
 * Generates a 1-click Paystack payment link for a debtor's outstanding balance
 * so the store owner can send it directly via WhatsApp.
 */
export async function createDebtorPaymentLink(
  creditId: string
): Promise<ActionResult<DebtorPaymentLinkResult>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  try {
    const storeId = await requireStoreId();

    const credit = await withStore<CustomerCredit | null>(storeId, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.customer_credits WHERE id = $1 AND store_id = $2 LIMIT 1`,
        [creditId, storeId]
      );
      if (res.rows.length === 0) return null;
      return normalizeCustomerCredit(res.rows[0]);
    });

    if (!credit) {
      return { success: false, error: "Debtor record not found." };
    }

    const remaining = Math.max(0, Number(credit.amount_due) - Number(credit.amount_paid));
    if (remaining <= 0) {
      return { success: false, error: "This debt is already fully settled." };
    }

    const reference = `DEBT_${creditId.replace(/-/g, "").slice(0, 8)}_${Date.now()}`;
    const secretKey = getPaystackSecretKey();

    if (!secretKey) {
      if (process.env.NODE_ENV === "production") {
        return {
          success: false,
          error: "Paystack Secret Key is not configured. Please add it in environment settings.",
        };
      }
      return {
        success: true,
        data: {
          paymentUrl: `https://checkout.paystack.com/sample?reference=${reference}`,
          reference,
          amount: remaining,
        },
      };
    }

    const storeInfo = await sql`
      SELECT name, email, paystack_subaccount_code, paystack_subaccount_active
      FROM public.stores
      WHERE id = ${storeId}::UUID
      LIMIT 1
    `;
    const storeRow = storeInfo[0] as Record<string, unknown> | undefined;
    const subaccountCode =
      storeRow?.paystack_subaccount_active && storeRow?.paystack_subaccount_code
        ? String(storeRow.paystack_subaccount_code)
        : null;

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";
    const payerEmail = `debtor_${creditId.slice(0, 6)}@dwsabizmanager.xyz`;

    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: payerEmail,
        amount: Math.round(remaining * 100),
        currency: "NGN",
        reference,
        callback_url: `${baseUrl}/debtors?paid_ref=${reference}`,
        channels: ["card", "bank_transfer", "ussd", "qr", "bank"],
        ...(subaccountCode ? { subaccount: subaccountCode, bearer: "subaccount" } : {}),
        metadata: {
          type: "debt_repayment",
          store_id: storeId,
          credit_id: creditId,
          customer_name: credit.customer_name,
          customer_phone: credit.customer_phone || null,
        },
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.status || !data.data?.authorization_url) {
      return {
        success: false,
        error: data.message || "Failed to generate Paystack payment link.",
      };
    }

    return {
      success: true,
      data: {
        paymentUrl: String(data.data.authorization_url),
        reference: String(data.data.reference || reference),
        amount: remaining,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to generate payment link";
    return { success: false, error: message };
  }
}
