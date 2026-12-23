"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import type {
  Supplier,
  SupplierInvoice,
  SupplierInvoiceItem,
  SupplierPaymentStatus,
  SupplierInvoiceStatus,
} from "@/types/database";

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

function normalizeSupplier(raw: unknown): Supplier {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: String(r.id),
    store_id: String(r.store_id),
    name: String(r.name || ""),
    company_name: r.company_name ? String(r.company_name) : null,
    phone: r.phone ? String(r.phone) : null,
    email: r.email ? String(r.email) : null,
    address: r.address ? String(r.address) : null,
    payment_terms: String(r.payment_terms || "Net 0 (Cash on Delivery)"),
    notes: r.notes ? String(r.notes) : null,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  };
}

function normalizeInvoice(raw: unknown): SupplierInvoice {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: String(r.id),
    store_id: String(r.store_id),
    supplier_id: r.supplier_id ? String(r.supplier_id) : null,
    supplier_name: String(r.supplier_name || "Supplier"),
    invoice_number: String(r.invoice_number || ""),
    total_amount: Number(r.total_amount || 0),
    paid_amount: Number(r.paid_amount || 0),
    payment_status: (r.payment_status as SupplierPaymentStatus) || "unpaid",
    status: (r.status as SupplierInvoiceStatus) || "received",
    notes: r.notes ? String(r.notes) : null,
    invoice_date: r.invoice_date instanceof Date ? r.invoice_date.toISOString() : String(r.invoice_date),
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  };
}

function normalizeInvoiceItem(raw: unknown): SupplierInvoiceItem {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: String(r.id),
    invoice_id: String(r.invoice_id),
    store_id: String(r.store_id),
    product_id: r.product_id ? String(r.product_id) : null,
    product_name: String(r.product_name || ""),
    quantity: Number(r.quantity || 1),
    unit_cost: Number(r.unit_cost || 0),
    total_cost: Number(r.total_cost || 0),
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  };
}

// -----------------------------------------------------------------------------
// Supplier Directory Operations
// -----------------------------------------------------------------------------

export async function getSuppliers(): Promise<Supplier[]> {
  const session = await getSession();
  if (!session?.storeId) return [];

  try {
    return await withStore<Supplier[]>(session.storeId, async (client) => {
      const res = await client.query(
        `SELECT * FROM public.suppliers WHERE store_id = $1 ORDER BY name ASC`,
        [session.storeId]
      );
      return res.rows.map(normalizeSupplier);
    });
  } catch (err) {
    console.warn("[getSuppliers] Notice:", err);
    return [];
  }
}

export interface CreateSupplierInput {
  name: string;
  companyName?: string;
  phone?: string;
  email?: string;
  address?: string;
  paymentTerms?: string;
  notes?: string;
}

