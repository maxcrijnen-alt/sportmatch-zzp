import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * Deze suite gebruikt uitsluitend tijdelijke, per-browser demosessies. Er
 * staan bewust geen vaste gebruikersnamen, wachtwoorden of productie-fixtures
 * in de tests. Zet RUN_DEMO_E2E=true in een geïsoleerde testomgeving met de
 * vereiste Supabase servervariabelen om de suite uit te voeren.
 */
const demoReady = process.env.RUN_DEMO_E2E === "true";

test.skip(!demoReady, "Tijdelijke demo-E2E is niet ingeschakeld");

async function startDemo(
  page: Page,
  role: "sportschool" | "instructeur",
) {
  await page.goto("/demo");
  await page
    .getByRole("button", { name: `Start demo als ${role}` })
    .click();
  await page.waitForURL("**/dashboard", { timeout: 45_000 });
}

async function createSimpleJob(page: Page, title: string) {
  await page.goto("/organisatie/opdrachten/nieuw");
  await page.getByLabel("Soort plaatsing").selectOption("one_time");
  await page.getByLabel("Vestiging", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Sport").selectOption({ index: 1 });
  await page.getByLabel("Soort les").selectOption({ index: 1 });
  await page.getByLabel("Titel").fill(title);
  await page
    .getByLabel("Beschrijving")
    .fill("Tijdelijke opdracht voor de geïsoleerde Playwright-demosessie.");
  const nextWeek = new Date(Date.now() + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await page.getByLabel("Datum").fill(nextWeek);
  await page.getByLabel("Begintijd").fill("10:00");
  await page.getByLabel("Eindtijd").fill("11:00");
  await page.getByLabel("Uurtarief (€)").fill("45");
  await page.getByRole("button", { name: "Opdracht plaatsen" }).click();
  await page.waitForURL("**/organisatie/opdrachten/**", { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

async function closeDemo(page: Page) {
  if (!(await page.getByRole("button", { name: /uitloggen/i }).isVisible())) {
    await page.getByRole("button", { name: "Meer navigatie" }).click();
  }
  await page.getByRole("button", { name: /uitloggen/i }).click();
  await page.waitForURL(/\/$/, { timeout: 30_000 });
}

test("twee gelijktijdige demosessies zien elkaars wijzigingen niet", async ({
  browser,
}: {
  browser: Browser;
}) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const uniqueTitle = `Alleen sessie A ${Date.now()}`;
  const otherTitle = `Alleen sessie B ${Date.now()}`;

  try {
    await Promise.all([
      startDemo(pageA, "sportschool"),
      startDemo(pageB, "sportschool"),
    ]);
    await createSimpleJob(pageA, uniqueTitle);

    await pageB.goto("/organisatie/opdrachten");
    await expect(pageB.getByText(uniqueTitle, { exact: true })).toHaveCount(0);

    await pageA.goto("/organisatie/opdrachten");
    await expect(pageA.getByText(uniqueTitle, { exact: true })).toBeVisible();

    await createSimpleJob(pageB, otherTitle);
    // Starting a new demo while B stays logged in must neither expose nor
    // delete B's data, and A's previous session must be gone.
    await startDemo(pageA, "sportschool");
    await pageA.goto("/organisatie/opdrachten");
    await expect(pageA.getByText(uniqueTitle, { exact: true })).toHaveCount(0);
    await expect(pageA.getByText(otherTitle, { exact: true })).toHaveCount(0);
    await pageB.goto("/organisatie/opdrachten");
    await expect(pageB.getByText(otherTitle, { exact: true })).toBeVisible();
    await expect(pageB.getByText(uniqueTitle, { exact: true })).toHaveCount(0);
  } finally {
    await Promise.allSettled([closeDemo(pageA), closeDemo(pageB)]);
    await Promise.all([contextA.close(), contextB.close()]);
  }
});

test("uitloggen en opnieuw starten levert een schone demo op", async ({ page }) => {
  const uniqueTitle = `Verdwijnt bij reset ${Date.now()}`;
  await startDemo(page, "sportschool");
  await createSimpleJob(page, uniqueTitle);
  await closeDemo(page);

  await startDemo(page, "sportschool");
  await page.goto("/organisatie/opdrachten");
  await expect(page.getByText(uniqueTitle, { exact: true })).toHaveCount(0);
  await closeDemo(page);
});

test("sportschooldemo bevat kandidaten, agenda en alle berichtfilters", async ({
  page,
}) => {
  await startDemo(page, "sportschool");

  await page.goto("/organisatie/kandidaten");
  await expect(page.getByText("Eerste klus").first()).toBeVisible();
  await expect(page.getByText(/Eerder mee samengewerkt/i)).toBeVisible();

  // Tomorrow's demo training can fall in the next month. Follow its existing
  // agenda deep link so this assertion checks the event in its own period.
  await page.goto("/organisatie/opdrachten");
  const confirmedJob = page.getByRole("link", {
    name: / avondgroep$/,
  });
  await expect(confirmedJob).toHaveAttribute("href", /\/organisatie\/opdrachten\/[0-9a-f-]+$/);
  const confirmedJobId = (await confirmedJob.getAttribute("href"))!.split("/").at(-1)!;
  await page.goto(`/agenda?job=${encodeURIComponent(confirmedJobId)}`);
  await expect(page.getByRole("heading", { name: "Agenda" })).toBeVisible();
  await expect(page.getByText(/ avondgroep$/).first()).toBeVisible();

  await page.goto("/berichten");
  for (const tab of ["Binnengekomen", "Verzonden", "Uitnodigingen", "Afgerond"]) {
    await expect(page.getByRole("link", { name: new RegExp(tab) })).toBeVisible();
  }
  await closeDemo(page);
});

test("mobiel meer-menu sluit na navigatie", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startDemo(page, "sportschool");

  const moreButton = page.getByRole("button", { name: "Meer navigatie" });
  await expect(moreButton).toBeVisible();
  await moreButton.click();

  const moreMenu = page.locator('section[aria-label="Meer navigatie"]');
  await expect(moreMenu).toBeVisible();
  await expect(moreButton).toHaveAttribute("aria-expanded", "true");

  await moreMenu.getByRole("link", { name: "Berichten" }).click();
  await page.waitForURL("**/berichten**");

  await expect(moreMenu).toHaveCount(0);
  await expect(moreButton).toHaveAttribute("aria-expanded", "false");
  await closeDemo(page);
});

test("sportschool kan een instructeur in de private poule bewaren en verwijderen", async ({
  page,
}) => {
  await startDemo(page, "sportschool");
  await page.goto("/organisatie/kandidaten");

  // The pool is a relation filter on the single candidate list.
  const results = page.locator("#zoeken");
  const card = results.getByTestId("candidate-card").filter({
    has: page.getByRole("button", { name: "Connectie maken" }),
  }).first();
  const name = await card.getByRole("heading", { level: 3 }).innerText();
  const saved = results.getByTestId("candidate-card").filter({ hasText: name });
  await saved.getByRole("button", { name: "Connectie maken" }).click();
  await saved.getByRole("button", { name: "Toevoegen aan poule" }).click();
  await expect(saved.getByRole("button", { name: "Verwijderen uit poule" })).toBeVisible();

  await results.getByRole("link", { name: "Mijn poule", exact: true }).click();
  await page.waitForURL(/relatie=poule/);
  const pool = results.getByTestId("candidate-card");
  await expect(pool).toHaveCount(1);
  await expect(pool.getByRole("heading", { level: 3 })).toHaveText(name);
  await pool.getByRole("button", { name: "Verwijderen uit poule" }).click();
  await expect(results.getByText("Nog geen instructeurs opgeslagen.")).toBeVisible();
  await closeDemo(page);
});

test("sportschool bevestigt voordat de private poule bulk wordt uitgenodigd", async ({
  page,
}) => {
  await startDemo(page, "sportschool");
  await page.goto("/organisatie/kandidaten");

  const results = page.locator("#zoeken");
  await results.getByRole("button", { name: "Connectie maken" }).first().click();
  await results.getByRole("button", { name: "Toevoegen aan poule" }).first().click();
  // Wait for the saved state before leaving the page.
  await expect(
    results.getByRole("button", { name: "Verwijderen uit poule" }).first(),
  ).toBeVisible();
  await page.goto("/organisatie/kandidaten?relatie=poule");
  await expect(results.getByTestId("candidate-card")).toHaveCount(1);
  await expect(
    results.getByRole("button", { name: "Verwijderen uit poule" }),
  ).toBeVisible();

  const title = `Poule uitnodiging ${Date.now()}`;
  await createSimpleJob(page, title);

  await page.getByRole("button", { name: "Mijn poule uitnodigen" }).click();
  await expect(
    page.getByRole("note").getByText(/op het punt 1 instructeur uit te nodigen/i),
  ).toBeVisible();
  await page.getByRole("button", { name: "Annuleren" }).click();
  await expect(
    page.getByRole("button", { name: "Mijn poule uitnodigen" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Mijn poule uitnodigen" }).click();
  const pending = page.getByRole("status", { name: "Openstaande uitnodigingen", exact: true });
  await expect(pending).toHaveText("Openstaande uitnodigingen · 0");
  await page.getByRole("button", { name: "Ja, uitnodigen" }).click();
  await expect(page.getByRole("status", { name: "Resultaat poule-uitnodiging", exact: true })).toContainText(
    "1 instructeur uit je poule uitgenodigd.",
  );
  await expect(pending).toHaveText("Openstaande uitnodigingen · 1");

  await closeDemo(page);
});

test("opdracht ondersteunt eigen lesvorm, herhaling, blok en sjabloon", async ({
  page,
}) => {
  await startDemo(page, "sportschool");
  await page.goto("/organisatie/opdrachten/nieuw");

  await page.getByLabel("Soort plaatsing").selectOption("recurring");
  await page.getByLabel("Vestiging", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Sport").selectOption({ index: 1 });
  await page.getByLabel("Soort les").selectOption("custom");
  await page.getByLabel("Eigen lesvorm").fill("Mobiliteitstraining");
  await page.getByLabel("Titel").fill("Terugkerend lessenblok");
  await page
    .getByLabel("Beschrijving")
    .fill("Een reproduceerbare opdracht met twee direct aansluitende lessen.");
  const nextWeek = new Date(Date.now() + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await page.getByLabel("Eerste datum").fill(nextWeek);
  await page.getByLabel("Begintijd").fill("18:00");
  await page.getByLabel("Eindtijd").fill("20:00");
  await page.getByLabel("Omschrijving herhaling").fill("Iedere dinsdagavond");
  await page.getByLabel("Uurtarief (€)").fill("50");
  await page.getByLabel("Meerdere aansluitende lessen plaatsen").check();
  await page.getByLabel("Lesvorm les 1").selectOption("custom");
  await page.getByLabel("Eigen lesvorm les 1").fill("Mobiliteit en herstel");
  await page.getByLabel("Lesvorm les 2").selectOption({ index: 1 });
  await page.getByLabel("Gedeeltelijk overnemen toegestaan").check();
  await page.getByLabel("Deze keuzes ook als sjabloon opslaan").check();
  await page.getByPlaceholder("Naam van het sjabloon (optioneel)").fill(
    "Avondblok",
  );

  await page.getByRole("button", { name: "Opdracht plaatsen" }).click();
  await page.waitForURL("**/organisatie/opdrachten/**", { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Terugkerend lessenblok", exact: true })).toBeVisible();
  await expect(page.getByText("Mobiliteit en herstel")).toBeVisible();
  await expect(page.getByRole("button", { name: "Opslaan als sjabloon" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Opdracht dupliceren" })).toHaveAttribute("href", /\/organisatie\/opdrachten\/nieuw\?duplicate=/);
  await closeDemo(page);
});

test("instructeursdemo toont verticale opdrachten, reviews en geldige VOG", async ({
  page,
}) => {
  await startDemo(page, "instructeur");
  await page.goto("/opdrachten");
  await expect(page.getByText(/Afstand onbekend|km/).first()).toBeVisible();
  await expect(page.getByText("Goedgekeurde VOG nodig")).toHaveCount(0);

  await page.goto("/reviews");
  await expect(page.getByText("Ontvangen beoordelingen")).toBeVisible();
  await expect(page.getByText("Betrouwbaarheid", { exact: true })).toBeVisible();
  await closeDemo(page);
});

test("vestigingsfilter toont alleen opdrachten van de gekozen vestiging", async ({ page }) => {
  await startDemo(page, "sportschool");
  const title = `Vestiging opdracht ${Date.now()}`;
  await createSimpleJob(page, title);
  const filter = page.getByRole("combobox", { name: "Vestiging filteren" });
  const locations = await filter.locator("option").evaluateAll((options) =>
    options.map((option) => (option as HTMLOptionElement).value).filter(Boolean),
  );
  expect(locations).toHaveLength(2);
  await page.goto(`/organisatie/opdrachten?location=${locations[1]}`);
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  await filter.selectOption(locations[0]);
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await page.reload();
  await expect(filter).toHaveValue(locations[0]);
  await closeDemo(page);
});

test("instructeur kan beschikbaarheid en een uitzondering bewaren en verwijderen", async ({ page }) => {
  await startDemo(page, "instructeur");
  await page.goto("/beschikbaarheid");
  await page.getByLabel("Dag", { exact: true }).selectOption("0");
  await page.getByLabel("Van", { exact: true }).fill("04:00");
  await page.getByLabel("Tot", { exact: true }).fill("05:00");
  await page.getByRole("button", { name: "Toevoegen", exact: true }).click();
  const rule = page.locator("div").filter({
    has: page.getByRole("button", { name: "Verwijderen", exact: true }),
    hasText: "Zondag 04:00–05:00",
  }).last();
  await expect(rule).toBeVisible();
  const note = `CI beschikbaarheid ${Date.now()}`;
  await page.getByLabel("Datum niet beschikbaar").fill(
    new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
  );
  await page.getByLabel("Notitie (optioneel)").fill(note);
  await page.getByRole("button", { name: "Blokkeren", exact: true }).click();
  await expect(page.getByText(note, { exact: false })).toBeVisible();
  await page.reload();
  await expect(rule).toBeVisible();
  await rule.getByRole("button", { name: "Verwijderen", exact: true }).click();
  await expect(rule).toHaveCount(0);
  const exception = page.locator("div").filter({
    has: page.getByRole("button", { name: "Verwijderen", exact: true }),
    hasText: note,
  }).last();
  await exception.getByRole("button", { name: "Verwijderen", exact: true }).click();
  await expect(page.getByText(note, { exact: false })).toHaveCount(0);
  await closeDemo(page);
});
