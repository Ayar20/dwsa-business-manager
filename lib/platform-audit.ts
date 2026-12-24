import { sql } from "@/lib/db";
import type { SessionData } from "@/lib/auth/session";

/**
 * Superadmin platform audit trail (migration 22).
 *
 * Every superadmin mutation must carry a human reason (min 8 characters)
 * and write a platform_audit_log row. Where the mutation itself is a SQL
 * statement, prefer a single CTE statement in the action so the change and
 * its audit row commit atomically; this helper covers session-only actions
 * (e.g. switching store context) and system events (rejected payments).
 *
 * Fails closed: if the audit table is missing, the caller must not proceed.
 */

export const MIN_REASON_LENGTH = 8;

export function validateReason(reason: unknown): string | null {
  if (typeof reason !== "string") return null;
  const clean = reason.trim().slice(0, 500);
  return clean.length >= MIN_REASON_LENGTH ? clean : null;
}

export const REASON_REQUIRED_ERROR =
  "A reason of at least 8 characters is required for this superadmin action. It is recorded in the platform audit log.";

export interface AuditEntry {
  action: string;
  targetType: string;
  targetId?: string | null;
  reason: string;
  metadata?: Record<string, unknown>;
}

export async function writePlatformAudit(
  actor: Pick<SessionData, "userId" | "email" | "role">,
  entry: AuditEntry
): Promise<void> {
  await sql`
    INSERT INTO public.platform_audit_log (
      actor_user_id, actor_email, actor_role, action, target_type, target_id, reason, metadata
    ) VALUES (
      ${actor.userId}, ${actor.email}, ${actor.role}, ${entry.action},
      ${entry.targetType}, ${entry.targetId ?? null}, ${entry.reason},
      ${JSON.stringify(entry.metadata ?? {})}::JSONB
    )
  `;
}

/** Best-effort variant for system events that must not block the caller. */
export async function writeSystemAudit(entry: AuditEntry): Promise<void> {
  try {
    await writePlatformAudit(
      { userId: "system", email: "system@dwsa", role: "superadmin" },
      entry
    );
  } catch (err) {
    console.error("[platform-audit] Failed to record system event:", entry.action, err);
  }
}

export function auditUnavailableError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/platform_audit_log|relation .* does not exist/i.test(message)) {
    return "Platform audit log is not available yet (migration 22 has not been applied in Neon). This superadmin action was not performed.";
  }
  return "This superadmin action could not be audited, so it was not performed. Please try again.";
}
