"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore, sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { getStoreSettings } from "@/app/actions/settings";
import { generateReceiptNumber } from "@/lib/receipt";
import { getPaystackSecretKey, verifyTransaction } from "@/lib/paystack";
import { sanitizeString } from "@/lib/validation";
import type { POSCartItem } from "@/app/actions/pos";
import type { ReceiptData, ReceiptItem, PaymentMethod } from "@/types/receipt";

export interface InitiatePOSPaystackInput {
  items: POSCartItem[];
  amount: number;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  discount?: number;
}

export interface DynamicTransferDetails {
  accountNumber: string;
  bankName: string;
  accountName: string;
  expiresAt?: string;
}

export interface InitiatePOSPaystackResult {
  success: boolean;
  authorizationUrl?: string;
  accessCode?: string;
  reference?: string;
  transfer?: DynamicTransferDetails;
  error?: string;
}

export interface VerifyPOSSaleResult {
  success: boolean;
  receipt?: ReceiptData;
  error?: string;
  isPaid?: boolean;
}

/**
 * Initiates a live Paystack transaction for POS checkout (supports Card, Bank Transfer, USSD, QR).
 */
export async function initiatePOSPaystackPayment(
  input: InitiatePOSPaystackInput
): Promise<InitiatePOSPaystackResult> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized" };
  }

  const cleanAmount = Math.max(0, Number(input.amount) || 0);
  if (cleanAmount <= 0) {
    return { success: false, error: "Total amount must be greater than zero." };
  }

  const secretKey = getPaystackSecretKey();
  const cleanRef = `POS_${session.storeId.slice(0, 6)}_${Date.now()}`;
  const payerEmail =
    input.customerEmail?.trim() ||
    `customer_${Date.now().toString().slice(-6)}@dwsabizmanager.xyz`;

  // Dev simulation fallback if key is not configured
  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      return {
        success: false,
        error: "Paystack Secret Key is not configured in server environment.",
      };
    }
    return {
      success: true,
      reference: cleanRef,
      authorizationUrl: `https://checkout.paystack.com/sample?reference=${cleanRef}`,
      accessCode: "sim_access_code",
    };
  }

  try {
    const amountKobo = Math.round(cleanAmount * 100);
    const callbackUrl = `https://www.dwsabizmanager.xyz/pos?paystack_ref=${cleanRef}`;

    // Lookup tenant's dedicated Paystack Subaccount for direct bank settlement
    const storeInfo = await sql`
      SELECT paystack_subaccount_code, paystack_subaccount_active 
      FROM public.stores 
      WHERE id = ${session.storeId}::UUID 
      LIMIT 1
    `;
    const subaccountCode =
      storeInfo[0]?.paystack_subaccount_active && storeInfo[0]?.paystack_subaccount_code
        ? String(storeInfo[0].paystack_subaccount_code)
        : null;

    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: payerEmail,
        amount: amountKobo,
        currency: "NGN",
        reference: cleanRef,
        callback_url: callbackUrl,
        channels: ["card", "bank_transfer", "ussd", "qr", "bank"],
        ...(subaccountCode ? { subaccount: subaccountCode, bearer: "subaccount" } : {}),
        metadata: {
          type: "pos_sale",
          store_id: session.storeId,
          store_name: session.storeName,
          customer_name: input.customerName || null,
          customer_phone: input.customerPhone || null,
          discount: input.discount || 0,
          items: input.items.map((i) => ({
            productId: i.productId,
            name: i.name,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
          })),
        },
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.status) {
      return {
        success: false,
        error: data.message || "Failed to initialize Paystack payment",
      };
    }

    return {
      success: true,
      authorizationUrl: data.data.authorization_url,
      accessCode: data.data.access_code,
      reference: data.data.reference,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Paystack connection error";
    return { success: false, error: msg };
  }
}

/**
 * Generates a one-time Dynamic Virtual Bank Transfer Account via Paystack Charge API
 * so the cashier can display an instant account number on the POS screen.
 */
