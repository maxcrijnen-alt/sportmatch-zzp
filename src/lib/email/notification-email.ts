export interface NotificationEmailInput {
  notificationType: string;
  title: string;
  body: string;
  href: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

/** Bouwt de mail bij een melding. Titels bevatten tekst van gebruikers. */
export function buildNotificationEmail(input: NotificationEmailInput, appUrl: string) {
  const title = input.title.replace(/\s+/g, " ").trim();
  // De chatmelding bevat een voorproefje van een privébericht; mail dat niet.
  const body = input.notificationType === "chat_message"
    ? "Je hebt een nieuw bericht. Log in om het te lezen."
    : input.body.trim();
  const link = new URL("/login", appUrl);
  link.searchParams.set("next", input.href || "/meldingen");
  const settings = new URL("/login?next=/instellingen", appUrl);

  return {
    subject: title.length > 150 ? `${title.slice(0, 149)}…` : title,
    text: [
      title,
      body,
      `Bekijk in SportMatch: ${link.href}`,
      `Liever geen e-mail bij meldingen? Zet dit uit bij Instellingen: ${settings.href}`,
    ].join("\n\n"),
    html: `<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="font-family:Arial,sans-serif;color:#172b3a;line-height:1.6;max-width:560px;margin:32px auto;padding:0 20px">
  <h1 style="font-size:22px">${escapeHtml(title)}</h1>
  <p>${escapeHtml(body)}</p>
  <p><a href="${escapeHtml(link.href)}" style="display:inline-block;background:#176d78;color:#ffffff;font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:8px">Bekijk in SportMatch</a></p>
  <p style="font-size:13px;color:#51636f">Liever geen e-mail bij meldingen? Zet dit uit bij <a href="${escapeHtml(settings.href)}" style="color:#176d78">Instellingen</a>.</p>
</body></html>`,
  };
}
