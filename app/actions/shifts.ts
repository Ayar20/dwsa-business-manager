"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import type { CashierShift, CashDrop } from "@/types/database";

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface LiveShiftSummary {
  shift: CashierShift;
  cashSales: number;
  posCardSales: number;
  bankTransferSales: number;
  creditSales: number;
  totalSales: number;
  transactionsCount: number;
  cashDropsTotal: number;
  expectedCash: number;
  cashDropsList: CashDrop[];
}

function normalizeShift(raw: unknown): CashierShift {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: String(row.id),
    store_id: String(row.store_id),
    cashier_id: row.cashier_id ? String(row.cashier_id) : null,
    cashier_name: String(row.cashier_name || "Cashier"),
    start_time: row.start_time instanceof Date ? row.start_time.toISOString() : String(row.start_time),
    end_time: row.end_time ? (row.end_time instanceof Date ? row.end_time.toISOString() : String(row.end_time)) : null,
    opening_cash: Number(row.opening_cash || 0),
    expected_cash: Number(row.expected_cash || 0),
    actual_cash: Number(row.actual_cash || 0),
    cash_variance: Number(row.cash_variance || 0),
    pos_card_total: Number(row.pos_card_total || 0),
    bank_transfer_total: Number(row.bank_transfer_total || 0),
    credit_sales_total: Number(row.credit_sales_total || 0),
    total_sales: Number(row.total_sales || 0),
    transactions_count: Number(row.transactions_count || 0),
    cash_drops: Number(row.cash_drops || 0),
    closing_notes: row.closing_notes ? String(row.closing_notes) : null,
    status: (row.status as "open" | "closed") || "open",
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

/**
 * Returns the active open shift for the current store, or null.
 */
export async function getActiveShift(): Promise<CashierShift | null> {
  const session = await getSession();
  if (!session?.storeId) return null;

  try {
    return await withStore<CashierShift | null>(session.storeId, async (client) => {
      const res = await client.query(
        `SELECT * FROM public.cashier_shifts 
         WHERE store_id = $1 AND status = 'open' 
         ORDER BY start_time DESC LIMIT 1`,
        [session.storeId]
      );
      if (res.rows.length === 0) return null;
      return normalizeShift(res.rows[0]);
    });
  } catch (err) {
    console.warn("[getActiveShift] Notice:", err);
    return null;
  }
}

/**
 * Opens a new cashier register shift with starting change float.
 */
export async function startShift(openingCash = 0): Promise<ActionResult<CashierShift>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Authentication required to open cashier shift." };
  }

  const cleanOpeningCash = Math.max(0, Number(openingCash) || 0);
  const cashierName = session.fullName || "Cashier";

  try {
    const shift = await withStore<CashierShift>(session.storeId, async (client) => {
      // Check if an open shift already exists
      const existing = await client.query(
        `SELECT id FROM public.cashier_shifts WHERE store_id = $1 AND status = 'open' LIMIT 1`,
        [session.storeId]
      );
      if (existing.rows.length > 0) {
        throw new Error("A cashier shift is already active. Please close the active shift first.");
      }

      const res = await client.query(
        `INSERT INTO public.cashier_shifts (
           store_id, cashier_id, cashier_name, opening_cash, expected_cash, status
         ) VALUES ($1, $2, $3, $4, $4, 'open')
         RETURNING *`,
        [session.storeId, session.userId || null, cashierName, cleanOpeningCash]
      );

      return normalizeShift(res.rows[0]);
    });

    revalidatePath("/pos");
    return { success: true, data: shift };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to start cashier shift";
    return { success: false, error: message };
  }
}

/**
 * Records a petty cash drop / cash withdrawal from the drawer during shift.
 * (e.g. Paying for generator diesel, sending excess cash to the safe).
 */
