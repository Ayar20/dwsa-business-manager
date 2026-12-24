"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore, sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { getPaystackSecretKey } from "@/lib/paystack";
import { sanitizeString } from "@/lib/validation";
import { isValidDateString, lagosToday } from "@/lib/lagos-date";
import { canonicalCustomerPhone, isPlausiblePhone } from "@/lib/customer-phone";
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
  if (session.role !== "owner" && session.role !== "superadmin") {
    throw new Error("Forbidden: Only the store owner can delete debtor records.");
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

export interface CustomerCreditsResult {
  success: boolean;
  data: CustomerCredit[];
  error?: string;
  isOwner: boolean;
}

/** Debtor book for the signed-in store only. No demo-store fallback. */
export async function getCustomerCreditsResult(): Promise<CustomerCreditsResult> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, data: [], isOwner: false, error: "Please sign in again to see the debtors book." };
  }
  const isOwner = session.role === "owner" || session.role === "superadmin";
  try {
    const data = await withStore<CustomerCredit[]>(session.storeId, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.customer_credits
         WHERE store_id = $1
         ORDER BY
           CASE WHEN status = 'unpaid' THEN 1 WHEN status = 'partially_paid' THEN 2 ELSE 3 END,
           created_at DESC`,
        [session.storeId]
      );
      return res.rows.map(normalizeCustomerCredit);
    });
    return { success: true, data, isOwner };
  } catch (err) {
    console.error("[getCustomerCredits] Error:", err);
    return {
      success: false,
      data: [],
      isOwner,
      error: "Could not load the debtors book. Check your connection and try again.",
    };
  }
}

export async function getCustomerCredits(): Promise<CustomerCredit[]> {
  const res = await getCustomerCreditsResult();
  return res.data;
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
  const phoneRaw = sanitizeString(input.customerPhone, 25);
  const description = sanitizeString(input.description, 500) || undefined;
  const amountRaw = Number(input.amountDue);
  const dueDate = input.dueDate?.trim() || null;

  if (!customerName) {
    return { success: false, error: "Please enter a valid customer name." };
  }
  if (!Number.isFinite(amountRaw) || amountRaw <= 0 || amountRaw > 100_000_000) {
    return { success: false, error: "Please enter a valid debt amount greater than zero." };
  }
  if (phoneRaw && !isPlausiblePhone(phoneRaw)) {
    return { success: false, error: "Enter a valid customer phone number, or leave it blank." };
  }
  if (dueDate && !isValidDateString(dueDate)) {
    return { success: false, error: "Enter a valid due date." };
  }
  const amountDue = Math.round(amountRaw * 100) / 100;
  const customerPhone = phoneRaw ? canonicalCustomerPhone(phoneRaw) : undefined;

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
          dueDate,
        ]
      );
      return normalizeCustomerCredit(res.rows[0]);
    });

    revalidatePath("/debtors");
    return { success: true, data: result };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to record credit";
    console.warn("[createCustomerCredit] DB notice:", message);

    return { success: false, error: "Database error: unable to save credit record. Please try again." };
  }
}

/**
 * Records a partial or full payment toward an outstanding debt.
 * - Overpayment and paying a settled debt are refused.
 * - Income is posted only for manually-created debts. A POS credit sale was
 *   already recorded as income at checkout (it has a receipt_number), so
 *   posting recovery income again double-counted the same sale.
 */
export async function recordCreditPayment(
  creditId: string,
  paymentAmount: number,
  paymentMethod?: string
): Promise<ActionResult<CustomerCredit>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const amountRaw = Number(paymentAmount);
  if (!Number.isFinite(amountRaw) || amountRaw <= 0 || amountRaw > 100_000_000) {
    return { success: false, error: "Payment amount must be greater than zero." };
  }
  const amount = Math.round(amountRaw * 100) / 100;
  const method = ["Cash", "POS / Card", "Bank Transfer", "Paystack"].includes(paymentMethod || "")
    ? (paymentMethod as string)
    : "Cash";

  const storeId = await requireStoreId();
  const txDate = lagosToday();

  try {
    const updated = await withStore<CustomerCredit>(storeId, async (client) => {
      const cur = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.customer_credits WHERE id = $1 AND store_id = $2 FOR UPDATE`,
        [creditId, storeId]
      );
      if (cur.rows.length === 0) throw new Error("Credit record not found in your store.");
      const row = normalizeCustomerCredit(cur.rows[0]);
      const remaining = Math.round((row.amount_due - row.amount_paid) * 100) / 100;
      if (remaining <= 0 || row.status === "settled") {
        throw new Error("This debt is already fully settled.");
      }
      if (amount > remaining + 0.005) {
        throw new Error(
          `Payment is more than the balance owing (${remaining.toLocaleString("en-NG")}). Record at most the balance.`
        );
      }
      const newPaid = Math.round((row.amount_paid + amount) * 100) / 100;
      const newStatus = newPaid >= row.amount_due - 0.005 ? "settled" : "partially_paid";

      const updateRes = await client.query<Record<string, unknown>>(
        `UPDATE public.customer_credits
         SET amount_paid = $1, status = $2, updated_at = NOW()
         WHERE id = $3 AND store_id = $4
         RETURNING *`,
        [newPaid, newStatus, creditId, storeId]
      );

      if (!row.receipt_number) {
        await client.query(
          `INSERT INTO public.transactions
             (store_id, type, category, amount, description, date, payment_method, customer_phone)
           VALUES ($1, 'income', 'Customer Credit Payback', $2, $3, $4, $5, $6)`,
          [
            storeId,
            amount,
            `[DEBT RECOVERY] Payment from ${row.customer_name} (Owed ${row.amount_due.toLocaleString("en-NG")})`,
            txDate,
            method,
            row.customer_phone || null,
          ]
        );
      }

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
      const cur = await client.query<{ amount_paid: number }>(
        `SELECT amount_paid FROM public.customer_credits
         WHERE id = $1 AND store_id = $2 FOR UPDATE`,
        [creditId, storeId]
      );
      if (cur.rows.length === 0) throw new Error("Debtor record not found in your store.");
      if (Number(cur.rows[0].amount_paid) > 0) {
        throw new Error("This debt already has payments recorded and cannot be deleted — the payment history must be kept.");
      }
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
    const storeId = await requireOwnerRole();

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
      return {
        success: false,
        error: "Online payment links are not configured for this store yet. Collect payment in store and record it here.",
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
