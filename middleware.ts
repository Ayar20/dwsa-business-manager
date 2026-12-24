import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const COOKIE_NAME = "dwsa_session";

/**
 * Cryptographically verifies a DWSA session cookie using HMAC-SHA256.
 * Runs in the Edge Runtime (Web Crypto API — no Node.js Buffer/crypto module).
 *
 * Cookie format: base64url(json).<hex-hmac-sha256>
 *
 * Returns true only when the HMAC signature matches AND the session has not expired.
 */
async function verifySessionCookie(
  value: string | undefined
): Promise<{ valid: boolean; role?: string; storeId?: string }> {
  if (!value) return { valid: false };

  const dotIdx = value.lastIndexOf(".");
  if (dotIdx === -1) return { valid: false };

  const payload = value.slice(0, dotIdx);
  const sigHex = value.slice(dotIdx + 1);

  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      console.error("[Security] FATAL: SESSION_SECRET is missing in production environment. Rejecting session.");
      return { valid: false };
    }
  }
  const effectiveSecret = secret || "dwsa-dev-secret-replace-in-production-min32chars";

  try {
    // Import the HMAC key using Web Crypto (Edge-safe)
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(effectiveSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );

    // Compute expected HMAC over the payload
    const signatureBuffer = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(payload)
    );

    // Convert expected signature to hex
    const expectedHex = Array.from(new Uint8Array(signatureBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    // Timing-safe comparison using fixed-length XOR
    if (sigHex.length !== expectedHex.length) return { valid: false };
    let diff = 0;
    for (let i = 0; i < expectedHex.length; i++) {
      diff |= expectedHex.charCodeAt(i) ^ sigHex.charCodeAt(i);
    }
    if (diff !== 0) return { valid: false };

    // Decode payload and check expiry claim
    const decoded = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const session = JSON.parse(decoded) as { exp?: number; iat?: number; role?: string; storeId?: string };
    const nowSec = Math.floor(Date.now() / 1000);
    if (!session.exp || !session.iat || session.exp < nowSec || session.iat > nowSec + 300) {
      return { valid: false };
    }

    return { valid: true, role: session.role, storeId: session.storeId };
  } catch {
    return { valid: false };
  }
}

function buildCspHeader(nonce: string): string {
  const isDev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://va.vercel-scripts.com${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https: wss:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = request.cookies.get(COOKIE_NAME);

  const nonce = btoa(crypto.randomUUID());
  const cspHeader = buildCspHeader(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", cspHeader);

  const nextWithCsp = () => {
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Content-Security-Policy", cspHeader);
    return res;
  };

  const redirectWithCsp = (url: URL) => {
    const res = NextResponse.redirect(url);
    res.headers.set("Content-Security-Policy", cspHeader);
    return res;
  };

  const isAuthPage =
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/forgot-password") ||
    pathname.startsWith("/reset-password") ||
    pathname.startsWith("/verify-email");

  const isPublicRoute =
    pathname.startsWith("/welcome") ||
    pathname === "/pricing" ||
    pathname === "/terms" ||
    pathname === "/privacy" ||
    pathname.startsWith("/manifest") ||
    pathname.startsWith("/icon") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/logo") ||
    pathname.startsWith("/r/") ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname.startsWith("/sitemap");

  // Allow public manifest, asset, landing page, and digital receipt verification requests through
  if (isPublicRoute) {
    return nextWithCsp();
  }

  // Cryptographically verify the session cookie — not just check presence
  const sessionCheck = await verifySessionCookie(sessionCookie?.value);
  const isAuthenticated = sessionCheck.valid;
  const isUnboundSuperadmin =
    isAuthenticated && sessionCheck.role === "superadmin" && !sessionCheck.storeId;

  // Redirect unauthenticated visitors on "/" to the public Landing Page (/welcome),
  // and other protected pages to /login
  if (!isAuthenticated && !isAuthPage) {
    const target = pathname === "/" ? "/welcome" : "/login";
    return redirectWithCsp(new URL(target, request.url));
  }

  // Redirect authenticated users from /login or /register to their home.
  // Forgot/reset/verify stay reachable while signed in (e.g. invite links).
  const isLoginOrRegister =
    pathname.startsWith("/login") || pathname.startsWith("/register");
  if (isAuthenticated && isLoginOrRegister) {
    const targetUrl = new URL(isUnboundSuperadmin ? "/admin" : "/", request.url);
    return redirectWithCsp(targetUrl);
  }

  // Keep unbound Super Admin inside /admin until they explicitly inspect a tenant store
  if (isUnboundSuperadmin && !pathname.startsWith("/admin")) {
    return redirectWithCsp(new URL("/admin", request.url));
  }

  return nextWithCsp();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt (metadata files)
     */
    "/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