export async function recordCashDrop(
  shiftId: string,
  amount: number,
  reason: string
): Promise<ActionResult<CashDrop>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized" };
  }

  const cleanAmount = Math.max(0, Number(amount) || 0);
  const cleanReason = reason.trim() || "Drawer Cash Drop";

  if (cleanAmount <= 0) {
    return { success: false, error: "Please enter a valid cash drop amount." };
  }

  try {
    const drop = await withStore<CashDrop>(session.storeId, async (client) => {
      // 1. Insert drop record
      const res = await client.query(
        `INSERT INTO public.cash_drops (shift_id, store_id, amount, reason)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [shiftId, session.storeId, cleanAmount, cleanReason]
      );

      // 2. Update shift totals
      await client.query(
        `UPDATE public.cashier_shifts
         SET cash_drops = cash_drops + $1,
             expected_cash = expected_cash - $1,
             updated_at = NOW()
         WHERE id = $2 AND store_id = $3`,
        [cleanAmount, shiftId, session.storeId]
      );

      const row = (res.rows[0] && typeof res.rows[0] === "object" ? res.rows[0] : {}) as Record<string, unknown>;
      return {
        id: String(row.id),
        shift_id: String(row.shift_id),
        store_id: String(row.store_id),
        amount: Number(row.amount),
        reason: String(row.reason),
        created_at: String(row.created_at),
      };
    });

    revalidatePath("/pos");
    return { success: true, data: drop };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to record cash drop";
    return { success: false, error: message };
  }
}

/**
 * Computes live sales and totals for an active shift in real-time.
 */
export async function getLiveShiftSummary(shiftId: string): Promise<LiveShiftSummary | null> {
  const session = await getSession();
  if (!session?.storeId) return null;

  try {
    return await withStore<LiveShiftSummary | null>(session.storeId, async (client) => {
      // Fetch shift
      const shiftRes = await client.query(
        `SELECT * FROM public.cashier_shifts WHERE id = $1 AND store_id = $2`,
        [shiftId, session.storeId]
      );
      if (shiftRes.rows.length === 0) return null;
      const shift = normalizeShift(shiftRes.rows[0]);

      // Fetch cash drops
      const dropsRes = await client.query(
        `SELECT * FROM public.cash_drops WHERE shift_id = $1 ORDER BY created_at ASC`,
        [shiftId]
      );
      const cashDropsList: CashDrop[] = dropsRes.rows.map((raw) => {
        const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
        return {
          id: String(r.id),
          shift_id: String(r.shift_id),
          store_id: String(r.store_id),
          amount: Number(r.amount || 0),
          reason: String(r.reason || "Cash Drop"),
          created_at: String(r.created_at || new Date().toISOString()),
        };
      });
      const cashDropsTotal = cashDropsList.reduce((sum, d) => sum + d.amount, 0);

      // Fetch transactions between shift start_time and now (or end_time if closed)
      const params = shift.end_time
        ? [session.storeId, shift.start_time, shift.end_time]
        : [session.storeId, shift.start_time];

      const txQuery = `
        SELECT type, category, amount, description, payment_method, created_at
        FROM public.transactions
        WHERE store_id = $1 
          AND type = 'income'
          AND created_at >= $2
          ${shift.end_time ? "AND created_at <= $3" : ""}
      `;

      const txRes = await client.query(txQuery, params);
      const incomeTxs = txRes.rows;

      // Group payments
      let cashSales = 0;
      let posCardSales = 0;
      let bankTransferSales = 0;
      let creditSales = 0;

      for (const rawTx of incomeTxs) {
        const tx = (rawTx && typeof rawTx === "object" ? rawTx : {}) as Record<string, unknown>;
        const amt = Number(tx.amount || 0);
        const pm = String(tx.payment_method || "").toLowerCase();
        const desc = String(tx.description || "").toLowerCase();
        const methodKey = pm || desc;

        if (methodKey.includes("pos") || methodKey.includes("card")) {
          posCardSales += amt;
        } else if (methodKey.includes("transfer") || methodKey.includes("bank")) {
          bankTransferSales += amt;
        } else if (methodKey.includes("credit") || methodKey.includes("debt")) {
          creditSales += amt;
        } else {
          // Default to cash for income sales
          cashSales += amt;
        }
      }

      const totalSales = cashSales + posCardSales + bankTransferSales + creditSales;
      const transactionsCount = incomeTxs.length;
      const expectedCash = Math.max(0, shift.opening_cash + cashSales - cashDropsTotal);

      return {
        shift,
        cashSales,
        posCardSales,
        bankTransferSales,
        creditSales,
        totalSales,
        transactionsCount,
        cashDropsTotal,
        expectedCash,
        cashDropsList,
      };
    });
  } catch (err) {
    console.warn("[getLiveShiftSummary] Error:", err);
    return null;
  }
}

/**
 * Closes the active shift, balances drawer cash vs actual count, records variance, and locks shift.
 */
export async function closeShift(
  shiftId: string,
  actualCash: number,
  closingNotes = ""
): Promise<ActionResult<CashierShift>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized" };
  }

  const cleanActual = Math.max(0, Number(actualCash) || 0);

  try {
    const summary = await getLiveShiftSummary(shiftId);
    if (!summary) {
      return { success: false, error: "Shift record not found." };
    }

    const variance = cleanActual - summary.expectedCash;

    const closedShift = await withStore<CashierShift>(session.storeId, async (client) => {
      const res = await client.query(
        `UPDATE public.cashier_shifts
         SET end_time = NOW(),
             expected_cash = $1,
             actual_cash = $2,
             cash_variance = $3,
             pos_card_total = $4,
             bank_transfer_total = $5,
             credit_sales_total = $6,
             total_sales = $7,
             transactions_count = $8,
             cash_drops = $9,
             closing_notes = $10,
             status = 'closed',
             updated_at = NOW()
         WHERE id = $11 AND store_id = $12
         RETURNING *`,
        [
          summary.expectedCash,
          cleanActual,
          variance,
          summary.posCardSales,
          summary.bankTransferSales,
          summary.creditSales,
          summary.totalSales,
          summary.transactionsCount,
          summary.cashDropsTotal,
          closingNotes.trim() || null,
          shiftId,
          session.storeId,
        ]
      );

      return normalizeShift(res.rows[0]);
    });

    revalidatePath("/pos");
    revalidatePath("/reports");
    return { success: true, data: closedShift };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to close cashier shift";
    return { success: false, error: message };
  }
}

/**
 * Retrieves shift history for store owner audits and Z-reports.
 */
export async function getShiftHistory(limit = 30): Promise<CashierShift[]> {
  const session = await getSession();
  if (!session?.storeId) return [];

  try {
    return await withStore<CashierShift[]>(session.storeId, async (client) => {
      const res = await client.query(
        `SELECT * FROM public.cashier_shifts 
         WHERE store_id = $1 
         ORDER BY start_time DESC LIMIT $2`,
        [session.storeId, limit]
      );
      return res.rows.map(normalizeShift);
    });
  } catch (err) {
    console.warn("[getShiftHistory] Error:", err);
    return [];
  }
}
