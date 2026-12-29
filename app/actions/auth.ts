"use server";

import { scrypt, randomBytes, randomInt, timingSafeEqual, createHash } from "crypto";
import { promisify } from "util";
import { sql } from "@/lib/db";
import { PLAN_PRICING } from "@/lib/paystack";
import {
  sendAdminPasswordResetEmail,
  sendStoreSetupConfirmationEmail,
} from "@/lib/email";
import {
  setSession,
  destroySession,
  setTwoFactorChallenge,
  getTwoFactorChallenge,
  clearTwoFactorChallenge,
  type SessionData,
} from "@/lib/auth/session";
import {
  getClientIp,
  checkRateLimit,
  recordFailedAttempt,
  recordAttempt,
  resetRateLimit,
  rateLimitKey,
} from "@/lib/auth/rate-limit";
import {
  verifyTotpCode,
  decryptTotpSecret,
  hashRecoveryCode,
} from "@/lib/auth/totp";
import type { BusinessType, UserRole } from "@/types/database";

export interface AuthResult {
  success: boolean;
  error?: string;
  requiresVerification?: boolean;
  /** Password was correct; a TOTP/recovery code is still required. */
  requiresTwoFactor?: boolean;
  email?: string;
  emailSent?: boolean;
  redirectTo?: string;
  /** Seconds to wait before requesting another code (30s resend cooldown). */
  retryAfterSeconds?: number;
}

const scryptAsync = promisify(scrypt);
const SCRYPT_KEYLEN = 64;
const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 200;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_CURRENCIES = new Set(["NGN", "GHS", "KES", "USD"]);
const ALLOWED_BUSINESS_TYPES = new Set([
  "provision", "boutique", "grains", "children_shop", "salon",
  "tailoring", "laundry", "repairs", "catering", "service", "hybrid",
]);
const GENERIC_LOGIN_ERROR =
  "Invalid credentials. Please verify your email and password.";
const GENERIC_RESET_MESSAGE =
  "If an owner or admin account matches that email, a password reset link has been sent. Check your inbox and spam folder.";

function passwordPolicyError(password: string): string | null {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return "Password is too long.";
  }
  return null;
}

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz").replace(/\/$/, "");
}

/** True when an error is Postgres "undefined column" (migration 22 pending). */
function isMissingColumn(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /does not exist|42703/i.test(message);
}

/**
 * Email setup-code (OTP) standard, matching DWSA SalesHub: 6-digit code,
 * stored only as a salted SHA-256 hash, 10-minute expiry, 5 attempts, and a
 * 30-second cooldown between sends. Attempts/cooldown ride on the existing
 * auth_rate_limits table, so no new migration is needed.
 */
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 30;

function newSetupCode(): string {
  return String(randomInt(100000, 1000000));
}

/** Salted hash for storage: `salt:sha256(salt:email:code)`. Never store the code. */
function hashSetupCode(email: string, code: string): string {
  const salt = randomBytes(16).toString("hex");
  const digest = createHash("sha256")
    .update(`${salt}:${email}:${code}`)
    .digest("hex");
  return `${salt}:${digest}`;
}

/** Timing-safe check; also accepts the pre-refinement unsalted hash so a
 *  code already in an inbox keeps working until it expires. */
