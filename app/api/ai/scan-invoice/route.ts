import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { checkActiveSubscription } from "@/lib/subscription";

export interface ScannedInvoiceItem {
  name: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  category: string;
  expiryDate?: string;
}

const EXTRACTION_PROMPT = `You are a retail inventory assistant. Extract all purchased line items from this supplier invoice/receipt image.
Return ONLY a valid JSON array of objects with these exact keys:
- "name": string (clean product name)
- "quantity": number (integer quantity)
- "unitCost": number (cost price per single unit in Naira/currency, numeric only)
- "unitPrice": number (suggested retail selling price = unitCost * 1.25 rounded cleanly)
- "category": string (one of: "Dairy & Provisions", "Grains & Flours", "Beverages", "Noodles & Pasta", "Cooking Oil & Spices", "Toiletries & Soaps", "Other")
- "expiryDate": string or null (YYYY-MM-DD if printed on invoice, otherwise null)

Do not include markdown code fences or extra text. Return only the JSON array.`;

function parseInvoiceItems(rawText: string): ScannedInvoiceItem[] {
  const cleaned = rawText
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  // Extract JSON array even if the model wrapped it in prose
  const startIdx = cleaned.indexOf("[");
  const endIdx = cleaned.lastIndexOf("]");
  const jsonSlice =
    startIdx !== -1 && endIdx !== -1 && endIdx > startIdx
      ? cleaned.slice(startIdx, endIdx + 1)
      : cleaned;

  try {
    const arr = JSON.parse(jsonSlice);
    if (!Array.isArray(arr)) return [];
    return arr.map((item: Record<string, unknown>) => {
      const cost = Math.max(0, Number(item.unitCost || 0));
      return {
        name: String(item.name || "Scanned Item"),
        quantity: Math.max(1, Math.round(Number(item.quantity || 1))),
        unitCost: cost,
        unitPrice: Math.max(0, Number(item.unitPrice || Math.round(cost * 1.25))),
        category: String(item.category || "Other"),
        expiryDate: item.expiryDate ? String(item.expiryDate) : undefined,
      };
    });
  } catch {
    return [];
  }
}

async function scanWithGroq(
  apiKey: string,
  dataUrl: string
): Promise<{ items: ScannedInvoiceItem[] | null; error?: string }> {
  const models = [
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
  ];

  let lastError = "";

  for (const model of models) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_completion_tokens: 2048,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: EXTRACTION_PROMPT },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        lastError = `Groq ${model} (${res.status}): ${errText.slice(0, 160)}`;
        console.warn(`[AI Scan Invoice] ${lastError}`);
        continue;
      }

      const data = await res.json();
      const rawText = String(data?.choices?.[0]?.message?.content || "[]");
      return { items: parseInvoiceItems(rawText) };
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Groq network error";
      console.warn(`[AI Scan Invoice] Groq (${model}) failed:`, err);
    }
  }
  return { items: null, error: lastError };
}

async function scanWithOpenRouter(
  apiKey: string,
  dataUrl: string
): Promise<ScannedInvoiceItem[] | null> {
  const models = [
    "qwen/qwen2.5-vl-72b-instruct:free",
    "meta-llama/llama-3.2-11b-vision-instruct:free",
    "openrouter/free",
  ];

  for (const model of models) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz",
          "X-Title": "DWSA Business Manager",
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: EXTRACTION_PROMPT },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
      });

      if (!res.ok) {
        console.warn(`[AI Scan Invoice] OpenRouter (${model}) returned ${res.status}`);
        continue;
      }

      const data = await res.json();
      const rawText = String(data?.choices?.[0]?.message?.content || "[]");
      return parseInvoiceItems(rawText);
    } catch (err) {
      console.warn(`[AI Scan Invoice] OpenRouter (${model}) failed:`, err);
    }
  }
  return null;
}

