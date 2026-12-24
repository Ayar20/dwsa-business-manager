"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession, type SessionData } from "@/lib/auth/session";
import { sanitizeString } from "@/lib/validation";
import { generateReceiptNumber } from "@/lib/receipt";
import { isValidDateString, isFutureLagosDate, lagosToday } from "@/lib/lagos-date";
import type { Transaction, TransactionType } from "@/types/database";

export interface CreateTransactionInput {
  storeId?: string;
  type: TransactionType;
  category: string;
  amount: number;
  description?: string;
  date?: string;
  productId?: string;
  quantitySold?: number;
  paymentMethod?: string;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export const PAYMENT_METHODS = [
  "Cash",
  "POS / Card",
  "Bank Transfer",
  "Paystack",
  "Credit",
] as const;

function isOwner(session: SessionData | null): boolean {
  return session?.role === "owner" || session?.role === "superadmin";
}

function normalizeTransaction(raw: unknown): Transaction {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: String(row.id),
    store_id: String(row.store_id),
    type: row.type as TransactionType,
    category: String(row.category ?? ""),
    amount: Number(row.amount || 0),
    description: (row.description as string | null) ?? null,
    payment_method: (row.payment_method as string | null) ?? null,
    receipt_number: (row.receipt_number as string | null) ?? null,
    customer_phone: (row.customer_phone as string | null) ?? null,
    loyalty_points_earned: Number(row.loyalty_points_earned || 0),
    loyalty_points_redeemed: Number(row.loyalty_points_redeemed || 0),
    items_json: Array.isArray(row.items_json)
      ? (row.items_json as Transaction["items_json"])
      : null,
    date: row.date ? String(row.date).split("T")[0] : "",
    created_at: row.created_at ? String(row.created_at) : "",
    updated_at: row.updated_at ? String(row.updated_at) : "",
  };
}

export interface TransactionsResult {
  success: boolean;
  data: Transaction[];
  error?: string;
  isOwner: boolean;
  /** True when more rows exist beyond the limit, so totals are partial. */
  truncated?: boolean;
}

/** Ledger for the signed-in store only. No demo-store fallback. */
export async function getTransactionsResult(options?: {
  type?: TransactionType;
  limit?: number;
}): Promise<TransactionsResult> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, data: [], isOwner: false, error: "Please sign in again to see the ledger." };
  }
  const limit = Math.min(500, Math.max(1, Math.floor(Number(options?.limit) || 50)));
  const type = options?.type === "income" || options?.type === "expense" ? options.type : null;
  try {
    const data = await withStore<Transaction[]>(session.storeId, async (client) => {
      const params: unknown[] = [session.storeId];
      let query = `SELECT id, store_id, type, category, amount, description, payment_method,
                          receipt_number, customer_phone, loyalty_points_earned,
                          loyalty_points_redeemed, items_json, date, created_at, updated_at
                   FROM public.transactions WHERE store_id = $1`;
      if (type) {
        params.push(type);
        query += ` AND type = $${params.length}`;
      }
      params.push(limit + 1);
      query += ` ORDER BY date DESC, created_at DESC LIMIT $${params.length}`;
      const res = await client.query<Record<string, unknown>>(query, params);
      return res.rows.map(normalizeTransaction);
    });
    return {
      success: true,
      data: data.slice(0, limit),
      truncated: data.length > limit,
      isOwner: isOwner(session),
    };
  } catch (err) {
    console.error("[getTransactions] Error:", err);
    return {
      success: false,
      data: [],
      isOwner: isOwner(session),
      error: "Could not load ledger entries. Check your connection and try again.",
    };
  }
}

export async function getTransactions(options?: {
  type?: TransactionType;
  limit?: number;
}): Promise<Transaction[]> {
  const res = await getTransactionsResult(options);
  return res.data;
}

/**
 * Records a manual income/expense entry. A linked product sale is checked
 * against the catalog price and stock in the same DB transaction, and income
 * entries get a real stored receipt number (previously the UI invented one
 * that the public verification page could never find).
 */
