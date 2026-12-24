"use server";

import { revalidatePath } from "next/cache";
import { withStore } from "@/lib/db";
import { getSession, setSession } from "@/lib/auth/session";
import { getClientBranding } from "@/lib/branding";
import { hashPassword } from "@/app/actions/auth";
import { randomBytes } from "crypto";
import { checkActiveSubscription, resolveBillingStoreId } from "@/lib/subscription";
import { PLAN_PRICING, normalizePlanTier } from "@/lib/paystack";
import type { BusinessType, UserRole } from "@/types/database";
import type { ReceiptContext } from "@/types/receipt";
import { maskEmail } from "@/lib/finance/csv";

export interface StoreSettings {
  name: string;
  businessType: BusinessType;
  currency: string;
  address: string;
  phone: string;
  email: string;
  logoUrl: string;
}

export interface UpdateSettingsInput {
  name: string;
  businessType: BusinessType;
  currency: string;
  address?: string;
  phone?: string;
  email?: string;
  logoUrl?: string;
}

export interface AddStaffInput {
  fullName: string;
  email: string;
  role: UserRole;
  password?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** Present only when the server generated a temporary password; show once. */
  temporaryPassword?: string;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Retrieves the store configuration and client branding details.
 */
export async function getStoreSettings(): Promise<StoreSettings> {
  const session = await getSession();
  const brand = getClientBranding();
  if (!session?.storeId) {
    // Signed out: generic product branding only, never a tenant's details.
    return {
      name: brand.clientName,
      businessType: (brand.businessType as BusinessType) || "provision",
      currency: brand.currency,
      address: "",
      phone: "",
      email: "",
      logoUrl: brand.logoPath,
    };
  }
  const storeId = session.storeId;
  const isOwner = session.role === "owner";

  try {
    const store = await withStore<StoreSettings | null>(storeId, async (client) => {
      const res = await client.query<{
        name: string;
        business_type: string;
        currency: string;
        address?: string;
        phone?: string;
        email?: string;
        logo_url?: string;
      }>(
        `SELECT name, business_type, currency, address, phone, email, logo_url
         FROM public.stores
         WHERE id = $1
         LIMIT 1`,
        [storeId]
      );

      if (res.rows.length > 0) {
        const row = res.rows[0];
        return {
          name: row.name || session?.storeName || brand.clientName,
          businessType: (row.business_type as BusinessType) || session?.businessType || "provision",
          currency: row.currency || session?.currency || brand.currency,
          // Empty means empty: never substitute a placeholder address/phone.
          address: row.address || session?.address || "",
          phone: row.phone || session?.phone || "",
          email: isOwner ? row.email || session?.email || "" : maskEmail(row.email || session?.email),
          logoUrl: row.logo_url || session?.logoUrl || brand.logoPath,
        };
      }
      return null;
    });

    if (store) return store;
  } catch (err) {
    console.warn("[getStoreSettings] DB notice (using session/brand fallback):", err);
  }

  return {
    name: session?.storeName || brand.clientName,
    businessType: (session?.businessType as BusinessType) || "provision",
    currency: session?.currency || brand.currency,
    address: session?.address || "",
    phone: session?.phone || "",
    email: isOwner ? session?.email || "" : maskEmail(session?.email),
    logoUrl: session?.logoUrl || brand.logoPath,
  };
}

const DEFAULT_LOGO_PATH = "/icon-192.png";
const TRUSTED_LOGO_HOST_SUFFIXES = [
  "dwsabizmanager.xyz",
  ".dwsabizmanager.xyz",
  ".vercel-storage.com",
  ".public.blob.vercel-storage.com",
];

function sanitizeLogoUrl(raw?: string): string {
  const value = (raw || "").trim();
  if (!value) return DEFAULT_LOGO_PATH;

  // Allow safe bitmap data URLs (block SVG/HTML data URLs)
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value)) {
    return value;
  }

  // Allow safe local paths (reject protocol-relative '//' or backslashes)
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) {
    return value;
  }

  // Allow only trusted HTTPS origins
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:") {
      const host = parsed.hostname.toLowerCase();
      if (
        TRUSTED_LOGO_HOST_SUFFIXES.some((suffix) =>
          suffix.startsWith(".") ? host.endsWith(suffix) : host === suffix
        )
      ) {
        return parsed.toString();
      }
    }
  } catch {
    // Fall through to default
  }

  return DEFAULT_LOGO_PATH;
}

