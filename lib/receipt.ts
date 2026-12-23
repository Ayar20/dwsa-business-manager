import type { ReceiptData } from "@/types/receipt";
import { formatCurrency } from "@/lib/utils";

const SAFE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * Generates a human-friendly yet cryptographically unguessable receipt identifier.
 * Format: REC-YYMMDD-XXXXXX (e.g. REC-261120-7K9M4X)
 * Entropy: 32^6 (> 1,073,741,824 unique combinations per day)
 * Prevents automated ID enumeration while remaining easy to read and verify.
 */
export function generateReceiptNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");

  let slug = "";
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      slug += SAFE_ALPHABET[bytes[i] % SAFE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      slug += SAFE_ALPHABET[Math.floor(Math.random() * SAFE_ALPHABET.length)];
    }
  }

  return `REC-${yy}${mm}${dd}-${slug}`;
}

/**
 * Normalizes phone numbers, specifically handling Nigerian prefixes.
 * Converts: "0802 345 6789" -> "2348023456789"
 * Converts: "+2348023456789" -> "2348023456789"
 */
export function normalizeWhatsAppNumber(phone: string): string {
  let digitsOnly = phone.replace(/\D/g, "");
  if (!digitsOnly) return "";

  // Handle leading international 00 (e.g. 00234...)
  if (digitsOnly.startsWith("00")) {
    digitsOnly = digitsOnly.slice(2);
  }

  // Nigerian local prefix starting with 0 (e.g. 080, 070, 090, 081) -> 11 digits
  if (digitsOnly.startsWith("0") && digitsOnly.length === 11) {
    return `234${digitsOnly.slice(1)}`;
  }

  // Nigerian local without leading 0 (e.g. 801..., 703..., 902...) -> 10 digits
  if (digitsOnly.length === 10 && /^[789]/.test(digitsOnly)) {
    return `234${digitsOnly}`;
  }

  // Already prefixed with 234
  if (digitsOnly.startsWith("234")) {
    return digitsOnly;
  }

  return digitsOnly;
}

/**
 * Resolves the appropriate base URL for digital receipt links.
 * Prioritizes window.location.origin in client-side execution (e.g. POS cashier counter)
 * so that whichever domain or subdomain the user is browsing on is respected,
 * falling back to NEXT_PUBLIC_APP_URL or the primary custom domain https://www.dwsabizmanager.xyz.
 */
export function getAppBaseUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";
}

/**
 * Formats a clean, professional WhatsApp text receipt.
 */
export function formatWhatsAppReceipt(receipt: ReceiptData): string {
  const divider = "━━━━━━━━━━━━━━━━━━━━━━";
  const lines: string[] = [];

  // Header & Branding
  lines.push(`🧾 *${receipt.storeName.toUpperCase()}*`);
  if (receipt.storeAddress) {
    lines.push(`📍 ${receipt.storeAddress}`);
  }
  if (receipt.storePhone) {
    lines.push(`📞 ${receipt.storePhone}`);
  }

  lines.push(divider);

  // Receipt Info
  lines.push(`*Receipt No:* #${receipt.receiptNumber}`);
  lines.push(`*Date:* ${receipt.date} ${receipt.time ? `• ${receipt.time}` : ""}`);
  if (receipt.cashierName) {
    lines.push(`*Cashier:* ${receipt.cashierName}`);
  }
  if (receipt.customerName) {
    lines.push(`*Customer:* ${receipt.customerName}`);
  }
  lines.push(`*Payment:* ${receipt.paymentMethod}`);

  lines.push(divider);

  // Line Items
  lines.push(`*ITEMS PURCHASED:*`);
  receipt.items.forEach((item, index) => {
    const itemTotal = formatCurrency(item.total, receipt.currency);
    const unitPrice = formatCurrency(item.unitPrice, receipt.currency);
    lines.push(
      `${index + 1}. *${item.name}*\n   ${item.quantity} x ${unitPrice} = *${itemTotal}*`
    );
  });

  lines.push(divider);

  // Totals
  if (receipt.discount && receipt.discount > 0) {
    lines.push(`*Subtotal:* ${formatCurrency(receipt.subtotal, receipt.currency)}`);
    lines.push(`*Discount:* -${formatCurrency(receipt.discount, receipt.currency)}`);
  }
  lines.push(`*TOTAL AMOUNT: ${formatCurrency(receipt.total, receipt.currency)}*`);

  lines.push(divider);

  // Notes / Footer
  if (receipt.notes) {
    lines.push(`💬 _${receipt.notes}_`);
  } else {
    lines.push(`🙏 _Thank you for your patronage!_`);
    lines.push(`_Goods sold in good condition are not returnable._`);
  }

  const baseUrl = getAppBaseUrl();
  lines.push(divider);
  lines.push(`🔗 *Verify Digital Receipt:*`);
  lines.push(`${baseUrl}/r/${receipt.receiptNumber}`);

  return lines.join("\n");
}

/**
 * Builds the wa.me link for direct sharing or opening in WhatsApp.
 */
export function getWhatsAppShareUrl(receipt: ReceiptData, customerPhone?: string): string {
  const text = encodeURIComponent(formatWhatsAppReceipt(receipt));
  const cleanPhone = normalizeWhatsAppNumber(customerPhone || receipt.customerPhone || "");

  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${text}`;
  }

  // Open WhatsApp without preselected contact so user can select recipient
  return `https://wa.me/?text=${text}`;
}
