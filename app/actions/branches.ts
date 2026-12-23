"use server";

import { revalidatePath } from "next/cache";
import { withStore, sql } from "@/lib/db";
import { getSession, setSession, type SessionData } from "@/lib/auth/session";
import type { Store, BusinessType } from "@/types/database";

export interface UserStoreBranch {
  id: string;
  name: string;
  businessType: BusinessType;
  currency: string;
  role: string;
  address?: string | null;
  phone?: string | null;
  isCurrent: boolean;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Returns all stores/branches that the currently authenticated user has access to.
 */
export async function getUserStores(): Promise<UserStoreBranch[]> {
  const session = await getSession();
  if (!session?.userId) return [];

  try {
    // Query stores where user is a registered member OR where user is owner/superadmin
    const rows = await sql`
      SELECT 
        s.id,
        s.name,
        s.business_type,
        s.currency,
        s.address,
        s.phone,
        COALESCE(sm.role, u.role, 'staff') AS role
      FROM public.stores s
      LEFT JOIN public.store_members sm ON sm.store_id = s.id AND sm.user_id = ${session.userId}::UUID
      LEFT JOIN public.users u ON u.store_id = s.id AND u.id = ${session.userId}::UUID
      WHERE sm.user_id = ${session.userId}::UUID 
         OR s.id = ${session.storeId}::UUID
         OR ${session.role} = 'superadmin'
      ORDER BY s.created_at ASC
    `;

    return rows.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      name: String(r.name || "Branch"),
      businessType: (r.business_type as BusinessType) || "retail",
      currency: String(r.currency || "NGN"),
      role: String(r.role || "staff"),
      address: r.address ? String(r.address) : null,
      phone: r.phone ? String(r.phone) : null,
      isCurrent: String(r.id) === session.storeId,
    }));
  } catch (err) {
    console.warn("[getUserStores] Error:", err);
    return [];
  }
}

/**
 * Switches the active store context in the session cookie.
 */
export async function switchStore(targetStoreId: string): Promise<ActionResult<UserStoreBranch>> {
  const session = await getSession();
  if (!session?.userId) return { success: false, error: "Unauthorized" };

  try {
    // Verify target store exists
    const storeRows = await sql`
      SELECT id, name, business_type, currency 
      FROM public.stores 
      WHERE id = ${targetStoreId}::UUID 
      LIMIT 1
    `;

    if (storeRows.length === 0) {
      return { success: false, error: "Target store not found." };
    }

    const targetStore = storeRows[0] as Record<string, unknown>;

    // Verify membership or superadmin
    if (session.role !== "superadmin") {
      const membership = await sql`
        SELECT role FROM public.store_members 
        WHERE store_id = ${targetStoreId}::UUID AND user_id = ${session.userId}::UUID
        LIMIT 1
      `;
      if (membership.length === 0 && session.storeId !== targetStoreId) {
        return { success: false, error: "You do not have access to this branch." };
      }
    }

    // Update session
    const updatedSession: SessionData = {
      ...session,
      storeId: String(targetStore.id),
      storeName: String(targetStore.name),
      businessType: targetStore.business_type as BusinessType,
    };

    await setSession(updatedSession);
    revalidatePath("/", "layout");

    return {
      success: true,
      data: {
        id: String(targetStore.id),
        name: String(targetStore.name),
        businessType: targetStore.business_type as BusinessType,
        currency: String(targetStore.currency || "NGN"),
        role: session.role,
        isCurrent: true,
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to switch store";
    return { success: false, error: msg };
  }
}

export interface CreateBranchInput {
  name: string;
  businessType: BusinessType;
  address?: string;
  phone?: string;
}

/**
 * Creates a new store/branch for the owner and grants membership.
 */
export async function createBranch(input: CreateBranchInput): Promise<ActionResult<UserStoreBranch>> {
  const session = await getSession();
  if (!session?.userId) return { success: false, error: "Unauthorized" };

  const cleanName = input.name.trim();
  if (!cleanName) return { success: false, error: "Branch name is required." };

  try {
    // 1. Create store
    const storeRows = await sql`
      INSERT INTO public.stores (name, business_type, address, phone, currency)
      VALUES (${cleanName}, ${input.businessType}, ${input.address?.trim() || null}, ${input.phone?.trim() || null}, 'NGN')
      RETURNING id, name, business_type, currency, address, phone
    `;
    const newStore = storeRows[0] as Record<string, unknown>;
    const newStoreId = String(newStore.id);

    // 2. Grant membership to current user as owner
    await sql`
      INSERT INTO public.store_members (user_id, store_id, role)
      VALUES (${session.userId}::UUID, ${newStoreId}::UUID, 'owner')
      ON CONFLICT (user_id, store_id) DO NOTHING
    `;

    // 3. Automatically switch active session to new branch
    const updatedSession: SessionData = {
      ...session,
      storeId: newStoreId,
      storeName: String(newStore.name),
      businessType: newStore.business_type as BusinessType,
    };
    await setSession(updatedSession);

    revalidatePath("/", "layout");
    return {
      success: true,
      data: {
        id: newStoreId,
        name: String(newStore.name),
        businessType: newStore.business_type as BusinessType,
        currency: String(newStore.currency || "NGN"),
        role: "owner",
        address: newStore.address ? String(newStore.address) : null,
        phone: newStore.phone ? String(newStore.phone) : null,
        isCurrent: true,
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create new branch";
    return { success: false, error: msg };
  }
}
