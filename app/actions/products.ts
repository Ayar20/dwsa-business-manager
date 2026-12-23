"use server";

import { revalidatePath } from "next/cache";
import { checkActiveSubscription } from "@/lib/subscription";
import { withStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { sanitizeString, sanitizeCurrencyAmount, sanitizeQuantity } from "@/lib/validation";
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

export interface UpdateProductInput {
  id: string;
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

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

const DEMO_STORE_ID = "00000000-0000-0000-0000-000000000001";

/**
 * Returns the authenticated store ID from the current session.
 * Throws if no valid session exists — prevents unauthenticated or IDOR access.
 */
async function requireStoreId(): Promise<string> {
  const session = await getSession();
  if (!session?.storeId) {
    throw new Error("Unauthorized: A valid store session is required.");
  }
  return session.storeId;
}

/**
 * Ensures the user has owner privileges for catalog deletions.
 */
async function requireOwnerRole(): Promise<string> {
  const session = await getSession();
  if (!session?.storeId) {
    throw new Error("Unauthorized: A valid store session is required.");
  }
  if (session.role !== "owner") {
    throw new Error("Forbidden: Only business owners can delete catalog items.");
  }
  return session.storeId;
}

function normalizeProduct(raw: unknown): Product {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const createdAtVal = row.created_at;
  const createdAtStr =
    createdAtVal instanceof Date
      ? createdAtVal.toISOString()
      : typeof createdAtVal === "string"
      ? createdAtVal
      : new Date().toISOString();

  const updatedAtVal = row.updated_at;
  const updatedAtStr =
    updatedAtVal instanceof Date
      ? updatedAtVal.toISOString()
      : typeof updatedAtVal === "string"
      ? updatedAtVal
      : new Date().toISOString();

  const expiryVal = row.expiry_date;
  const expiryStr =
    expiryVal instanceof Date
      ? expiryVal.toISOString().split("T")[0]
      : typeof expiryVal === "string"
      ? expiryVal.split("T")[0]
      : null;

  return {
    id: String(row.id),
    store_id: String(row.store_id),
    name: String(row.name),
    category: (row.category as string | null) ?? null,
    quantity: Number(row.quantity),
    unit_cost: Number(row.unit_cost),
    unit_price: Number(row.unit_price),
    is_service: Boolean(row.is_service),
    barcode: (row.barcode as string | null) ?? null,
    expiry_date: expiryStr,
    reorder_threshold: Number(row.reorder_threshold ?? 5),
    created_at: createdAtStr,
    updated_at: updatedAtStr,
  };
}

/**
 * Fetch all products for a store.
 */
export async function getProducts(_storeId?: string): Promise<Product[]> {
  const session = await getSession();
  // If a storeId hint is provided, still bind to the authenticated session's store
  const activeStoreId = session?.storeId || DEMO_STORE_ID;

  try {
    const products = await withStore<Product[]>(activeStoreId, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `SELECT * FROM public.products 
         WHERE store_id = $1 
         ORDER BY name ASC`,
        [activeStoreId]
      );
      return res.rows.map(normalizeProduct);
    });

    if (products) {
      return products;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database fetch notice";
    console.warn("[getProducts] DB notice:", message);
  }

  // Fallback sample inventory only for demo store in development when offline
  if (process.env.NODE_ENV !== "production" && activeStoreId === DEMO_STORE_ID) {
    return [
    {
      id: "prod-1",
      store_id: activeStoreId,
      name: "Peak Milk Powder 400g",
      category: "Dairy & Provisions",
      quantity: 2,
      unit_cost: 2300,
      unit_price: 2800,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "prod-2",
      store_id: activeStoreId,
      name: "Golden Penny Semovita 2kg",
      category: "Grains & Flours",
      quantity: 1,
      unit_cost: 2900,
      unit_price: 3400,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "prod-3",
      store_id: activeStoreId,
      name: "Milo Refill Pack 500g",
      category: "Beverages",
      quantity: 3,
      unit_cost: 2550,
      unit_price: 3100,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "prod-4",
      store_id: activeStoreId,
      name: "Indomie Onion Chicken 70g (Carton)",
      category: "Noodles & Pasta",
      quantity: 18,
      unit_cost: 8200,
      unit_price: 9800,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "prod-5",
      store_id: activeStoreId,
      name: "Dano Cool Cow Milk 360g",
      category: "Dairy & Provisions",
      quantity: 12,
      unit_cost: 2100,
      unit_price: 2600,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "prod-6",
      store_id: activeStoreId,
      name: "Power Oil 750ml Pouch",
      category: "Cooking Oil",
      quantity: 2,
      unit_cost: 1650,
      unit_price: 1950,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
  }

  return [];
}

/**
 * Creates a new product SKU in the tenant's isolated inventory.
 */
export async function createProduct(
  input: CreateProductInput
): Promise<ActionResult<Product>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const storeId = await requireStoreId();

  // Sanitize and validate inputs before hitting the database
  const name = sanitizeString(input.name, 120);
  const category = sanitizeString(input.category, 80) || null;
  const isService = Boolean(input.isService);
  const barcode = sanitizeString(input.barcode, 120) || null;
  const quantity = isService ? 0 : sanitizeQuantity(input.quantity, 0, 1_000_000);
  const unitCost = sanitizeCurrencyAmount(input.unitCost);
  const unitPrice = sanitizeCurrencyAmount(input.unitPrice);

  if (!name) {
    return { success: false, error: "Product or service name is required." };
  }
  if (unitPrice <= 0) {
    return { success: false, error: "Price must be greater than zero." };
  }

  try {
    const expiryDate = input.expiryDate?.trim() || null;
    const reorderThreshold = Math.max(1, Math.floor(Number(input.reorderThreshold ?? 5)));

    const result = await withStore<Product>(storeId, async (client) => {
      const res = await client.query<Product>(
        `INSERT INTO public.products (store_id, name, category, quantity, unit_cost, unit_price, is_service, barcode, expiry_date, reorder_threshold)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [storeId, name, category, quantity, unitCost, unitPrice, isService, barcode, expiryDate, reorderThreshold]
      );
      return normalizeProduct(res.rows[0]);
    });

    revalidatePath("/inventory");
    revalidatePath("/pos");
    revalidatePath("/");

    return { success: true, data: result };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create product";
    console.warn("[createProduct] DB notice:", message);

    if (process.env.NODE_ENV === "production") {
      return { success: false, error: "Database error: unable to save product. Please try again." };
    }

    const fallbackProduct: Product = {
      id: `prod-${Date.now()}`,
      store_id: storeId,
      name,
      category,
      quantity,
      unit_cost: unitCost,
      unit_price: unitPrice,
      is_service: isService,
      barcode,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    revalidatePath("/inventory");
    revalidatePath("/pos");
    revalidatePath("/");

    return { success: true, data: fallbackProduct };
  }
}

/**
 * Updates an existing product's details.
 */
export async function updateProduct(
  input: UpdateProductInput
): Promise<ActionResult<Product>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const storeId = await requireStoreId();

  // Sanitize and validate inputs
  const name = sanitizeString(input.name, 120);
  const category = sanitizeString(input.category, 80) || null;
  const isService = Boolean(input.isService);
  const barcode = sanitizeString(input.barcode, 120) || null;
  const quantity = isService ? 0 : sanitizeQuantity(input.quantity, 0, 1_000_000);
  const unitCost = sanitizeCurrencyAmount(input.unitCost);
  const unitPrice = sanitizeCurrencyAmount(input.unitPrice);

  if (!name) {
    return { success: false, error: "Product or service name is required." };
  }

  try {
    const expiryDate = input.expiryDate?.trim() || null;
    const reorderThreshold = Math.max(1, Math.floor(Number(input.reorderThreshold ?? 5)));

    const result = await withStore<Product>(storeId, async (client) => {
      const res = await client.query<Product>(
        `UPDATE public.products
         SET name = $1, category = $2, quantity = $3, unit_cost = $4, unit_price = $5, is_service = $6, barcode = $7, expiry_date = $8, reorder_threshold = $9, updated_at = NOW()
         WHERE id = $10 AND store_id = $11
         RETURNING *`,
        [name, category, quantity, unitCost, unitPrice, isService, barcode, expiryDate, reorderThreshold, input.id, storeId]
      );
      return normalizeProduct(res.rows[0]);
    });

    revalidatePath("/inventory");
    revalidatePath("/pos");
    revalidatePath("/");

    return { success: true, data: result };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update product";
    console.warn("[updateProduct] DB notice:", message);

    if (process.env.NODE_ENV === "production") {
      return { success: false, error: "Database error: unable to update product. Please try again." };
    }

    const fallbackProduct: Product = {
      id: input.id,
      store_id: storeId,
      name,
      category,
      quantity,
      unit_cost: unitCost,
      unit_price: unitPrice,
      is_service: isService,
      barcode,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    revalidatePath("/inventory");
    revalidatePath("/pos");
    revalidatePath("/");

    return { success: true, data: fallbackProduct };
  }
}

/**
 * Adjusts quantity for an existing product (e.g. quick restock or write-off).
 */
export async function adjustStock(
  productId: string,
  delta: number,
  _storeId?: string
): Promise<ActionResult<Product>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  const activeStoreId = await requireStoreId();

  try {
    const result = await withStore<Product>(activeStoreId, async (client) => {
      const res = await client.query<Product>(
        `UPDATE public.products
         SET quantity = GREATEST(0, quantity + $1), updated_at = NOW()
         WHERE id = $2 AND store_id = $3
         RETURNING *`,
        [delta, productId, activeStoreId]
      );
      return normalizeProduct(res.rows[0]);
    });

    revalidatePath("/inventory");
    revalidatePath("/");

    return { success: true, data: result };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to adjust stock";
    console.warn("[adjustStock] DB notice:", message);
    if (process.env.NODE_ENV === "production") {
      return { success: false, error: "Database error: unable to adjust stock." };
    }
    return { success: true };
  }
}

/**
 * Deletes a product from the store inventory.
 * Strictly restricted to business owners (RBAC).
 */
export async function deleteProduct(
  productId: string,
  _storeId?: string
): Promise<ActionResult<boolean>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  try {
    const activeStoreId = await requireOwnerRole();

    await withStore(activeStoreId, async (client) => {
      await client.query(
        `DELETE FROM public.products WHERE id = $1 AND store_id = $2`,
        [productId, activeStoreId]
      );
    });

    revalidatePath("/inventory");
    revalidatePath("/");

    return { success: true, data: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete product";
    console.warn("[deleteProduct] Notice:", message);
    return { success: false, error: message };
  }
}

/**
 * High-speed lookup by barcode or QR code for supermarket POS checkout.
 */
export async function getProductByBarcode(barcode: string): Promise<Product | null> {
  const cleanBarcode = barcode.trim();
  if (!cleanBarcode) return null;

  try {
    const storeId = await requireStoreId();
    return await withStore<Product | null>(storeId, async (client) => {
      const res = await client.query<Product>(
        `SELECT * FROM public.products 
         WHERE store_id = $1 AND (barcode = $2 OR id = $2)
         LIMIT 1`,
        [storeId, cleanBarcode]
      );
      if (res.rows.length === 0) return null;
      return normalizeProduct(res.rows[0]);
    });
  } catch (err) {
    console.warn("[getProductByBarcode] lookup error:", err);
    return null;
  }
}

export interface ProductVelocity {
  productName: string;
  unitsSold30d: number;
  dailyVelocity: number;
}

/**
 * Computes 30-day sales velocity per product from recent POS transactions
 * to power Predictive Runout Warnings ("Runs out in X days").
 */
export async function getProductSalesVelocity(): Promise<Record<string, ProductVelocity>> {
  try {
    const storeId = await requireStoreId();
    return await withStore<Record<string, ProductVelocity>>(storeId, async (client) => {
      const res = await client.query<{ items_json: unknown; description: string | null }>(
        `SELECT items_json, description
         FROM public.transactions
         WHERE store_id = $1
           AND type = 'income'
           AND created_at >= NOW() - INTERVAL '30 days'`,
        [storeId]
      );

      const counts: Record<string, number> = {};

      for (const row of res.rows) {
        if (Array.isArray(row.items_json)) {
          for (const item of row.items_json as Array<{ name?: string; quantity?: number }>) {
            const key = String(item.name || "").trim().toLowerCase();
            if (key) {
              counts[key] = (counts[key] || 0) + Math.max(1, Number(item.quantity || 1));
            }
          }
        } else if (row.description) {
          // Parse fallback patterns like "2x Peak Milk, 1x Sugar"
          const matches = row.description.matchAll(/(\d+)x\s+([^,\-()]+)/gi);
          for (const m of matches) {
            const qty = parseInt(m[1], 10);
            const key = m[2].trim().toLowerCase();
            if (key && !isNaN(qty)) {
              counts[key] = (counts[key] || 0) + qty;
            }
          }
        }
      }

      const velocityMap: Record<string, ProductVelocity> = {};
      for (const [key, totalSold] of Object.entries(counts)) {
        velocityMap[key] = {
          productName: key,
          unitsSold30d: totalSold,
          dailyVelocity: Number((totalSold / 30).toFixed(2)),
        };
      }
      return velocityMap;
    });
  } catch (err) {
    console.warn("[getProductSalesVelocity] Error:", err);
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
 * Bulk imports or restocks products extracted from an AI-scanned supplier invoice.
 * Matches existing products by case-insensitive name and increments stock, or inserts new ones.
 */
export async function bulkImportProductsFromInvoice(
  items: InvoiceImportItem[]
): Promise<ActionResult<{ createdCount: number; updatedCount: number }>> {
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };
  try {
    const storeId = await requireStoreId();
    if (!Array.isArray(items) || items.length === 0) {
      return { success: false, error: "No items provided for import." };
    }

    let createdCount = 0;
    let updatedCount = 0;

    await withStore(storeId, async (client) => {
      for (const raw of items) {
        const cleanName = sanitizeString(raw.name, 120);
        if (!cleanName) continue;

        const qty = sanitizeQuantity(raw.quantity, 1, 1_000_000);
        const cost = sanitizeCurrencyAmount(raw.unitCost);
        const price = sanitizeCurrencyAmount(raw.unitPrice) || Math.round(cost * 1.25);
        const cat = sanitizeString(raw.category || "Dairy & Provisions", 80) || "Other";
        const expiry = raw.expiryDate?.trim() || null;

        const existing = await client.query<{ id: string }>(
          `SELECT id FROM public.products
           WHERE store_id = $1 AND LOWER(name) = LOWER($2)
           LIMIT 1`,
          [storeId, cleanName]
        );

        if (existing.rows.length > 0) {
          await client.query(
            `UPDATE public.products
             SET quantity = quantity + $1,
                 unit_cost = CASE WHEN $2 > 0 THEN $2 ELSE unit_cost END,
                 unit_price = CASE WHEN $3 > 0 THEN $3 ELSE unit_price END,
                 expiry_date = COALESCE($4::DATE, expiry_date),
                 updated_at = NOW()
             WHERE id = $5 AND store_id = $6`,
            [qty, cost, price, expiry, existing.rows[0].id, storeId]
          );
          updatedCount += 1;
        } else {
          await client.query(
            `INSERT INTO public.products (store_id, name, category, quantity, unit_cost, unit_price, is_service, expiry_date)
             VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)`,
            [storeId, cleanName, cat, qty, cost, price, expiry]
          );
          createdCount += 1;
        }
      }
    });

    revalidatePath("/inventory");
    revalidatePath("/pos");
    revalidatePath("/");
    return { success: true, data: { createdCount, updatedCount } };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to import invoice items",
    };
  }
}