/**
 * Updates store details, company name, address, and client branding.
 * Strictly restricted to business owners (RBAC).
 */
export async function updateStoreSettings(
  input: UpdateSettingsInput
): Promise<ActionResult<boolean>> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized: Active session required." };
  }
  if (session.role !== "owner") {
    return { success: false, error: "Forbidden: Only business owners can update store configuration and branding." };
  }

  const storeId = session.storeId;
  const name = (input.name || "").trim().slice(0, 120);
  if (!name) return { success: false, error: "Store name is required." };
  const businessType = String(input.businessType || "").trim().slice(0, 60);
  if (!businessType) return { success: false, error: "Choose a business type." };
  const currency = (input.currency || "").trim().toUpperCase();
  if (!["NGN", "GHS", "KES", "USD"].includes(currency)) {
    return { success: false, error: "Choose a supported currency." };
  }
  const address = (input.address || "").trim().slice(0, 300);
  const phone = (input.phone || "").trim().slice(0, 30);
  if (phone && !/^[+0-9][0-9\s()-]{6,29}$/.test(phone)) {
    return { success: false, error: "Enter a valid phone number." };
  }
  const email = (input.email || session?.email || "").trim().slice(0, 160);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, error: "Enter a valid email address." };
  }
  if (input.logoUrl && input.logoUrl.length > 2_000_000) {
    return { success: false, error: "Logo image is too large. Choose a smaller image." };
  }
  const logoUrl = sanitizeLogoUrl(input.logoUrl);

  try {
    await withStore(storeId, async (client) => {
      await client.query(
        `UPDATE public.stores
         SET name = $1, business_type = $2, currency = $3,
             address = $4, phone = $5, email = $6, logo_url = $7,
             updated_at = NOW()
         WHERE id = $8`,
        [name, businessType, currency, address, phone, email, logoUrl, storeId]
      );
    });

    if (session) {
      // Use clean URL in session cookie to avoid exceeding HTTP 4KB cookie limits with Base64 data
      const sessionLogo = logoUrl.startsWith("data:")
        ? `/api/store/logo?v=${Date.now()}`
        : logoUrl;

      await setSession({
        ...session,
        storeName: name,
        businessType: businessType as BusinessType,
        currency,
        address,
        phone,
        logoUrl: sessionLogo,
      });
    }

    revalidatePath("/settings");
    revalidatePath("/reports");
    revalidatePath("/transactions");
    revalidatePath("/");

    return { success: true, data: true };
  } catch (err: unknown) {
    // Honest failure: do not update the session or claim success when the
    // database write did not happen.
    console.warn("[updateStoreSettings] DB error:", err instanceof Error ? err.message : err);
    return {
      success: false,
      error: "Could not save store settings. Nothing was changed — please try again.",
    };
  }
}

/**
 * Fetch staff users for the current store.
 */
export async function getTeamMembers(): Promise<StaffMember[]> {
  const session = await getSession();
  // Staff emails are PII: only the owner manages/sees the team list.
  if (!session?.storeId || session.role !== "owner") return [];
  const storeId = session.storeId;

  try {
    const members = await withStore<StaffMember[]>(storeId, async (client) => {
      const res = await client.query<{ id: string; full_name: string; email: string; role: string }>(
        `SELECT id, full_name, email, role FROM public.users 
         WHERE store_id = $1 
         ORDER BY role ASC, created_at ASC`,
        [storeId]
      );
      return res.rows.map((r) => ({
        id: r.id,
        name: r.full_name,
        email: r.email,
        role: r.role as UserRole,
      }));
    });

    if (members) {
      return members;
    }
  } catch (err) {
    console.warn("[getTeamMembers] DB notice:", err);
  }


  return [];
}

/**
 * Add a new staff user to the tenant store.
 * Strictly restricted to business owners (RBAC).
 * Passwords are cryptographically hashed using scrypt — never stored plaintext.
 */
