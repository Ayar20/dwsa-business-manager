import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import {
  generateStoreDailyBriefing,
  formatBriefingWhatsAppText,
  formatBriefingEmailHtml,
} from "@/lib/briefing";

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized: Valid CRON_SECRET authorization required." }, { status: 401 });
  }

  try {
    const stores = await sql`
      SELECT id, name, nightly_summary_email, email, telegram_chat_id
      FROM public.stores
      WHERE nightly_summary_enabled = TRUE
    `;

    const resendKey = process.env.RESEND_API_KEY;
    const tgToken = process.env.TELEGRAM_BOT_TOKEN;
    let processed = 0;

    for (const rawStore of stores) {
      const s = rawStore as Record<string, unknown>;
      const storeId = String(s.id);
      const briefing = await generateStoreDailyBriefing(storeId);
      if (!briefing) continue;

      const targetEmail = String(s.nightly_summary_email || s.email || "").trim();
      const targetTg = String(s.telegram_chat_id || "").trim();

      if (resendKey && targetEmail) {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || "DWSA Briefing <briefing@dwsabizmanager.xyz>",
            to: [targetEmail],
            subject: `📊 Daily Briefing: ${briefing.storeName} (${briefing.dateLabel})`,
            html: formatBriefingEmailHtml(briefing),
          }),
        }).catch((e) => console.error("[Cron Briefing Email]", e));
      }

      if (tgToken && targetTg) {
        await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: targetTg,
            text: formatBriefingWhatsAppText(briefing).replace(/\*/g, ""),
          }),
        }).catch((e) => console.error("[Cron Briefing Telegram]", e));
      }

      processed += 1;
    }

    return NextResponse.json({ ok: true, storesProcessed: processed });
  } catch (err) {
    console.error("[Cron Nightly Summary] Error:", err);
    return NextResponse.json({ error: "Cron execution failed" }, { status: 500 });
  }
}
