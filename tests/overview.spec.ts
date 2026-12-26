import { expect, test, type Page } from "@playwright/test";
import { openJobAgendaEvents } from "@/lib/agenda/open-jobs";
import { firstUpcomingDate } from "@/lib/agenda/start-date";
import { deriveInstructorState, ownAgreements } from "@/lib/jobs/instructor-state";
import type { JobWithRelations } from "@/lib/jobs/queries";
import { formatShortDate } from "@/lib/labels";
import { filterAndSortReviews, parseReviewFilters } from "@/lib/reviews/filter";

const needsDemo = () =>
  test.skip(process.env.RUN_DEMO_E2E !== "true", "Isolated local Supabase is required");

async function startDemo(page: Page, role: "sportschool" | "instructeur") {
  await page.goto("/demo");
  await page.getByRole("button", { name: `Start demo als ${role}` }).click();
  await page.waitForURL("**/dashboard", { timeout: 45_000 });
}

async function expectNoHorizontalScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

const job = {
  id: "job",
  title: "Yoga",
  status: "open",
  starts_on: "2026-10-22",
  start_time: "10:00:00",
  end_time: "11:00:00",
  recurrence: { interval_weeks: 1, ends_on: null, occurrence_count: 3 },
  job_type: "recurring",
  pay_type: "fixed",
  pay_amount_cents: 5000,
} as unknown as JobWithRelations;

test("instructeursstatus volgt alleen de eigen reactie", () => {
  const cases = [
    [{ jobStatus: "open" }, "searching", "Open"],
    [{ jobStatus: "open", applicationStatus: "pending" }, "action_required", "In behandeling"],
    [{ jobStatus: "open", applicationStatus: "pending", selected: true }, "planned", "Bevestig nu"],
    [{ jobStatus: "open", applicationStatus: "withdrawn", selected: true }, "cancelled", "Ingetrokken"],
    [{ jobStatus: "confirmed", applicationStatus: "rejected" }, "cancelled", "Afgewezen"],
    [{ jobStatus: "confirmed", applicationStatus: "pending" }, "closed", undefined],
    [{ jobStatus: "open", confirmed: true }, "confirmed", undefined],
    [{ jobStatus: "cancelled", confirmed: true }, "cancelled", undefined],
    [{ jobStatus: "completed", confirmed: true }, "completed", undefined],
  ] as const;
  for (const [input, state, label] of cases) {
    expect(deriveInstructorState(input)).toEqual(
      label ? { state, label } : { state },
    );
  }
});

test("één bevestigde les in een open blok telt als bevestigd", () => {
  const events = [
    { jobId: "blok", state: "confirmed" },
    { jobId: "blok", state: "planned" },
    { jobId: "ander", state: "planned" },
  ] as const;
  const own = ownAgreements(events, "blok");
  expect(own).toEqual({ selected: true, confirmed: true });
  expect(
    deriveInstructorState({ jobStatus: "open", applicationStatus: "pending", ...own }),
  ).toEqual({ state: "confirmed" });
  expect(ownAgreements(events, "ander")).toEqual({ selected: true, confirmed: false });
  expect(ownAgreements(events, "leeg")).toEqual({ selected: false, confirmed: false });
});

test("soort opdracht staat erbij als die niet eenmalig is", () => {
  const now = new Date("2026-10-20T10:00:00Z");
  const label = (job_type: string) =>
    openJobAgendaEvents([{ ...job, job_type } as JobWithRelations], new Map(), now)[0].jobTypeLabel;
  expect(label("recurring")).toBe("Terugkerende opdracht");
  expect(label("permanent")).toBe("Vaste vacature");
  expect(label("temporary")).toBe("Tijdelijke functie");
  expect(label("urgent_substitute")).toBe("Spoed-inval");
  expect(label("one_time")).toBeUndefined();
});

