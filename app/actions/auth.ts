"use server";

import { scrypt, randomBytes, timingSafeEqual, createHash } from "crypto";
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
  DEFAULT_DEMO_SESSION,
  type SessionData,
} from "@/lib/auth/session";
import {
  getClientIp,
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
} from "@/lib/auth/rate-limit";
import type { BusinessType, UserRole } from "@/types/database";

export interface AuthResult {
  success: boolean;
  error?: string;
  requiresVerification?: boolean;
  email?: string;
  emailSent?: boolean;
  redirectTo?: string;
}

const scryptAsync = promisify(scrypt);
const SCRYPT_KEYLEN = 64;

/**
 * Hashes a password using Node's built-in scrypt KDF.
 * Output format: hex(salt):hex(derived-key)
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scryptAsync(password, salt, SCRYPT_KEYLEN)) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}

/**
 * Verifies a plaintext password against a stored scrypt hash.
 * Uses timing-safe comparison to prevent timing attacks.
 */
async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;

  try {
    const derivedHash = (await scryptAsync(
      password,
      salt,
      SCRYPT_KEYLEN
    )) as Buffer;
    const storedHash = Buffer.from(hash, "hex");
    return (
      derivedHash.length === storedHash.length &&
      timingSafeEqual(derivedHash, storedHash)
    );
  } catch {
    return false;
  }
}

/**
 * Logs in with email and password.
 */
export async function loginUser(formData: FormData): Promise<AuthResult> {
  const email = (formData.get("email") as string)?.trim().toLowerCase();
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { success: false, error: "Please enter both email and password." };
  }

  // 1. Rate limiting check (distributed brute-force protection)
  const clientIp = await getClientIp();
  const rateLimitKey = `login:${clientIp}:${email}`;
  const rateLimit = await checkRateLimit(rateLimitKey, 5, 10, 15);

  if (!rateLimit.allowed) {
    const minutes = Math.ceil((rateLimit.retryAfterSeconds || 900) / 60);
    return {
      success: false,
      error: `Too many failed login attempts. Please wait ${minutes} minute(s) before trying again.`,
    };
  }

  try {
    // 1. Check Platform Superadmin Environment Credentials (SUPERADMIN_EMAIL + SUPERADMIN_PASSWORD)
    const envAdminEmail = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
    const envAdminPass = process.env.SUPERADMIN_PASSWORD;
    if (envAdminEmail && envAdminPass && email === envAdminEmail) {
      const a = Buffer.from(password, "utf8");
      const b = Buffer.from(envAdminPass, "utf8");
      if (a.length === b.length && timingSafeEqual(a, b)) {
        await resetRateLimit(rateLimitKey);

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
    }

    // 2. Attempt database query against users joined with stores
    const users = await sql`
      SELECT u.id, u.store_id, u.email, u.full_name, u.role, u.password_hash,
             s.name as store_name, s.business_type, s.currency,
             s.address, s.phone, s.logo_url
      FROM public.users u
      JOIN public.stores s ON u.store_id = s.id
      WHERE LOWER(u.email) = ${email}
      LIMIT 1
    `;

    if (users && users.length > 0) {
      const u = users[0];

      // Reject accounts without a password hash (e.g. OAuth stubs)
      if (!u.password_hash) {
        await recordFailedAttempt(rateLimitKey);
        return {
          success: false,
          error: "Invalid credentials. Please verify your email and password.",
        };
      }

      const isValid = await verifyPassword(password, u.password_hash as string);

      if (!isValid) {
        await recordFailedAttempt(rateLimitKey);
        return {
          success: false,
          error: "Invalid credentials. Please verify your email and password.",
        };
      }

      // Password is valid — reset rate limit counter
      await resetRateLimit(rateLimitKey);

      const isSuperAdminRole = (u.role as UserRole) === "superadmin";
      const session: SessionData = {
        userId: u.id as string,
        storeId: isSuperAdminRole ? "" : (u.store_id as string),
        storeName: isSuperAdminRole ? "DWSA Platform" : (u.store_name as string),
        businessType: u.business_type as BusinessType,
        currency: u.currency as string,
        email: u.email as string,
        fullName: u.full_name as string,
        role: u.role as UserRole,
        address: isSuperAdminRole ? undefined : (u.address as string | undefined),
        phone: isSuperAdminRole ? undefined : (u.phone as string | undefined),
        logoUrl: isSuperAdminRole ? "/icon-192.png" : (u.logo_url as string | undefined),
      };

      await setSession(session);
      return { success: true, redirectTo: isSuperAdminRole ? "/admin" : "/" };
    }

    // No user found in DB — record attempt & return generic error
    await recordFailedAttempt(rateLimitKey);
    return {
      success: false,
      error: "Invalid credentials. Please verify your email and password.",
    };
  } catch (err) {
    console.error("[loginUser] Database error during authentication:", err);
    // Do NOT fall through to mock/offline mode — return a safe error
    return {
      success: false,
      error: "Unable to reach the server. Please check your connection and try again.",
    };
  }
}

