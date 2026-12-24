/**
 * Africa/Lagos date helpers.
 * Business days in Nigeria must not roll over at UTC midnight (01:00 Lagos),
 * so every "today" in sales, bookkeeping and expiry checks goes through here.
 */
export const LAGOS_TIME_ZONE = "Africa/Lagos";

function parts(date: Date): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", {
    timeZone: LAGOS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)) {
    out[p.type] = p.value;
  }
  return out;
}

/** Lagos calendar date as YYYY-MM-DD. */
export function lagosToday(now: Date = new Date()): string {
  const p = parts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Receipt date/time strings in Lagos time, e.g. "24 Dec 2026" / "21:05". */
export function lagosReceiptDateTime(now: Date = new Date()): { date: string; time: string } {
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: LAGOS_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);
  const p = parts(now);
  return { date, time: `${p.hour}:${p.minute}` };
}

/** Strict YYYY-MM-DD validation (rejects 2026-02-31, 24/12/2026, etc.). */
export function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isFutureLagosDate(value: string, now: Date = new Date()): boolean {
  return isValidDateString(value) && value > lagosToday(now);
}

/** Add days to a YYYY-MM-DD string, returning YYYY-MM-DD. */
export function addDaysToDateString(value: string, days: number): string {
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().split("T")[0];
}

/** Display a stored timestamp/date in Lagos time; empty string if unparseable. */
export function formatLagosDate(value: string | null | undefined): string {
  if (!value) return "";
  if (isValidDateString(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(Date.UTC(y, m - 1, d)));
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: LAGOS_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(dt);
}

export function formatLagosTime(value: string | null | undefined): string {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  const p = parts(dt);
  return `${p.hour}:${p.minute}`;
}