async function scanWithGemini(
  apiKey: string,
  base64: string,
  mimeType: string
): Promise<{ items: ScannedInvoiceItem[] | null; model?: string; error?: string }> {
  // Default model is gemini-helium; GEMINI_MODEL in the environment
  // overrides it. The previous models stay as fallbacks if the
  // primary model is unavailable.
  const primaryModel = (process.env.GEMINI_MODEL || "gemini-helium").replace(
    /[^a-zA-Z0-9._-]/g,
    ""
  );
  const models = [
    ...new Set([
      primaryModel,
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-2.5-flash",
    ]),
  ];

  let lastError = "";

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "x-goog-api-key": apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: EXTRACTION_PROMPT },
                  { inline_data: { mime_type: mimeType, data: base64 } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        lastError = `Gemini ${model} (${res.status}): ${errText.slice(0, 160)}`;
        console.warn(`[AI Scan Invoice] ${lastError}`);
        continue;
      }

      const data = await res.json();
      const rawText = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "[]");
      return { items: parseInvoiceItems(rawText), model };
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Gemini network error";
      console.warn(`[AI Scan Invoice] Gemini (${model}) failed:`, err);
    }
  }

  return { items: null, error: lastError };
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session?.storeId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const subscriptionError = await checkActiveSubscription();
  if (subscriptionError) {
    return NextResponse.json({ error: subscriptionError }, { status: 402 });
  }

  try {
    const body = (await request.json()) as { imageBase64?: string; mimeType?: string };
    const rawInput = body.imageBase64 || "";
    const mimeType = body.mimeType || "image/jpeg";
    const base64Only = rawInput.replace(/^data:image\/\w+;base64,/, "");
    const dataUrl = rawInput.startsWith("data:")
      ? rawInput
      : `data:${mimeType};base64,${base64Only}`;

    if (!base64Only) {
      return NextResponse.json({ error: "No invoice image provided." }, { status: 400 });
    }

    const groqKey = process.env.GROQ_API_KEY;
    const openRouterKey = process.env.OPENROUTER_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;

    if (!groqKey && !openRouterKey && !geminiKey) {
      return NextResponse.json({
        aiAvailable: false,
        items: [],
        message:
          "Add GEMINI_API_KEY (primary), GROQ_API_KEY, or OPENROUTER_API_KEY in Vercel Environment Variables to enable automatic AI invoice scanning.",
      });
    }

    // 1. Primary: Gemini Vision (gemini-helium by default, or GEMINI_MODEL
    //    if set -> gemini-4-hydrogen -> gemini-3.8-flash -> gemini-2.5-flash)
    let primaryFallbackReason: string | undefined;
    if (geminiKey) {
      const geminiRes = await scanWithGemini(geminiKey, base64Only, mimeType);
      if (geminiRes.items !== null) {
        return NextResponse.json({
          aiAvailable: true,
          provider: `Gemini (${geminiRes.model || "gemini-helium"})`,
          items: geminiRes.items,
        });
      }
      primaryFallbackReason = geminiRes.error;
    }

    // 2. Fallback 1: Groq Vision (fastest free vision tier)
    if (groqKey) {
      const groqRes = await scanWithGroq(groqKey, dataUrl);
      if (groqRes.items !== null) {
        return NextResponse.json({
          aiAvailable: true,
          provider: "Groq Vision",
          fallbackReason: primaryFallbackReason,
          items: groqRes.items,
        });
      }
      primaryFallbackReason = groqRes.error || primaryFallbackReason;
    }

    // 3. Fallback 2: OpenRouter Free Vision
    if (openRouterKey) {
      const orItems = await scanWithOpenRouter(openRouterKey, dataUrl);
      if (orItems !== null) {
        return NextResponse.json({
          aiAvailable: true,
          provider: "OpenRouter Vision",
          fallbackReason: primaryFallbackReason,
          items: orItems,
        });
      }
    }

    return NextResponse.json(
      {
        aiAvailable: true,
        items: [],
        error: "All configured AI vision providers could not read this image. Please try a clearer photo or add items manually below.",
      },
      { status: 502 }
    );
  } catch (err) {
    console.error("[AI Scan Invoice] Error:", err);
    return NextResponse.json({ error: "Failed to process invoice image." }, { status: 500 });
  }
}