function setupCodeMatches(email: string, code: string, stored: string): boolean {
  const [salt, expected] = stored.split(":");
  if (salt && expected) {
    const candidate = createHash("sha256")
      .update(`${salt}:${email}:${code}`)
      .digest("hex");
    const a = Buffer.from(candidate, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  }
  const legacy = createHash("sha256").update(`${email}:${code}`).digest("hex");
  const a = Buffer.from(legacy, "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function otpAttemptsKey(email: string): string {
  return rateLimitKey("verify-code-email", email);
}

function otpCooldownKey(email: string): string {
  return rateLimitKey("resend-code-cooldown", email);
}

/** Starts the 30s resend cooldown after a code was actually sent. */
async function startOtpCooldown(email: string): Promise<void> {
  await recordAttempt(
    otpCooldownKey(email),
    1,
    OTP_RESEND_COOLDOWN_SECONDS / 60,
    OTP_RESEND_COOLDOWN_SECONDS / 60
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scryptAsync(password, salt, SCRYPT_KEYLEN)) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  try {
    const derivedHash = (await scryptAsync(password, salt, SCRYPT_KEYLEN)) as Buffer;
    const storedHash = Buffer.from(hash, "hex");
    return (
      derivedHash.length === storedHash.length &&
      timingSafeEqual(derivedHash, storedHash)
    );
  } catch {
    return false;
  }
}

/** Length-independent timing-safe string comparison (via digests). */
function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(
    createHash("sha256").update(a).digest(),
    createHash("sha256").update(b).digest()
  );
}

type UserRow = Record<string, unknown> & {
  store_name?: unknown;
  business_type?: unknown;
  currency?: unknown;
  address?: unknown;
  phone?: unknown;
  logo_url?: unknown;
};

function buildSession(u: UserRow): SessionData {
  const isSuperAdminRole = (u.role as UserRole) === "superadmin";
  return {
    userId: String(u.id),
    storeId: isSuperAdminRole ? "" : String(u.store_id),
    storeName: isSuperAdminRole ? "DWSA Platform" : String(u.store_name || ""),
    businessType: u.business_type as BusinessType,
    currency: String(u.currency || "NGN"),
    email: String(u.email),
    fullName: String(u.full_name || ""),
    role: u.role as UserRole,
    address: isSuperAdminRole ? undefined : (u.address as string | undefined) || undefined,
    phone: isSuperAdminRole ? undefined : (u.phone as string | undefined) || undefined,
    logoUrl: isSuperAdminRole ? "/icon-192.png" : (u.logo_url as string | undefined) || undefined,
    sessionVersion: Number(u.session_version ?? 0),
  };
}

async function fetchUserWithStore(whereEmail: string): Promise<UserRow | null> {
  const rows = await sql`
    SELECT to_jsonb(u) AS user_json,
           s.name AS store_name, s.business_type, s.currency,
           s.address, s.phone, s.logo_url
    FROM public.users u
    JOIN public.stores s ON u.store_id = s.id
    WHERE LOWER(u.email) = ${whereEmail}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  return { ...(rows[0].user_json as UserRow), ...rows[0], user_json: undefined } as UserRow;
}

async function fetchUserWithStoreById(userId: string): Promise<UserRow | null> {
  const rows = await sql`
    SELECT to_jsonb(u) AS user_json,
           s.name AS store_name, s.business_type, s.currency,
           s.address, s.phone, s.logo_url
    FROM public.users u
    JOIN public.stores s ON u.store_id = s.id
    WHERE u.id = ${userId}::UUID
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  return { ...(rows[0].user_json as UserRow), ...rows[0], user_json: undefined } as UserRow;
}

/**
 * Logs in with email and password. When the account has TOTP 2FA enabled
 * (or SUPERADMIN_TOTP_SECRET is set for the env superadmin), this returns
 * requiresTwoFactor and sets a 5-minute challenge cookie instead of a
 * session; verifyTwoFactorLogin completes the sign-in.
 */
export async function loginUser(formData: FormData): Promise<AuthResult> {
  const email = (formData.get("email") as string)?.trim().toLowerCase() || "";
  const password = (formData.get("password") as string) || "";

  if (!email || !password) {
    return { success: false, error: "Please enter both email and password." };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { success: false, error: GENERIC_LOGIN_ERROR };
  }

  const clientIp = await getClientIp();
  const ipKey = rateLimitKey("login", clientIp, email);
  const emailKey = rateLimitKey("login-email", email);
  const [ipLimit, emailLimit] = await Promise.all([
    checkRateLimit(ipKey, 5, 10, 15),
    checkRateLimit(emailKey, 10, 10, 15),
  ]);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    const minutes = Math.ceil(
      Math.max(ipLimit.retryAfterSeconds || 0, emailLimit.retryAfterSeconds || 0, 60) / 60
    );
    return {
      success: false,
      error: `Too many failed login attempts. Please wait ${minutes} minute(s) before trying again.`,
    };
  }
  const recordFailure = async () => {
    await Promise.all([
      recordFailedAttempt(ipKey, 5, 10, 15),
      recordFailedAttempt(emailKey, 10, 10, 15),
    ]);
  };
  const clearLimits = async () => {
    await Promise.all([resetRateLimit(ipKey), resetRateLimit(emailKey)]);
  };

  try {
    // 1. Platform superadmin from environment credentials.
    const envAdminEmail = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
    const envAdminPass = process.env.SUPERADMIN_PASSWORD;
    if (envAdminEmail && envAdminPass && email === envAdminEmail && safeEqual(password, envAdminPass)) {
      await clearLimits();
      if (process.env.SUPERADMIN_TOTP_SECRET) {
        await setTwoFactorChallenge("superadmin-env", email);
        return { success: true, requiresTwoFactor: true, email };
      }
      await setSession({
        userId: "superadmin-env",
        storeId: "",
        storeName: "DWSA Platform",
        businessType: "provision",
        currency: "NGN",
        email,
        fullName: "Platform Superadmin",
        role: "superadmin",
        logoUrl: "/icon-192.png",
      });
      return { success: true, redirectTo: "/admin" };
    }

    // 2. Database user.
    const u = await fetchUserWithStore(email);
    if (!u || !u.password_hash) {
      await recordFailure();
      return { success: false, error: GENERIC_LOGIN_ERROR };
    }
    const isValid = await verifyPassword(password, String(u.password_hash));
    if (!isValid) {
      await recordFailure();
      return { success: false, error: GENERIC_LOGIN_ERROR };
    }

    // Owners who registered but never confirmed their email code must not
    // bypass verification by signing in directly. (Legacy/staff rows have
    // email_verified=false but no pending token, and are not blocked.)
    if (u.email_verified === false && u.email_verification_token) {
      await clearLimits();
      return {
        success: false,
        requiresVerification: true,
        email,
        error:
          "Please confirm your email with the 6-digit code we sent you before signing in. You can request a new code from the registration page.",
      };
    }

    await clearLimits();

    if (u.totp_enabled_at && u.totp_secret_encrypted) {
      await setTwoFactorChallenge(String(u.id), email);
      return { success: true, requiresTwoFactor: true, email };
    }

    const session = buildSession(u);
    await setSession(session);
    return {
      success: true,
      redirectTo: session.role === "superadmin" ? "/admin" : "/",
    };
  } catch (err) {
    console.error("[loginUser] Database error during authentication:", err);
    return {
      success: false,
      error: "Unable to reach the server. Please check your connection and try again.",
    };
  }
}

