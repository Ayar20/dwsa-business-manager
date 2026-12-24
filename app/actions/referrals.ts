"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requireSuperAdminSession } from "@/lib/auth/require";
import {
  validateReason,
  REASON_REQUIRED_ERROR,
  auditUnavailableError,
} from "@/lib/platform-audit";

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
  // Role in the signed session AND still superadmin in the database.
  // Matching SUPERADMIN_EMAIL alone grants nothing.
  return requireSuperAdminSession();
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
  input: CreateAgentInput & { reason: string }
): Promise<ActionResult<ReferralAgent>> {
  const session = await requireSuperAdmin();
  const reason = validateReason(input.reason);
  if (!reason) return { success: false, error: REASON_REQUIRED_ERROR };

  const name = input.fullName.trim().slice(0, 120);
  if (!name) return { success: false, error: "Agent full name is required." };
  const agentEmail = input.email?.trim().toLowerCase() || null;
  if (agentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(agentEmail)) {
    return { success: false, error: "Enter a valid agent email address." };
  }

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
      WITH agent AS (
        INSERT INTO public.referral_agents (full_name, email, phone, referral_code, is_active)
        VALUES (${name}, ${agentEmail}, ${input.phone?.trim().slice(0, 40) || null}, ${code}, true)
        RETURNING *
      ), audit AS (
        INSERT INTO public.platform_audit_log (
          actor_user_id, actor_email, actor_role, action, target_type, target_id, reason, metadata
        )
        SELECT ${session.userId}, ${session.email}, ${session.role},
               'referral_agent.create', 'referral_agent', id::TEXT, ${reason},
               ${JSON.stringify({ referralCode: code })}::JSONB
        FROM agent
        RETURNING id
      )
      SELECT * FROM agent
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
    return { success: false, error: auditUnavailableError(err) };
  }
}

/**
 * Toggles an agent active/inactive status.
 */
export async function toggleReferralAgentStatus(
  agentId: string,
  isActive: boolean,
  reasonInput: string
): Promise<ActionResult<boolean>> {
  const session = await requireSuperAdmin();
  const reason = validateReason(reasonInput);
  if (!reason) return { success: false, error: REASON_REQUIRED_ERROR };
  if (!/^[0-9a-f-]{36}$/i.test(agentId || "")) {
    return { success: false, error: "Invalid agent id." };
  }
  try {
    const updated = await sql`
      WITH agent AS (
        UPDATE public.referral_agents
        SET is_active = ${isActive}, updated_at = NOW()
        WHERE id = ${agentId}::UUID
        RETURNING id, referral_code
      ), audit AS (
        INSERT INTO public.platform_audit_log (
          actor_user_id, actor_email, actor_role, action, target_type, target_id, reason, metadata
        )
        SELECT ${session.userId}, ${session.email}, ${session.role},
               ${isActive ? "referral_agent.activate" : "referral_agent.deactivate"},
               'referral_agent', id::TEXT, ${reason},
               jsonb_build_object('referralCode', referral_code)
        FROM agent
        RETURNING id
      )
      SELECT id FROM agent
    `;
    if (updated.length === 0) return { success: false, error: "Agent not found." };
    revalidatePath("/admin");
    return { success: true, data: true };
  } catch (err) {
    console.error("[toggleReferralAgentStatus] Error:", err);
    return { success: false, error: auditUnavailableError(err) };
  }
}
