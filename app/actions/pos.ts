"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { getStoreSettings } from "@/app/actions/settings";
import { generateReceiptNumber } from "@/lib/receipt";
import { sanitizeCurrencyAmount, sanitizeQuantity, sanitizeString } from "@/lib/validation";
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
}

export interface POSCheckoutResult {
  success: boolean;
  receipt?: ReceiptData;
  error?: string;
}

/**
 * Executes a fast multi-item POS checkout:
 * 1. Atomically decrements product inventory in database
 * 2. Inserts an income transaction entry
 * 3. If credit sale, creates a debtor record in customer_credits
 * 4. Generates a complete thermal receipt with WhatsApp capabilities
 */
export async function checkoutPOS(input: POSCheckoutInput): Promise<POSCheckoutResult> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  if (!input.items || input.items.length === 0) {
    return { success: false, error: "Cart is empty. Please add items to checkout." };
  }

  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized: Please log in to process a sale." };
  }
  const storeId = session.storeId;
  const settings = await getStoreSettings();

  const discount = Math.max(0, sanitizeCurrencyAmount(input.discount || 0));
  const receiptNumber = generateReceiptNumber();
  const now = new Date();
  const txDate = now.toISOString().split("T")[0];

  const verifiedReceiptItems: ReceiptItem[] = [];
  let subtotal = 0;
  let grandTotal = 0;

  try {
    await withStore(storeId, async (client) => {
      // 1. Authoritative price verification & concurrency control with FOR UPDATE
      for (const item of input.items) {
        const itemQty = sanitizeQuantity(item.quantity, 1, 100_000);

        if (item.productId) {
          const stockCheck = await client.query<{
            id: string;
            name: string;
            quantity: number;
            unit_price: number | string;
            is_service: boolean;
          }>(
            `SELECT id, name, quantity, unit_price, is_service FROM public.products
             WHERE id = $1 AND store_id = $2
             FOR UPDATE`,
            [item.productId, storeId]
          );

          if (stockCheck.rows.length === 0) {
            throw new Error(`Item "${item.name}" was not found in your catalog.`);
          }

          const productRow = stockCheck.rows[0];
          // Authoritative catalog price directly from DB — immune to client-side price tampering
          const verifiedUnitPrice = Number(productRow.unit_price) || 0;
          const verifiedName = String(productRow.name);

          // If physical good, verify and decrement stock
          if (!productRow.is_service) {
            const currentStock = Number(productRow.quantity);
            if (currentStock < itemQty) {
              throw new Error(
                `Insufficient stock for "${productRow.name}". Requested: ${itemQty}, Available: ${currentStock}.`
              );
            }

            await client.query(
              `UPDATE public.products
               SET quantity = quantity - $1, updated_at = NOW()
               WHERE id = $2 AND store_id = $3`,
              [itemQty, item.productId, storeId]
            );
          }

          verifiedReceiptItems.push({
            name: verifiedName,
            quantity: itemQty,
            unitPrice: verifiedUnitPrice,
            total: itemQty * verifiedUnitPrice,
          });
        } else {
          // Custom / ad-hoc item not in catalog
          const customPrice = sanitizeCurrencyAmount(item.unitPrice);
          const customName = sanitizeString(item.name, 120) || "Custom Item";
          verifiedReceiptItems.push({
            name: customName,
            quantity: itemQty,
            unitPrice: customPrice,
            total: itemQty * customPrice,
          });
        }
      }

      subtotal = verifiedReceiptItems.reduce((sum, item) => sum + item.total, 0);
      grandTotal = Math.max(0, subtotal - discount);

      const itemSummary = verifiedReceiptItems
        .map((i) => `${i.quantity}x ${i.name}`)
        .join(", ")
        .slice(0, 250);

      // 2. Insert master income transaction with server-verified total & payment method
      const resolvedPaymentMethod = input.isCreditSale
        ? "Credit"
        : (input.paymentMethod || "Cash");
      const redeemedPts = Math.max(0, Math.floor(Number(input.loyaltyPointsRedeemed || 0)));
      const earnedPts = input.customerPhone ? Math.floor(grandTotal / 100) : 0;

      await client.query(
        `INSERT INTO public.transactions (
           store_id, type, category, amount, description, date, payment_method,
           receipt_number, customer_phone, loyalty_points_earned, loyalty_points_redeemed, items_json
         )
         VALUES ($1, 'income', 'Sales', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          storeId,
          grandTotal,
          input.isCreditSale
            ? `[CREDIT SALE] ${itemSummary} - Customer: ${input.customerName || "Customer"}`
            : `[POS SALE] ${itemSummary}`,
          txDate,
          resolvedPaymentMethod,
          receiptNumber,
          input.customerPhone?.trim() || null,
          earnedPts,
          redeemedPts,
          JSON.stringify(verifiedReceiptItems),
        ]
      );

      // 3. If credit sale, create debt record with verified amount
      if (input.isCreditSale && input.customerName) {
        await client.query(
          `INSERT INTO public.customer_credits 
           (store_id, customer_name, customer_phone, amount_due, amount_paid, description, due_date, status, receipt_number)
           VALUES ($1, $2, $3, $4, 0, $5, $6, 'unpaid', $7)`,
          [
            storeId,
            sanitizeString(input.customerName, 120),
            sanitizeString(input.customerPhone, 25) || null,
            grandTotal,
            itemSummary,
            input.creditDueDate || null,
            receiptNumber,
          ]
        );
      }

      // 4. Update customer lifetime spend, visit count, and loyalty points
      if (input.customerPhone) {
        const cleanPhone = input.customerPhone.trim().replace(/[^0-9+]/g, "");
        if (cleanPhone) {
          const earnedPoints = Math.floor(grandTotal / 100);
          const custName = sanitizeString(input.customerName || "Customer", 120);

          const existingCust = await client.query(
            `SELECT id, total_spend, visits_count, loyalty_points FROM public.customers WHERE store_id = $1 AND phone = $2 LIMIT 1`,
            [storeId, cleanPhone]
          );

          if (existingCust.rows.length > 0) {
            const cRow = (existingCust.rows[0] && typeof existingCust.rows[0] === "object" ? existingCust.rows[0] : {}) as Record<string, unknown>;
            const newSpend = Number(cRow.total_spend || 0) + grandTotal;
            const newVisits = Number(cRow.visits_count || 0) + 1;
            const currentPts = Number(cRow.loyalty_points || 0);
            const newPts = Math.max(0, currentPts - redeemedPts) + earnedPoints;
            const newTier = newSpend >= 1000000 ? "Platinum" : newSpend >= 400000 ? "Gold" : newSpend >= 150000 ? "Silver" : newSpend >= 50000 ? "Bronze" : "Regular";

            await client.query(
              `UPDATE public.customers
               SET full_name = CASE WHEN $1 <> 'Customer' THEN $1 ELSE full_name END,
                   total_spend = $2,
                   visits_count = $3,
                   loyalty_points = $4,
                   vip_tier = $5,
                   updated_at = NOW()
               WHERE id = $6 AND store_id = $7`,
              [custName, newSpend, newVisits, newPts, newTier, cRow.id, storeId]
            );
          } else {
            const newTier = grandTotal >= 1000000 ? "Platinum" : grandTotal >= 400000 ? "Gold" : grandTotal >= 150000 ? "Silver" : grandTotal >= 50000 ? "Bronze" : "Regular";
            await client.query(
              `INSERT INTO public.customers (
                 store_id, full_name, phone, total_spend, visits_count, loyalty_points, vip_tier
               ) VALUES ($1, $2, $3, $4, 1, $5, $6)`,
              [storeId, custName, cleanPhone, grandTotal, earnedPoints, newTier]
            );
          }
        }
      }
    });

    revalidatePath("/");
    revalidatePath("/inventory");
    revalidatePath("/transactions");
    revalidatePath("/debtors");
    revalidatePath("/reports");

    const receipt: ReceiptData = {
      receiptNumber,
      date: now.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      time: now.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      storeName: settings.name || session?.storeName || "My Store",
      storeAddress: settings.address,
      storePhone: settings.phone,
      storeEmail: settings.email,
      storeLogo: settings.logoUrl || "/icon-192.png",
      currency: settings.currency || "NGN",
      cashierName: session?.fullName || "Store Cashier",
      customerName: input.customerName?.trim() || undefined,
      customerPhone: input.customerPhone?.trim() || undefined,
      paymentMethod: input.isCreditSale ? "Credit" : input.paymentMethod,
      items: verifiedReceiptItems,
      subtotal,
      discount,
      total: grandTotal,
      notes: input.notes?.trim() || undefined,
    };

    return { success: true, receipt };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to complete POS sale";
    console.error("[checkoutPOS] DB Error:", message);
    return { success: false, error: message };
  }
}