/**
 * Second login step: TOTP code or one-time recovery code, against the
 * challenge cookie minted by loginUser. Codes are single-use: the matched
 * TOTP step is recorded and recovery codes are removed as they are spent.
 */
export async function verifyTwoFactorLogin(codeInput: string): Promise<AuthResult> {
  const code = (codeInput || "").trim();
  if (!code) return { success: false, error: "Enter your 6-digit code or a recovery code." };

  const challenge = await getTwoFactorChallenge();
  if (!challenge) {
    return {
      success: false,
      error: "Your sign-in session expired. Please enter your email and password again.",
    };
  }

  const clientIp = await getClientIp();
  const limitKey = rateLimitKey("2fa", clientIp, challenge.userId);
  const limit = await checkRateLimit(limitKey, 5, 10, 15);
  if (!limit.allowed) {
    return {
      success: false,
      error: "Too many incorrect codes. Please wait 15 minutes and sign in again.",
    };
  }

  try {
    if (challenge.userId === "superadmin-env") {
      const secret = process.env.SUPERADMIN_TOTP_SECRET || "";
      const step = secret ? verifyTotpCode(secret, code) : null;
      if (step === null) {
        await recordFailedAttempt(limitKey, 5, 10, 15);
        return { success: false, error: "Incorrect code. Please try again." };
      }
      await resetRateLimit(limitKey);
      await clearTwoFactorChallenge();
      await setSession({
        userId: "superadmin-env",
        storeId: "",
        storeName: "DWSA Platform",
        businessType: "provision",
        currency: "NGN",
        email: challenge.email,
        fullName: "Platform Superadmin",
        role: "superadmin",
        logoUrl: "/icon-192.png",
      });
      return { success: true, redirectTo: "/admin" };
    }

    const u = await fetchUserWithStoreById(challenge.userId);
    if (!u || !u.totp_enabled_at || !u.totp_secret_encrypted) {
      await clearTwoFactorChallenge();
      return { success: false, error: "Two-factor sign-in is no longer available for this account. Please sign in again." };
    }

    const secret = decryptTotpSecret(String(u.totp_secret_encrypted));
    const step = secret ? verifyTotpCode(secret, code) : null;
    let accepted = false;

    if (step !== null) {
      // Replay guard: a step may be used once, ever.
      const updated = await sql`
        UPDATE public.users
        SET totp_last_used_step = ${step}
        WHERE id = ${challenge.userId}::UUID
          AND (totp_last_used_step IS NULL OR totp_last_used_step < ${step})
        RETURNING id
      `;
      accepted = updated.length > 0;
    } else {
      // Recovery code: spend it atomically.
      const hash = hashRecoveryCode(code);
      const updated = await sql`
        UPDATE public.users
        SET recovery_code_hashes = array_remove(recovery_code_hashes, ${hash})
        WHERE id = ${challenge.userId}::UUID
          AND ${hash} = ANY(recovery_code_hashes)
        RETURNING id
      `;
      accepted = updated.length > 0;
    }

    if (!accepted) {
      await recordFailedAttempt(limitKey, 5, 10, 15);
      return { success: false, error: "Incorrect or already-used code. Please try again." };
    }

    await resetRateLimit(limitKey);
    await clearTwoFactorChallenge();
    const session = buildSession(u);
    await setSession(session);
    return { success: true, redirectTo: session.role === "superadmin" ? "/admin" : "/" };
  } catch (err) {
    console.error("[verifyTwoFactorLogin] Error:", err);
    return { success: false, error: "Unable to verify your code right now. Please try again." };
  }
}

