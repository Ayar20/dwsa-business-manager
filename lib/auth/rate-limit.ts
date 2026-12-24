import { headers } from "next/headers";
import { createHash } from "crypto";
import { sql } from "@/lib/db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds?: number;
}

interface MemoryRateLimitEntry {
  attempts: number;
  lastAttempt: number;
  blockedUntil?: number;
}

const MAX_MEMORY_ENTRIES = 5000;
const memoryFallbackStore = new Map<string, MemoryRateLimitEntry>();

function checkMemoryFallback(
  key: string,
  maxAttempts: number,
  windowMinutes: number,
  blockMinutes: number
): RateLimitResult {
  const now = Date.now();
  const entry = memoryFallbackStore.get(key);
  if (!entry) {
    return { allowed: true, remaining: maxAttempts };
  }

  if (entry.blockedUntil && now < entry.blockedUntil) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((entry.blockedUntil - now) / 1000),
    };
  }

  if (now - entry.lastAttempt > windowMinutes * 60 * 1000) {
    memoryFallbackStore.delete(key);
    return { allowed: true, remaining: maxAttempts };
  }

  if (entry.attempts >= maxAttempts) {
    entry.blockedUntil = now + blockMinutes * 60 * 1000;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: blockMinutes * 60,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - entry.attempts),
  };
}

function recordMemoryFallback(
  key: string,
  maxAttempts: number,
  windowMinutes: number,
  blockMinutes: number
): void {
  const now = Date.now();
  if (memoryFallbackStore.size >= MAX_MEMORY_ENTRIES) {
    const firstKey = memoryFallbackStore.keys().next().value;
    if (firstKey) memoryFallbackStore.delete(firstKey);
  }

  const existing = memoryFallbackStore.get(key);
  if (!existing || now - existing.lastAttempt > windowMinutes * 60 * 1000) {
    memoryFallbackStore.set(key, { attempts: 1, lastAttempt: now });
    return;
  }

  existing.attempts += 1;
  existing.lastAttempt = now;
  if (existing.attempts >= maxAttempts) {
    existing.blockedUntil = now + blockMinutes * 60 * 1000;
  }
}

/**
 * Extracts client IP address from standard proxy/CDN headers.
 */
export async function getClientIp(): Promise<string> {
  const headerList = await headers();
  const forwardedFor = headerList.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }
  return headerList.get("x-real-ip") || "127.0.0.1";
}

/**
 * Checks whether an identifier (e.g. `ip:email` or `ip`) is currently rate-limited.
 */
export async function checkRateLimit(
  key: string,
  maxAttempts = 5,
  windowMinutes = 10,
  blockMinutes = 15
): Promise<RateLimitResult> {
  try {
    const rows = await sql`
      SELECT attempts, last_attempt, blocked_until
      FROM public.auth_rate_limits
      WHERE key = ${key}
      LIMIT 1
    `;

    if (rows.length === 0) {
      return { allowed: true, remaining: maxAttempts };
    }

    const record = rows[0];
    const now = Date.now();

    // Check if actively blocked
    if (record.blocked_until) {
      const blockedUntilMs = new Date(record.blocked_until as string).getTime();
      if (now < blockedUntilMs) {
        const retryAfterSeconds = Math.ceil((blockedUntilMs - now) / 1000);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds,
        };
      }
    }

    // Check if the window has expired since last attempt
    const lastAttemptMs = new Date(record.last_attempt as string).getTime();
    const windowMs = windowMinutes * 60 * 1000;

    if (now - lastAttemptMs > windowMs) {
      // Window expired — reset counter
      await sql`
        DELETE FROM public.auth_rate_limits WHERE key = ${key}
      `;
      return { allowed: true, remaining: maxAttempts };
    }

    const currentAttempts = Number(record.attempts);
    if (currentAttempts >= maxAttempts) {
      // Exceeded attempts — establish block
      const blockedUntilDate = new Date(now + blockMinutes * 60 * 1000);
      await sql`
        UPDATE public.auth_rate_limits
        SET blocked_until = ${blockedUntilDate.toISOString()}
        WHERE key = ${key}
      `;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: blockMinutes * 60,
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxAttempts - currentAttempts),
    };
  } catch (err) {
    console.warn("[RateLimiter] DB unavailable, using in-memory fallback limiter:", err);
    return checkMemoryFallback(key, maxAttempts, windowMinutes, blockMinutes);
  }
}

/**
 * Records a failed attempt for an identifier using an atomic PostgreSQL UPSERT.
 * Completely immune to race conditions and concurrent burst attacks.
 */
export async function recordFailedAttempt(
  key: string,
  maxAttempts = 5,
  windowMinutes = 10,
  blockMinutes = 15
): Promise<void> {
  try {
    const blockSeconds = blockMinutes * 60;
    const windowSeconds = windowMinutes * 60;

    await sql`
      INSERT INTO public.auth_rate_limits (key, attempts, last_attempt, blocked_until)
      VALUES (${key}, 1, NOW(), NULL)
      ON CONFLICT (key) DO UPDATE
      SET 
        attempts = CASE 
          WHEN public.auth_rate_limits.last_attempt < NOW() - (${windowSeconds} * INTERVAL '1 second') THEN 1
          ELSE public.auth_rate_limits.attempts + 1
        END,
        last_attempt = NOW(),
        blocked_until = CASE
          WHEN (
            CASE 
              WHEN public.auth_rate_limits.last_attempt < NOW() - (${windowSeconds} * INTERVAL '1 second') THEN 1
              ELSE public.auth_rate_limits.attempts + 1
            END
          ) >= ${maxAttempts}
          THEN NOW() + (${blockSeconds} * INTERVAL '1 second')
          ELSE public.auth_rate_limits.blocked_until
        END
    `;
  } catch (err) {
    console.warn("[RateLimiter] Error recording attempt, recording in-memory fallback:", err);
    recordMemoryFallback(key, maxAttempts, windowMinutes, blockMinutes);
  }
}

/**
 * Resets the rate limit counter upon successful authentication.
 */
export async function resetRateLimit(key: string): Promise<void> {
  memoryFallbackStore.delete(key);
  try {
    await sql`
      DELETE FROM public.auth_rate_limits WHERE key = ${key}
    `;
  } catch (err) {
    console.warn("[RateLimiter] Error resetting rate limit:", err);
  }
}

/**
 * Builds a rate-limit key without storing raw emails/IPs in the database
 * (keys are visible in the superadmin security feed). Scope stays readable
 * so the feed still shows what kind of limit was hit.
 */
export function rateLimitKey(scope: string, ...parts: string[]): string {
  const digest = createHash("sha256")
    .update(parts.join("|").toLowerCase())
    .digest("hex")
    .slice(0, 32);
  return `${scope}:${digest}`;
}

/**
 * Records an attempt for flows where every request counts (registration,
 * password-reset and code-resend requests), not only failures. Checking a
 * limit without recording it — the previous behaviour on those flows —
 * never actually limited anything.
 */
export const recordAttempt = recordFailedAttempt;
