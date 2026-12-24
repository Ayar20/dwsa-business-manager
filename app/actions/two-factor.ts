"use server";

import { scrypt, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { sql } from "@/lib/db";
import { getSession, setSession } from "@/lib/auth/session";
import { assertCurrentSession } from "@/lib/auth/require";
import {
  getClientIp,
  checkRateLimit,
  recordFailedAttempt,
  rateLimitKey,
} from "@/lib/auth/rate-limit";
import {
  generateTotpSecret,
  encryptTotpSecret,
  decryptTotpSecret,
  verifyTotpCode,
  otpauthUrl,
  generateRecoveryCodes,
  hashRecoveryCode,
} from "@/lib/auth/totp";

const scryptAsync = promisify(scrypt);

export interface TwoFactorStatus {
  success: boolean;
  enabled?: boolean;
  /** Env superadmin: 2FA is controlled by SUPERADMIN_TOTP_SECRET. */
  envManaged?: boolean;
  recoveryCodesRemaining?: number;
  error?: string;
}

async function verifyOwnPassword(userId: string, password: string): Promise<boolean> {
  if (!password || password.length > 200) return false;
  const rows = await sql`
    SELECT password_hash FROM public.users WHERE id = ${userId}::UUID LIMIT 1
  `;
  const stored = rows[0]?.password_hash ? String(rows[0].password_hash) : "";
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  const storedBuf = Buffer.from(hash, "hex");
  return derived.length === storedBuf.length && timingSafeEqual(derived, storedBuf);
}

function migrationPending(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /totp_|recovery_code|session_version|does not exist|42703/i.test(message);
}

const MIGRATION_ERROR =
  "Two-factor authentication is not available yet (migration 22 has not been applied in Neon). Please contact DWSA support.";

async function requireDbUser() {
  const session = await getSession();
  if (!session?.userId) throw new Error("Please sign in again.");
  if (session.userId === "superadmin-env") return { session, envManaged: true as const };
  await assertCurrentSession(session);
  return { session, envManaged: false as const };
}

export async function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  try {
    const { session, envManaged } = await requireDbUser();
    if (envManaged) {
      return {
        success: true,
        envManaged: true,
        enabled: Boolean(process.env.SUPERADMIN_TOTP_SECRET),
      };
    }
    const rows = await sql`
      SELECT totp_enabled_at, COALESCE(array_length(recovery_code_hashes, 1), 0) AS recovery_count
      FROM public.users WHERE id = ${session.userId}::UUID LIMIT 1
    `;
    return {
      success: true,
      enabled: Boolean(rows[0]?.totp_enabled_at),
      recoveryCodesRemaining: Number(rows[0]?.recovery_count || 0),
    };
  } catch (err) {
    if (migrationPending(err)) return { success: false, error: MIGRATION_ERROR };
    return { success: false, error: err instanceof Error ? err.message : "Unable to load 2FA status." };
  }
}

/**
 * Starts enrolment: requires the current password, stores an encrypted
 * pending secret, and returns it once for the authenticator app. 2FA only
 * becomes active after confirmTwoFactorEnrollment proves a valid code.
 */
export async function beginTwoFactorEnrollment(password: string): Promise<{
  success: boolean;
  secret?: string;
  otpauthUrl?: string;
  error?: string;
}> {
  try {
    const { session, envManaged } = await requireDbUser();
    if (envManaged) {
      return {
        success: false,
        error: "The platform superadmin uses SUPERADMIN_TOTP_SECRET in the server environment instead of in-app enrolment.",
      };
    }
    const clientIp = await getClientIp();
    const limitKey = rateLimitKey("2fa-enrol", clientIp, session.userId);
    const limit = await checkRateLimit(limitKey, 5, 15, 15);
    if (!limit.allowed) return { success: false, error: "Too many attempts. Please wait 15 minutes." };

    if (!(await verifyOwnPassword(session.userId, password))) {
      await recordFailedAttempt(limitKey, 5, 15, 15);
      return { success: false, error: "Current password is incorrect." };
    }
    const rows = await sql`
      SELECT totp_enabled_at FROM public.users WHERE id = ${session.userId}::UUID LIMIT 1
    `;
    if (rows[0]?.totp_enabled_at) {
      return { success: false, error: "Two-factor authentication is already enabled. Disable it first to re-enrol." };
    }
    const secret = generateTotpSecret();
    await sql`
      UPDATE public.users
      SET totp_secret_encrypted = ${encryptTotpSecret(secret)},
          totp_enabled_at = NULL,
          totp_last_used_step = NULL
      WHERE id = ${session.userId}::UUID
    `;
    return { success: true, secret, otpauthUrl: otpauthUrl(secret, session.email) };
  } catch (err) {
    if (migrationPending(err)) return { success: false, error: MIGRATION_ERROR };
    console.error("[beginTwoFactorEnrollment] Error:", err);
    return { success: false, error: "Unable to start 2FA enrolment right now." };
  }
}

