"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession, type SessionData } from "@/lib/auth/session";
import { sanitizeString } from "@/lib/validation";
import { isValidDateString } from "@/lib/lagos-date";
import type { Product } from "@/types/database";

export interface CreateProductInput {
  storeId?: string;
  name: string;
  category?: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  isService?: boolean;
  barcode?: string;
  expiryDate?: string;
  reorderThreshold?: number;
}

export interface UpdateProductInput extends CreateProductInput {
  id: string;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

const MAX_MONEY = 100_000_000;
const MAX_QTY = 1_000_000;

function isOwner(session: SessionData | null): boolean {
  return session?.role === "owner" || session?.role === "superadmin";
}

async function requireSession(): Promise<SessionData> {
  const session = await getSession();
  if (!session?.storeId) throw new Error("Unauthorized: A valid store session is required.");
  return session;
}

/** Catalog prices, costs and stock levels are owner-controlled (anti-theft). */
async function requireOwner(): Promise<SessionData> {
  const session = await requireSession();
  if (!isOwner(session)) {
    throw new Error("Forbidden: Only the store owner can change products, prices or stock levels.");
  }
  return session;
}

function normalizeProduct(raw: unknown, costVisible: boolean): Product {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: String(row.id),
    store_id: String(row.store_id),
    name: String(row.name ?? ""),
    category: (row.category as string | null) ?? null,
    quantity: Number(row.quantity || 0),
    // Staff sessions never receive cost/margin data.
    unit_cost: costVisible ? Number(row.unit_cost || 0) : 0,
    cost_visible: costVisible,
    unit_price: Number(row.unit_price || 0),
    is_service: Boolean(row.is_service),
    barcode: (row.barcode as string | null) ?? null,
    expiry_date: row.expiry_date ? String(row.expiry_date).split("T")[0] : null,
    reorder_threshold: Number(row.reorder_threshold ?? 5),
    created_at: row.created_at ? String(row.created_at) : "",
    updated_at: row.updated_at ? String(row.updated_at) : "",
  };
}

interface ValidatedProduct {
  name: string;
  category: string | null;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  isService: boolean;
  barcode: string | null;
  expiryDate: string | null;
  reorderThreshold: number;
}

function validateProductInput(input: CreateProductInput): ValidatedProduct | { error: string } {
  const name = sanitizeString(input?.name, 120);
  if (!name) return { error: "Product or service name is required." };
  const unitPrice = Number(input.unitPrice);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > MAX_MONEY) {
    return { error: "Selling price must be greater than zero." };
  }
  const unitCost = Number(input.unitCost ?? 0);
  if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > MAX_MONEY) {
    return { error: "Cost price cannot be negative." };
  }
  const isService = Boolean(input.isService);
  const quantity = isService ? 0 : Number(input.quantity ?? 0);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QTY) {
    return { error: "Quantity must be a whole number of zero or more." };
  }
  const reorderThreshold = Number(input.reorderThreshold ?? 5);
  if (!Number.isInteger(reorderThreshold) || reorderThreshold < 0 || reorderThreshold > MAX_QTY) {
    return { error: "Low-stock alert level must be a whole number of zero or more." };
  }
  const expiryRaw = typeof input.expiryDate === "string" ? input.expiryDate.trim() : "";
  if (expiryRaw && !isValidDateString(expiryRaw)) {
    return { error: "Expiry date must be a valid date." };
  }
  return {
    name,
    category: sanitizeString(input.category, 80) || null,
    quantity,
    unitCost: Math.round(unitCost * 100) / 100,
    unitPrice: Math.round(unitPrice * 100) / 100,
    isService,
    barcode: sanitizeString(input.barcode, 120) || null,
    expiryDate: isService ? null : expiryRaw || null,
    reorderThreshold,
  };
}

async function assertBarcodeFree(
  client: { query: <R = unknown>(q: string, v?: unknown[]) => Promise<{ rows: R[] }> },
  storeId: string,
  barcode: string | null,
  excludeId?: string
) {
  if (!barcode) return;
  const res = await client.query<{ id: string; name: string }>(
    `SELECT id, name FROM public.products
     WHERE store_id = $1 AND LOWER(barcode) = LOWER($2)
       AND ($3::UUID IS NULL OR id <> $3::UUID)
     LIMIT 1`,
    [storeId, barcode, excludeId ?? null]
  );
  if (res.rows.length > 0) {
    throw new Error(
      `Barcode "${barcode}" is already used by "${res.rows[0].name}". Each barcode must identify one product.`
    );
  }
}

function revalidateCatalog() {
  revalidatePath("/inventory");
  revalidatePath("/pos");
  revalidatePath("/");
}

export interface ProductsResult {
  success: boolean;
  data: Product[];
  error?: string;
  isOwner: boolean;
}

