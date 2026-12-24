/**
 * CSV building that is safe to open in Excel / Google Sheets.
 *
 * Two separate hazards are handled:
 * 1. Formula injection: a cell whose text starts with =, +, -, @, tab or
 *    carriage return can execute as a formula when the file is opened.
 *    Such cells are prefixed with a single quote so they stay plain text.
 *    (Descriptions and categories are free text typed by staff, so a
 *    description like "=HYPERLINK(...)" must never become live.)
 * 2. Quoting: every text cell is quoted and embedded quotes are doubled,
 *    so commas/newlines in names cannot shift columns.
 */

export type CsvCell = string | number | null | undefined;

const FORMULA_LEAD = /^[=+\-@\t\r]/;

export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '""';
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : '""';
  }
  let text = String(value);
  // Neutralise formula-leading text, including after leading spaces.
  if (FORMULA_LEAD.test(text) || /^\s+[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildCsv(rows: CsvCell[][]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

/** Download CSV via a Blob (data: URIs corrupt on #, % and large files). */
export function downloadCsv(filename: string, rows: CsvCell[][]): void {
  // BOM so Excel renders ₦ and other UTF-8 text correctly.
  const blob = new Blob(["\uFEFF" + buildCsv(rows)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Mask a bank account number for display: only the last 4 digits show. */
export function maskAccountNumber(accountNumber: string | null | undefined): string {
  const digits = (accountNumber || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length <= 4) return "••••";
  return `••••••${digits.slice(-4)}`;
}

/** Mask an email for non-owner viewers: a•••@example.com */
export function maskEmail(email: string | null | undefined): string {
  const value = (email || "").trim();
  const at = value.indexOf("@");
  if (at <= 0) return value ? "•••" : "";
  return `${value[0]}•••${value.slice(at)}`;
}
