"use server";

import { withStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { lagosToday } from "@/lib/lagos-date";
import type { Product, Transaction } from "@/types/database";

export interface DashboardSummary {
  /** Lagos business date these figures belong to (YYYY-MM-DD). */
  date: string;
  isOwner: boolean;
  todayIncome: number;
  /** Null for staff: expenses, profit and stock value are owner-only. */
  todayExpense: number | null;
  todayNet: number | null;
  todayTransactionCount: number;
  skuCount: number;
  /** Retail value of physical stock on hand. Null for staff. */
  stockRetailValue: number | null;
  lowStockCount: number;
  lowStockItems: Product[];
  recentTransactions: Transaction[];
}

export interface DashboardResult {
  success: boolean;
  data?: DashboardSummary;
  error?: string;
}

/**
 * Dashboard figures aggregated in SQL over the full Lagos business day.
 * (Previously the page summed only the 10 most recent ledger rows, so a busy
 * day under-reported income, and used the UTC date.)
 */
export async function getDashboardSummary(): Promise<DashboardResult> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Please sign in again to see your store dashboard." };
  }
  const isOwner = session.role === "owner" || session.role === "superadmin";
  const today = lagosToday();

  try {
    const data = await withStore<DashboardSummary>(session.storeId, async (client) => {
      const totals = await client.query<Record<string, unknown>>(
        `SELECT
           COALESCE(SUM(amount) FILTER (WHERE type = 'income'), 0) AS income,
           COALESCE(SUM(amount) FILTER (WHERE type = 'expense'), 0) AS expense,
           COUNT(*) AS tx_count
         FROM public.transactions
         WHERE store_id = $1 AND date = $2::DATE`,
        [session.storeId, today]
      );
      const t = totals.rows[0] ?? {};
      const todayIncome = Number(t.income || 0);
      const todayExpense = Number(t.expense || 0);

      const stock = await client.query<Record<string, unknown>>(
        `SELECT
           COUNT(*) AS sku_count,
           COALESCE(SUM(quantity * unit_price) FILTER (WHERE NOT COALESCE(is_service, FALSE)), 0) AS retail_value,
           COUNT(*) FILTER (
             WHERE NOT COALESCE(is_service, FALSE)
               AND quantity <= COALESCE(reorder_threshold, 5)
           ) AS low_stock_count
         FROM public.products
         WHERE store_id = $1`,
        [session.storeId]
      );
      const s = stock.rows[0] ?? {};

      const low = await client.query<Record<string, unknown>>(
        `SELECT id, store_id, name, category, quantity, unit_price, is_service,
                barcode, expiry_date, reorder_threshold, created_at, updated_at
         FROM public.products
         WHERE store_id = $1
           AND NOT COALESCE(is_service, FALSE)
           AND quantity <= COALESCE(reorder_threshold, 5)
         ORDER BY quantity ASC, name ASC
         LIMIT 8`,
        [session.storeId]
      );

      const recent = await client.query<Record<string, unknown>>(
        `SELECT id, store_id, type, category, amount, description, payment_method,
                receipt_number, date, created_at, updated_at
         FROM public.transactions
         WHERE store_id = $1 ${isOwner ? "" : "AND type = 'income'"}
         ORDER BY date DESC, created_at DESC
         LIMIT 5`,
        [session.storeId]
      );

      return {
        date: today,
        isOwner,
        todayIncome,
        todayExpense: isOwner ? todayExpense : null,
        todayNet: isOwner ? todayIncome - todayExpense : null,
        todayTransactionCount: Number(t.tx_count || 0),
        skuCount: Number(s.sku_count || 0),
        stockRetailValue: isOwner ? Number(s.retail_value || 0) : null,
        lowStockCount: Number(s.low_stock_count || 0),
        lowStockItems: low.rows.map((r) => ({
          id: String(r.id),
          store_id: String(r.store_id),
          name: String(r.name),
          category: (r.category as string | null) ?? null,
          quantity: Number(r.quantity || 0),
          unit_cost: 0,
          cost_visible: false,
          unit_price: Number(r.unit_price || 0),
          is_service: Boolean(r.is_service),
          barcode: (r.barcode as string | null) ?? null,
          expiry_date: r.expiry_date ? String(r.expiry_date).split("T")[0] : null,
          reorder_threshold: Number(r.reorder_threshold ?? 5),
          created_at: String(r.created_at ?? ""),
          updated_at: String(r.updated_at ?? ""),
        })),
        recentTransactions: recent.rows.map((r) => ({
          id: String(r.id),
          store_id: String(r.store_id),
          type: r.type as Transaction["type"],
          category: String(r.category ?? ""),
          amount: Number(r.amount || 0),
          description: (r.description as string | null) ?? null,
          payment_method: (r.payment_method as string | null) ?? null,
          receipt_number: (r.receipt_number as string | null) ?? null,
          date: r.date ? String(r.date).split("T")[0] : "",
          created_at: String(r.created_at ?? ""),
          updated_at: String(r.updated_at ?? ""),
        })),
      };
    });
    return { success: true, data };
  } catch (err) {
    console.error("[getDashboardSummary] Error:", err);
    return {
      success: false,
      error: "Could not load today's figures. Check your connection and try again.",
    };
  }
}
