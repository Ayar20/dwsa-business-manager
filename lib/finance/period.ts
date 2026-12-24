import { lagosToday, addDaysToDateString } from "@/lib/lagos-date";

export type ReportPeriod = "today" | "week" | "month";

/**
 * Inclusive Africa/Lagos calendar range for a report period.
 * Week starts on Monday; month is the calendar month to date.
 * The `end` bound excludes future-dated records.
 */
export function lagosPeriodRange(
  period: ReportPeriod,
  now: Date = new Date()
): { start: string; end: string; label: string } {
  const today = lagosToday(now);
  if (period === "today") {
    return { start: today, end: today, label: `Today (${today})` };
  }
  if (period === "month") {
    const start = `${today.slice(0, 7)}-01`;
    return { start, end: today, label: `This month (${start} to ${today})` };
  }
  const [y, m, d] = today.split("-").map(Number);
  const dow = new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay(); // 0=Sun
  const start = addDaysToDateString(today, -((dow + 6) % 7));
  return { start, end: today, label: `This week (${start} to ${today})` };
}

/**
 * Normalise a stored transaction date to YYYY-MM-DD (Lagos calendar day).
 * Plain date strings were recorded as Lagos dates and are taken as-is.
 */
export function transactionDateString(
  value: string | Date | null | undefined
): string {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : lagosToday(value);
  }
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? "" : lagosToday(parsed);
}
