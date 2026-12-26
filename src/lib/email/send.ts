/**
 * E-maillaag voor SportMatch-meldingen (Auth-mails lopen via Supabase SMTP).
 * Zonder volledige configuratie wordt er niets verstuurd. Log nooit adressen,
 * onderwerpen of inhoud.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Zelfde sleutel binnen 24 uur geeft bij Resend nooit een tweede mail. */
  idempotencyKey: string;
}

export type EmailResult =
  | { ok: true }
  /**
   * rejected: deze mail wordt nooit geaccepteerd;
   * temporary: deze mail later opnieuw proberen;
   * blocked: account, sleutel of limiet; nu geen enkele mail meer proberen.
   */
  | { ok: false; reason: "rejected" | "temporary" | "blocked"; code: string };

interface EmailConfig {
  apiKey: string;
  appUrl: string;
  baseUrl: string;
  from: string;
}

export function getEmailConfig(): EmailConfig | null {
  if (process.env.EMAIL_PROVIDER !== "resend") return null;

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!apiKey || !from || !appUrl) {
    console.error(
      "[email] RESEND_API_KEY, EMAIL_FROM en NEXT_PUBLIC_APP_URL zijn verplicht bij EMAIL_PROVIDER=resend.",
    );
    return null;
  }

  return {
    apiKey,
    appUrl,
    baseUrl: process.env.RESEND_BASE_URL || "https://api.resend.com",
    from,
  };
}

export async function sendEmail(
  config: EmailConfig,
  message: EmailMessage,
): Promise<EmailResult> {
  let response: Response;
  try {
    response = await fetch(new URL("/emails", config.baseUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": message.idempotencyKey,
      },
      body: JSON.stringify({
        from: config.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, reason: "temporary", code: "network" };
  }

  if (response.ok) return { ok: true };

  const code = String(response.status);
  if ([401, 403, 429].includes(response.status)) {
    return { ok: false, reason: "blocked", code };
  }
  if (response.status === 409 || response.status >= 500) {
    return { ok: false, reason: "temporary", code };
  }
  return { ok: false, reason: "rejected", code };
}