export async function createTransaction(
  input: CreateTransactionInput
): Promise<ActionResult<Transaction>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized: Please log in." };

  if (input?.type !== "income" && input?.type !== "expense") {
    return { success: false, error: "Choose income or expense." };
  }
  const category = sanitizeString(input.category, 80);
  if (!category) return { success: false, error: "Category is required." };
  const amountRaw = Number(input.amount);
  if (!Number.isFinite(amountRaw) || amountRaw <= 0 || amountRaw > 100_000_000) {
    return { success: false, error: "Amount must be greater than zero." };
  }
  const amount = Math.round(amountRaw * 100) / 100;
  const txDate = input.date?.trim() || lagosToday();
  if (!isValidDateString(txDate)) return { success: false, error: "Enter a valid date." };
  if (isFutureLagosDate(txDate)) {
    return { success: false, error: "Date cannot be in the future." };
  }
  const paymentMethod = (PAYMENT_METHODS as readonly string[]).includes(input.paymentMethod || "")
    ? (input.paymentMethod as string)
    : "Cash";
  if (input.type === "expense" && paymentMethod === "Credit") {
    return { success: false, error: "Credit is only for customer sales." };
  }
  const description = sanitizeString(input.description, 500) || null;

  const hasProduct = Boolean(input.productId);
  const quantitySold = Number(input.quantitySold || 0);
  if (hasProduct) {
    if (input.type !== "income") {
      return { success: false, error: "A product can only be linked to an income (sale) entry." };
    }
    if (!Number.isInteger(quantitySold) || quantitySold < 1 || quantitySold > 1_000_000) {
      return { success: false, error: "Quantity sold must be a whole number of at least 1." };
    }
  }

  try {
    const result = await withStore<Transaction>(session.storeId, async (client) => {
      let itemsJson: Transaction["items_json"] = null;

      if (hasProduct) {
        const stockRes = await client.query<{
          id: string; name: string; quantity: number; unit_price: number | string; is_service: boolean;
        }>(
          `SELECT id, name, quantity, unit_price, is_service FROM public.products
           WHERE id = $1 AND store_id = $2 FOR UPDATE`,
          [input.productId, session.storeId]
        );
        if (stockRes.rows.length === 0) {
          throw new Error("That product was not found in your store. Nothing was recorded.");
        }
        const product = stockRes.rows[0];
        const catalogTotal = Math.round(Number(product.unit_price) * quantitySold * 100) / 100;
        if (amount > catalogTotal + 0.005) {
          throw new Error(
            `Amount is above the catalog total (${catalogTotal.toLocaleString("en-NG")}) for ${quantitySold} x ${product.name}. Record the catalog price or use POS for a custom sale.`
          );
        }
        // Below catalog = discount. Staff discounts are capped at 10%.
        if (!isOwner(session) && amount < catalogTotal * 0.9 - 0.005) {
          throw new Error("Staff discounts are limited to 10%. Ask the store owner to record a bigger discount.");
        }
        if (!product.is_service) {
          if (Number(product.quantity) < quantitySold) {
            throw new Error(
              `Insufficient stock for "${product.name}". Requested: ${quantitySold}, Available: ${product.quantity}. Nothing was recorded.`
            );
          }
          await client.query(
            `UPDATE public.products SET quantity = quantity - $1, updated_at = NOW()
             WHERE id = $2 AND store_id = $3`,
            [quantitySold, input.productId, session.storeId]
          );
        }
        itemsJson = [{
          name: product.name,
          quantity: quantitySold,
          unitPrice: Number(product.unit_price),
          total: amount,
        }];
      }

      const receiptNumber = input.type === "income" ? generateReceiptNumber() : null;
      const res = await client.query<Record<string, unknown>>(
        `INSERT INTO public.transactions
           (store_id, type, category, amount, description, date, payment_method, receipt_number, items_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [
          session.storeId, input.type, category, amount, description, txDate,
          paymentMethod, receiptNumber, itemsJson ? JSON.stringify(itemsJson) : null,
        ]
      );
      return normalizeTransaction(res.rows[0]);
    });

    revalidatePath("/");
    revalidatePath("/transactions");
    revalidatePath("/inventory");
    revalidatePath("/reports");
    return { success: true, data: result };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to record transaction" };
  }
}

/**
 * Voids a manual ledger entry (owner only). Receipt/POS sales cannot be
 * voided here: deleting the row would leave stock, debtors and loyalty
 * points out of sync with no audit trail.
 */
export async function voidTransaction(
  transactionId: string
): Promise<ActionResult<boolean>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized: Please log in." };
  if (!isOwner(session)) {
    return { success: false, error: "Forbidden: Only the store owner can void ledger entries." };
  }
  try {
    await withStore(session.storeId, async (client) => {
      const cur = await client.query<{ items_json: unknown; category: string; description: string | null }>(
        `SELECT items_json, category, description FROM public.transactions
         WHERE id = $1 AND store_id = $2 FOR UPDATE`,
        [transactionId, session.storeId]
      );
      if (cur.rows.length === 0) throw new Error("Transaction not found in your store.");
      const linked =
        cur.rows[0].items_json != null ||
        cur.rows[0].category === "Customer Credit Payback" ||
        (cur.rows[0].description || "").startsWith("[DEBT RECOVERY]");
      if (linked) {
        throw new Error(
          "This entry is linked to stock, a debtor or loyalty records and cannot be voided from the ledger — deleting it would put those records out of sync. Contact support if it was recorded in error."
        );
      }
      await client.query(
        `DELETE FROM public.transactions WHERE id = $1 AND store_id = $2`,
        [transactionId, session.storeId]
      );
    });
    revalidatePath("/");
    revalidatePath("/transactions");
    revalidatePath("/reports");
    return { success: true, data: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to void transaction" };
  }
}
