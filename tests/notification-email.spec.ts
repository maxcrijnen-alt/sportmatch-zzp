import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { dateInAmsterdam } from "@/lib/datetime/amsterdam";
import { buildNotificationEmail } from "@/lib/email/notification-email";
import { addCalendarDays } from "@/lib/jobs/schedule";
import { safeNextPath } from "@/lib/auth/safe-next-path";

const RESEND = "http://127.0.0.1:54390";

test("meldingsmail ontsnapt gebruikerstekst en verbergt privéberichten", () => {
  const email = buildNotificationEmail({
    notificationType: "chat_message",
    title: 'Nieuw bericht over "<img src=x>\r\nBcc: x@example.test"',
    body: "geheim bericht",
    href: "/berichten/1?a=b&c=d",
  }, "https://sportmatch.example");
  expect(email.subject).not.toMatch(/[\r\n]/);
  expect(email.html).not.toContain("<img");
  expect(email.html + email.text).not.toContain("geheim bericht");
  expect(email.text).toContain("https://sportmatch.example/login?next=%2Fberichten%2F1%3Fa%3Db%26c%3Dd");
});

test("doorsturen na inloggen blijft binnen SportMatch", () => {
  expect(safeNextPath("/opdrachten/1?a=b#c")).toBe("/opdrachten/1?a=b#c");
  for (const value of [undefined, ["/a", "/b"], "//evil.example", "https://evil.example", "/\\evil.example"]) {
    expect(safeNextPath(value)).toBe("/dashboard");
  }
});

async function mailbox(request: APIRequestContext, to: string) {
  const response = await request.get(`${RESEND}/test/messages?to=${encodeURIComponent(to)}`);
  return await response.json() as {
    messages: { subject: string; text: string; html: string; key: string }[];
    attempts: { key: string }[];
  };
}

async function login(page: Page, email: string, password: string) {
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord", { exact: true }).fill(password);
  await page.getByRole("main").getByRole("button", { name: "Inloggen", exact: true }).click();
}