export async function initiateDynamicTransferAccount(
  input: InitiatePOSPaystackInput
): Promise<InitiatePOSPaystackResult> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized" };
  }

  const cleanAmount = Math.max(0, Number(input.amount) || 0);
  if (cleanAmount <= 0) {
    return { success: false, error: "Total amount must be greater than zero." };
  }

  const secretKey = getPaystackSecretKey();
  const cleanRef = `POS_TRF_${session.storeId.slice(0, 6)}_${Date.now()}`;
  const payerEmail =
    input.customerEmail?.trim() ||
    `customer_${Date.now().toString().slice(-6)}@dwsabizmanager.xyz`;

  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      return { success: false, error: "Paystack Secret Key is not configured." };
    }
    return {
      success: true,
      reference: cleanRef,
      transfer: {
        accountNumber: "9912345678",
        bankName: "Paystack-Titan (Dev Preview)",
        accountName: `${session.storeName || "DWSA"} Checkout`,
        expiresAt: new Date(Date.now() + 30 * 60000).toISOString(),
      },
    };
  }

  try {
    const storeInfo = await sql`
      SELECT paystack_subaccount_code, paystack_subaccount_active 
      FROM public.stores 
      WHERE id = ${session.storeId}::UUID 
      LIMIT 1
    `;
    const subaccountCode =
      storeInfo[0]?.paystack_subaccount_active && storeInfo[0]?.paystack_subaccount_code
        ? String(storeInfo[0].paystack_subaccount_code)
        : null;

    const expiresAt = new Date(Date.now() + 30 * 60000).toISOString();

    const res = await fetch("https://api.paystack.co/charge", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: payerEmail,
        amount: Math.round(cleanAmount * 100),
        currency: "NGN",
        reference: cleanRef,
        bank_transfer: {
          account_expires_at: expiresAt,
        },
        ...(subaccountCode ? { subaccount: subaccountCode, bearer: "subaccount" } : {}),
        metadata: {
          type: "pos_sale",
          store_id: session.storeId,
          store_name: session.storeName,
          customer_name: input.customerName || null,
          customer_phone: input.customerPhone || null,
          discount: input.discount || 0,
          items: input.items.map((i) => ({
            productId: i.productId,
            name: i.name,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
          })),
        },
      }),
    });

    const data = await res.json();
    if (res.ok && data.status && data.data?.account_number) {
      return {
        success: true,
        reference: String(data.data.reference || cleanRef),
        transfer: {
          accountNumber: String(data.data.account_number),
          bankName: String(data.data.bank?.name || "Paystack-Titan"),
          accountName: String(data.data.account_name || session.storeName || "DWSA Checkout"),
          expiresAt: data.data.account_expires_at ? String(data.data.account_expires_at) : expiresAt,
        },
      };
    }

    // Fallback to standard Paystack checkout if direct transfer charge is unavailable
    return await initiatePOSPaystackPayment(input);
  } catch {
    return await initiatePOSPaystackPayment(input);
  }
}

/**
 * Verifies Paystack reference and atomically settles the sale into inventory and active cashier shift.
 */