/**
 * Registers a new micro-business store and creates the primary owner user.
 * Passwords are stored as scrypt-derived hashes — never plaintext.
 */
export async function registerStore(formData: FormData): Promise<AuthResult> {
  const storeName = (formData.get("storeName") as string)?.trim();
  const rawBusinessType = (formData.get("businessType") as string) || "provision";
  const customBusinessType = (formData.get("customBusinessType") as string)?.trim();
  const businessType =
    (rawBusinessType === "other" && customBusinessType)
      ? customBusinessType
      : rawBusinessType;
  const currency = (formData.get("currency") as string) || "NGN";
  const fullName = (formData.get("fullName") as string)?.trim();
  const email = (formData.get("email") as string)?.trim().toLowerCase();
  const password = formData.get("password") as string;
  const rawReferralCode = (formData.get("referralCode") as string)?.trim().toUpperCase() || null;

  if (!storeName || !fullName || !email || !password) {
    return { success: false, error: "Please fill in all required fields." };
  }

  // 1. Rate limiting registration from a single IP (Max 5 stores per hour)
  const clientIp = await getClientIp();
  const regRateLimitKey = `register:${clientIp}`;
  const regRateLimit = await checkRateLimit(regRateLimitKey, 5, 60, 60);

  if (!regRateLimit.allowed) {
    return {
      success: false,
      error: "Too many store registrations from this network. Please try again later.",
    };
  }

  if (password.length < 8) {
    return {
      success: false,
      error: "Password must be at least 8 characters long.",
    };
  }

  try {
    // Check if email is already registered
    const existing = await sql`
      SELECT id FROM public.users WHERE LOWER(email) = ${email} LIMIT 1
    `;
    if (existing.length > 0) {
      return {
        success: false,
        error: "An account with this email address already exists.",
      };
    }

    // Hash password before storing — never persist plaintext
    const passwordHash = await hashPassword(password);

    // Optional: resolve marketing agent/staff referral code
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

    // 1. Insert store record
    const storeRows = await sql`
      INSERT INTO public.stores (
        name, business_type, currency,
        referred_by_agent_id, referred_by_code, referred_at
      )
      VALUES (
        ${storeName}, ${businessType}, ${currency},
        ${referredByAgentId}::UUID, ${referredByCode}, ${referredByAgentId ? new Date().toISOString() : null}::TIMESTAMPTZ
      )
      RETURNING id, name, business_type, currency
    `;
    const newStore = storeRows[0];

    // 2. Insert owner user linked to store with 6-digit email verification code
    const verificationCode = String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));
    const hashedVerifyToken = createHash("sha256")
      .update(`${email}:${verificationCode}`)
      .digest("hex");

    const ownerRows = await sql`
      INSERT INTO public.users (store_id, email, password_hash, full_name, role, email_verified, email_verification_token)
      VALUES (${newStore.id}, ${email}, ${passwordHash}, ${fullName}, 'owner', FALSE, ${hashedVerifyToken})
      RETURNING id
    `;

    // Owner membership anchors branch/billing resolution to this primary store
    await sql`
      INSERT INTO public.store_members (user_id, store_id, role)
      VALUES (${ownerRows[0].id}::UUID, ${newStore.id}::UUID, 'owner')
      ON CONFLICT (user_id, store_id) DO NOTHING
    `;

    // 3. Automatically provision 7-day Free Trial subscription
    await sql`
      INSERT INTO public.subscriptions (
        store_id, plan_tier, status, interval, amount, currency, trial_ends_at, current_period_end
      ) VALUES (
        ${newStore.id}, 'starter', 'trialing', 'monthly', ${PLAN_PRICING.starter.monthly}, 'NGN',
        NOW() + INTERVAL '7 days', NOW() + INTERVAL '7 days'
      )
      ON CONFLICT (store_id) DO NOTHING
    `;

    // 4. Send 6-digit setup verification code via Resend
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";
    const verifyUrl = `${baseUrl}/verify-email`;
    const mailRes = await sendStoreSetupConfirmationEmail(
      email,
      fullName,
      storeName,
      verifyUrl,
      verificationCode
    ).catch((e) => {
      console.warn("[registerStore] Setup confirmation email notice:", e);
      return { success: false, error: "Email delivery error" };
    });

    return {
      success: true,
      requiresVerification: true,
      email,
      emailSent: mailRes.success,
      error: mailRes.success ? undefined : mailRes.error,
    };
  } catch (err) {
    console.error("[registerStore] Database error during registration:", err);
    return {
      success: false,
      error: "Unable to reach the server. Please check your connection and try again.",
    };
  }
}

