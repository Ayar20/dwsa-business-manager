import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import crypto from "node:crypto";
import { sql } from "@/lib/db";
import { getPaystackSecretKey } from "@/lib/paystack";
import { activateSubscriptionPayment } from "@/lib/subscription-activation";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-paystack-signature");
    const secretKey = getPaystackSecretKey();

    // Mandatory Cryptographic Verification: Fail closed if secret is missing or signature absent
    if (!secretKey) {
      console.error("[Paystack Webhook] FATAL: PAYSTACK_SECRET_KEY is not configured on server.");
      return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
    }

    if (!signature) {
      console.warn("[Paystack Webhook] REJECTED: Request missing x-paystack-signature header.");
      return NextResponse.json({ error: "Missing signature header" }, { status: 401 });
    }

    const hash = crypto
      .createHmac("sha512", secretKey)
      .update(rawBody)
      .digest("hex");

    const sigBuf = Buffer.from(signature, "hex");
    const hashBuf = Buffer.from(hash, "hex");

    if (sigBuf.length !== hashBuf.length || !crypto.timingSafeEqual(sigBuf, hashBuf)) {
      console.warn("[Paystack Webhook] REJECTED: Invalid cryptographic signature.");
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const event = payload.event;
    const data = payload.data;

    console.log(`[Paystack Webhook] Received event: ${event}`);

    if (event === "charge.success") {
      const metadata = (data.metadata && typeof data.metadata === "object" ? data.metadata : {}) as Record<string, unknown>;
      const storeId = metadata?.store_id ? String(metadata.store_id) : null;
      const amount = Number(data.amount) / 100;
      const reference = String(data.reference);
      const channel = String(data.channel || "card");

      // 1. Retail POS Customer Sale via Paystack App / Transfer / QR
      if (metadata.type === "pos_sale" && storeId) {
        const existingTx = await sql`
          SELECT id FROM public.transactions 
          WHERE store_id = ${storeId}::UUID AND description LIKE ${`%${reference}%`}
          LIMIT 1
        `;

        if (existingTx.length === 0) {
          const items = Array.isArray(metadata.items) ? metadata.items : [];
          const itemSummary = items
            .map((i: Record<string, unknown>) => `${String(i.name)} x${Number(i.quantity)}`)
            .join(", ")
            .slice(0, 500) || "Retail POS Sale";

          // Decrement stock
          for (const rawItem of items) {
            const item = rawItem as Record<string, unknown>;
            if (item.productId) {
              await sql`
                UPDATE public.products
                SET quantity = GREATEST(0, quantity - ${Number(item.quantity || 1)}), updated_at = NOW()
                WHERE id = ${String(item.productId)}::UUID AND store_id = ${storeId}::UUID
              `;
            }
          }

          // Insert transaction
          await sql`
            INSERT INTO public.transactions (store_id, type, category, amount, description)
            VALUES (${storeId}::UUID, 'income', 'sales', ${amount}, ${`POS Sale: ${itemSummary} (Paystack ${channel.toUpperCase()} Ref: ${reference})`})
          `;

          // Credit active cashier shift
          const activeShift = await sql`
            SELECT id, pos_card_total, bank_transfer_total, total_sales, transactions_count
            FROM public.cashier_shifts
            WHERE store_id = ${storeId}::UUID AND status = 'open'
            ORDER BY start_time DESC LIMIT 1
          `;

          if (activeShift.length > 0) {
            const shiftId = String((activeShift[0] as Record<string, unknown>).id);
            const isCard = channel === "card";
            await sql`
              UPDATE public.cashier_shifts
              SET pos_card_total = pos_card_total + ${isCard ? amount : 0},
                  bank_transfer_total = bank_transfer_total + ${isCard ? 0 : amount},
                  total_sales = total_sales + ${amount},
                  transactions_count = transactions_count + 1,
                  updated_at = NOW()
              WHERE id = ${shiftId}::UUID AND store_id = ${storeId}::UUID
            `;
          }

          // Credit customer loyalty points if phone provided
          if (metadata.customer_phone) {
            const cleanPhone = String(metadata.customer_phone).trim().replace(/[^0-9+]/g, "");
            if (cleanPhone) {
              const earnedPoints = Math.floor(amount / 100);
              const custName = metadata.customer_name ? String(metadata.customer_name) : "Customer";
              const existingCust = await sql`
                SELECT id, total_spend, visits_count, loyalty_points 
                FROM public.customers 
                WHERE store_id = ${storeId}::UUID AND phone = ${cleanPhone} 
                LIMIT 1
              `;

              if (existingCust.length > 0) {
                const cRow = existingCust[0] as Record<string, unknown>;
                const newSpend = Number(cRow.total_spend || 0) + amount;
                const newVisits = Number(cRow.visits_count || 0) + 1;
                const newPts = Number(cRow.loyalty_points || 0) + earnedPoints;
                const newTier = newSpend >= 1000000 ? "Platinum" : newSpend >= 400000 ? "Gold" : newSpend >= 150000 ? "Silver" : newSpend >= 50000 ? "Bronze" : "Regular";

                await sql`
                  UPDATE public.customers
                  SET full_name = CASE WHEN ${custName} <> 'Customer' THEN ${custName} ELSE full_name END,
                      total_spend = ${newSpend},
                      visits_count = ${newVisits},
                      loyalty_points = ${newPts},
                      vip_tier = ${newTier},
                      updated_at = NOW()
                  WHERE id = ${String(cRow.id)}::UUID AND store_id = ${storeId}::UUID
                `;
              } else {
                const newTier = amount >= 1000000 ? "Platinum" : amount >= 400000 ? "Gold" : amount >= 150000 ? "Silver" : amount >= 50000 ? "Bronze" : "Regular";
                await sql`
                  INSERT INTO public.customers (
                    store_id, full_name, phone, total_spend, visits_count, loyalty_points, vip_tier
                  ) VALUES (${storeId}::UUID, ${custName}, ${cleanPhone}, ${amount}, 1, ${earnedPoints}, ${newTier})
                `;
              }
            }
          }
        }
        console.log(`[Paystack Webhook] Accounted POS retail sale ${reference} for store ${storeId}.`);
      } else if (metadata.type === "debt_repayment" && storeId && metadata.credit_id) {
        // 2. Customer Debt Repayment via 1-Click WhatsApp Payment Link
        const creditId = String(metadata.credit_id);
        const existingTx = await sql`
          SELECT id FROM public.transactions
          WHERE store_id = ${storeId}::UUID AND description LIKE ${`%${reference}%`}
          LIMIT 1
        `;

        if (existingTx.length === 0) {
          const creditRows = await sql`
            SELECT id, customer_name, amount_due, amount_paid
            FROM public.customer_credits
            WHERE id = ${creditId}::UUID AND store_id = ${storeId}::UUID
            LIMIT 1
          `;

          if (creditRows.length > 0) {
            const cRow = creditRows[0] as Record<string, unknown>;
            const amountDue = Number(cRow.amount_due || 0);
            const newPaid = Number(cRow.amount_paid || 0) + amount;
            const newStatus = newPaid >= amountDue ? "settled" : "partially_paid";

            await sql`
              UPDATE public.customer_credits
              SET amount_paid = ${newPaid},
                  status = ${newStatus},
                  updated_at = NOW()
              WHERE id = ${creditId}::UUID AND store_id = ${storeId}::UUID
            `;

            const txDate = new Date().toISOString().split("T")[0];
            await sql`
              INSERT INTO public.transactions (store_id, type, category, amount, payment_method, description, date)
              VALUES (
                ${storeId}::UUID,
                'income',
                'Sales',
                ${amount},
                'Paystack',
                ${`[DEBT RECOVERY] Online payment from ${String(cRow.customer_name)} (Paystack Ref: ${reference})`},
                ${txDate}
              )
            `;
          }
        }
        console.log(`[Paystack Webhook] Settled debt repayment ${reference} for credit ${creditId}.`);
      } else if (metadata.type === "subscription" && storeId) {
        // 3. Store Subscription Billing — shared activation path with
        // type/amount/currency validation and ledger idempotency, so
        // duplicate webhook deliveries never double-extend access.
        const result = await activateSubscriptionPayment({
          status: String(data.status || "success"),
          reference,
          amount: Number(data.amount),
          currency: String(data.currency || ""),
          paid_at: data.paid_at ? String(data.paid_at) : undefined,
          customer: data.customer || null,
          metadata,
        });
        if (!result.success) {
          console.warn(
            `[Paystack Webhook] Subscription activation rejected for ${reference}: ${result.error}`
          );
          // A paid-but-rejected subscription needs human follow-up, not a
          // silent 200. Record it in the platform audit log (best-effort).
          const { writeSystemAudit } = await import("@/lib/platform-audit");
          await writeSystemAudit({
            action: "subscription.activation_rejected",
            targetType: "store",
            targetId: storeId,
            reason: "Paystack webhook charge.success for a subscription was rejected by activation checks; customer may have paid without access being extended.",
            metadata: { reference, error: result.error || "unknown" },
          });
        } else {
          console.log(
            `[Paystack Webhook] Subscription ${reference} for store ${storeId} ${
              result.alreadyProcessed ? "already processed (no-op)" : "activated"
            }.`
          );
        }
      } else if (storeId) {
        // Unknown payment type bound to a store: never treat as subscription.
        console.warn(
          `[Paystack Webhook] Ignoring charge.success ${reference} with unrecognised metadata type: ${String(metadata.type || "(none)")}`
        );
      }
    } else if (event === "subscription.disable" || event === "invoice.payment_failed") {
      const customerCode = data.customer?.customer_code;
      if (customerCode) {
        await sql`
          UPDATE public.subscriptions
          SET status = 'past_due', updated_at = NOW()
          WHERE paystack_customer_code = ${customerCode} AND status = 'active'
        `;
        console.log(`[Paystack Webhook] Flagged customer ${customerCode} as past_due.`);
      }
    }

    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("[Paystack Webhook] Error processing webhook:", err);
    return NextResponse.json({ error: "Webhook processing error" }, { status: 500 });
  }
}