/**
 * Registers a new store + owner and provisions the 7-day Starter trial.
 * Store, owner, membership and trial are inserted in ONE statement so a
 * failure cannot leave a half-registered store. The owner must confirm the
 * emailed 6-digit code (10-minute expiry) before signing in.
 */
export async function registerStore(formData: FormData): Promise<AuthResult> {
  const storeName = (formData.get("storeName") as string)?.trim() || "";
  const rawBusinessType = (formData.get("businessType") as string) || "provision";
  const customBusinessType = (formData.get("customBusinessType") as string)?.trim() || "";
  const businessType =
    rawBusinessType === "other" && customBusinessType
      ? customBusinessType.slice(0, 80)
      : ALLOWED_BUSINESS_TYPES.has(rawBusinessType)
        ? rawBusinessType
        : "provision";
  const rawCurrency = ((formData.get("currency") as string) || "NGN").toUpperCase();
  const currency = ALLOWED_CURRENCIES.has(rawCurrency) ? rawCurrency : "NGN";
  const fullName = (formData.get("fullName") as string)?.trim() || "";
  const email = (formData.get("email") as string)?.trim().toLowerCase() || "";
  const password = (formData.get("password") as string) || "";
  const rawReferralCode =
    (formData.get("referralCode") as string)?.trim().toUpperCase().slice(0, 100) || null;

  if (!storeName || !fullName || !email || !password) {
    return { success: false, error: "Please fill in all required fields." };
  }
  if (storeName.length > 120 || fullName.length > 120) {
    return { success: false, error: "Store name and your name must be 120 characters or fewer." };
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { success: false, error: "Please enter a valid email address." };
  }
  const policyError = passwordPolicyError(password);
  if (policyError) return { success: false, error: policyError };

  const clientIp = await getClientIp();
  const regKey = rateLimitKey("register", clientIp);
  const regLimit = await checkRateLimit(regKey, 5, 60, 60);
  if (!regLimit.allowed) {
    return {
      success: false,
      error: "Too many store registrations from this network. Please try again later.",
    };
  }
  await recordAttempt(regKey, 5, 60, 60);

  try {
    const existing = await sql`
      SELECT id FROM public.users WHERE LOWER(email) = ${email} LIMIT 1
    `;
    if (existing.length > 0) {
      return {
        success: false,
        error: "An account with this email address already exists. Try signing in or resetting your password.",
      };
    }

    const passwordHash = await hashPassword(password);

    // Agent attribution: only an active agent code is recorded, and it is
    // preserved on the store for later checkout/commission reconciliation.
    let referredByAgentId: string | null = null;
    let referredByCode: string | null = null;
    if (rawReferralCode) {
      try {
        const agentRes = await sql`
          SELECT id, referral_code FROM public.referral_agents
          WHERE UPPER(referral_code) = ${rawReferralCode} AND is_active = true
          LIMIT 1
        `;
        if (agentRes.length > 0) {
          referredByAgentId = String(agentRes[0].id);
          referredByCode = String(agentRes[0].referral_code);
        }
      } catch (refErr) {
        console.warn("[registerStore] Referral lookup skipped:", refErr);
      }
    }

    const verificationCode = newSetupCode();
    const hashedVerifyToken = hashSetupCode(email, verificationCode);

    const insertAll = async (withExpiry: boolean) =>
      withExpiry
        ? sql`
            WITH new_store AS (
              INSERT INTO public.stores (
                name, business_type, currency,
                referred_by_agent_id, referred_by_code, referred_at
              ) VALUES (
                ${storeName}, ${businessType}, ${currency},
                ${referredByAgentId}::UUID, ${referredByCode},
                ${referredByAgentId ? new Date().toISOString() : null}::TIMESTAMPTZ
              )
              RETURNING id
            ), new_owner AS (
              INSERT INTO public.users (
                store_id, email, password_hash, full_name, role,
                email_verified, email_verification_token, email_verification_expires
              )
              SELECT id, ${email}, ${passwordHash}, ${fullName}, 'owner',
                     FALSE, ${hashedVerifyToken}, NOW() + (${OTP_TTL_MINUTES} * INTERVAL '1 minute')
              FROM new_store
              RETURNING id, store_id
            ), membership AS (
              INSERT INTO public.store_members (user_id, store_id, role)
              SELECT id, store_id, 'owner' FROM new_owner
              ON CONFLICT (user_id, store_id) DO NOTHING
              RETURNING user_id
            )
            INSERT INTO public.subscriptions (
              store_id, plan_tier, status, interval, amount, currency,
              trial_ends_at, current_period_end
            )
            SELECT store_id, 'starter', 'trialing', 'monthly',
                   ${PLAN_PRICING.starter.monthly}, 'NGN',
                   NOW() + INTERVAL '7 days', NOW() + INTERVAL '7 days'
            FROM new_owner
            ON CONFLICT (store_id) DO NOTHING
            RETURNING store_id
          `
        : sql`
            WITH new_store AS (
              INSERT INTO public.stores (
                name, business_type, currency,
                referred_by_agent_id, referred_by_code, referred_at
              ) VALUES (
                ${storeName}, ${businessType}, ${currency},
                ${referredByAgentId}::UUID, ${referredByCode},
                ${referredByAgentId ? new Date().toISOString() : null}::TIMESTAMPTZ
              )
              RETURNING id
            ), new_owner AS (
              INSERT INTO public.users (
                store_id, email, password_hash, full_name, role,
                email_verified, email_verification_token
              )
              SELECT id, ${email}, ${passwordHash}, ${fullName}, 'owner',
                     FALSE, ${hashedVerifyToken}
              FROM new_store
              RETURNING id, store_id
            ), membership AS (
              INSERT INTO public.store_members (user_id, store_id, role)
              SELECT id, store_id, 'owner' FROM new_owner
              ON CONFLICT (user_id, store_id) DO NOTHING
              RETURNING user_id
            )
            INSERT INTO public.subscriptions (
              store_id, plan_tier, status, interval, amount, currency,
              trial_ends_at, current_period_end
            )
            SELECT store_id, 'starter', 'trialing', 'monthly',
                   ${PLAN_PRICING.starter.monthly}, 'NGN',
                   NOW() + INTERVAL '7 days', NOW() + INTERVAL '7 days'
            FROM new_owner
            ON CONFLICT (store_id) DO NOTHING
            RETURNING store_id
          `;

    try {
      await insertAll(true);
    } catch (err) {
      if (!isMissingColumn(err)) throw err;
      await insertAll(false); // migration 22 not applied yet
    }

    const mailRes = await sendStoreSetupConfirmationEmail(
      email,
      fullName,
      storeName,
      `${appBaseUrl()}/verify-email`,
      verificationCode
    ).catch((e) => {
      console.warn("[registerStore] Setup confirmation email notice:", e);
      return { success: false, error: "Email delivery error" };
    });

    if (mailRes.success) {
      // A code is in the inbox: resends wait out the 30s cooldown. If the
      // send failed, no cooldown — the owner can retry immediately.
      await startOtpCooldown(email);
    }

    return {
      success: true,
      requiresVerification: true,
      email,
      emailSent: mailRes.success,
      retryAfterSeconds: mailRes.success ? OTP_RESEND_COOLDOWN_SECONDS : 0,
      error: mailRes.success
        ? undefined
        : "Your store was created, but we could not send the verification email. Use “Resend code” below, or contact DWSA support if it keeps failing.",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/duplicate key|unique/i.test(message)) {
      return {
        success: false,
        error: "An account with this email address already exists. Try signing in or resetting your password.",
      };
    }
    console.error("[registerStore] Database error during registration:", err);
    return {
      success: false,
      error: "Unable to reach the server. Please check your connection and try again.",
    };
  }
}

