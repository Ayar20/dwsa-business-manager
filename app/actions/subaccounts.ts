"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { getPaystackSecretKey } from "@/lib/paystack";
import { maskAccountNumber } from "@/lib/finance/csv";

export interface NigerianBank {
  name: string;
  code: string;
}

const POPULAR_NIGERIAN_BANKS: NigerianBank[] = [
  { name: "Access Bank", code: "044" },
  { name: "Guaranty Trust Bank (GTBank)", code: "058" },
  { name: "Zenith Bank", code: "057" },
  { name: "United Bank For Africa (UBA)", code: "033" },
  { name: "First Bank of Nigeria", code: "011" },
  { name: "Kuda Bank", code: "50211" },
  { name: "OPay Digital Services", code: "999992" },
  { name: "Moniepoint Microfinance Bank", code: "50515" },
  { name: "PalmPay", code: "999991" },
  { name: "Stanbic IBTC Bank", code: "221" },
  { name: "Fidelity Bank", code: "070" },
  { name: "FCMB", code: "214" },
  { name: "Union Bank of Nigeria", code: "032" },
  { name: "Sterling Bank", code: "232" },
  { name: "Wema Bank", code: "035" },
  { name: "Polaris Bank", code: "076" },
  { name: "Ecobank Nigeria", code: "050" },
  { name: "Providus Bank", code: "101" },
  { name: "Keystone Bank", code: "082" },
  { name: "Jaiz Bank", code: "301" },
  { name: "Taj Bank", code: "302" },
  { name: "Lotus Bank", code: "303" },
];

export interface BankResolveResult {
  success: boolean;
  accountName?: string;
  accountNumber?: string;
  error?: string;
}

export interface StorePayoutSettings {
  bankCode: string | null;
  bankName: string | null;
  accountNumber: string | null;
  accountName: string | null;
  subaccountCode: string | null;
  isActive: boolean;
}

export interface ActionResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Returns list of banks. Tries Paystack live endpoint first, falls back to popular banks.
 */
export async function getNigerianBanks(): Promise<NigerianBank[]> {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) return POPULAR_NIGERIAN_BANKS;

  try {
    const res = await fetch("https://api.paystack.co/bank?country=nigeria", {
      headers: { Authorization: `Bearer ${secretKey}` },
      next: { revalidate: 86400 }, // Cache 24 hours
    });

    if (!res.ok) return POPULAR_NIGERIAN_BANKS;
    const data = await res.json();
    if (!data.status || !Array.isArray(data.data) || data.data.length === 0) {
      return POPULAR_NIGERIAN_BANKS;
    }

    const seenCodes = new Set<string>();
    const uniqueBanks: NigerianBank[] = [];
    for (const b of data.data as { name: string; code: string }[]) {
      if (b.code && b.name && !seenCodes.has(b.code)) {
        seenCodes.add(b.code);
        uniqueBanks.push({ name: b.name, code: b.code });
      }
    }
    return uniqueBanks.length > 0 ? uniqueBanks : POPULAR_NIGERIAN_BANKS;
  } catch (err) {
    console.warn("[getNigerianBanks] API fallback:", err);
    return POPULAR_NIGERIAN_BANKS;
  }
}

/**
 * Resolves a Nigerian bank account number to verify the registered account name.
 */
export async function resolveBankAccount(
  accountNumber: string,
  bankCode: string
): Promise<BankResolveResult> {
  const session = await getSession();
  if (!session?.storeId || session.role !== "owner") {
    return { success: false, error: "Only the store owner can verify settlement bank accounts." };
  }
  const cleanAcc = accountNumber.trim().replace(/[^0-9]/g, "");
  const cleanBank = bankCode.trim();

  if (cleanAcc.length !== 10) {
    return { success: false, error: "Account number must be exactly 10 digits." };
  }
  if (!cleanBank) {
    return { success: false, error: "Please select a bank." };
  }

  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    // Never fake a verified account name.
    return {
      success: false,
      error: "Bank verification is not configured on the server yet. Please contact DWSA support.",
    };
  }

  try {
    const res = await fetch(
      `https://api.paystack.co/bank/resolve?account_number=${cleanAcc}&bank_code=${encodeURIComponent(cleanBank)}`,
      {
        headers: { Authorization: `Bearer ${secretKey}` },
      }
    );

    const data = await res.json();
    if (!res.ok || !data.status) {
      return {
        success: false,
        error: data.message || "Could not resolve account details. Please check the number.",
      };
    }

    return {
      success: true,
      accountName: data.data.account_name,
      accountNumber: data.data.account_number,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Network error resolving account";
    return { success: false, error: msg };
  }
}

/**
 * Gets the current store's payout bank details and Paystack subaccount status.
 */