test("instructeur ziet het soort opdracht in de lijst en in de week", async ({ page }) => {
  needsDemo();
  await startDemo(page, "instructeur");
  for (const path of ["/opdrachten?weergave=alles", "/opdrachten?weergave=alles&toon=week"]) {
    await page.goto(path);
    await expect(
      page.getByRole("main").getByText("Terugkerende opdracht", { exact: true })
        .filter({ visible: true }).first(),
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
  await expect(
    page.getByRole("link", { name: /^Aanmelden: .+ \(Terugkerende opdracht\)$/ })
      .filter({ visible: true }).first(),
  ).toBeVisible();
});

test("weekoverzicht toont resterende lessen, ook na de wintertijdwissel", () => {
  // 25 oktober 2026 gaat de klok terug; 11:00 is daarna 10:00 UTC.
  const events = openJobAgendaEvents([job], new Map(), new Date("2026-10-29T09:30:00Z"));
  expect(events.map((event) => event.date)).toEqual(["2026-10-29", "2026-11-05"]);
  expect(events[0]).toMatchObject({
    state: "searching",
    action: { href: "/opdrachten/job#aanmelden", label: "Aanmelden" },
  });
  expect(
    openJobAgendaEvents([job], new Map(), new Date("2026-10-29T10:01:00Z")).map(({ date }) => date),
  ).toEqual(["2026-11-05"]);
});

test("weekoverzicht biedt na een reactie geen tweede aanmeldknop", () => {
  const now = new Date("2026-10-20T10:00:00Z");
  const pending = openJobAgendaEvents([job], new Map([["job", "pending"]]), now);
  expect(pending[0].state).toBe("action_required");
  expect(pending.every((event) => event.action === undefined)).toBe(true);
  for (const status of ["withdrawn", "rejected"] as const) {
    expect(openJobAgendaEvents([job], new Map([["job", status]]), now)).toEqual([]);
  }
});

test("weekoverzicht opent op de eerste dag met iets erin", () => {
  const now = new Date("2026-10-24T23:30:00Z"); // 25 oktober in Amsterdam
  const dates = ["2026-11-02", "2026-10-24", "2026-10-26"].map((date) => ({ date }));
  expect(firstUpcomingDate(dates, now)).toBe("2026-10-26");
  expect(firstUpcomingDate([{ date: "2026-10-24" }], now)).toBeUndefined();
});

test("korte datum noemt het jaar alleen als dat nodig is", () => {
  const now = new Date("2026-12-26T12:00:00Z");
  expect(formatShortDate("2027-01-04", now)).toBe("ma 4 jan");
  expect(formatShortDate("2025-01-06", now)).toBe("ma 6 jan 2025");
});

test("reviewfilter negeert ongeldige waarden en sorteert stabiel", () => {
  expect(parseReviewFilters({ stars: "9", sort: "x" })).toEqual({ stars: null, sort: "recent" });
  const reviews = [
    { rating: 3, created_at: "2026-01-02T00:00:00Z" },
    { rating: 5, created_at: "2026-01-01T00:00:00Z" },
    { rating: 5, created_at: "2026-01-03T00:00:00Z" },
  ];
  expect(filterAndSortReviews(reviews, 5, "recent")).toEqual([reviews[2], reviews[1]]);
  expect(filterAndSortReviews(reviews, null, "lowest")[0]).toBe(reviews[0]);
});

test("instructeur meldt zich aan vanuit de week en ziet overal zijn status", async ({ page }) => {
  needsDemo();
  await startDemo(page, "instructeur");
  await page.goto("/opdrachten");
  await expect(page.getByLabel("Sport", { exact: true })).toBeHidden();
  await page.getByRole("link", { name: "Week", exact: true }).click();
  await page.waitForURL(/toon=week/);
  await expectNoHorizontalScroll(page);

  const apply = page.getByRole("link", { name: /^Aanmelden: / }).first();
  const title = (await apply.getAttribute("aria-label"))!.match(/^Aanmelden: (.+), /)![1];
  const href = await apply.getAttribute("href");
  await apply.click();
  await expect(page).toHaveURL(/\/opdrachten\/[0-9a-f-]+#aanmelden$/);
  await page.getByRole("button", { name: "Ik ben beschikbaar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Jouw reactie", exact: true })).toBeVisible();
  await expect(page.locator("header").getByText("In behandeling", { exact: true })).toBeVisible();

  // Dezelfde status op Mijn reacties, in de lijst en in de week.
  await page.goto("/mijn-reacties");
  const row = page.getByRole("link", { name: title, exact: true }).locator("..").locator("..");
  await expect(row.getByText("In behandeling", { exact: true })).toBeVisible();
  await page.goto("/opdrachten");
  await expect(page.getByText("In behandeling", { exact: true })).toHaveCount(1);
  await page.goto("/opdrachten?toon=week");
  await expect(page.getByRole("link", { name: /^Aanmelden: / }).first()).toBeVisible();
  await expect(page.locator(`a[href="${href}"]`)).toHaveCount(0);
});

test("filters blijven behouden bij wisselen tussen lijst en week", async ({ page }) => {
  needsDemo();
  await startDemo(page, "instructeur");
  await page.goto("/opdrachten?weergave=alles&maxkm=40");
  await expect(page.getByLabel("Max. afstand")).toBeVisible();
  await expect(page.getByLabel("Max. afstand")).toHaveValue("40");
  await page.getByRole("link", { name: "Week", exact: true }).click();
  await page.waitForURL(/toon=week/);
  expect(new URL(page.url()).search).toContain("maxkm=40");
  expect(new URL(page.url()).search).toContain("weergave=alles");
  await page.getByRole("button", { name: "Filteren", exact: true }).click();
  await page.waitForURL(/minbedrag=/);
  expect(new URL(page.url()).searchParams.get("toon")).toBe("week");
  await page.getByRole("link", { name: "Filters wissen", exact: true }).click();
  await expect(page).toHaveURL(/\/opdrachten\?weergave=alles&toon=week$/);
});

test("sportschool wisselt tussen lijst en week met statusvakjes", async ({ page }) => {
  needsDemo();
  await startDemo(page, "sportschool");
  await page.goto("/organisatie/opdrachten");
  await expectNoHorizontalScroll(page);
  await page.getByRole("link", { name: /^Nog niemand/ }).click();
  await page.waitForURL(/status=zoeken/);
  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows.first()).toBeVisible();
  // De laatste rijen zijn ook "zoeken": geen enkele andere status in de lijst.
  for (const label of ["Bevestigd", "Reactie ontvangen", "Wacht op bevestiging"]) {
    await expect(rows.getByText(label, { exact: true })).toHaveCount(0);
  }
  await page.getByRole("link", { name: "Week", exact: true }).click();
  await page.waitForURL(/toon=week/);
  await expect(page.getByRole("button", { name: "Week", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("link", { name: /^Aanmelden/ })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

test("sportschool filtert ontvangen reviews op sterren en volgorde", async ({ page }) => {
  needsDemo();
  await startDemo(page, "sportschool");
  await page.goto("/organisatie/reviews?view=given");
  await page.getByRole("link", { name: /Gemiddelde score/ }).click();
  await page.waitForURL(/view=received/);
  const reviews = page.getByRole("main").locator("article");
  await expect(reviews).toHaveCount(3);
  await page.getByRole("link", { name: "5 sterren", exact: true }).click();
  await expect(reviews).toHaveCount(1);
  await expect(page).toHaveURL(/view=received&stars=5$/);
  await page.getByRole("link", { name: "2 sterren", exact: true }).click();
  await expect(page.getByText("Geen beoordelingen met dit filter.")).toBeVisible();
  await page.getByRole("link", { name: "Alle", exact: true }).click();
  await expect(reviews).toHaveCount(3);
  await page.getByRole("link", { name: "Laagste", exact: true }).click();
  await expect(reviews.first().getByRole("img", { name: "3 van 5 sterren" })).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("instructeur schrijft een korte bio die op het profiel staat", async ({ page }) => {
  needsDemo();
  await startDemo(page, "instructeur");
  await page.goto("/profiel");
  const bio = page.getByLabel("Korte bio (optioneel)");
  await expect(bio).toHaveAttribute("maxlength", "280");
  await bio.fill("Rustige coach.\nHoudt van duidelijke uitleg.");
  await page.getByRole("button", { name: "Instructeursprofiel opslaan", exact: true }).click();
  await expect(page.getByText("Instructeursgegevens opgeslagen.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(bio).toHaveValue("Rustige coach.\nHoudt van duidelijke uitleg.");
  await page.locator('a[href^="/organisatie/kandidaten/"]').first().click();
  await expect(page.getByText(/Rustige coach\.\s+Houdt van duidelijke uitleg\./)).toBeVisible();
});
