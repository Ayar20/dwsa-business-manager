"use server";

import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";

export interface LowStockNotificationItem {
  id: string;
  name: string;
  quantity: number;
  reorder_threshold: number;
}

export interface ExpiringNotificationItem {
  id: string;
  name: string;
  expiry_date: string;
  daysRemaining: number;
}

export interface StoreNotifications {
  lowStockItems: LowStockNotificationItem[];
  expiringItems: ExpiringNotificationItem[];
  hasPayoutAccount: boolean;
  unpaidDebtorsCount: number;
  unpaidDebtorsTotal: number;
  totalAlertsCount: number;
}

export async function getStoreNotifications(): Promise<StoreNotifications> {
  const session = await getSession();
  if (!session?.storeId) {
    return {
      lowStockItems: [],
      expiringItems: [],
      hasPayoutAccount: true,
      unpaidDebtorsCount: 0,
      unpaidDebtorsTotal: 0,
      totalAlertsCount: 0,
    };
  }

  const storeId = session.storeId;

  try {
    // 1. Check Low Stock Items
    const lowStockRows = await sql`
      SELECT id, name, quantity, COALESCE(reorder_threshold, 5)::INT AS reorder_threshold
      FROM public.products
      WHERE store_id = ${storeId}::UUID
        AND COALESCE(is_service, FALSE) = FALSE
        AND quantity <= COALESCE(reorder_threshold, 5)
      ORDER BY quantity ASC
      LIMIT 8
    `;

    const lowStockItems: LowStockNotificationItem[] = lowStockRows.map((r) => ({
      id: String((r as Record<string, unknown>).id),
      name: String((r as Record<string, unknown>).name),
      quantity: Number((r as Record<string, unknown>).quantity),
      reorder_threshold: Number((r as Record<string, unknown>).reorder_threshold),
    }));

    // 2. Check Expiring Items (within next 30 days)
    const expiringRows = await sql`
      SELECT id, name, expiry_date::TEXT AS expiry_date,
             (expiry_date::DATE - CURRENT_DATE) AS days_remaining
      FROM public.products
      WHERE store_id = ${storeId}::UUID
        AND COALESCE(is_service, FALSE) = FALSE
        AND expiry_date IS NOT NULL
        AND expiry_date <= (CURRENT_DATE + INTERVAL '30 days')
      ORDER BY expiry_date ASC
      LIMIT 8
    `;

    const expiringItems: ExpiringNotificationItem[] = expiringRows.map((r) => ({
      id: String((r as Record<string, unknown>).id),
      name: String((r as Record<string, unknown>).name),
      expiry_date: String((r as Record<string, unknown>).expiry_date).split("T")[0],
      daysRemaining: Number((r as Record<string, unknown>).days_remaining ?? 0),
    }));

    // 3. Check Payout Subaccount Configuration
    const storeRows = await sql`
      SELECT paystack_subaccount_code
      FROM public.stores
      WHERE id = ${storeId}::UUID
      LIMIT 1
    `;
    const hasPayoutAccount = Boolean(
      (storeRows[0] as Record<string, unknown>)?.paystack_subaccount_code
    );

    // 4. Check Unpaid Debtors
    const debtorRows = await sql`
      SELECT COUNT(*)::INT AS cnt,
             COALESCE(SUM(GREATEST(0, amount_due - amount_paid)), 0)::NUMERIC AS total
      FROM public.customer_credits
      WHERE store_id = ${storeId}::UUID
        AND status <> 'settled'
    `;
    const unpaidDebtorsCount = Number((debtorRows[0] as Record<string, unknown>)?.cnt || 0);
    const unpaidDebtorsTotal = Number((debtorRows[0] as Record<string, unknown>)?.total || 0);

    const totalAlertsCount =
      lowStockItems.length +
      expiringItems.length +
      (hasPayoutAccount ? 0 : 1);

    return {
      lowStockItems,
      expiringItems,
      hasPayoutAccount,
      unpaidDebtorsCount,
      unpaidDebtorsTotal,
      totalAlertsCount,
    };
  } catch (error) {
    console.error("[getStoreNotifications] Error fetching alerts:", error);
    return {
      lowStockItems: [],
      expiringItems: [],
      hasPayoutAccount: true,
      unpaidDebtorsCount: 0,
      unpaidDebtorsTotal: 0,
      totalAlertsCount: 0,
    };
  }
}
