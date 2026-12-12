import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { dateInAmsterdam } from "@/lib/datetime/amsterdam";
import { addCalendarDays } from "@/lib/jobs/schedule";

test.skip(process.env.RUN_DEMO_E2E !== "true", "Geïsoleerde Supabase vereist");

test("gelijktijdige uitnodigingen, antwoorden en overlappende boekingen", async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
  const nonce = randomUUID();
  const ids: string[] = [];
  let organizationId: string | undefined;
  async function actor(role: "organization" | "instructor") {
    const email = `race-${role}-${nonce}@example.test`;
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
    const locations = await admin.from("organization_locations").insert(
      ["Oost", "West"].map((name) => ({ organization_id: organizationId, city_id: city.data!.id, name })),
    ).select("id");
    expect(locations.error).toBeNull();
    const sport = await admin.from("sports").select("id").eq("slug", "fitness").single();
    expect((await admin.from("instructor_profiles").insert({ user_id: teacher.id })).error).toBeNull();
    expect((await admin.from("instructor_sports").insert({ user_id: teacher.id, sport_id: sport.data!.id })).error).toBeNull();
    expect((await admin.from("document_uploads").insert({
      user_id: teacher.id, doc_type: "vog", storage_path: `tests/${nonce}/test.pdf`,
      original_filename: "synthetic.pdf", status: "approved", expires_at: "2099-01-01",
    })).error).toBeNull();
    const first = addCalendarDays(dateInAmsterdam(new Date()), 14);
    const jobs = await school.client.from("jobs").insert(
      locations.data!.map(({ id }, index) => ({
        organization_id: organizationId, location_id: id, created_by: school.id,
        job_type: index ? "one_time" : "recurring", sport_id: sport.data!.id,
        title: `Synthetic ${index}`, starts_on: addCalendarDays(first, index * 7),
        start_time: "10:00", end_time: "11:00", pay_type: "hourly", pay_hourly_rate_cents: 5000,
      })),
    ).select("id,job_type");
    expect(jobs.error).toBeNull();
    const series = jobs.data!.find((job) => job.job_type === "recurring")!.id;
    const single = jobs.data!.find((job) => job.job_type === "one_time")!.id;
    expect((await school.client.from("job_recurrence_rules").insert({
      job_id: series, interval_weeks: 1, occurrence_count: 2,
    })).error).toBeNull();
    expect((await school.client.from("jobs").update({ status: "confirmed" }).eq("id", single)).error?.code).toBe("42501");
    expect((await teacher.client.rpc("job_suggestions", { p_job: series })).data).toEqual([]);

    const invitations = await Promise.all(Array.from({ length: 12 }, () =>
      school.client.rpc("invite_instructor", { p_job: series, p_instructor: teacher.id })));
    const sent = invitations.filter((result) => !result.error);
    expect(sent).toHaveLength(1);
    expect(invitations.filter((result) => result.error?.code === "SM001")).toHaveLength(11);
    const notifications = await teacher.client.from("notifications").select("id")
      .eq("user_id", teacher.id).eq("notification_type", "invitation_received");
    expect(notifications.data).toHaveLength(1);
    const answers = await Promise.all(Array.from({ length: 8 }, () =>
      teacher.client.rpc("respond_invitation", { p_invitation: sent[0].data, p_accept: true })));
    expect(answers.filter((result) => !result.error)).toHaveLength(1);
    expect(answers.filter((result) => result.error?.message.includes("al beantwoord"))).toHaveLength(7);
    expect((await teacher.client.rpc("apply_to_job", { p_job: single })).error).toBeNull();

    const applications = await school.client.from("job_applications").select("id").in("job_id", [series, single]);
    expect(applications.data).toHaveLength(2);
    for (const application of applications.data!) {
      expect((await school.client.rpc("select_candidate", { p_application: application.id })).error).toBeNull();
    }
    const results = await Promise.all([series, single].map((p_job) => teacher.client.rpc("confirm_job", { p_job })));
    expect(results.filter((result) => !result.error)).toHaveLength(1);
    expect(results.filter((result) => result.error?.message.includes("overlapt"))).toHaveLength(1);
    expect((await school.client.from("job_recurrence_rules")
      .update({ interval_weeks: 3 }).eq("job_id", series)).error?.code).toBe("42501");
    const bookings = await teacher.client.from("job_confirmations").select("confirmed_at").in("job_id", [series, single]);
    expect(bookings.data?.filter((item) => item.confirmed_at)).toHaveLength(1);
    const statuses = await school.client.from("jobs").select("status").in("id", [single, series]);
    expect(statuses.data?.map((row) => row.status).sort()).toEqual(["confirmed", "open"]);
  } finally {
    if (organizationId) {
      await admin.from("jobs").delete().eq("organization_id", organizationId);
      await admin.from("organizations").delete().eq("id", organizationId);
    }
    for (const id of ids) await admin.auth.admin.deleteUser(id);
  }
});
