"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";

export interface ReferralAgent {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  referralCode: string;
  isActive: boolean;
  createdAt: string;
  referredStoresCount: number;
  totalGmv: number;
}

export interface ReferredStoreDetail {
  id: string;
  name: string;
  businessType: string;
  createdAt: string;
  ownerName: string;
  ownerEmail: string;
  totalGmv: number;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Validates a referral code and returns the agent name if valid.
 */
export async function validateReferralCode(
  rawCode: string
): Promise<{ valid: boolean; agentName?: string; cleanCode?: string }> {
  const clean = rawCode.trim().toUpperCase();
  if (!clean) return { valid: false };

  try {
    const rows = await sql`
      SELECT id, full_name, referral_code, is_active
      FROM public.referral_agents
      WHERE UPPER(referral_code) = ${clean} AND is_active = true
      LIMIT 1
    `;

    if (rows.length > 0) {
      return {
        valid: true,
        agentName: String(rows[0].full_name),
        cleanCode: String(rows[0].referral_code),
      };
    }
  } catch (err) {
    console.warn("[validateReferralCode] Error:", err);
  }

  return { valid: false };
}

/**
 * Enforces superadmin authentication for administrative referral management.
 */
async function requireSuperAdmin() {
  const session = await getSession();
  const isSuperAdmin =
    session?.role === "superadmin" ||
    Boolean(process.env.SUPERADMIN_EMAIL && session?.email === process.env.SUPERADMIN_EMAIL);

  if (!isSuperAdmin) {
    throw new Error("Forbidden: Super Administrator access required.");
  }
  return session;
}

/**
 * Lists all referral agents with performance statistics (Total stores referred, GMV).
 */
export async function getReferralAgents(): Promise<ReferralAgent[]> {
  await requireSuperAdmin();

  try {
    const rows = await sql`
      SELECT 
        a.id,
        a.full_name,
        a.email,
        a.phone,
        a.referral_code,
        a.is_active,
        a.created_at,
        COUNT(s.id)::int as referred_stores_count,
        COALESCE(SUM(t.amount), 0)::numeric as total_gmv
      FROM public.referral_agents a
      LEFT JOIN public.stores s ON s.referred_by_agent_id = a.id
      LEFT JOIN public.transactions t ON t.store_id = s.id AND t.type = 'income'
      GROUP BY a.id, a.full_name, a.email, a.phone, a.referral_code, a.is_active, a.created_at
      ORDER BY a.created_at DESC
    `;

    return rows.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      fullName: String(r.full_name),
      email: r.email ? String(r.email) : null,
      phone: r.phone ? String(r.phone) : null,
      referralCode: String(r.referral_code),
      isActive: Boolean(r.is_active),
      createdAt: String(r.created_at),
      referredStoresCount: Number(r.referred_stores_count || 0),
      totalGmv: Number(r.total_gmv || 0),
    }));
  } catch (err) {
    console.error("[getReferralAgents] Error:", err);
    return [];
  }
}

/**
 * Gets stores registered through a specific agent.
 */
export async function getStoresByAgent(agentId: string): Promise<ReferredStoreDetail[]> {
  await requireSuperAdmin();

  try {
    const rows = await sql`
      SELECT 
        s.id,
        s.name,
        s.business_type,
        s.created_at,
        u.full_name as owner_name,
        u.email as owner_email,
        COALESCE(SUM(t.amount), 0)::numeric as total_gmv
      FROM public.stores s
      JOIN public.users u ON u.store_id = s.id AND u.role = 'owner'
      LEFT JOIN public.transactions t ON t.store_id = s.id AND t.type = 'income'
      WHERE s.referred_by_agent_id = ${agentId}::UUID
      GROUP BY s.id, s.name, s.business_type, s.created_at, u.full_name, u.email
      ORDER BY s.created_at DESC
    `;

    return rows.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      name: String(r.name),
      businessType: String(r.business_type || "provision"),
      createdAt: String(r.created_at),
      ownerName: String(r.owner_name || "Store Owner"),
      ownerEmail: String(r.owner_email || ""),
      totalGmv: Number(r.total_gmv || 0),
    }));
  } catch (err) {
    console.error("[getStoresByAgent] Error:", err);
    return [];
  }
}

export interface CreateAgentInput {
  fullName: string;
  email?: string;
  phone?: string;
  referralCode?: string;
}

/**
 * Creates a new marketing agent / staff referral account with unique referral link code.
 */
export async function createReferralAgent(
  input: CreateAgentInput
): Promise<ActionResult<ReferralAgent>> {
  await requireSuperAdmin();

  const name = input.fullName.trim();
  if (!name) return { success: false, error: "Agent full name is required." };

  let code = input.referralCode ? input.referralCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "") : "";
  if (!code) {
    const slug = name.split(" ")[0].toUpperCase().replace(/[^A-Z]/g, "").slice(0, 8);
    const rand = Math.floor(1000 + Math.random() * 9000);
    code = `DWSA-${slug || "AGENT"}${rand}`;
  }

  try {
    const existing = await sql`
      SELECT id FROM public.referral_agents WHERE UPPER(referral_code) = ${code} LIMIT 1
    `;
    if (existing.length > 0) {
      return { success: false, error: `Referral code "${code}" is already in use. Please pick another.` };
    }

    const inserted = await sql`
      INSERT INTO public.referral_agents (full_name, email, phone, referral_code, is_active)
      VALUES (${name}, ${input.email?.trim().toLowerCase() || null}, ${input.phone?.trim() || null}, ${code}, true)
      RETURNING *
    `;

    const r = inserted[0] as Record<string, unknown>;
    revalidatePath("/admin");

    return {
      success: true,
      data: {
        id: String(r.id),
        fullName: String(r.full_name),
        email: r.email ? String(r.email) : null,
        phone: r.phone ? String(r.phone) : null,
        referralCode: String(r.referral_code),
        isActive: Boolean(r.is_active),
        createdAt: String(r.created_at),
        referredStoresCount: 0,
        totalGmv: 0,
      },
    };
  } catch (err) {
    console.error("[createReferralAgent] Error:", err);
    return { success: false, error: "Failed to create referral agent." };
  }
}

/**
 * Toggles an agent active/inactive status.
 */
export async function toggleReferralAgentStatus(
  agentId: string,
  isActive: boolean
): Promise<ActionResult<boolean>> {
  await requireSuperAdmin();

  try {
    await sql`
      UPDATE public.referral_agents
      SET is_active = ${isActive}, updated_at = NOW()
      WHERE id = ${agentId}::UUID
    `;

    revalidatePath("/admin");
    return { success: true, data: true };
  } catch (err) {
    console.error("[toggleReferralAgentStatus] Error:", err);
    return { success: false, error: "Failed to update agent status." };
  }
}