export async function confirmTwoFactorEnrollment(code: string): Promise<{
  success: boolean;
  recoveryCodes?: string[];
  error?: string;
}> {
  try {
    const { session, envManaged } = await requireDbUser();
    if (envManaged) return { success: false, error: "Env-managed superadmin 2FA cannot be enrolled here." };

    const clientIp = await getClientIp();
    const limitKey = rateLimitKey("2fa-confirm", clientIp, session.userId);
    const limit = await checkRateLimit(limitKey, 5, 15, 15);
    if (!limit.allowed) return { success: false, error: "Too many attempts. Please wait 15 minutes." };

    const rows = await sql`
      SELECT totp_secret_encrypted, totp_enabled_at
      FROM public.users WHERE id = ${session.userId}::UUID LIMIT 1
    `;
    if (rows[0]?.totp_enabled_at) return { success: false, error: "Two-factor authentication is already enabled." };
    const encrypted = rows[0]?.totp_secret_encrypted ? String(rows[0].totp_secret_encrypted) : "";
    const secret = encrypted ? decryptTotpSecret(encrypted) : null;
    const step = secret ? verifyTotpCode(secret, (code || "").trim()) : null;
    if (step === null) {
      await recordFailedAttempt(limitKey, 5, 15, 15);
      return { success: false, error: "That code did not match. Check your authenticator app and try again." };
    }

    const recoveryCodes = generateRecoveryCodes(8);
    const updated = await sql`
      UPDATE public.users
      SET totp_enabled_at = NOW(),
          totp_last_used_step = ${step},
          recovery_code_hashes = ${`{${recoveryCodes.map(hashRecoveryCode).join(",")}}`}::TEXT[],
          session_version = session_version + 1,
          updated_at = NOW()
      WHERE id = ${session.userId}::UUID AND totp_enabled_at IS NULL
      RETURNING session_version
    `;
    if (updated.length === 0) return { success: false, error: "Enrolment could not be completed. Please start again." };

    // Keep this browser signed in under the new session version; other
    // sessions are rejected by sensitive-action checks from now on.
    await setSession({
      ...session,
      sessionVersion: Number(updated[0].session_version),
    });
    return { success: true, recoveryCodes };
  } catch (err) {
    if (migrationPending(err)) return { success: false, error: MIGRATION_ERROR };
    console.error("[confirmTwoFactorEnrollment] Error:", err);
    return { success: false, error: "Unable to enable 2FA right now." };
  }
}

export async function disableTwoFactor(input: {
  password: string;
  code: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { session, envManaged } = await requireDbUser();
    if (envManaged) {
      return { success: false, error: "Remove SUPERADMIN_TOTP_SECRET from the server environment to disable superadmin 2FA." };
    }
    const clientIp = await getClientIp();
    const limitKey = rateLimitKey("2fa-disable", clientIp, session.userId);
    const limit = await checkRateLimit(limitKey, 5, 15, 15);
    if (!limit.allowed) return { success: false, error: "Too many attempts. Please wait 15 minutes." };

    if (!(await verifyOwnPassword(session.userId, input.password))) {
      await recordFailedAttempt(limitKey, 5, 15, 15);
      return { success: false, error: "Current password is incorrect." };
    }
    const rows = await sql`
      SELECT totp_secret_encrypted, totp_enabled_at, totp_last_used_step, recovery_code_hashes
      FROM public.users WHERE id = ${session.userId}::UUID LIMIT 1
    `;
    if (!rows[0]?.totp_enabled_at) return { success: false, error: "Two-factor authentication is not enabled." };

    const secret = decryptTotpSecret(String(rows[0].totp_secret_encrypted || ""));
    const step = secret ? verifyTotpCode(secret, (input.code || "").trim()) : null;
    const lastStep = rows[0].totp_last_used_step === null ? null : Number(rows[0].totp_last_used_step);
    const recoveryHashes = (rows[0].recovery_code_hashes as string[] | null) || [];
    const codeAccepted =
      (step !== null && (lastStep === null || step > lastStep)) ||
      recoveryHashes.includes(hashRecoveryCode(input.code || ""));
    if (!codeAccepted) {
      await recordFailedAttempt(limitKey, 5, 15, 15);
      return { success: false, error: "Enter a current authenticator code or an unused recovery code." };
    }

    const updated = await sql`
      UPDATE public.users
      SET totp_secret_encrypted = NULL,
          totp_enabled_at = NULL,
          totp_last_used_step = NULL,
          recovery_code_hashes = '{}'::TEXT[],
          session_version = session_version + 1,
          updated_at = NOW()
      WHERE id = ${session.userId}::UUID
      RETURNING session_version
    `;
    await setSession({ ...session, sessionVersion: Number(updated[0].session_version) });
    return { success: true };
  } catch (err) {
    if (migrationPending(err)) return { success: false, error: MIGRATION_ERROR };
    console.error("[disableTwoFactor] Error:", err);
    return { success: false, error: "Unable to disable 2FA right now." };
  }
}