export async function addStaffMember(
  input: AddStaffInput
): Promise<ActionResult<StaffMember>> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized: Active session required." };
  }
  if (session.role !== "owner") {
    return { success: false, error: "Forbidden: Only business owners can invite staff members." };
  }

  const storeId = session.storeId;
  const fullName = (input.fullName || "").trim().slice(0, 120);
  const email = (input.email || "").trim().toLowerCase().slice(0, 160);
  if (!fullName) return { success: false, error: "Enter the staff member's full name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, error: "Enter a valid staff email address." };
  }
  if (input.role !== "staff" && input.role !== "owner") {
    return { success: false, error: "Role must be staff or co-owner." };
  }
  if (input.password && input.password.length < 8) {
    return { success: false, error: "Password must be at least 8 characters." };
  }
  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) return { success: false, error: subscriptionError };

  // Never use a known default password: generate a one-time temporary
  // password when the owner does not supply one, returned once to the owner.
  const generatedPassword = input.password ? null : `dwsa-${randomBytes(6).toString("hex")}`;
  const rawPassword = input.password || generatedPassword!;

  try {
    const passwordHash = await hashPassword(rawPassword);

    const newMember = await withStore<StaffMember>(storeId, async (client) => {
      // Enforce Pro plan tier for multi-staff accounts
      const billingStoreId = await resolveBillingStoreId(storeId);
      const subRes = await client.query<{ plan_tier: string }>(
        `SELECT plan_tier FROM public.subscriptions WHERE store_id = $1 LIMIT 1`,
        [billingStoreId]
      );
      const planTier = normalizePlanTier(subRes.rows[0]?.plan_tier) || "starter";
      const isEligibleForStaff = planTier === "growth" || planTier === "enterprise";
      if (!isEligibleForStaff) {
        throw new Error(
          `Multi-staff delegation requires the Growth Plan (₦${PLAN_PRICING.growth.monthly.toLocaleString()}/mo) or Enterprise Plan. Please upgrade in Settings > Billing to add cashier and manager accounts.`
        );
      }

      const res = await client.query<{ id: string; full_name: string; email: string; role: string }>(
        `INSERT INTO public.users (store_id, full_name, email, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, full_name, email, role`,
        [storeId, fullName, email, passwordHash, input.role]
      );
      const r = res.rows[0];
      return {
        id: r.id,
        name: r.full_name,
        email: r.email,
        role: r.role as UserRole,
        temporaryPassword: generatedPassword || undefined,
      };
    });

    revalidatePath("/settings");
    return { success: true, data: newMember };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to add staff";
    console.warn("[addStaffMember] Notice:", message);
    if (/duplicate|unique|already exists/i.test(message)) {
      return { success: false, error: "That email is already registered. Use a different email for this staff member." };
    }
    if (message.includes("Growth Plan")) return { success: false, error: message };
    return { success: false, error: "Could not add staff member. Please try again." };
  }
}

/**
 * Remove a staff member from the store.
 * Strictly restricted to business owners (RBAC).
 */
export async function removeStaffMember(
  userId: string
): Promise<ActionResult<boolean>> {
  const session = await getSession();
  if (!session?.storeId) {
    return { success: false, error: "Unauthorized: Active session required." };
  }
  if (session.role !== "owner") {
    return { success: false, error: "Forbidden: Only business owners can remove staff members." };
  }

  const storeId = session.storeId;
  if (userId === session.userId) {
    return { success: false, error: "You cannot remove your own account." };
  }

  try {
    const deleted = await withStore(storeId, async (client) => {
      const target = await client.query<{ role: string }>(
        `SELECT role FROM public.users WHERE id = $1 AND store_id = $2`,
        [userId, storeId]
      );
      if (target.rows.length === 0) return 0;
      if (target.rows[0].role === "owner") {
        const owners = await client.query<{ id: string }>(
          `SELECT id FROM public.users WHERE store_id = $1 AND role = 'owner'`,
          [storeId]
        );
        if (owners.rows.length <= 1) {
          throw new Error("LAST_OWNER");
        }
      }
      const res = await client.query(
        `DELETE FROM public.users WHERE id = $1 AND store_id = $2 RETURNING id`,
        [userId, storeId]
      );
      return res.rows.length;
    });
    if (deleted === 0) {
      return { success: false, error: "Staff member not found in this store." };
    }

    revalidatePath("/settings");
    return { success: true, data: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete staff";
    console.warn("[removeStaffMember] Notice:", message);
    if (message === "LAST_OWNER") {
      return { success: false, error: "The store must keep at least one owner." };
    }
    return { success: false, error: "Could not remove staff member. Please try again." };
  }
}

/**
 * Retrieves the contextual store and active session data needed to render a receipt.
 */
export async function getReceiptContext(): Promise<ReceiptContext> {
  const settings = await getStoreSettings();
  const session = await getSession();
  return {
    storeName: settings.name,
    address: settings.address,
    phone: settings.phone,
    email: settings.email,
    logoUrl: settings.logoUrl,
    currency: settings.currency,
    cashierName: session?.fullName || "Store Cashier",
  };
}
