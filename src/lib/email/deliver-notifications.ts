import { setTimeout as wait } from "node:timers/promises";
import { after } from "next/server";
import { buildNotificationEmail } from "@/lib/email/notification-email";
import { getEmailConfig, sendEmail, type EmailMessage } from "@/lib/email/send";
import { createAdminClient } from "@/lib/supabase/admin";

const BATCH_SIZE = 20;
const MAX_BATCHES = 5;
const MAX_RATE_LIMIT_WAITS = 3;

interface ClaimedEmail {
  notification_id: string;
  recipient: string;
  notification_type: string;
  title: string;
  body: string;
  href: string;
  attempts: number;
}

async function sendWithinRateLimit(
  config: NonNullable<ReturnType<typeof getEmailConfig>>,
  message: EmailMessage,
) {
  let outcome = await sendEmail(config, message);
  for (let waits = 0; waits < MAX_RATE_LIMIT_WAITS; waits += 1) {
    if (outcome.ok || outcome.reason !== "rate_limited") break;
    await wait(outcome.retryAfterMs);
    outcome = await sendEmail(config, message);
  }
  return outcome;
}

/**
 * Verstuurt klaarstaande meldingsmails. Wat niet lukt blijft staan voor de
 * volgende actie in de app of het dagelijkse onderhoud, tot 24 uur na de melding.
 */
export async function deliverNotificationEmails() {
  const result = { sent: 0, failed: 0 };
  const config = getEmailConfig();
  if (!config) return result;

  const admin = createAdminClient();
  const update = async (id: string, values: Record<string, unknown>) => {
    const { error } = await admin
      .from("notification_emails").update(values).eq("notification_id", id);
    // De sleutel per melding voorkomt een dubbele mail bij een latere poging.
    if (error) console.error(`[email] status opslaan mislukt: ${error.code}`);
  };

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const { data, error } = await admin.rpc("claim_notification_emails", { p_limit: BATCH_SIZE });
    if (error) {
      console.error(`[email] wachtrij lezen mislukt: ${error.code}`);
      return result;
    }

    const emails = (data as ClaimedEmail[] | null) ?? [];
    for (const [index, email] of emails.entries()) {
      const outcome = await sendWithinRateLimit(config, {
        to: email.recipient,
        idempotencyKey: `notification-${email.notification_id}`,
        ...buildNotificationEmail({
          notificationType: email.notification_type,
          title: email.title,
          body: email.body,
          href: email.href,
        }, config.appUrl),
      });

      if (outcome.ok) {
        result.sent += 1;
        await update(email.notification_id, {
          status: "sent", sent_at: new Date().toISOString(), last_error: null,
        });
        continue;
      }

      result.failed += 1;
      console.error(`[email] verzenden mislukt: ${outcome.reason} ${outcome.code}`);

      if (outcome.reason !== "temporary") {
        // Ligt niet aan deze mails: geef de poging terug en stop.
        for (const waiting of emails.slice(index)) {
          await update(waiting.notification_id, {
            attempts: waiting.attempts - 1, last_error: outcome.code,
          });
        }
        return result;
      }

      await update(email.notification_id, { last_error: outcome.code });
    }

    if (emails.length < BATCH_SIZE) break;
  }
  return result;
}

/** Verstuur na het antwoord, zodat een trage maildienst geen boeking ophoudt. */
export function scheduleNotificationEmails(): void {
  after(async () => {
    try {
      await deliverNotificationEmails();
    } catch {
      console.error("[email] verzending afgebroken");
    }
  });
}