export async function logoutUser(): Promise<AuthResult> {
  await destroySession();
  await clearTwoFactorChallenge();
  return { success: true };
}

/**
 * Owner/superadmin password reset request. The response is identical
 * whether the email is unknown, belongs to staff, or the mail provider
 * fails, so the endpoint cannot be used to enumerate accounts or roles.
 * Staff passwords are reset by their store owner in Settings.
 */
export async function requestAdminPasswordReset(
  emailInput: string
): Promise<AuthResult & { message?: string }> {
  const email = (emailInput || "").trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return { success: false, error: "Please enter a valid email address." };
  }

  const clientIp = await getClientIp();
  const ipKey = rateLimitKey("forgot", clientIp);
  const emailKey = rateLimitKey("forgot-email", email);
  const [ipLimit, emailLimit] = await Promise.all([
    checkRateLimit(ipKey, 5, 15, 15),
    checkRateLimit(emailKey, 3, 15, 15),
  ]);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return {
      success: false,
      error: "Too many password reset requests. Please wait 15 minutes and try again.",
    };
  }
  await Promise.all([
    recordAttempt(ipKey, 5, 15, 15),
    recordAttempt(emailKey, 3, 15, 15),
  ]);

  try {
    const users = await sql`
      SELECT id, email, full_name, role
      FROM public.users
      WHERE LOWER(email) = ${email}
      LIMIT 1
    `;
    const user = users[0] as Record<string, unknown> | undefined;
    if (user && (user.role === "owner" || user.role === "superadmin")) {
      const rawToken = randomBytes(32).toString("hex");
      const hashedToken = createHash("sha256").update(rawToken).digest("hex");
      await sql`
        UPDATE public.users
        SET password_reset_token = ${hashedToken},
            password_reset_expires = NOW() + INTERVAL '1 hour',
            updated_at = NOW()
        WHERE id = ${String(user.id)}::UUID
      `;
      const resetUrl = `${appBaseUrl()}/reset-password?token=${rawToken}`;
      const mailRes = await sendAdminPasswordResetEmail(
        String(user.email),
        String(user.full_name || "Admin"),
        resetUrl
      );
      if (!mailRes.success) {
        // Logged for operations; the caller still sees the generic message.
        console.error("[requestAdminPasswordReset] Reset email failed:", mailRes.error);
      }
    }
  } catch (err) {
    console.error("[requestAdminPasswordReset] Error:", err);
  }
  return { success: true, message: GENERIC_RESET_MESSAGE };
}