export async function getStorePayoutSettings(): Promise<StorePayoutSettings | null> {
  const session = await getSession();
  if (!session?.storeId) return null;

  try {
    const rows = await sql`
      SELECT 
        payout_bank_code,
        payout_bank_name,
        payout_account_number,
        payout_account_name,
        paystack_subaccount_code,
        paystack_subaccount_active
      FROM public.stores 
      WHERE id = ${session.storeId}::UUID 
      LIMIT 1
    `;

    if (rows.length === 0) return null;
    const r = rows[0] as Record<string, unknown>;

    const isOwner = session.role === "owner";
    const rawAccount = r.payout_account_number ? String(r.payout_account_number) : null;
    return {
      bankCode: r.payout_bank_code ? String(r.payout_bank_code) : null,
      bankName: r.payout_bank_name ? String(r.payout_bank_name) : null,
      // Bank PII: full number/name/subaccount only for the owner.
      accountNumber: isOwner ? rawAccount : maskAccountNumber(rawAccount) || null,
      accountName: isOwner
        ? r.payout_account_name
          ? String(r.payout_account_name)
          : null
        : null,
      subaccountCode:
        isOwner && r.paystack_subaccount_code ? String(r.paystack_subaccount_code) : null,
      isActive: Boolean(r.paystack_subaccount_active),
    };
  } catch (err) {
    console.warn("[getStorePayoutSettings] Error:", err);
    return null;
  }
}

export interface SavePayoutInput {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

/**
 * Registers/Updates the tenant's Paystack Subaccount and saves settlement bank in the database.
 */
export async function saveStorePayoutAccount(
  input: SavePayoutInput
): Promise<ActionResult<StorePayoutSettings>> {
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized: Active session required." };
  if (session.role !== "owner") {
    return {
      success: false,
      error: "Forbidden: Only the store owner can configure or change settlement bank accounts.",
    };
  }

  const cleanBankCode = input.bankCode.trim();
  const cleanBankName = input.bankName.trim();
  const cleanAccountNum = input.accountNumber.trim().replace(/[^0-9]/g, "");
  const cleanAccountName = input.accountName.trim();

  if (cleanAccountNum.length !== 10) {
    return { success: false, error: "Valid 10-digit account number required." };
  }
  if (!cleanBankCode || !cleanAccountName) {
    return { success: false, error: "Bank and verified account name are required." };
  }

  const secretKey = getPaystackSecretKey();
  let subaccountCode: string | null = null;

  if (secretKey) {
    try {
      // Check if store already has a subaccount code
      const current = await sql`
        SELECT paystack_subaccount_code FROM public.stores 
        WHERE id = ${session.storeId}::UUID 
        LIMIT 1
      `;
      const existingCode = current[0]?.paystack_subaccount_code;

      if (existingCode) {
        // Update existing subaccount
        const updateRes = await fetch(
          `https://api.paystack.co/subaccount/${existingCode}`,
          {
            method: "PUT",
            headers: {
              Authorization: `Bearer ${secretKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              business_name: session.storeName,
              settlement_bank: cleanBankCode,
              account_number: cleanAccountNum,
              description: `Settlement for ${session.storeName}`,
            }),
          }
        );
        const updateData = await updateRes.json();
        if (updateRes.ok && updateData.status) {
          subaccountCode = existingCode;
        }
      }

      // If no existing code or update failed, create new subaccount
      if (!subaccountCode) {
        const createRes = await fetch("https://api.paystack.co/subaccount", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${secretKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            business_name: session.storeName,
            settlement_bank: cleanBankCode,
            account_number: cleanAccountNum,
            percentage_charge: 0, // 0% commission: 100% of customer funds settle to tenant
            description: `Settlement for ${session.storeName}`,
          }),
        });

        const createData = await createRes.json();
        if (createRes.ok && createData.status && createData.data?.subaccount_code) {
          subaccountCode = createData.data.subaccount_code;
        } else {
          return {
            success: false,
            error: createData.message || "Failed to create Paystack subaccount.",
          };
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Paystack subaccount error";
      return { success: false, error: msg };
    }
  } else {
    // Development fallback
    subaccountCode = `ACCT_sim_${Date.now()}`;
  }

  try {
    await sql`
      UPDATE public.stores
      SET payout_bank_code = ${cleanBankCode},
          payout_bank_name = ${cleanBankName},
          payout_account_number = ${cleanAccountNum},
          payout_account_name = ${cleanAccountName},
          paystack_subaccount_code = ${subaccountCode},
          paystack_subaccount_active = true,
          updated_at = NOW()
      WHERE id = ${session.storeId}::UUID
    `;

    revalidatePath("/settings");
    return {
      success: true,
      data: {
        bankCode: cleanBankCode,
        bankName: cleanBankName,
        accountNumber: cleanAccountNum,
        accountName: cleanAccountName,
        subaccountCode,
        isActive: true,
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save payout settings";
    return { success: false, error: msg };
  }
}