export async function createSupplier(input: CreateSupplierInput): Promise<ActionResult<Supplier>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };

  const cleanName = input.name.trim();
  if (!cleanName) return { success: false, error: "Supplier name is required." };

  try {
    const supplier = await withStore<Supplier>(session.storeId, async (client) => {
      const res = await client.query(
        `INSERT INTO public.suppliers (
           store_id, name, company_name, phone, email, address, payment_terms, notes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          session.storeId,
          cleanName,
          input.companyName?.trim() || null,
          input.phone?.trim() || null,
          input.email?.trim() || null,
          input.address?.trim() || null,
          input.paymentTerms?.trim() || "Net 0 (Cash on Delivery)",
          input.notes?.trim() || null,
        ]
      );
      return normalizeSupplier(res.rows[0]);
    });

    revalidatePath("/suppliers");
    return { success: true, data: supplier };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create supplier";
    return { success: false, error: msg };
  }
}

export async function updateSupplier(
  id: string,
  input: Partial<CreateSupplierInput>
): Promise<ActionResult<Supplier>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };

  try {
    const supplier = await withStore<Supplier>(session.storeId, async (client) => {
      const res = await client.query(
        `UPDATE public.suppliers
         SET name = COALESCE($1, name),
             company_name = COALESCE($2, company_name),
             phone = COALESCE($3, phone),
             email = COALESCE($4, email),
             address = COALESCE($5, address),
             payment_terms = COALESCE($6, payment_terms),
             notes = COALESCE($7, notes),
             updated_at = NOW()
         WHERE id = $8 AND store_id = $9
         RETURNING *`,
        [
          input.name?.trim() || null,
          input.companyName?.trim() || null,
          input.phone?.trim() || null,
          input.email?.trim() || null,
          input.address?.trim() || null,
          input.paymentTerms?.trim() || null,
          input.notes?.trim() || null,
          id,
          session.storeId,
        ]
      );
      if (res.rows.length === 0) throw new Error("Supplier not found");
      return normalizeSupplier(res.rows[0]);
    });

    revalidatePath("/suppliers");
    return { success: true, data: supplier };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update supplier";
    return { success: false, error: msg };
  }
}

export async function deleteSupplier(id: string): Promise<ActionResult<boolean>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };

  try {
    await withStore(session.storeId, async (client) => {
      await client.query(
        `DELETE FROM public.suppliers WHERE id = $1 AND store_id = $2`,
        [id, session.storeId]
      );
    });

    revalidatePath("/suppliers");
    return { success: true, data: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to delete supplier";
    return { success: false, error: msg };
  }
}

// -----------------------------------------------------------------------------
// Restock Purchase Orders & Invoices Operations
// -----------------------------------------------------------------------------

export interface RestockItemInput {
  productId?: string;
  productName: string;
  quantity: number;
  unitCost: number;
}

export interface CreateRestockInvoiceInput {
  supplierId?: string;
  supplierName: string;
  invoiceNumber: string;
  items: RestockItemInput[];
  paidAmount?: number;
  paymentMethod?: string; // 'cash' | 'transfer' | etc.
  notes?: string;
  autoUpdateInventory?: boolean;
}

export async function getSupplierInvoices(): Promise<SupplierInvoice[]> {
  const session = await getSession();
  if (!session?.storeId) return [];

  try {
    return await withStore<SupplierInvoice[]>(session.storeId, async (client) => {
      const invRes = await client.query(
        `SELECT * FROM public.supplier_invoices 
         WHERE store_id = $1 
         ORDER BY invoice_date DESC LIMIT 50`,
        [session.storeId]
      );

      const invoices = invRes.rows.map(normalizeInvoice);
      if (invoices.length === 0) return [];

      const invoiceIds = invoices.map((i) => i.id);
      const itemsRes = await client.query(
        `SELECT * FROM public.supplier_invoice_items 
         WHERE invoice_id = ANY($1::UUID[]) 
         ORDER BY created_at ASC`,
        [invoiceIds]
      );

      const items = itemsRes.rows.map(normalizeInvoiceItem);
      const itemsByInvoice = new Map<string, SupplierInvoiceItem[]>();
      for (const item of items) {
        const list = itemsByInvoice.get(item.invoice_id) || [];
        list.push(item);
        itemsByInvoice.set(item.invoice_id, list);
      }

      return invoices.map((inv) => ({
        ...inv,
        items: itemsByInvoice.get(inv.id) || [],
      }));
    });
  } catch (err) {
    console.warn("[getSupplierInvoices] Error:", err);
    return [];
  }
}

export async function createRestockInvoice(
  input: CreateRestockInvoiceInput
): Promise<ActionResult<SupplierInvoice>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };

  if (!input.items || input.items.length === 0) {
    return { success: false, error: "Please add at least one line item to restock." };
  }

  const supplierName = input.supplierName.trim() || "Supplier";
  const invoiceNumber =
    input.invoiceNumber.trim() || `REC-${Date.now().toString().slice(-6)}`;
  const autoUpdate = input.autoUpdateInventory !== false;

  // Calculate totals
  let totalAmount = 0;
  for (const item of input.items) {
    totalAmount += Math.max(0, item.quantity) * Math.max(0, item.unitCost);
  }

  const paidAmount = Math.min(totalAmount, Math.max(0, Number(input.paidAmount) || 0));
  const paymentStatus: SupplierPaymentStatus =
    paidAmount >= totalAmount
      ? "paid"
      : paidAmount > 0
      ? "partial"
      : "unpaid";

  try {
    const createdInvoice = await withStore<SupplierInvoice>(session.storeId, async (client) => {
      // 1. Create Invoice
      const invRes = await client.query(
        `INSERT INTO public.supplier_invoices (
           store_id, supplier_id, supplier_name, invoice_number, total_amount, paid_amount, payment_status, status, notes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'received', $8)
         RETURNING *`,
        [
          session.storeId,
          input.supplierId || null,
          supplierName,
          invoiceNumber,
          totalAmount,
          paidAmount,
          paymentStatus,
          input.notes?.trim() || null,
        ]
      );
      const invoice = normalizeInvoice(invRes.rows[0]);

      // 2. Insert line items & optionally update products inventory & unit_cost
      const lineItems: SupplierInvoiceItem[] = [];
      for (const item of input.items) {
        const qty = Math.max(1, Number(item.quantity) || 1);
        const cost = Math.max(0, Number(item.unitCost) || 0);
        const total = qty * cost;

        const itemRes = await client.query(
          `INSERT INTO public.supplier_invoice_items (
             invoice_id, store_id, product_id, product_name, quantity, unit_cost, total_cost
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [
            invoice.id,
            session.storeId,
            item.productId || null,
            item.productName.trim(),
            qty,
            cost,
            total,
          ]
        );
        lineItems.push(normalizeInvoiceItem(itemRes.rows[0]));

        // Auto-increment product stock & update product cost price
        if (autoUpdate && item.productId) {
          await client.query(
            `UPDATE public.products
             SET quantity = quantity + $1,
                 unit_cost = CASE WHEN $2 > 0 THEN $2 ELSE unit_cost END,
                 updated_at = NOW()
             WHERE id = $3 AND store_id = $4`,
            [qty, cost, item.productId, session.storeId]
          );
        }
      }

      // 3. If cash was paid, record an expense transaction in store books
      if (paidAmount > 0) {
        const payMethod = input.paymentMethod || "Cash";
        await client.query(
          `INSERT INTO public.transactions (
             store_id, type, category, amount, description
           ) VALUES ($1, 'expense', 'inventory', $2, $3)`,
          [
            session.storeId,
            paidAmount,
            `Restock Invoice #${invoiceNumber} from ${supplierName} (${payMethod})`,
          ]
        );
      }

      invoice.items = lineItems;
      return invoice;
    });

    revalidatePath("/suppliers");
    revalidatePath("/inventory");
    revalidatePath("/reports");
    revalidatePath("/pos");
    return { success: true, data: createdInvoice };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to record restock invoice";
    return { success: false, error: msg };
  }
}

