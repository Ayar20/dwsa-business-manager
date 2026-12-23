"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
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

// Fallback demo store ID for rapid local testing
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
 * Ensures the user has owner privileges for destructive financial ledger operations.
 * Cashiers and staff cannot void or alter past ledger records.
 */
async function requireOwnerRole(): Promise<string> {
  const session = await getSession();
  if (!session?.storeId) {
    throw new Error("Unauthorized: A valid store session is required.");
  }
  if (session.role !== "owner") {
    throw new Error("Forbidden: Only business owners can void transactions.");
  }
  return session.storeId;
}

function normalizeTransaction(raw: unknown): Transaction {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const dateVal = row.date;
  const dateStr =
    dateVal instanceof Date
      ? dateVal.toISOString().split("T")[0]
      : typeof dateVal === "string"
      ? dateVal.split("T")[0]
      : new Date().toISOString().split("T")[0];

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
    type: row.type as TransactionType,
    category: String(row.category),
    amount: Number(row.amount),
    description: (row.description as string | null) ?? null,
    payment_method: (row.payment_method as string | null) ?? "Cash",
    date: dateStr,
    created_at: createdAtStr,
    updated_at: updatedAtStr,
  };
}

/**
 * Fetch transactions for the current store.
 */
export async function getTransactions(options?: {
  type?: TransactionType;
  limit?: number;
}): Promise<Transaction[]> {
  const session = await getSession();
  const storeId = session?.storeId || DEMO_STORE_ID;
  const limit = options?.limit || 50;

  try {
    const transactions = await withStore<Transaction[]>(storeId, async (client) => {
      let query = `SELECT * FROM public.transactions WHERE store_id = $1`;
      const params: unknown[] = [storeId];

      if (options?.type) {
        query += ` AND type = $2`;
        params.push(options.type);
      }

      query += ` ORDER BY date DESC, created_at DESC LIMIT $${params.length + 1}`;
      params.push(limit);

      const res = await client.query<Record<string, unknown>>(query, params);
      return res.rows.map(normalizeTransaction);
    });

    if (transactions) {
      return transactions;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "DB query notice";
    console.warn("[getTransactions] DB notice:", message);
  }

  // Fallback sample transactions only for demo store in development when offline
  if (process.env.NODE_ENV !== "production" && storeId === DEMO_STORE_ID) {
    const sampleTransactions: Transaction[] = [
      {
        id: "tx-1",
        store_id: storeId,
        type: "income",
        category: "Sales",
        description: "Carton of Peak Evaporated Milk (10 tins)",
        amount: 14500,
        date: new Date().toISOString().split("T")[0],
        created_at: new Date(Date.now() - 1000 * 60 * 10).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: "tx-2",
        store_id: storeId,
        type: "income",
        category: "Sales",
        description: "Golden Penny Sugar 500g x 4",
        amount: 4800,
        date: new Date().toISOString().split("T")[0],
        created_at: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: "tx-3",
        store_id: storeId,
        type: "expense",
        category: "Transport & Keke Delivery",
        description: "Keke delivery fee from wholesale depot",
        amount: 2500,
        date: new Date().toISOString().split("T")[0],
        created_at: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: "tx-4",
        store_id: storeId,
        type: "expense",
        category: "Generator Fuel & Petrol",
        description: "Generator fuel (5 litres petrol)",
        amount: 5500,
        date: new Date().toISOString().split("T")[0],
        created_at: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: "tx-5",
        store_id: storeId,
        type: "income",
        category: "Sales",
        description: "Indomie Super Pack (Carton)",
        amount: 11200,
        date: new Date().toISOString().split("T")[0],
        created_at: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];

    if (options?.type) {
      return sampleTransactions.filter((t) => t.type === options.type);
    }
    return sampleTransactions;
  }

  return [];
}

/**
 * Creates a transaction row inside the store's tenant-isolated schema,
 * and atomically decrements product inventory if linked to a SKU sale.
 */
export async function createTransaction(
  input: CreateTransactionInput
): Promise<ActionResult<Transaction>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const storeId = await requireStoreId();
  const txDate = input.date || new Date().toISOString().split("T")[0];

  try {
    const result = await withStore<Transaction>(storeId, async (client) => {
      // 1. Insert transaction
      const res = await client.query<Transaction>(
        `INSERT INTO public.transactions (store_id, type, category, amount, description, date, payment_method)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [storeId, input.type, input.category, input.amount, input.description || null, txDate, input.paymentMethod || "Cash"]
      );

      // 2. Decrement inventory with row-level lock if linked to a physical product sale
      if (input.productId && input.quantitySold && input.quantitySold > 0) {
        const stockRes = await client.query<{ id: string; name: string; quantity: number; is_service: boolean }>(
          `SELECT id, name, quantity, is_service FROM public.products
           WHERE id = $1 AND store_id = $2
           FOR UPDATE`,
          [input.productId, storeId]
        );

        if (stockRes.rows.length > 0 && !stockRes.rows[0].is_service) {
          const available = stockRes.rows[0].quantity;
          if (available < input.quantitySold) {
            throw new Error(
              `Insufficient stock for "${stockRes.rows[0].name}". Requested: ${input.quantitySold}, Available: ${available}.`
            );
          }

          await client.query(
            `UPDATE public.products
             SET quantity = quantity - $1, updated_at = NOW()
             WHERE id = $2 AND store_id = $3`,
            [input.quantitySold, input.productId, storeId]
          );
        }
      }

      return normalizeTransaction(res.rows[0]);
    });

    revalidatePath("/");
    revalidatePath("/transactions");
    revalidatePath("/inventory");
    revalidatePath("/reports");

    return { success: true, data: result };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to record transaction";
    console.warn("[createTransaction] DB notice:", message);

    if (process.env.NODE_ENV === "production") {
      return { success: false, error: "Database error: unable to record transaction. Please try again." };
    }

    const fallbackTx: Transaction = {
      id: `tx-${Date.now()}`,
      store_id: storeId,
      type: input.type,
      category: input.category,
      amount: input.amount,
      description: input.description || null,
      date: txDate,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    revalidatePath("/");
    revalidatePath("/transactions");
    revalidatePath("/inventory");
    revalidatePath("/reports");

    return { success: true, data: fallbackTx };
  }
}

/**
 * Voids / deletes a transaction from the store ledger.
 * Strictly restricted to business owners (RBAC).
 */
export async function voidTransaction(
  transactionId: string
): Promise<ActionResult<boolean>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  try {
    const storeId = await requireOwnerRole();

    await withStore(storeId, async (client) => {
      await client.query(
        `DELETE FROM public.transactions WHERE id = $1 AND store_id = $2`,
        [transactionId, storeId]
      );
    });

    revalidatePath("/");
    revalidatePath("/transactions");
    revalidatePath("/reports");

    return { success: true, data: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to void transaction";
    console.warn("[voidTransaction] Notice:", message);
    return { success: false, error: message };
  }
}
