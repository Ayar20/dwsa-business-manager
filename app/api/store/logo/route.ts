import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";

const TRUSTED_LOGO_HOST_SUFFIXES = [
  "dwsabizmanager.xyz",
  ".dwsabizmanager.xyz",
  ".vercel-storage.com",
  ".public.blob.vercel-storage.com",
];

function isTrustedExternalLogoUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const isAllowed = TRUSTED_LOGO_HOST_SUFFIXES.some((suffix) =>
      suffix.startsWith(".") ? host.endsWith(suffix) : host === suffix
    );
    return isAllowed ? parsed : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const storeIdParam = searchParams.get("storeId");

    let storeId: string | null = storeIdParam;
    if (!storeId) {
      const session = await getSession();
      storeId = session?.storeId || null;
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!storeId || !UUID_RE.test(storeId)) {
      return NextResponse.redirect(new URL("/icon-192.png", request.url));
    }

    const rows = await sql`
      SELECT logo_url FROM public.stores WHERE id = ${storeId} LIMIT 1
    `;

    if (rows.length === 0 || !rows[0].logo_url) {
      return NextResponse.redirect(new URL("/icon-192.png", request.url));
    }

    const logoUrl = rows[0].logo_url as string;

    // If it's a data URL (e.g. data:image/png;base64,...), serve as raw binary image
    if (logoUrl.startsWith("data:")) {
      const match = logoUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        let contentType = match[1].toLowerCase().trim();
        // Whitelist safe bitmap image formats to eliminate SVG script injection and XSS
        const ALLOWED_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
        if (!ALLOWED_MIME_TYPES.includes(contentType)) {
          contentType = "image/png";
        }

        // Cap decoded size (~1.5MB) so a stored blob cannot exhaust memory.
        if (match[2].length > 2_000_000) {
          return NextResponse.redirect(new URL("/icon-192.png", request.url));
        }
        const buffer = Buffer.from(match[2], "base64");
        return new NextResponse(buffer, {
          headers: {
            "Content-Type": contentType,
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
            "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
            "Content-Length": buffer.length.toString(),
          },
        });
      }
    }

    // If it's an external URL, only allow trusted HTTPS origins (prevents open-redirect & http downgrade)
    if (logoUrl.startsWith("http://") || logoUrl.startsWith("https://")) {
      const trustedUrl = isTrustedExternalLogoUrl(logoUrl);
      if (trustedUrl) {
        return NextResponse.redirect(trustedUrl);
      }
      return NextResponse.redirect(new URL("/icon-192.png", request.url));
    }

    // Only allow safe single-slash local paths (reject protocol-relative '//' or backslash)
    const trimmedPath = logoUrl.trim();
    if (
      trimmedPath.startsWith("/") &&
      !trimmedPath.startsWith("//") &&
      !trimmedPath.includes("\\") &&
      !trimmedPath.startsWith("/api/store/logo")
    ) {
      return NextResponse.redirect(new URL(trimmedPath, request.url));
    }

    return NextResponse.redirect(new URL("/icon-192.png", request.url));
  } catch (err) {
    console.warn("[StoreLogoAPI] Error serving logo:", err);
    return NextResponse.redirect(new URL("/icon-192.png", request.url));
  }
}
