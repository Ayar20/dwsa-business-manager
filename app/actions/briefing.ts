"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import {
  generateStoreDailyBriefing,
  formatBriefingWhatsAppText,
  formatBriefingEmailHtml,
  type DailyBriefingData,
} from "@/lib/briefing";

export interface BriefingSettings {
  enabled: boolean;
  time: string;
  email: string;
  whatsapp: string;
  telegramChatId: string;
}

export interface OwnerBriefingOverview {
  briefing: DailyBriefingData;
  whatsappText: string;
  settings: BriefingSettings;
}

export async function getTodayOwnerBriefing(): Promise<OwnerBriefingOverview | null> {
  const session = await getSession();
  // Owner briefing contains full store finances + owner contacts: owner only.
  if (!session?.storeId || session.role !== "owner") return null;

  const briefing = await generateStoreDailyBriefing(session.storeId);
  if (!briefing) return null;

  const rows = await sql`
    SELECT nightly_summary_enabled, nightly_summary_time, nightly_summary_email,
           nightly_summary_whatsapp, telegram_chat_id, email, phone
    FROM public.stores
    WHERE id = ${session.storeId}::UUID
    LIMIT 1
  `;

  const row = (rows[0] || {}) as Record<string, unknown>;
  const settings: BriefingSettings = {
    enabled: Boolean(row.nightly_summary_enabled),
    time: String(row.nightly_summary_time || "21:00"),
    email: String(row.nightly_summary_email || row.email || ""),
    whatsapp: String(row.nightly_summary_whatsapp || row.phone || ""),
    telegramChatId: String(row.telegram_chat_id || ""),
  };

  return {
    briefing,
    whatsappText: formatBriefingWhatsAppText(briefing),
    settings,
  };
}

export async function updateBriefingSettings(
  input: BriefingSettings
): Promise<{ success: boolean; error?: string }> {
  const session = await getSession();
  if (!session?.storeId) return { success: false, error: "Unauthorized" };
  if (session.role !== "owner") {
    return { success: false, error: "Only business owners can configure nightly briefings." };
  }

  const email = (input.email || "").trim().slice(0, 160);
  const whatsapp = (input.whatsapp || "").trim().slice(0, 30);
  const time = (input.time || "21:00").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, error: "Enter a valid briefing email address." };
  }
  if (whatsapp && whatsapp.replace(/\D/g, "").length < 10) {
    return { success: false, error: "Enter a valid WhatsApp number (with country code)." };
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { success: false, error: "Briefing time must be HH:MM (24-hour, Lagos time)." };
  }
  if (input.enabled && !email && !whatsapp) {
    return { success: false, error: "Add an email or WhatsApp number before enabling the nightly briefing." };
  }

  try {
    const updated = await sql`
      UPDATE public.stores
      SET nightly_summary_enabled = ${Boolean(input.enabled)},
          nightly_summary_time = ${time},
          nightly_summary_email = ${email || null},
          nightly_summary_whatsapp = ${whatsapp || null},
          telegram_chat_id = ${(input.telegramChatId || "").trim().slice(0, 64) || null},
          updated_at = NOW()
      WHERE id = ${session.storeId}::UUID
      RETURNING id
    `;
    if (!updated || updated.length === 0) {
      return { success: false, error: "Store not found. Nothing was saved." };
    }

    revalidatePath("/settings");
    revalidatePath("/reports");
    return { success: true };
  } catch (err: unknown) {
    console.warn("[updateBriefingSettings] DB error:", err instanceof Error ? err.message : err);
    return { success: false, error: "Could not save briefing settings. Please try again." };
  }
}

export async function sendTestOwnerBriefing(): Promise<{
  success: boolean;
  channel?: string;
  error?: string;
}> {
  const session = await getSession();
  if (!session?.storeId || session.role !== "owner") {
    return { success: false, error: "Only the store owner can send the executive briefing." };
  }

  const overview = await getTodayOwnerBriefing();
  if (!overview) return { success: false, error: "Could not generate briefing." };

  const sentChannels: string[] = [];

  // 1. Telegram Bot Push (if configured)
  const tgToken = process.env.TELEGRAM_BOT_TOKEN;
  if (tgToken && overview.settings.telegramChatId) {
    const tgRes = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: overview.settings.telegramChatId,
        text: overview.whatsappText.replace(/\*/g, ""),
      }),
    });
    if (tgRes.ok) sentChannels.push("Telegram");
  }

  // 2. Email via Resend (if configured)
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey && overview.settings.email) {
    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || "DWSA Briefing <briefing@dwsabizmanager.xyz>",
        to: [overview.settings.email],
        subject: `📊 Daily Briefing: ${overview.briefing.storeName} (${overview.briefing.dateLabel})`,
        html: formatBriefingEmailHtml(overview.briefing),
      }),
    });
    if (emailRes.ok) sentChannels.push("Email");
  }

  if (sentChannels.length === 0) {
    return {
      success: false,
      error:
        "No automated email/Telegram provider key is configured on the server yet. Use the 1-Click WhatsApp Briefing button to send immediately.",
    };
  }

  return { success: true, channel: sentChannels.join(" & ") };
}