/**
 * Quick 1-click login for demo / local development testing only.
 * Strictly blocked in production environments to prevent privilege escalation.
 */
export async function loginAsDemo(): Promise<AuthResult> {
  if (process.env.NODE_ENV === "production") {
    return {
      success: false,
      error: "1-Click Demo login is disabled in production. Please sign in with your store credentials or create a new store.",
    };
  }
  await setSession(DEFAULT_DEMO_SESSION);
  return { success: true };
}

/**
 * Logs out the user and destroys the session cookie.
 */
export async function logoutUser(): Promise<AuthResult> {
  await destroySession();
  return { success: true };
}

/**
 * Initiates an Admin/Owner password reset via Resend email.
 * Restricted strictly to 'owner' and 'superadmin' roles.
 */
export async function requestAdminPasswordReset(
  emailInput: string
): Promise<AuthResult & { message?: string }> {
  const email = emailInput.trim().toLowerCase();
  if (!email) {
    return { success: false, error: "Please enter your admin email address." };
  }

  const clientIp = await getClientIp();
  const rateLimit = await checkRateLimit(`forgot:${clientIp}`, 5, 15, 15);
  if (!rateLimit.allowed) {
    return {
      success: false,
      error: "Too many password reset requests. Please wait 15 minutes and try again.",
    };
  }

  try {
    const users = await sql`
      SELECT id, email, full_name, role
      FROM public.users
      WHERE LOWER(email) = ${email}
      LIMIT 1
    `;

    if (users.length === 0) {
      // Do not leak whether email exists; return generic success
      return {
        success: true,
        message: "If an Admin/Owner account matches that email, a password reset link has been sent.",
      };
    }

    const user = users[0] as Record<string, unknown>;
    const role = String(user.role || "staff");

    if (role !== "owner" && role !== "superadmin") {
      return {
        success: false,
        error:
          "Self-service password reset is restricted to Store Owners & Admins. Please ask your Store Owner to reset your staff password in Settings.",
      };
    }

    const rawToken = randomBytes(32).toString("hex");
    const hashedToken = createHash("sha256").update(rawToken).digest("hex");

    await sql`
      UPDATE public.users
      SET password_reset_token = ${hashedToken},
          password_reset_expires = NOW() + INTERVAL '1 hour',
          updated_at = NOW()
      WHERE id = ${String(user.id)}::UUID
    `;

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";
    const resetUrl = `${baseUrl}/reset-password?token=${rawToken}`;

    const mailRes = await sendAdminPasswordResetEmail(
      String(user.email),
      String(user.full_name || "Admin"),
      resetUrl
    );

    if (!mailRes.success) {
      return {
        success: false,
        error: mailRes.error || "Unable to send reset email. Please try again later.",
      };
    }

    return {
      success: true,
      message: "Password reset link sent! Check your inbox (and spam folder).",
    };
  } catch (err) {
    console.error("[requestAdminPasswordReset] Error:", err);
    return {
      success: false,
      error: "Unable to process password reset right now.",
    };
  }
}

/**
 * Completes an Admin/Owner password reset using the emailed token.
 */
export async function resetAdminPassword(
  token: string,
  newPassword: string
): Promise<AuthResult> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    return { success: false, error: "Invalid or missing reset token." };
  }
  if (!newPassword || newPassword.length < 8) {
    return { success: false, error: "New password must be at least 8 characters long." };
  }

  try {
    const hashedToken = createHash("sha256").update(cleanToken).digest("hex");
    const users = await sql`
      SELECT id, role
      FROM public.users
      WHERE password_reset_token = ${hashedToken}
        AND password_reset_expires > NOW()
        AND role IN ('owner', 'superadmin')
      LIMIT 1
    `;

    if (users.length === 0) {
      return {
        success: false,
        error: "This reset link is invalid or has expired. Please request a new one.",
      };
    }

    const userId = String((users[0] as Record<string, unknown>).id);
    const newHash = await hashPassword(newPassword);

    await sql`
      UPDATE public.users
      SET password_hash = ${newHash},
          password_reset_token = NULL,
          password_reset_expires = NULL,
          updated_at = NOW()
      WHERE id = ${userId}::UUID
    `;

    return { success: true };
  } catch (err) {
    console.error("[resetAdminPassword] Error:", err);
    return { success: false, error: "Failed to reset password." };
  }
}

