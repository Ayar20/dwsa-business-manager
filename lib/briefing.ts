import { sql } from "@/lib/db";

export interface DailyBriefingData {
  storeId: string;
  storeName: string;
  currency: string;
  dateLabel: string;
  todayRevenue: number;
  todayExpenses: number;
  todayNetProfit: number;
  transactionsCount: number;
  paymentBreakdown: {
    cash: number;
    pos: number;
    transfer: number;
    paystack: number;
    credit: number;
  };
  shiftsClosedToday: number;
  shiftVarianceTotal: number;
  lowStockCount: number;
  lowStockNames: string[];
  expiringSoonCount: number;
  unpaidDebtorsCount: number;
  unpaidDebtorsTotal: number;
}

function fmtMoney(amount: number, currency = "NGN"): string {
  const symbol = currency === "NGN" ? "₦" : currency === "USD" ? "$" : `${currency} `;
  return `${symbol}${Math.round(amount).toLocaleString("en-NG")}`;
}

export async function generateStoreDailyBriefing(
  storeId: string
): Promise<DailyBriefingData | null> {
  const storeRows = await sql`
    SELECT id, name, currency
    FROM public.stores
    WHERE id = ${storeId}::UUID
    LIMIT 1
  `;

  if (storeRows.length === 0) return null;
  const store = storeRows[0] as Record<string, unknown>;
  const storeName = String(store.name || "Store");
  const currency = String(store.currency || "NGN");

  const todayStr = new Date().toISOString().split("T")[0];
  const dateLabel = new Date().toLocaleDateString("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  // 1. Today's transactions
  const txRows = await sql`
    SELECT type, amount, payment_method, description
    FROM public.transactions
    WHERE store_id = ${storeId}::UUID
      AND (date = ${todayStr}::DATE OR created_at::DATE = ${todayStr}::DATE)
  `;

  let todayRevenue = 0;
  let todayExpenses = 0;
  let transactionsCount = 0;
  const paymentBreakdown = { cash: 0, pos: 0, transfer: 0, paystack: 0, credit: 0 };

  for (const raw of txRows) {
    const tx = raw as Record<string, unknown>;
    const amt = Number(tx.amount || 0);
    if (tx.type === "income") {
      todayRevenue += amt;
      transactionsCount += 1;
      const pm = String(tx.payment_method || "").toLowerCase();
      const desc = String(tx.description || "").toLowerCase();
      const key = pm || desc;

      if (key.includes("paystack")) paymentBreakdown.paystack += amt;
      else if (key.includes("pos") || key.includes("card")) paymentBreakdown.pos += amt;
      else if (key.includes("transfer") || key.includes("bank")) paymentBreakdown.transfer += amt;
      else if (key.includes("credit") || key.includes("debt")) paymentBreakdown.credit += amt;
      else paymentBreakdown.cash += amt;
    } else if (tx.type === "expense") {
      todayExpenses += amt;
    }
  }

  // 2. Shifts closed today
  const shiftRows = await sql`
    SELECT cash_variance
    FROM public.cashier_shifts
    WHERE store_id = ${storeId}::UUID
      AND status = 'closed'
      AND end_time::DATE = ${todayStr}::DATE
  `;
  const shiftsClosedToday = shiftRows.length;
  const shiftVarianceTotal = shiftRows.reduce(
    (sum, r) => sum + Number((r as Record<string, unknown>).cash_variance || 0),
    0
  );

  // 3. Low stock & Expiring products
  const lowStockRows = await sql`
    SELECT name
    FROM public.products
    WHERE store_id = ${storeId}::UUID
      AND COALESCE(is_service, FALSE) = FALSE
      AND quantity <= COALESCE(reorder_threshold, 5)
    ORDER BY quantity ASC
    LIMIT 10
  `;
  const lowStockCount = lowStockRows.length;
  const lowStockNames = lowStockRows.slice(0, 3).map((r) => String((r as Record<string, unknown>).name));

  const expiringRows = await sql`
    SELECT COUNT(*)::INT AS cnt
    FROM public.products
    WHERE store_id = ${storeId}::UUID
      AND expiry_date IS NOT NULL
      AND expiry_date <= (CURRENT_DATE + INTERVAL '30 days')
  `;
  const expiringSoonCount = Number((expiringRows[0] as Record<string, unknown>)?.cnt || 0);

  // 4. Unpaid Debtors
  const debtRows = await sql`
    SELECT COUNT(*)::INT AS cnt, COALESCE(SUM(GREATEST(0, amount_due - amount_paid)), 0)::NUMERIC AS total
    FROM public.customer_credits
    WHERE store_id = ${storeId}::UUID
      AND status <> 'settled'
  `;
  const unpaidDebtorsCount = Number((debtRows[0] as Record<string, unknown>)?.cnt || 0);
  const unpaidDebtorsTotal = Number((debtRows[0] as Record<string, unknown>)?.total || 0);

  return {
    storeId,
    storeName,
    currency,
    dateLabel,
    todayRevenue,
    todayExpenses,
    todayNetProfit: todayRevenue - todayExpenses,
    transactionsCount,
    paymentBreakdown,
    shiftsClosedToday,
    shiftVarianceTotal,
    lowStockCount,
    lowStockNames,
    expiringSoonCount,
    unpaidDebtorsCount,
    unpaidDebtorsTotal,
  };
}

export function formatBriefingWhatsAppText(d: DailyBriefingData): string {
  const varianceLine =
    d.shiftsClosedToday === 0
      ? "⏳ No shift closed yet today"
      : Math.abs(d.shiftVarianceTotal) < 1
      ? `✅ Balanced (${d.shiftsClosedToday} shift${d.shiftsClosedToday > 1 ? "s" : ""})`
      : d.shiftVarianceTotal < 0
      ? `⚠️ Shortage: -${fmtMoney(Math.abs(d.shiftVarianceTotal), d.currency)}`
      : `ℹ️ Surplus: +${fmtMoney(d.shiftVarianceTotal, d.currency)}`;

  return [
    `📊 *DWSA DAILY EXECUTIVE BRIEFING*`,
    `🏪 *${d.storeName}*`,
    `📅 ${d.dateLabel}`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `💰 *Total Revenue:* ${fmtMoney(d.todayRevenue, d.currency)} (${d.transactionsCount} sales)`,
    `📉 *Operating Expenses:* ${fmtMoney(d.todayExpenses, d.currency)}`,
    `📈 *Net Cashflow:* ${fmtMoney(d.todayNetProfit, d.currency)}`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `💳 *Payment Breakdown:*`,
    `• Cash: ${fmtMoney(d.paymentBreakdown.cash, d.currency)}`,
    `• Transfer: ${fmtMoney(d.paymentBreakdown.transfer, d.currency)}`,
    `• POS / Card: ${fmtMoney(d.paymentBreakdown.pos, d.currency)}`,
    d.paymentBreakdown.paystack > 0 ? `• Paystack Online: ${fmtMoney(d.paymentBreakdown.paystack, d.currency)}` : "",
    d.paymentBreakdown.credit > 0 ? `• Credit Given: ${fmtMoney(d.paymentBreakdown.credit, d.currency)}` : "",
    `━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `⚖️ *Drawer Audit:* ${varianceLine}`,
    `📦 *Low Stock Alerts:* ${d.lowStockCount} item(s)${d.lowStockNames.length > 0 ? ` (${d.lowStockNames.join(", ")})` : ""}`,
    d.expiringSoonCount > 0 ? `⏰ *Expiring Within 30d:* ${d.expiringSoonCount} product(s)` : "",
    `📒 *Unpaid Debtors:* ${fmtMoney(d.unpaidDebtorsTotal, d.currency)} (${d.unpaidDebtorsCount} accounts)`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `Powered by DWSA Business Manager`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatBriefingEmailHtml(d: DailyBriefingData): string {
  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
      <div style="background: #0f172a; color: #ffffff; padding: 24px;">
        <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #34d399; font-weight: 700;">DWSA Nightly Executive Briefing</p>
        <h1 style="margin: 6px 0 2px; font-size: 20px;">${d.storeName}</h1>
        <p style="margin: 0; font-size: 13px; color: #94a3b8;">${d.dateLabel}</p>
      </div>
      <div style="padding: 24px; color: #1e293b;">
        <div style="display: flex; gap: 12px; margin-bottom: 20px;">
          <div style="flex: 1; background: #f8fafc; padding: 14px; border-radius: 12px; border: 1px solid #e2e8f0;">
            <div style="font-size: 11px; color: #64748b;">Today's Revenue</div>
            <div style="font-size: 20px; font-weight: 800; color: #059669;">${fmtMoney(d.todayRevenue, d.currency)}</div>
            <div style="font-size: 11px; color: #64748b;">${d.transactionsCount} transactions</div>
          </div>
          <div style="flex: 1; background: #f8fafc; padding: 14px; border-radius: 12px; border: 1px solid #e2e8f0;">
            <div style="font-size: 11px; color: #64748b;">Net Cashflow</div>
            <div style="font-size: 20px; font-weight: 800; color: #0f172a;">${fmtMoney(d.todayNetProfit, d.currency)}</div>
            <div style="font-size: 11px; color: #64748b;">Expenses: ${fmtMoney(d.todayExpenses, d.currency)}</div>
          </div>
        </div>
        <h3 style="font-size: 13px; text-transform: uppercase; color: #64748b; margin: 16px 0 8px;">Payment Channels</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr><td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9;">Physical Cash</td><td style="text-align: right; font-weight: 700;">${fmtMoney(d.paymentBreakdown.cash, d.currency)}</td></tr>
          <tr><td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9;">Bank Transfer</td><td style="text-align: right; font-weight: 700;">${fmtMoney(d.paymentBreakdown.transfer, d.currency)}</td></tr>
          <tr><td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9;">POS / Card</td><td style="text-align: right; font-weight: 700;">${fmtMoney(d.paymentBreakdown.pos, d.currency)}</td></tr>
          <tr><td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9;">Paystack Online</td><td style="text-align: right; font-weight: 700;">${fmtMoney(d.paymentBreakdown.paystack, d.currency)}</td></tr>
        </table>
        <div style="margin-top: 20px; padding: 14px; background: #f8fafc; border-radius: 12px; font-size: 13px;">
          <div><strong>Shift Variance:</strong> ${fmtMoney(d.shiftVarianceTotal, d.currency)} (${d.shiftsClosedToday} closed)</div>
          <div style="margin-top: 6px;"><strong>Low Stock Alerts:</strong> ${d.lowStockCount} item(s) ${d.lowStockNames.length > 0 ? `(${d.lowStockNames.join(", ")})` : ""}</div>
          <div style="margin-top: 6px;"><strong>Expiring (30d):</strong> ${d.expiringSoonCount} product(s)</div>
          <div style="margin-top: 6px;"><strong>Unpaid Debtors:</strong> ${fmtMoney(d.unpaidDebtorsTotal, d.currency)} (${d.unpaidDebtorsCount} accounts)</div>
        </div>
      </div>
    </div>
  `;
}