/**
 * Completes a password reset. The token is consumed atomically (single
 * UPDATE ... WHERE token matches AND not expired), the email is marked
 * verified, and session_version is bumped so existing sessions for the
 * account are rejected by sensitive-action checks.
 */
export async function resetAdminPassword(
  token: string,
  newPassword: string
): Promise<AuthResult> {
  const cleanToken = (token || "").trim();
  if (!cleanToken) return { success: false, error: "Invalid or missing reset token." };
  const policyError = passwordPolicyError(newPassword || "");
  if (policyError) return { success: false, error: policyError };

  const clientIp = await getClientIp();
  const limitKey = rateLimitKey("reset", clientIp);
  const limit = await checkRateLimit(limitKey, 10, 15, 15);
  if (!limit.allowed) {
    return { success: false, error: "Too many reset attempts. Please wait 15 minutes." };
  }

  try {
    const hashedToken = createHash("sha256").update(cleanToken).digest("hex");
    const newHash = await hashPassword(newPassword);
    const consume = async (withVersion: boolean) =>
      withVersion
        ? sql`
            UPDATE public.users
            SET password_hash = ${newHash},
                password_reset_token = NULL,
                password_reset_expires = NULL,
                email_verified = TRUE,
                email_verification_token = NULL,
                session_version = session_version + 1,
                updated_at = NOW()
            WHERE password_reset_token = ${hashedToken}
              AND password_reset_expires > NOW()
              AND role IN ('owner', 'superadmin')
            RETURNING id
          `
        : sql`
            UPDATE public.users
            SET password_hash = ${newHash},
                password_reset_token = NULL,
                password_reset_expires = NULL,
                email_verified = TRUE,
                email_verification_token = NULL,
                updated_at = NOW()
            WHERE password_reset_token = ${hashedToken}
              AND password_reset_expires > NOW()
              AND role IN ('owner', 'superadmin')
            RETURNING id
          `;
    let updated;
    try {
      updated = await consume(true);
    } catch (err) {
      if (!isMissingColumn(err)) throw err;
      updated = await consume(false);
    }
    if (updated.length === 0) {
      await recordFailedAttempt(limitKey, 10, 15, 15);
      return {
        success: false,
        error: "This reset link is invalid or has expired. Please request a new one.",
      };
    }
    await destroySession();
    return { success: true };
  } catch (err) {
    console.error("[resetAdminPassword] Error:", err);
    return { success: false, error: "Failed to reset password." };
  }
}

/**
 * Legacy email-link verification. Registration now uses a 6-digit code;
 * this remains for any link already in an inbox. The stored value is the
 * SHA-256 of the raw token, compared atomically.
 */
