"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore, sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { getStoreSettings } from "@/app/actions/settings";
import { generateReceiptNumber } from "@/lib/receipt";
import { sanitizeString } from "@/lib/validation";
import { lagosToday, lagosReceiptDateTime, isValidDateString } from "@/lib/lagos-date";
import { canonicalCustomerPhone, customerPhoneVariants, isPlausiblePhone } from "@/lib/customer-phone";
import type { PaymentMethod, ReceiptData, ReceiptItem } from "@/types/receipt";

export interface POSCartItem {
  productId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface POSCheckoutInput {
  items: POSCartItem[];
  paymentMethod: PaymentMethod;
  customerName?: string;
  customerPhone?: string;
  discount?: number;
  loyaltyPointsRedeemed?: number;
  notes?: string;
  isCreditSale?: boolean;
  creditDueDate?: string;
  /**
   * Client-generated receipt number used as the idempotency key. The POS
   * generates it once per checkout attempt and the offline queue replays the
   * same number, so a retried/replayed sale returns the original receipt
   * instead of decrementing stock and recording income twice.
   */
  clientReceiptNumber?: string;
}

export interface POSCheckoutResult {
  success: boolean;
  receipt?: ReceiptData;
  /** True when this exact sale was already recorded (retry/offline replay). */
  alreadyRecorded?: boolean;
  error?: string;
}

const PAYMENT_METHODS: PaymentMethod[] = ["Cash", "POS / Card", "Bank Transfer", "Credit", "Paystack"];
const RECEIPT_RE = /^REC-\d{6}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;
/** Loyalty redemption value used by the POS UI: 1 point = ₦5. */
const NAIRA_PER_POINT = 5;

const round2 = (n: number) => Math.round(n * 100) / 100;

function vipTier(totalSpend: number): string {
  return totalSpend >= 1_000_000 ? "Platinum"
    : totalSpend >= 400_000 ? "Gold"
    : totalSpend >= 150_000 ? "Silver"
    : totalSpend >= 50_000 ? "Bronze" : "Regular";
}

export async function checkoutPOS(input: POSCheckoutInput): Promise<POSCheckoutResult> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized: Please log in to process a sale." };
  }
  const storeId = session.storeId;
  const isOwner = session.role === "owner" || session.role === "superadmin";

  if (!Array.isArray(input?.items) || input.items.length === 0) {
    return { success: false, error: "Cart is empty. Please add items to checkout." };
  }
  if (input.items.length > 100) {
    return { success: false, error: "Cart has too many lines (maximum 100)." };
  }
  const paymentMethod: PaymentMethod = PAYMENT_METHODS.includes(input.paymentMethod)
    ? input.paymentMethod
    : "Cash";
  const isCreditSale = Boolean(input.isCreditSale) || paymentMethod === "Credit";
  const customerName = sanitizeString(input.customerName, 120);
  const customerPhoneRaw = sanitizeString(input.customerPhone, 25);
  if (customerPhoneRaw && !isPlausiblePhone(customerPhoneRaw)) {
    return { success: false, error: "Enter a valid customer phone number, or leave it blank." };
  }
  const customerPhone = customerPhoneRaw ? canonicalCustomerPhone(customerPhoneRaw) : "";
  if (isCreditSale && !customerName) {
    return { success: false, error: "Customer name is required for a credit sale, so the debt is recorded against someone." };
  }
  const creditDueDate = input.creditDueDate?.trim() || null;
  if (creditDueDate && !isValidDateString(creditDueDate)) {
    return { success: false, error: "Enter a valid credit due date." };
  }
  if (creditDueDate && creditDueDate < lagosToday()) {
    return { success: false, error: "Credit due date cannot be in the past." };
  }
  const discountRaw = Number(input.discount || 0);
  if (!Number.isFinite(discountRaw) || discountRaw < 0) {
    return { success: false, error: "Discount cannot be negative." };
  }
  const discount = round2(discountRaw);
  const redeemedPts = Number(input.loyaltyPointsRedeemed || 0);
  if (!Number.isInteger(redeemedPts) || redeemedPts < 0) {
    return { success: false, error: "Loyalty points to redeem must be a whole number." };
  }
  if (redeemedPts > 0 && !customerPhone) {
    return { success: false, error: "Enter the customer's phone number to redeem loyalty points." };
  }

  // Merge duplicate catalog lines so stock checks see the true quantity.
  const merged = new Map<string, POSCartItem>();
  for (const item of input.items) {
    const qty = Number(item?.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) {
      return { success: false, error: `Quantity for "${sanitizeString(item?.name, 60) || "an item"}" must be a whole number of at least 1.` };
    }
    if (item.productId) {
      const existing = merged.get(item.productId);
      if (existing) existing.quantity += qty;
      else merged.set(item.productId, { ...item, quantity: qty });
    } else {
      const name = sanitizeString(item.name, 120);
      const price = Number(item.unitPrice);
      if (!name) return { success: false, error: "Custom items need a name." };
      if (!Number.isFinite(price) || price <= 0 || price > 100_000_000) {
        return { success: false, error: `Custom item "${name}" needs a price greater than zero.` };
      }
      merged.set(`custom:${merged.size}`, { name, quantity: qty, unitPrice: round2(price) });
    }
  }
  const items = Array.from(merged.values());

  const clientReceipt = input.clientReceiptNumber?.trim().toUpperCase() || "";
  if (clientReceipt && !RECEIPT_RE.test(clientReceipt)) {
    return { success: false, error: "Invalid receipt reference. Please retry the sale." };
  }
  const receiptNumber = clientReceipt || generateReceiptNumber();
  const settings = await getStoreSettings();
  const now = new Date();
  const txDate = lagosToday(now);

  const buildReceipt = (
    receiptItems: ReceiptItem[],
    subtotal: number,
    total: number,
    method: PaymentMethod,
    when: Date
  ): ReceiptData => {
    const { date, time } = lagosReceiptDateTime(when);
    return {
      receiptNumber,
      date,
      time,
      storeName: settings.name || session.storeName || "My Store",
      storeAddress: settings.address,
      storePhone: settings.phone,
      storeEmail: settings.email,
      storeLogo: settings.logoUrl || "/icon-192.png",
      currency: settings.currency || "NGN",
      cashierName: session.fullName || "Store Cashier",
      customerName: customerName || undefined,
      customerPhone: customerPhoneRaw || undefined,
      paymentMethod: method,
      items: receiptItems,
      subtotal,
      discount: round2(subtotal - total),
      total,
      notes: sanitizeString(input.notes, 300) || undefined,
    };
  };

  try {
    // A receipt number already used by another store must not be reused here,
    // or the public verification page could show the wrong store's sale.
    if (clientReceipt) {
      const clash = await sql`
        SELECT store_id FROM public.transactions
        WHERE receipt_number = ${receiptNumber} AND store_id <> ${storeId}::UUID
        LIMIT 1
      `;
      if (clash.length > 0) {
        return { success: false, error: "Receipt reference already used. Please retry the sale." };
      }
    }

    let alreadyRecorded = false;
    let receipt: ReceiptData | null = null;

    await withStore(storeId, async (client) => {
      // Idempotent replay: this sale is already in the ledger.
      const existing = await client.query<Record<string, unknown>>(
        `SELECT amount, payment_method, items_json, customer_phone, created_at
         FROM public.transactions
         WHERE store_id = $1 AND receipt_number = $2
         LIMIT 1`,
        [storeId, receiptNumber]
      );
      if (existing.rows.length > 0) {
        const row = existing.rows[0];
        const storedItems: ReceiptItem[] = Array.isArray(row.items_json)
          ? (row.items_json as ReceiptItem[])
          : [];
        const subtotal = round2(storedItems.reduce((s, i) => s + Number(i.total || 0), 0));
        const total = Number(row.amount || 0);
        const when = row.created_at ? new Date(String(row.created_at)) : now;
        receipt = buildReceipt(
          storedItems,
          Math.max(subtotal, total),
          total,
          (PAYMENT_METHODS.includes(row.payment_method as PaymentMethod)
            ? row.payment_method
            : "Cash") as PaymentMethod,
          Number.isNaN(when.getTime()) ? now : when
        );
        alreadyRecorded = true;
        return;
      }

      const verifiedItems: ReceiptItem[] = [];
      for (const item of items) {
        if (item.productId) {
          const stockCheck = await client.query<{
            id: string; name: string; quantity: number;
            unit_price: number | string; is_service: boolean; expiry_date: string | null;
          }>(
            `SELECT id, name, quantity, unit_price, is_service, expiry_date
             FROM public.products
             WHERE id = $1 AND store_id = $2
             FOR UPDATE`,
            [item.productId, storeId]
          );
          if (stockCheck.rows.length === 0) {
            throw new Error(`Item "${sanitizeString(item.name, 60)}" was not found in your catalog.`);
          }
          const product = stockCheck.rows[0];
          const unitPrice = Number(product.unit_price) || 0;
          if (unitPrice <= 0) {
            throw new Error(`"${product.name}" has no selling price set. Ask the owner to fix it in Inventory.`);
          }
          if (!product.is_service) {
            const expiry = product.expiry_date ? String(product.expiry_date).split("T")[0] : null;
            if (expiry && expiry < txDate) {
              throw new Error(`"${product.name}" expired on ${expiry} and cannot be sold.`);
            }
            if (Number(product.quantity) < item.quantity) {
              throw new Error(
                `Insufficient stock for "${product.name}". Requested: ${item.quantity}, Available: ${product.quantity}.`
              );
            }
            await client.query(
              `UPDATE public.products SET quantity = quantity - $1, updated_at = NOW()
               WHERE id = $2 AND store_id = $3`,
              [item.quantity, item.productId, storeId]
            );
          }
          verifiedItems.push({
            name: String(product.name),
            quantity: item.quantity,
            unitPrice,
            total: round2(item.quantity * unitPrice),
          });
        } else {
          verifiedItems.push({
            name: item.name,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            total: round2(item.quantity * item.unitPrice),
          });
        }
      }

      const subtotal = round2(verifiedItems.reduce((s, i) => s + i.total, 0));
      if (discount > subtotal) {
        throw new Error("Discount cannot be more than the cart subtotal.");
      }
      if (!isOwner && discount > round2(subtotal * 0.1)) {
        throw new Error("Staff discounts are limited to 10% of the subtotal. Ask the store owner for a bigger discount.");
      }
      const grandTotal = round2(subtotal - discount);
      if (isCreditSale && grandTotal <= 0) {
        throw new Error("A credit sale must have an amount owing. Reduce the discount.");
      }

      // Loyalty redemption is checked against the real balance, in-store.
      let customerRow: Record<string, unknown> | null = null;
      if (customerPhone) {
        const cust = await client.query<Record<string, unknown>>(
          `SELECT * FROM public.customers
           WHERE store_id = $1 AND phone = ANY($2::TEXT[])
           ORDER BY created_at ASC LIMIT 1 FOR UPDATE`,
          [storeId, customerPhoneVariants(customerPhoneRaw)]
        );
        customerRow = cust.rows[0] ?? null;
      }
      if (redeemedPts > 0) {
        if (!customerRow) {
          throw new Error("No loyalty account found for that phone number, so points cannot be redeemed.");
        }
        const balance = Number(customerRow.loyalty_points || 0);
        if (redeemedPts > balance) {
          throw new Error(`Customer only has ${balance} loyalty points available.`);
        }
        if (discount + 0.005 < redeemedPts * NAIRA_PER_POINT - NAIRA_PER_POINT) {
          throw new Error("Redeemed points must be applied as a discount on this sale.");
        }
      }

      const itemSummary = verifiedItems
        .map((i) => `${i.quantity}x ${i.name}`)
        .join(", ")
        .slice(0, 250);
      const earnedPts = customerPhone ? Math.floor(grandTotal / 100) : 0;
      const resolvedMethod: PaymentMethod = isCreditSale ? "Credit" : paymentMethod;

      await client.query(
        `INSERT INTO public.transactions (
           store_id, type, category, amount, description, date, payment_method,
           receipt_number, customer_phone, loyalty_points_earned, loyalty_points_redeemed, items_json
         ) VALUES ($1,'income','Sales',$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          storeId, grandTotal,
          isCreditSale
            ? `[CREDIT SALE] ${itemSummary} - Customer: ${customerName}`
            : `[POS SALE] ${itemSummary}`,
          txDate, resolvedMethod, receiptNumber,
          customerPhone || null, earnedPts, redeemedPts,
          JSON.stringify(verifiedItems),
        ]
      );

      if (isCreditSale) {
        await client.query(
          `INSERT INTO public.customer_credits
             (store_id, customer_name, customer_phone, amount_due, amount_paid, description, due_date, status, receipt_number)
           VALUES ($1,$2,$3,$4,0,$5,$6,'unpaid',$7)`,
          [storeId, customerName, customerPhone || null, grandTotal, itemSummary, creditDueDate, receiptNumber]
        );
      }

      if (customerPhone) {
        if (customerRow) {
          const newSpend = round2(Number(customerRow.total_spend || 0) + grandTotal);
          await client.query(
            `UPDATE public.customers
             SET phone = $1,
                 full_name = CASE WHEN $2 <> '' THEN $2 ELSE full_name END,
                 total_spend = $3,
                 visits_count = visits_count + 1,
                 loyalty_points = GREATEST(0, loyalty_points - $4) + $5,
                 vip_tier = $6,
                 updated_at = NOW()
             WHERE id = $7 AND store_id = $8`,
            [
              customerPhone, customerName, newSpend, redeemedPts, earnedPts,
              vipTier(newSpend), customerRow.id, storeId,
            ]
          );
        } else {
          await client.query(
            `INSERT INTO public.customers
               (store_id, full_name, phone, total_spend, visits_count, loyalty_points, vip_tier)
             VALUES ($1,$2,$3,$4,1,$5,$6)`,
            [
              storeId, customerName || "Customer", customerPhone, grandTotal,
              earnedPts, vipTier(grandTotal),
            ]
          );
        }
      }

      receipt = buildReceipt(verifiedItems, subtotal, grandTotal, resolvedMethod, now);
    });

    revalidatePath("/");
    revalidatePath("/inventory");
    revalidatePath("/transactions");
    revalidatePath("/debtors");
    revalidatePath("/customers");
    revalidatePath("/reports");
    return { success: true, receipt: receipt ?? undefined, alreadyRecorded };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to complete POS sale";
    console.error("[checkoutPOS] Error:", message);
    return { success: false, error: message };
  }
}