/** Products for the signed-in store only. No demo-store fallback. */
export async function getProductsResult(): Promise<ProductsResult> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, data: [], isOwner: false, error: "Please sign in again to see inventory." };
  }
  const owner = isOwner(session);
  try {
    const data = await withStore<Product[]>(session.storeId, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.products WHERE store_id = $1 ORDER BY name ASC`,
        [session.storeId]
      );
      return res.rows.map((r) => normalizeProduct(r, owner));
    });
    return { success: true, data, isOwner: owner };
  } catch (err) {
    console.error("[getProducts] Error:", err);
    return {
      success: false,
      data: [],
      isOwner: owner,
      error: "Could not load inventory. Check your connection and try again.",
    };
  }
}

export async function getProducts(_storeId?: string): Promise<Product[]> {
  void _storeId;
  const res = await getProductsResult();
  return res.data;
}

export async function createProduct(input: CreateProductInput): Promise<ActionResult<Product>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const valid = validateProductInput(input);
  if ("error" in valid) return { success: false, error: valid.error };
  try {
    const session = await requireOwner();
    const result = await withStore<Product>(session.storeId, async (client) => {
      await assertBarcodeFree(client, session.storeId, valid.barcode);
      const res = await client.query<Record<string, unknown>>(
        `INSERT INTO public.products
           (store_id, name, category, quantity, unit_cost, unit_price, is_service, barcode, expiry_date, reorder_threshold)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [
          session.storeId, valid.name, valid.category, valid.quantity, valid.unitCost,
          valid.unitPrice, valid.isService, valid.barcode, valid.expiryDate, valid.reorderThreshold,
        ]
      );
      return normalizeProduct(res.rows[0], true);
    });
    revalidateCatalog();
    return { success: true, data: result };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to create product" };
  }
}

export async function updateProduct(input: UpdateProductInput): Promise<ActionResult<Product>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  if (!input?.id) return { success: false, error: "Product not found." };
  const valid = validateProductInput(input);
  if ("error" in valid) return { success: false, error: valid.error };
  try {
    const session = await requireOwner();
    const result = await withStore<Product>(session.storeId, async (client) => {
      await assertBarcodeFree(client, session.storeId, valid.barcode, input.id);
      const res = await client.query<Record<string, unknown>>(
        `UPDATE public.products
         SET name=$1, category=$2, quantity=$3, unit_cost=$4, unit_price=$5,
             is_service=$6, barcode=$7, expiry_date=$8, reorder_threshold=$9, updated_at=NOW()
         WHERE id=$10 AND store_id=$11 RETURNING *`,
        [
          valid.name, valid.category, valid.quantity, valid.unitCost, valid.unitPrice,
          valid.isService, valid.barcode, valid.expiryDate, valid.reorderThreshold,
          input.id, session.storeId,
        ]
      );
      if (res.rows.length === 0) throw new Error("Product not found in your store.");
      return normalizeProduct(res.rows[0], true);
    });
    revalidateCatalog();
    return { success: true, data: result };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to update product" };
  }
}

/** Owner-only stock adjustment. Refuses to drive stock below zero silently. */
export async function adjustStock(
  productId: string,
  delta: number,
  _storeId?: string
): Promise<ActionResult<Product>> {
  void _storeId;
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_QTY) {
    return { success: false, error: "Enter a whole-number stock change other than zero." };
  }
  try {
    const session = await requireOwner();
    const result = await withStore<Product>(session.storeId, async (client) => {
      const cur = await client.query<{ quantity: number; is_service: boolean; name: string }>(
        `SELECT quantity, is_service, name FROM public.products
         WHERE id=$1 AND store_id=$2 FOR UPDATE`,
        [productId, session.storeId]
      );
      if (cur.rows.length === 0) throw new Error("Product not found in your store.");
      if (cur.rows[0].is_service) throw new Error("Services do not carry stock quantity.");
      const next = Number(cur.rows[0].quantity) + delta;
      if (next < 0) {
        throw new Error(
          `Cannot remove ${Math.abs(delta)} from "${cur.rows[0].name}" — only ${cur.rows[0].quantity} in stock.`
        );
      }
      const res = await client.query<Record<string, unknown>>(
        `UPDATE public.products SET quantity=$1, updated_at=NOW()
         WHERE id=$2 AND store_id=$3 RETURNING *`,
        [next, productId, session.storeId]
      );
      return normalizeProduct(res.rows[0], true);
    });
    revalidateCatalog();
    return { success: true, data: result };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to adjust stock" };
  }
}

