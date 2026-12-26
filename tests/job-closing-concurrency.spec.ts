import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { dateInAmsterdam } from "@/lib/datetime/amsterdam";
import { addCalendarDays } from "@/lib/jobs/schedule";

test.skip(process.env.RUN_DEMO_E2E !== "true", "Geïsoleerde Supabase vereist");

// Without the job lock most rounds fail, so a few rounds expose a regression.
const ROUNDS = 6;

test("stoppen, annuleren en afronden verwerken gelijktijdige verzoeken één voor één", async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
  const nonce = randomUUID();
  const ids: string[] = [];
  let organizationId: string | undefined;
  async function actor(role: "organization" | "instructor") {
    const email = `closing-${role}-${nonce}@example.test`;
    const password = `Synthetic-${nonce}-aA1!`;
    const created = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { role, full_name: "Synthetic " + role },
    });
    expect(created.error).toBeNull();
    const id = created.data.user!.id;
    ids.push(id);
    const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, options);
    expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
    return { client, id };
  }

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

    // Each job gets its own date, so confirmed rounds never overlap.
    let day = 14;
    async function selectedJob() {
      const job = await school.client.from("jobs").insert({
        organization_id: organizationId, location_id: location.data!.id, created_by: school.id,
        job_type: "one_time", sport_id: sport.data!.id, title: `Synthetic ${day}`,
        starts_on: addCalendarDays(dateInAmsterdam(new Date()), day++),
        start_time: "10:00", end_time: "11:00", pay_type: "hourly", pay_hourly_rate_cents: 5000,
      }).select("id").single();
      expect(job.error).toBeNull();
      const id: string = job.data!.id;
      expect((await teacher.client.rpc("apply_to_job", { p_job: id })).error).toBeNull();
      const application = await school.client.from("job_applications").select("id").eq("job_id", id).single();
      expect((await school.client.rpc("select_candidate", { p_application: application.data!.id })).error).toBeNull();
      return id;
    }
    const confirm = (p_job: string) => teacher.client.rpc("confirm_job", { p_job });
    async function outcome(id: string) {
      const [job, cancellations] = await Promise.all([
        admin.from("jobs").select("status").eq("id", id).single(),
        admin.from("cancellations").select("id").eq("job_id", id),
      ]);
      expect(job.error).toBeNull();
      expect(cancellations.error).toBeNull();
      return { status: job.data!.status, cancellations: cancellations.data!.length };
    }

    for (let round = 0; round < ROUNDS; round += 1) {
      const id = await selectedJob();
      const [confirmed, stopped] = await Promise.all([
        confirm(id),
        school.client.rpc("stop_job_search", { p_job: id, p_reason: "internal_match" }),
      ]);
      expect([confirmed, stopped].filter((result) => !result.error)).toHaveLength(1);
      expect((await outcome(id)).status).toBe(confirmed.error ? "closed" : "confirmed");
    }

    for (let round = 0; round < ROUNDS; round += 1) {
      const id = await selectedJob();
      expect((await confirm(id)).error).toBeNull();
      const results = await Promise.all([school, teacher].map(({ client }) =>
        client.rpc("cancel_confirmed_job", { p_job: id, p_reason: "Synthetische reden" })));
      expect(results.filter((result) => !result.error)).toHaveLength(1);
      expect(await outcome(id)).toEqual({ status: "cancelled", cancellations: 1 });
    }

    // Last: a completed job leaves a pending review that blocks new selections.
    const id = await selectedJob();
    expect((await confirm(id)).error).toBeNull();
    const [completed, cancelled] = await Promise.all([
      school.client.rpc("complete_job", { p_job: id }),
      teacher.client.rpc("cancel_confirmed_job", { p_job: id, p_reason: "Synthetische reden" }),
    ]);
    expect([completed, cancelled].filter((result) => !result.error)).toHaveLength(1);
    expect(await outcome(id)).toEqual(completed.error
      ? { status: "cancelled", cancellations: 1 }
      : { status: "completed", cancellations: 0 });
  } finally {
    if (organizationId) {
      await admin.from("jobs").delete().eq("organization_id", organizationId);
      await admin.from("organizations").delete().eq("id", organizationId);
    }
    for (const id of ids) await admin.auth.admin.deleteUser(id);
  }
});