test("reactie, gesprek, herkansing en uitzetten van meldingsmails", async ({ page, browser, request, baseURL }, testInfo) => {
  test.skip(process.env.RUN_DEMO_E2E !== "true", "Geïsoleerde Supabase vereist");
  test.setTimeout(120_000);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
  const nonce = randomUUID();
  const password = `Synthetic-${nonce}-aA1!`;
  const title = `Mailtest ${nonce.slice(0, 8)}`;
  const ids: string[] = [];
  let organizationId: string | undefined;
  async function actor(role: "organization" | "instructor") {
    const email = `mail-${role}-${nonce}@example.test`;
    const created = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { role, full_name: `Synthetic ${role}` },
    });
    expect(created.error).toBeNull();
    const id = created.data.user!.id;
    ids.push(id);
    expect((await admin.from("profiles").update({ onboarding_completed: true }).eq("id", id)).error).toBeNull();
    const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, options);
    expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
    return { client, email, id };
  }
  const maintenance = () => request.get("/api/cron/onderhoud", { headers: { Authorization: "Bearer test-cron-secret" } });
  const failWith = (status: number, name?: string, times?: number) =>
    request.put(`${RESEND}/fail-with`, { data: { status, name, times } });
  const schoolContext = await browser.newContext({ baseURL });

  try {
    const school = await actor("organization");
    const teacher = await actor("instructor");
    const org = await admin.from("organizations").insert({
      name: `Synthetic ${nonce}`, org_type: "gym", created_by: school.id,
    }).select("id").single();
    expect(org.error).toBeNull();
    organizationId = org.data!.id;
    expect((await admin.from("organization_members").insert({
      organization_id: organizationId, user_id: school.id, member_role: "owner",
    })).error).toBeNull();
    const city = await admin.from("cities").select("id").eq("name", "Utrecht").single();
    const location = await admin.from("organization_locations").insert({
      organization_id: organizationId, city_id: city.data!.id, name: "Centrum",
    }).select("id").single();
    expect(location.error).toBeNull();
    const sport = await admin.from("sports").select("id").eq("slug", "fitness").single();
    expect((await admin.from("instructor_profiles").insert({ user_id: teacher.id })).error).toBeNull();
    expect((await admin.from("document_uploads").insert({
      user_id: teacher.id, doc_type: "vog", storage_path: `tests/${nonce}/test.pdf`,
      original_filename: "synthetic.pdf", status: "approved", expires_at: "2099-01-01",
    })).error).toBeNull();
    const job = await school.client.from("jobs").insert({
      organization_id: organizationId, location_id: location.data!.id, created_by: school.id,
      job_type: "one_time", sport_id: sport.data!.id, title,
      starts_on: addCalendarDays(dateInAmsterdam(new Date()), 14),
      start_time: "10:00", end_time: "11:00", pay_type: "hourly", pay_hourly_rate_cents: 5000, pay_is_negotiable: true,
    }).select("id").single();
    expect(job.error).toBeNull();

    // De instructeur reageert in de app; de sportschool krijgt direct een mail.
    await page.goto(`/login?next=/opdrachten/${job.data!.id}`);
    await login(page, teacher.email, password);
    await expect(page).toHaveURL(new RegExp(`/opdrachten/${job.data!.id}$`));
    // Eén keer te snel: de verzending wacht even en gaat door zonder herkansing.
    await failWith(429, "rate_limit_exceeded", 1);
    await page.getByRole("button", { name: "Ik ben beschikbaar", exact: false }).click();
    await expect(page.getByText("Status: In behandeling")).toBeVisible();
    await expect.poll(async () => (await mailbox(request, school.email)).messages.length).toBe(1);
    const applied = (await mailbox(request, school.email)).messages[0];
    expect(applied.subject).toContain(title);
    expect((await mailbox(request, teacher.email)).messages).toHaveLength(0);

    // De knop in de mail opent na inloggen de juiste opdracht.
    const schoolPage = await schoolContext.newPage();
    const href = applied.html.match(/href="([^"]+)"/)![1].replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
    expect(new URL(href).origin).toBe(new URL(baseURL!).origin);
    await schoolPage.goto(href);
    await login(schoolPage, school.email, password);
    await expect(schoolPage).toHaveURL(new RegExp(`/organisatie/opdrachten/${job.data!.id}$`));

    // Maildienst stuk: de chat werkt door en de mail wordt later één keer verstuurd.
    const chat = await admin.from("chats").select("id").eq("job_id", job.data!.id).single();
    expect(chat.error).toBeNull();
    await failWith(400, "validation_error");
    await page.goto(`/berichten/${chat.data!.id}`);
    const send = async (body: string) => {
      await page.getByRole("textbox").fill(body);
      await page.getByRole("textbox").press("Enter");
      await expect(page.getByText(body)).toBeVisible();
    };
    await send(`Geheim ${nonce}`);
    await expect.poll(async () => (await mailbox(request, school.email)).attempts.length).toBe(3);
    expect((await mailbox(request, school.email)).messages).toHaveLength(1);
    await failWith(0);
    const queued = () => admin.from("notification_emails")
      .select("notification_id, attempts, last_error, notifications!inner(user_id)")
      .eq("notifications.user_id", school.id).eq("status", "pending");
    await expect.poll(async () => (await queued()).data?.map((row) => [row.attempts, row.last_error]))
      .toEqual([[1, "400"]]);
    const pending = await queued();
    expect((await admin.from("notification_emails").update({ next_attempt_at: new Date(0).toISOString() })
      .eq("notification_id", pending.data![0].notification_id)).error).toBeNull();
    const runs = await Promise.all([maintenance(), maintenance()]);
    for (const run of runs) expect(run.status()).toBe(200);
    const retried = await mailbox(request, school.email);
    expect(retried.messages).toHaveLength(2);
    expect(retried.attempts).toHaveLength(4);
    expect(retried.attempts[1].key).toBe(retried.attempts[0].key);
    expect(retried.attempts[3].key).toBe(retried.attempts[2].key);
    expect(JSON.stringify(retried.messages)).not.toContain(`Geheim ${nonce}`);

    // Vervolgberichten in hetzelfde gesprek geven niet telkens een mail.
    await send(`Vervolg ${nonce}`);
    await maintenance();
    expect((await mailbox(request, school.email)).attempts).toHaveLength(4);

    // Uitzetten in Instellingen stopt alle meldingsmails; meldingen in de app blijven.
    await schoolPage.goto("/instellingen");
    await schoolPage.screenshot({ path: testInfo.outputPath("instellingen-aan.png"), fullPage: true });
    await schoolPage.getByRole("button", { name: "E-mail uitzetten" }).click();
    await expect(schoolPage.getByRole("button", { name: "E-mail aanzetten" })).toBeVisible();
    await schoolPage.reload();
    await expect(schoolPage.getByText("Uit. Je ziet meldingen alleen in SportMatch.")).toBeVisible();
    const application = await admin.from("job_applications").select("id").eq("job_id", job.data!.id).single();
    expect((await teacher.client.rpc("create_counteroffer", {
      p_application: application.data!.id, p_pay_type: "hourly", p_amount_cents: 6000, p_message: "",
    })).error).toBeNull();
    const inApp = await admin.from("notifications").select("id")
      .eq("user_id", school.id).eq("notification_type", "counteroffer_received");
    expect(inApp.data).toHaveLength(1);
    await maintenance();
    expect((await mailbox(request, school.email)).attempts).toHaveLength(4);
  } finally {
    await failWith(0);
    await schoolContext.close();
    if (organizationId) await admin.from("organizations").delete().eq("id", organizationId);
    for (const id of ids) await admin.auth.admin.deleteUser(id);
  }
});