export async function verifyEmailToken(
  token: string
): Promise<AuthResult & { email?: string }> {
  const cleanToken = (token || "").trim();
  if (!cleanToken) return { success: false, error: "Missing verification token." };
  try {
    const hashedToken = createHash("sha256").update(cleanToken).digest("hex");
    const users = await sql`
      UPDATE public.users
      SET email_verified = TRUE,
          email_verification_token = NULL,
          updated_at = NOW()
      WHERE email_verification_token = ${hashedToken}
      RETURNING email
    `;
    if (users.length === 0) {
      return {
        success: false,
        error: "This verification link is invalid or has already been used. Sign in, or register again to get a 6-digit code.",
      };
    }
    return { success: true, email: String(users[0].email) };
  } catch (err) {
    console.error("[verifyEmailToken] Error:", err);
    return { success: false, error: "Failed to verify email address." };
  }
}

/**
 * Verifies the 6-digit setup code (10-minute expiry, 5 attempts) and signs
 * the owner in. The fifth wrong attempt expires the code, so even the right
 * code stops working until a fresh one is requested.
 */
export async function verifySetupCode(
  emailInput: string,
  codeInput: string
): Promise<AuthResult> {
  const email = (emailInput || "").trim().toLowerCase();
  const code = (codeInput || "").trim();
  if (!email || !/^\d{6}$/.test(code)) {
    return { success: false, error: "Please enter the 6-digit verification code." };
  }

  const limitKey = otpAttemptsKey(email);
  const limit = await checkRateLimit(limitKey, OTP_MAX_ATTEMPTS, OTP_TTL_MINUTES, OTP_TTL_MINUTES);
  if (!limit.allowed) {
    return {
      success: false,
      error: "Too many incorrect codes. Please request a new code and try again.",
    };
  }

  try {
    // Load the pending code first so errors can be honest: expired is
    // different from wrong, and already-verified is different from both.
    let pending: Record<string, unknown> | undefined;
    try {
      const rows = await sql`
        SELECT id, email_verified, email_verification_token,
               email_verification_expires
        FROM public.users
        WHERE LOWER(email) = ${email}
        LIMIT 1
      `;
      pending = rows[0] as Record<string, unknown> | undefined;
    } catch (err) {
      if (!isMissingColumn(err)) throw err;
      const rows = await sql`
        SELECT id, email_verified, email_verification_token
        FROM public.users
        WHERE LOWER(email) = ${email}
        LIMIT 1
      `;
      pending = rows[0] as Record<string, unknown> | undefined;
    }

    if (!pending || pending.email_verified || !pending.email_verification_token) {
      return {
        success: false,
        error: "There is no pending verification code for this email. Try signing in, or register your store to get a code.",
      };
    }

    const expiresAt = pending.email_verification_expires
      ? new Date(pending.email_verification_expires as string).getTime()
      : null;
    if (expiresAt !== null && expiresAt <= Date.now()) {
      return {
        success: false,
        error: "This code has expired. Request a new code and try again.",
      };
    }

    if (!setupCodeMatches(email, code, String(pending.email_verification_token))) {
      await recordFailedAttempt(limitKey, OTP_MAX_ATTEMPTS, OTP_TTL_MINUTES, OTP_TTL_MINUTES);
      const attemptsLeft = Math.max(0, limit.remaining - 1);
      if (attemptsLeft === 0) {
        // Fifth wrong attempt: expire the code (token kept, so the account
        // stays blocked from sign-in until a fresh code is verified).
        try {
          await sql`
            UPDATE public.users
            SET email_verification_expires = NOW(), updated_at = NOW()
            WHERE id = ${String(pending.id)}::UUID
          `;
        } catch (err) {
          if (!isMissingColumn(err)) throw err;
        }
        return {
          success: false,
          error: "Too many incorrect codes. This code is no longer valid — request a new code and try again.",
        };
      }
      return {
        success: false,
        error: `Incorrect code. ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left before this code stops working.`,
      };
    }

    // Correct code: consume it atomically (guards a double-submit race).
    const consume = async (withExpiry: boolean) =>
      withExpiry
        ? sql`
            UPDATE public.users u
            SET email_verified = TRUE,
                email_verification_token = NULL,
                email_verification_expires = NULL,
                updated_at = NOW()
            WHERE u.id = ${String(pending.id)}::UUID
              AND u.email_verification_token = ${String(pending.email_verification_token)}
              AND (u.email_verification_expires IS NULL OR u.email_verification_expires > NOW())
            RETURNING u.id
          `
        : sql`
            UPDATE public.users u
            SET email_verified = TRUE,
                email_verification_token = NULL,
                updated_at = NOW()
            WHERE u.id = ${String(pending.id)}::UUID
              AND u.email_verification_token = ${String(pending.email_verification_token)}
            RETURNING u.id
          `;
    let updated;
    try {
      updated = await consume(true);
    } catch (err) {
      if (!isMissingColumn(err)) throw err;
      updated = await consume(false);
    }
    if (updated.length === 0) {
      return {
        success: false,
        error: "This code has expired or was already used. Request a new code and try again.",
      };
    }

    const u = await fetchUserWithStore(email);
    if (!u) return { success: false, error: "Account not found. Please sign in." };
    await resetRateLimit(limitKey);
    await resetRateLimit(otpCooldownKey(email));
    await setSession(buildSession(u));
    return { success: true, redirectTo: "/" };
  } catch (err) {
    console.error("[verifySetupCode] Error:", err);
    return { success: false, error: "Unable to verify code right now. Please try again." };
  }
}