export async function recordSupplierPayment(
  invoiceId: string,
  amount: number,
  paymentMethod = "Cash"
): Promise<ActionResult<SupplierInvoice>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };

  const cleanAmount = Math.max(0, Number(amount) || 0);
  if (cleanAmount <= 0) {
    return { success: false, error: "Please enter a valid payment amount." };
  }

  try {
    const updated = await withStore<SupplierInvoice>(session.storeId, async (client) => {
      const invRes = await client.query(
        `SELECT * FROM public.supplier_invoices WHERE id = $1 AND store_id = $2`,
        [invoiceId, session.storeId]
      );
      if (invRes.rows.length === 0) throw new Error("Invoice not found.");
      const invoice = normalizeInvoice(invRes.rows[0]);

      const newPaid = invoice.paid_amount + cleanAmount;
      const newStatus: SupplierPaymentStatus =
        newPaid >= invoice.total_amount
          ? "paid"
          : newPaid > 0
          ? "partial"
          : "unpaid";

      const updateRes = await client.query(
        `UPDATE public.supplier_invoices
         SET paid_amount = $1,
             payment_status = $2,
             updated_at = NOW()
         WHERE id = $3 AND store_id = $4
         RETURNING *`,
        [newPaid, newStatus, invoiceId, session.storeId]
      );

      // Record transaction
      await client.query(
        `INSERT INTO public.transactions (
           store_id, type, category, amount, description
         ) VALUES ($1, 'expense', 'inventory', $2, $3)`,
        [
          session.storeId,
          cleanAmount,
          `Supplier Payment: Invoice #${invoice.invoice_number} to ${invoice.supplier_name} (${paymentMethod})`,
        ]
      );

      return normalizeInvoice(updateRes.rows[0]);
    });

    revalidatePath("/suppliers");
    revalidatePath("/reports");
    return { success: true, data: updated };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to record payment";
    return { success: false, error: msg };
  }
}