/**
 * Confirms an owner's email address from the setup confirmation link.
 */
export async function verifyEmailToken(
  token: string
): Promise<AuthResult & { email?: string }> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    return { success: false, error: "Missing verification token." };
  }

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
        error: "Verification link is invalid or has already been used.",
      };
    }

    return { success: true, email: String((users[0] as Record<string, unknown>).email) };
  } catch (err) {
    console.error("[verifyEmailToken] Error:", err);
    return { success: false, error: "Failed to verify email address." };
  }
}

/**
 * Verifies the 6-digit email setup code and signs the store owner in.
 */
export async function verifySetupCode(
  emailInput: string,
  codeInput: string
): Promise<AuthResult> {
  const email = emailInput.trim().toLowerCase();
  const code = codeInput.trim();
  if (!email || !code) {
    return { success: false, error: "Please enter the 6-digit verification code." };
  }

  const clientIp = await getClientIp();
  const rateLimitKey = `verify_code:${clientIp}:${email}`;
  const rateLimit = await checkRateLimit(rateLimitKey, 6, 15, 15);
  if (!rateLimit.allowed) {
    return { success: false, error: "Too many verification attempts. Please wait 15 minutes." };
  }

  try {
    const hashed = createHash("sha256").update(`${email}:${code}`).digest("hex");
    const users = await sql`
      SELECT u.id, u.store_id, u.email, u.full_name, u.role,
             s.name as store_name, s.business_type, s.currency, s.address, s.phone, s.logo_url
      FROM public.users u
      JOIN public.stores s ON u.store_id = s.id
      WHERE LOWER(u.email) = ${email}
        AND u.email_verification_token = ${hashed}
      LIMIT 1
    `;

    if (users.length === 0) {
      await recordFailedAttempt(rateLimitKey);
      return { success: false, error: "Invalid verification code. Please check your email and try again." };
    }

    const u = users[0];
    await sql`
      UPDATE public.users
      SET email_verified = TRUE,
          email_verification_token = NULL,
          updated_at = NOW()
      WHERE id = ${String(u.id)}::UUID
    `;

    await resetRateLimit(rateLimitKey);
    await setSession({
      userId: String(u.id),
      storeId: String(u.store_id),
      storeName: String(u.store_name),
      businessType: u.business_type as BusinessType,
      currency: String(u.currency || "NGN"),
      email: String(u.email),
      fullName: String(u.full_name),
      role: u.role as UserRole,
      address: u.address ? String(u.address) : undefined,
      phone: u.phone ? String(u.phone) : undefined,
      logoUrl: u.logo_url ? String(u.logo_url) : undefined,
    });

    return { success: true };
  } catch (err) {
    console.error("[verifySetupCode] Error:", err);
    return { success: false, error: "Unable to verify code right now." };
  }
}

/**
 * Resends a fresh 6-digit setup verification code via Resend.
 */
export async function resendSetupCode(emailInput: string): Promise<AuthResult> {
  const email = emailInput.trim().toLowerCase();
  if (!email) return { success: false, error: "Email address is required." };

  const clientIp = await getClientIp();
  const rateLimit = await checkRateLimit(`resend_code:${clientIp}`, 5, 15, 15);
  if (!rateLimit.allowed) {
    return { success: false, error: "Please wait a few minutes before requesting another code." };
  }

  try {
    const users = await sql`
      SELECT u.id, u.full_name, u.email_verified, s.name as store_name
      FROM public.users u
      JOIN public.stores s ON u.store_id = s.id
      WHERE LOWER(u.email) = ${email}
      LIMIT 1
    `;

    if (users.length === 0) {
      return { success: false, error: "Account not found." };
    }
    const u = users[0];
    if (u.email_verified) {
      return { success: false, error: "This email is already verified. Please sign in." };
    }

    const verificationCode = String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));
    const hashed = createHash("sha256").update(`${email}:${verificationCode}`).digest("hex");

    await sql`
      UPDATE public.users
      SET email_verification_token = ${hashed}, updated_at = NOW()
      WHERE id = ${String(u.id)}::UUID
    `;

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";
    const mailRes = await sendStoreSetupConfirmationEmail(
      email,
      String(u.full_name || "Owner"),
      String(u.store_name || "Your Store"),
      `${baseUrl}/verify-email`,
      verificationCode
    );

    if (!mailRes.success) {
      return { success: false, error: mailRes.error || "Failed to send verification email." };
    }

    return { success: true };
  } catch (err) {
    console.error("[resendSetupCode] Error:", err);
    return { success: false, error: "Failed to resend verification code." };
  }
}