/**
 * Resends a fresh setup code: 30-second cooldown between sends, 10-minute
 * expiry, fresh 5 attempts. If a code is pending but the email fails, that
 * failure is reported honestly instead of faking success; the response only
 * stays generic when there is no pending code, so it does not reveal
 * whether an email is registered.
 */
export async function resendSetupCode(emailInput: string): Promise<AuthResult> {
  const email = (emailInput || "").trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return { success: false, error: "Enter a valid email address." };
  }

  const cooldown = await checkRateLimit(
    otpCooldownKey(email),
    1,
    OTP_RESEND_COOLDOWN_SECONDS / 60,
    OTP_RESEND_COOLDOWN_SECONDS / 60
  );
  if (!cooldown.allowed) {
    const wait = cooldown.retryAfterSeconds ?? OTP_RESEND_COOLDOWN_SECONDS;
    return {
      success: false,
      error: `Please wait ${wait}s before requesting another code.`,
      retryAfterSeconds: wait,
    };
  }

  const clientIp = await getClientIp();
  const ipKey = rateLimitKey("resend-code", clientIp);
  const emailKey = rateLimitKey("resend-code-email", email);
  const [ipLimit, emailLimit] = await Promise.all([
    checkRateLimit(ipKey, 10, 15, 15),
    checkRateLimit(emailKey, 5, 15, 15),
  ]);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return { success: false, error: "Too many code requests. Please wait a few minutes and try again." };
  }
  await Promise.all([
    recordAttempt(ipKey, 10, 15, 15),
    recordAttempt(emailKey, 5, 15, 15),
  ]);

  try {
    const users = await sql`
      SELECT u.id, u.full_name, u.email_verified, u.email_verification_token,
             s.name AS store_name
      FROM public.users u
      JOIN public.stores s ON u.store_id = s.id
      WHERE LOWER(u.email) = ${email}
      LIMIT 1
    `;
    const u = users[0] as Record<string, unknown> | undefined;
    if (u && !u.email_verified && u.email_verification_token) {
      const verificationCode = newSetupCode();
      const hashed = hashSetupCode(email, verificationCode);
      try {
        await sql`
          UPDATE public.users
          SET email_verification_token = ${hashed},
              email_verification_expires = NOW() + (${OTP_TTL_MINUTES} * INTERVAL '1 minute'),
              updated_at = NOW()
          WHERE id = ${String(u.id)}::UUID
        `;
      } catch (err) {
        if (!isMissingColumn(err)) throw err;
        await sql`
          UPDATE public.users
          SET email_verification_token = ${hashed},
              updated_at = NOW()
          WHERE id = ${String(u.id)}::UUID
        `;
      }
      const mailRes = await sendStoreSetupConfirmationEmail(
        email,
        String(u.full_name || "Owner"),
        String(u.store_name || "Your Store"),
        `${appBaseUrl()}/verify-email`,
        verificationCode
      );
      if (!mailRes.success) {
        console.error("[resendSetupCode] Email failed:", mailRes.error);
        return {
          success: false,
          email,
          emailSent: false,
          error: "We could not send the verification email just now. Please try again in a moment, or contact DWSA support if it keeps failing.",
        };
      }
      // Fresh code, fresh attempts, and the next resend waits 30 seconds.
      await resetRateLimit(otpAttemptsKey(email));
      await startOtpCooldown(email);
      return {
        success: true,
        email,
        emailSent: true,
        retryAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      };
    }
  } catch (err) {
    console.error("[resendSetupCode] Error:", err);
    return {
      success: false,
      email,
      error: "Unable to resend the code right now. Please try again.",
    };
  }
  // No pending code for this email: stay generic (no account enumeration),
  // but still start the cooldown so this cannot be used to probe quickly.
  await startOtpCooldown(email);
  return {
    success: true,
    email,
    retryAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
  };
}
