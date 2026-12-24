/**
 * Transactional Email Utility via Resend API
 * Used for Admin Password Reset & Store Setup Confirmation Emails.
 */

/** Escapes user-controlled text before interpolating into email HTML. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
}

export async function sendEmail(
  options: SendEmailOptions
): Promise<{ success: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn("[Email] RESEND_API_KEY is not configured.");
    return { success: false, error: "Email service is not configured on the server." };
  }

  const defaultFrom =
    process.env.RESEND_FROM_EMAIL ||
    "DWSA Business Manager <noreply@dwsabizmanager.xyz>";

  const attemptSend = async (fromAddress: string) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [options.to],
        subject: options.subject,
        html: options.html,
      }),
    });

    if (res.ok) return { ok: true as const, status: res.status, message: "" };
    const errText = await res.text();
    let message = errText;
    try {
      const parsed = JSON.parse(errText) as { message?: string };
      if (parsed.message) message = parsed.message;
    } catch {
      // keep raw text
    }
    return { ok: false as const, status: res.status, message };
  };

  try {
    let result = await attemptSend(defaultFrom);

    // If custom domain isn't verified in Resend yet, retry with Resend's onboarding sender
    if (
      !result.ok &&
      !process.env.RESEND_FROM_EMAIL &&
      (result.status === 403 || result.message.toLowerCase().includes("domain is not verified"))
    ) {
      const fallbackResult = await attemptSend("DWSA Business Manager <onboarding@resend.dev>");
      if (fallbackResult.ok) {
        return { success: true };
      }
      result = fallbackResult;
    }

    if (!result.ok) {
      console.error("[Email] Resend API error:", result.status, result.message);
      return {
        success: false,
        error: result.message || "Failed to dispatch email via Resend.",
      };
    }

    return { success: true };
  } catch (err) {
    console.error("[Email] Network error:", err);
    return { success: false, error: "Email delivery service unreachable." };
  }
}

export async function sendAdminPasswordResetEmail(
  to: string,
  fullName: string,
  resetUrl: string
) {
  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 520px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
      <div style="background: #0f172a; color: #ffffff; padding: 24px;">
        <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #34d399; font-weight: 700;">DWSA Business Manager</p>
        <h1 style="margin: 6px 0 0; font-size: 20px;">Admin Password Reset</h1>
      </div>
      <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
        <p style="margin-top: 0;">Hello <strong>${escapeHtml(fullName)}</strong>,</p>
        <p>We received a request to reset the Admin/Owner password for your DWSA Business Manager account.</p>
        <p style="margin: 24px 0; text-align: center;">
          <a href="${resetUrl}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 24px; border-radius: 10px;">
            Reset Admin Password
          </a>
        </p>
        <p style="font-size: 12px; color: #64748b;">
          This link expires soon (1 hour for password resets; 7 days for a new-store invite from DWSA). It can be used once. If you did not expect this email, you can safely ignore it.
        </p>
        <p style="font-size: 11px; color: #94a3b8; word-break: break-all;">
          Or copy this link: ${resetUrl}
        </p>
      </div>
    </div>
  `;

  return sendEmail({
    to,
    subject: "Reset Your DWSA Admin Password",
    html,
  });
}

export async function sendStoreSetupConfirmationEmail(
  to: string,
  fullName: string,
  storeName: string,
  verifyUrl: string,
  verificationCode?: string
) {
  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 520px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
      <div style="background: #0f172a; color: #ffffff; padding: 24px;">
        <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #34d399; font-weight: 700;">Welcome to DWSA Business Manager</p>
        <h1 style="margin: 6px 0 0; font-size: 20px;">${escapeHtml(storeName)} is Almost Ready!</h1>
      </div>
      <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
        <p style="margin-top: 0;">Hello <strong>${escapeHtml(fullName)}</strong>,</p>
        <p>Thank you for registering <strong>${escapeHtml(storeName)}</strong> on DWSA Business Manager! Enter this 6-digit verification code to confirm your setup and activate your <strong>7-day free trial</strong>. The code expires in 24 hours:</p>
        ${
          verificationCode
            ? `<div style="margin: 20px 0; padding: 18px; text-align: center; background: #f8fafc; border: 2px dashed #10b981; border-radius: 12px;">
                 <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; font-weight: 700;">Your Verification Code</div>
                 <div style="margin-top: 6px; font-family: monospace; font-size: 32px; font-weight: 900; letter-spacing: 8px; color: #0f172a;">${verificationCode}</div>
               </div>`
            : `<p style="margin: 24px 0; text-align: center;">
                 <a href="${verifyUrl}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 24px; border-radius: 10px;">
                   Confirm Email Address
                 </a>
               </p>`
        }
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; font-size: 12px; color: #475569;">
          <strong>Quick Next Steps:</strong>
          <ul style="margin: 6px 0 0; padding-left: 18px;">
            <li>Add your products or snap a supplier invoice in <strong>Inventory</strong></li>
            <li>Open your first cashier shift and start selling on <strong>POS</strong></li>
            <li>Configure your bank payout account in <strong>Settings</strong></li>
          </ul>
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to,
    // Never put the code itself in the subject (lock-screen previews).
    subject: verificationCode
      ? "Your DWSA Business Manager verification code"
      : "Confirm your DWSA Business Manager store setup",
    html,
  });
}
