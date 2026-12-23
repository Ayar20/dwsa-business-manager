/**
 * DWSA Retail Input Validation & Sanitization Utilities
 * Pure TypeScript functions with zero external dependencies to preserve bundle size.
 */

/**
 * Validates and sanitizes monetary amounts (e.g. unit prices, transaction totals, debt amounts).
 * Returns 0 if invalid or negative.
 */
export function sanitizeCurrencyAmount(value: unknown, maxAmount = 100_000_000): number {
  if (typeof value === "number") {
    if (isNaN(value) || !isFinite(value) || value < 0) return 0;
    return Math.min(value, maxAmount);
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[^0-9.-]/g, "");
    const parsed = parseFloat(cleaned);
    if (isNaN(parsed) || !isFinite(parsed) || parsed < 0) return 0;
    return Math.min(parsed, maxAmount);
  }
  return 0;
}

/**
 * Validates integer inventory quantities. Ensures quantity is >= min.
 */
export function sanitizeQuantity(value: unknown, min = 0, max = 1_000_000): number {
  const num = typeof value === "number" ? value : parseInt(String(value), 10);
  if (isNaN(num) || !isFinite(num)) return min;
  return Math.min(Math.max(Math.floor(num), min), max);
}

/**
 * Sanitizes user-facing strings against control characters and limits length.
 */
export function sanitizeString(value: unknown, maxLength = 255): string {
  if (typeof value !== "string") return "";
  // Strip null bytes and ASCII control characters (except common whitespace)
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  return cleaned.slice(0, maxLength);
}

/**
 * Validates basic email structure.
 */
export function isValidEmail(email: string): boolean {
  if (!email || email.length > 254) return false;
  // RFC 5322 compliant regex simplified for web applications
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(email);
}
