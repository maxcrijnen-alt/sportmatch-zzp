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
   * temporary: deze mail later opnieuw proberen;
   * rate_limited: te veel verzoeken per seconde, na retryAfterMs doorgaan;
   * blocked: account, sleutel of quotum; nu geen enkele mail meer proberen.
   */
  | { ok: false; reason: "temporary" | "blocked"; code: string }
  | { ok: false; reason: "rate_limited"; code: string; retryAfterMs: number };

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
  if (response.status === 429) {
    const error = (await response.json().catch(() => null)) as { name?: string } | null;
    if (error?.name === "rate_limit_exceeded") {
      const seconds = Number(response.headers.get("retry-after")) || 1;
      return {
        ok: false, reason: "rate_limited", code,
        retryAfterMs: Math.min(Math.max(seconds, 1), 5) * 1000,
      };
    }
    return { ok: false, reason: "blocked", code };
  }
  if (response.status === 401 || response.status === 403) {
    return { ok: false, reason: "blocked", code };
  }
  // Ook 400 en 422 kunnen aan de instellingen liggen, dus geef nooit direct op.
  return { ok: false, reason: "temporary", code };
}