export async function deleteProduct(
  productId: string,
  _storeId?: string
): Promise<ActionResult<boolean>> {
  void _storeId;
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  try {
    const session = await requireOwner();
    await withStore(session.storeId, async (client) => {
      const res = await client.query<{ id: string }>(
        `DELETE FROM public.products WHERE id=$1 AND store_id=$2 RETURNING id`,
        [productId, session.storeId]
      );
      if (res.rows.length === 0) throw new Error("Product not found in your store.");
    });
    revalidateCatalog();
    return { success: true, data: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to delete product" };
  }
}

export async function getProductByBarcode(barcode: string): Promise<Product | null> {
  const cleanBarcode = typeof barcode === "string" ? barcode.trim() : "";
  if (!cleanBarcode) return null;
  const session = await getSession();
  if (!session?.storeId) return null;
  try {
    return await withStore<Product | null>(session.storeId, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.products
         WHERE store_id=$1 AND (LOWER(barcode)=LOWER($2) OR id::TEXT=$2)
         LIMIT 2`,
        [session.storeId, cleanBarcode]
      );
      // Ambiguous barcode: refuse rather than sell the wrong product.
      if (res.rows.length !== 1) return null;
      return normalizeProduct(res.rows[0], isOwner(session));
    });
  } catch (err) {
    console.error("[getProductByBarcode] Error:", err);
    return null;
  }
}

export interface ProductVelocity {
  productName: string;
  unitsSold30d: number;
  dailyVelocity: number;
}

/** Owner-only: sales velocity reveals trading volumes. */
export async function getProductSalesVelocity(): Promise<Record<string, ProductVelocity>> {
  const session = await getSession();
  if (!session?.storeId || !isOwner(session)) return {};
  try {
    return await withStore<Record<string, ProductVelocity>>(session.storeId, async (client) => {
      const res = await client.query<{ items_json: unknown }>(
        `SELECT items_json FROM public.transactions
         WHERE store_id=$1 AND type='income' AND items_json IS NOT NULL
           AND created_at >= NOW() - INTERVAL '30 days'`,
        [session.storeId]
      );
      const counts: Record<string, number> = {};
      for (const row of res.rows) {
        if (!Array.isArray(row.items_json)) continue;
        for (const item of row.items_json as Array<{ name?: string; quantity?: number }>) {
          const key = String(item.name || "").trim().toLowerCase();
          const qty = Number(item.quantity);
          if (key && Number.isFinite(qty) && qty > 0) counts[key] = (counts[key] || 0) + qty;
        }
      }
      const map: Record<string, ProductVelocity> = {};
      for (const [key, total] of Object.entries(counts)) {
        map[key] = { productName: key, unitsSold30d: total, dailyVelocity: Number((total / 30).toFixed(2)) };
      }
      return map;
    });
  } catch (err) {
    console.error("[getProductSalesVelocity] Error:", err);
    return {};
  }
}

export interface InvoiceImportItem {
  name: string;
  category?: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  expiryDate?: string;
}

/**
 * Bulk import/restock from a scanned supplier invoice. Owner-only and atomic:
 * every line is validated first; no invented prices (previously a missing
 * price silently became cost × 1.25) and no invented category.
 */
export async function bulkImportProductsFromInvoice(
  items: InvoiceImportItem[]
): Promise<ActionResult<{ createdCount: number; updatedCount: number }>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  if (!Array.isArray(items) || items.length === 0) {
    return { success: false, error: "No items provided for import." };
  }
  if (items.length > 200) {
    return { success: false, error: "Import at most 200 items at a time." };
  }
  const validated: ValidatedProduct[] = [];
  for (const raw of items) {
    const valid = validateProductInput({
      name: raw?.name,
      category: raw?.category || "Other",
      quantity: raw?.quantity,
      unitCost: raw?.unitCost,
      unitPrice: raw?.unitPrice,
      expiryDate: raw?.expiryDate,
    });
    if ("error" in valid) {
      return {
        success: false,
        error: `Nothing was imported. "${sanitizeString(raw?.name, 60) || "An item"}": ${valid.error} Fix it and import again.`,
      };
    }
    if (valid.quantity < 1) {
      return {
        success: false,
        error: `Nothing was imported. "${valid.name}" has no quantity. Fix it and import again.`,
      };
    }
    validated.push(valid);
  }

  try {
    const session = await requireOwner();
    let createdCount = 0;
    let updatedCount = 0;
    await withStore(session.storeId, async (client) => {
      for (const valid of validated) {
        const existing = await client.query<{ id: string }>(
          `SELECT id FROM public.products
           WHERE store_id=$1 AND LOWER(name)=LOWER($2) AND NOT COALESCE(is_service, FALSE)
           ORDER BY created_at ASC LIMIT 1 FOR UPDATE`,
          [session.storeId, valid.name]
        );
        if (existing.rows.length > 0) {
          await client.query(
            `UPDATE public.products
             SET quantity = quantity + $1,
                 unit_cost = CASE WHEN $2 > 0 THEN $2 ELSE unit_cost END,
                 unit_price = $3,
                 category = COALESCE($4, category),
                 expiry_date = COALESCE($5::DATE, expiry_date),
                 updated_at = NOW()
             WHERE id=$6 AND store_id=$7`,
            [valid.quantity, valid.unitCost, valid.unitPrice, valid.category, valid.expiryDate, existing.rows[0].id, session.storeId]
          );
          updatedCount += 1;
        } else {
          await client.query(
            `INSERT INTO public.products
               (store_id, name, category, quantity, unit_cost, unit_price, is_service, expiry_date)
             VALUES ($1,$2,$3,$4,$5,$6,FALSE,$7)`,
            [session.storeId, valid.name, valid.category, valid.quantity, valid.unitCost, valid.unitPrice, valid.expiryDate]
          );
          createdCount += 1;
        }
      }
    });
    revalidateCatalog();
    return { success: true, data: { createdCount, updatedCount } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to import invoice items" };
  }
}