export async function verifyAndSettlePOSSale(
  reference: string,
  input: InitiatePOSPaystackInput
): Promise<VerifyPOSSaleResult> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    const verifyRes = await verifyTransaction(reference);
    if (!verifyRes.status || !verifyRes.data) {
      return { success: false, error: "Payment not verified yet.", isPaid: false };
    }

    const payData = verifyRes.data;
    if (payData.status !== "success") {
      return {
        success: false,
        error: `Payment status is ${payData.status}`,
        isPaid: false,
      };
    }

    const channel = payData.channel || "card";
    const paymentMethodLabel =
      channel === "card"
        ? "POS / Card"
        : channel === "bank_transfer" || channel === "dedicated_nuban"
        ? "Bank Transfer"
        : `Paystack (${channel})`;

    const paidAmount = payData.amount / 100;
    const storeId = session.storeId;
    const settings = await getStoreSettings();
    const receiptNumber = generateReceiptNumber();
    const now = new Date();

    const verifiedReceiptItems: ReceiptItem[] = input.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      total: i.quantity * i.unitPrice,
    }));

    const itemSummary = input.items
      .map((i) => `${i.name} x${i.quantity}`)
      .join(", ")
      .slice(0, 500);

    // Atomically commit into database
    await withStore(storeId, async (client) => {
      // 1. Check idempotency: avoid double-logging if webhook already processed it
      const existingTx = await client.query(
        `SELECT id FROM public.transactions WHERE store_id = $1 AND description LIKE $2 LIMIT 1`,
        [storeId, `%${reference}%`]
      );

      if (existingTx.rows.length === 0) {
        // 2. Decrement product inventory
        for (const item of input.items) {
          if (item.productId) {
            await client.query(
              `UPDATE public.products 
               SET quantity = GREATEST(0, quantity - $1), updated_at = NOW() 
               WHERE id = $2 AND store_id = $3 AND (is_service IS FALSE OR is_service IS NULL)`,
              [item.quantity, item.productId, storeId]
            );
          }
        }

        // 3. Insert income transaction with Paystack payment method
        await client.query(
          `INSERT INTO public.transactions (store_id, type, category, amount, description, payment_method)
           VALUES ($1, 'income', 'sales', $2, $3, 'Paystack')`,
          [
            storeId,
            paidAmount,
            `POS Sale: ${itemSummary} (Paystack ${channel.toUpperCase()} Ref: ${reference})`,
          ]
        );

        // 4. Update active cashier shift totals if one is open
        const shiftRes = await client.query(
          `SELECT id, pos_card_total, bank_transfer_total, total_sales, transactions_count 
           FROM public.cashier_shifts 
           WHERE store_id = $1 AND status = 'open' 
           ORDER BY start_time DESC LIMIT 1`,
          [storeId]
        );

        if (shiftRes.rows.length > 0) {
          const shiftRow = (shiftRes.rows[0] && typeof shiftRes.rows[0] === "object" ? shiftRes.rows[0] : {}) as Record<string, unknown>;
          const shiftId = String(shiftRow.id);
          const isCard = channel === "card";

          await client.query(
            `UPDATE public.cashier_shifts
             SET pos_card_total = pos_card_total + $1,
                 bank_transfer_total = bank_transfer_total + $2,
                 total_sales = total_sales + $3,
                 transactions_count = transactions_count + 1,
                 updated_at = NOW()
             WHERE id = $4 AND store_id = $5`,
            [isCard ? paidAmount : 0, isCard ? 0 : paidAmount, paidAmount, shiftId, storeId]
          );
        }

        // 5. Update Customer Loyalty points
        if (input.customerPhone) {
          const cleanPhone = input.customerPhone.trim().replace(/[^0-9+]/g, "");
          if (cleanPhone) {
            const earnedPoints = Math.floor(paidAmount / 100);
            const custName = sanitizeString(input.customerName || "Customer", 120);

            const existingCust = await client.query(
              `SELECT id, total_spend, visits_count, loyalty_points FROM public.customers WHERE store_id = $1 AND phone = $2 LIMIT 1`,
              [storeId, cleanPhone]
            );

            if (existingCust.rows.length > 0) {
              const cRow = existingCust.rows[0] as Record<string, unknown>;
              const newSpend = Number(cRow.total_spend || 0) + paidAmount;
              const newVisits = Number(cRow.visits_count || 0) + 1;
              const newPts = Number(cRow.loyalty_points || 0) + earnedPoints;
              const newTier =
                newSpend >= 1000000
                  ? "Platinum"
                  : newSpend >= 400000
                  ? "Gold"
                  : newSpend >= 150000
                  ? "Silver"
                  : newSpend >= 50000
                  ? "Bronze"
                  : "Regular";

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
              const newTier =
                paidAmount >= 1000000
                  ? "Platinum"
                  : paidAmount >= 400000
                  ? "Gold"
                  : paidAmount >= 150000
                  ? "Silver"
                  : paidAmount >= 50000
                  ? "Bronze"
                  : "Regular";
              await client.query(
                `INSERT INTO public.customers (
                   store_id, full_name, phone, total_spend, visits_count, loyalty_points, vip_tier
                 ) VALUES ($1, $2, $3, $4, 1, $5, $6)`,
                [storeId, custName, cleanPhone, paidAmount, earnedPoints, newTier]
              );
            }
          }
        }
      }
    });

    revalidatePath("/pos");
    revalidatePath("/inventory");
    revalidatePath("/transactions");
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
      paymentMethod: (paymentMethodLabel === "POS / Card" || paymentMethodLabel === "Bank Transfer" ? paymentMethodLabel : "Paystack") as PaymentMethod,
      items: verifiedReceiptItems,
      subtotal: paidAmount + (input.discount || 0),
      discount: input.discount || 0,
      total: paidAmount,
      notes: `Paystack Reference: ${reference}`,
    };

    return { success: true, isPaid: true, receipt };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to settle Paystack POS sale";
    return { success: false, error: msg, isPaid: false };
  }
}
