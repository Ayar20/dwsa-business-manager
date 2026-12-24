import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";
import type { UserRole, BusinessType } from "@/types/database";

export interface SessionData {
  userId: string;
  storeId: string;
  storeName: string;
  businessType: BusinessType;
  currency: string;
  email: string;
  fullName: string;
  role: UserRole;
  address?: string;
  phone?: string;
  logoUrl?: string;
  iat?: number;
  exp?: number;
  /** Users-table session_version at mint time; bumped on password reset. */
  sessionVersion?: number;
  /** Set when a superadmin is inspecting a tenant store (audited switch). */
  impersonatedStoreId?: string;
}

const COOKIE_NAME = "dwsa_session";
const SESSION_EXPIRY_DAYS = 7;

/**
 * HMAC-SHA256 signing secret.
 * MUST be set via SESSION_SECRET env var in production.
 * Fails closed in production if missing.
 */
function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length < 32 && process.env.NODE_ENV === "production") {
    throw new Error(
      "CRITICAL SECURITY ALERT: SESSION_SECRET must be at least 32 characters in production. Refusing to operate."
    );
  }
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "CRITICAL SECURITY ALERT: SESSION_SECRET is not configured in production. Refusing to operate."
      );
    }
    return "dwsa-dev-secret-replace-in-production-min32chars";
  }
  return secret;
}

function signPayload(payload: string): string {
  return createHmac("sha256", getSessionSecret()).update(payload).digest("hex");
}

/**
 * Encodes session data as a tamper-evident signed cookie value.
 * Format: base64url(json).<hmac-sha256-hex>
 */
function encodeSession(session: SessionData): string {
  const now = Math.floor(Date.now() / 1000);
  const sessionWithExpiry: SessionData = {
    ...session,
    iat: session.iat || now,
    exp: session.exp || now + 60 * 60 * 24 * SESSION_EXPIRY_DAYS,
  };
  const payload = Buffer.from(JSON.stringify(sessionWithExpiry)).toString("base64url");
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

/**
 * Decodes and cryptographically verifies a signed session cookie value.
 * Returns null if signature is invalid, payload cannot be parsed, or session has expired.
 */
export function decodeSession(value: string): SessionData | null {
  const dotIdx = value.lastIndexOf(".");
  if (dotIdx === -1) return null;

  const payload = value.slice(0, dotIdx);
  const sig = value.slice(dotIdx + 1);
  const expectedSig = signPayload(payload);

  // Timing-safe comparison to prevent timing-attack leakage
  try {
    const sigBuf = Buffer.from(sig, "hex");
    const expectedBuf = Buffer.from(expectedSig, "hex");
    if (
      sigBuf.length !== expectedBuf.length ||
      !timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }
  } catch {
    return null;
  }

  try {
    const decoded = Buffer.from(payload, "base64url").toString("utf-8");
    const data = JSON.parse(decoded) as SessionData;

    // Expiry is mandatory: a signed payload without exp/iat is not a
    // session this server minted, so reject it rather than never expiring.
    const nowSec = Math.floor(Date.now() / 1000);
    if (!data.exp || !data.iat || data.exp < nowSec || data.iat > nowSec + 300) {
      return null;
    }
    if (!data.userId || !data.email || !data.role) return null;

    return data;
  } catch {
    return null;
  }
}

/**
 * Creates and sets an HMAC-signed, httpOnly session cookie.
 */
export async function setSession(session: SessionData) {
  const cookieStore = await cookies();
  const signed = encodeSession(session);

  cookieStore.set(COOKIE_NAME, signed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * SESSION_EXPIRY_DAYS,
  });
}

/**
 * Retrieves and cryptographically verifies the current user session from cookies.
 * Returns null if cookie is absent, expired, or tampered with.
 */
export async function getSession(): Promise<SessionData | null> {
  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(COOKIE_NAME);

    if (!cookie?.value) {
      return null;
    }

    return decodeSession(cookie.value);
  } catch (error: unknown) {
    // Re-throw Next.js dynamic rendering bailouts so static analysis works correctly
    if ((error as { digest?: string })?.digest === "DYNAMIC_SERVER_USAGE") {
      throw error;
    }
    console.error("[getSession] Failed to read session cookie:", error);
    return null;
  }
}

/**
 * Clears the session cookie on logout.
 */
export async function destroySession() {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  cookieStore.delete(COOKIE_NAME);
}

/**
 * Fallback default session for demo/prototyping (used when DB is unavailable).
 */
export const DEFAULT_DEMO_SESSION: SessionData = {
  userId: "usr-demo-01",
  storeId: "00000000-0000-0000-0000-000000000001",
  storeName: "Mama Chidinma Provisions",
  businessType: "provision",
  currency: "NGN",
  email: "chidinma@store.com",
  fullName: "Chidinma Okafor",
  role: "owner",
  address: "Plot 12 Commercial Avenue, Yaba, Lagos",
  phone: "+234 802 345 6789",
  logoUrl: "/icon-192.png",
};

/**
 * Short-lived signed challenge cookie for the 2FA login step. It carries
 * only the pending user id — never a usable session — and expires in
 * 5 minutes. Purpose-tagged so it cannot be replayed as a session cookie.
 */
const CHALLENGE_COOKIE_NAME = "dwsa_2fa_challenge";
export const TWO_FACTOR_CHALLENGE_SECONDS = 5 * 60;

export interface TwoFactorChallenge {
  purpose: "2fa-login";
  userId: string; // DB uuid, or "superadmin-env"
  email: string;
  iat: number;
  exp: number;
}

export async function setTwoFactorChallenge(userId: string, email: string) {
  const now = Math.floor(Date.now() / 1000);
  const challenge: TwoFactorChallenge = {
    purpose: "2fa-login",
    userId,
    email,
    iat: now,
    exp: now + TWO_FACTOR_CHALLENGE_SECONDS,
  };
  const payload = Buffer.from(JSON.stringify(challenge)).toString("base64url");
  const cookieStore = await cookies();
  cookieStore.set(CHALLENGE_COOKIE_NAME, `${payload}.${signPayload(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: TWO_FACTOR_CHALLENGE_SECONDS,
  });
}

export async function getTwoFactorChallenge(): Promise<TwoFactorChallenge | null> {
  try {
    const cookieStore = await cookies();
    const value = cookieStore.get(CHALLENGE_COOKIE_NAME)?.value;
    if (!value) return null;
    const dotIdx = value.lastIndexOf(".");
    if (dotIdx === -1) return null;
    const payload = value.slice(0, dotIdx);
    const sig = Buffer.from(value.slice(dotIdx + 1), "hex");
    const expected = Buffer.from(signPayload(payload), "hex");
    if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as TwoFactorChallenge;
    if (data.purpose !== "2fa-login" || !data.userId || !data.exp) return null;
    if (data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function clearTwoFactorChallenge() {
  const cookieStore = await cookies();
  cookieStore.set(CHALLENGE_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  cookieStore.delete(CHALLENGE_COOKIE_NAME);
}
