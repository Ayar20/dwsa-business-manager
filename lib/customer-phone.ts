/**
 * Canonical customer phone keys so "0803 123 4567", "+2348031234567" and
 * "2348031234567" are one customer, not three loyalty accounts.
 * Nigerian numbers canonicalise to 234XXXXXXXXXX; other numbers keep digits.
 */
export function canonicalCustomerPhone(input: unknown): string {
  if (typeof input !== "string") return "";
  let digits = input.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) return `234${digits.slice(1)}`;
  if (digits.length === 10 && /^[789]/.test(digits)) return `234${digits}`;
  return digits;
}

/** Stored forms a legacy row might use for the same number. */
export function customerPhoneVariants(input: unknown): string[] {
  const canonical = canonicalCustomerPhone(input);
  if (!canonical) return [];
  const variants = new Set<string>([canonical, `+${canonical}`]);
  if (canonical.startsWith("234") && canonical.length === 13) {
    variants.add(`0${canonical.slice(3)}`);
    variants.add(canonical.slice(3));
  }
  if (typeof input === "string" && input.trim()) variants.add(input.trim());
  return Array.from(variants);
}

export function isPlausiblePhone(input: unknown): boolean {
  const canonical = canonicalCustomerPhone(input);
  return canonical.length >= 7 && canonical.length <= 15;
}
