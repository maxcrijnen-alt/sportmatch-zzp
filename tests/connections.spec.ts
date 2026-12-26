import { expect, test, type Page } from "@playwright/test";

test.skip(process.env.RUN_DEMO_E2E !== "true", "Isolated local Supabase is required");

async function startDemo(page: Page) {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Start demo als sportschool" }).click();
  await page.waitForURL("**/dashboard", { timeout: 45_000 });
}

test("verbinden zet iemand bovenaan en laat de kaart tijdens het tikken staan", async ({ page }) => {
  await startDemo(page);
  await page.goto("/organisatie/kandidaten");
  const cards = page.locator("#zoeken").getByTestId("candidate-card");
  const names = () => cards.getByRole("heading", { level: 3 }).allInnerTexts();
  const before = await names();
  expect(before.length).toBeGreaterThan(2);
  const last = before.at(-1)!;
  const card = cards.filter({ has: page.getByRole("heading", { level: 3, name: last, exact: true }) });

  // Pas na het verbinden kan iemand in de poule.
  await expect(cards.getByRole("button", { name: "Toevoegen aan poule" })).toHaveCount(0);
  await card.getByRole("button", { name: "Connectie maken" }).click();
  await expect(card.getByRole("button", { name: "Toevoegen aan poule" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Connectie verwijderen" })).toBeFocused();
  expect(await names()).toEqual(before);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

  await page.reload();
  expect(await names()).toEqual([last, ...before.slice(0, -1)]);

  await page.goto("/organisatie/kandidaten?relatie=connecties");
  expect(await names()).toEqual([last]);
  await page.goto("/organisatie/kandidaten?relatie=poule");
  await expect(cards).toHaveCount(0);

  // Hetzelfde op het profiel; terug in de lijst klopt de stand meteen.
  await page.goto("/organisatie/kandidaten");
  await cards.first().getByRole("link", { name: "Profiel bekijken" }).click();
  await expect(page.getByRole("heading", { level: 1, name: last })).toBeVisible();
  await page.getByRole("button", { name: "Toevoegen aan poule" }).click();
  await expect(page.getByRole("button", { name: "Verwijderen uit poule" })).toBeVisible();
  await page.goBack();
  await expect(cards.first().getByRole("button", { name: "Verwijderen uit poule" })).toBeVisible();

  // Uit de poule blijft een connectie; verbreken haalt iemand van bovenaan.
  await cards.first().getByRole("button", { name: "Verwijderen uit poule" }).click();
  await expect(cards.first().getByRole("button", { name: "Toevoegen aan poule" })).toBeVisible();
  await cards.first().getByRole("button", { name: "Connectie verwijderen" }).click();
  await expect(cards.first().getByRole("button", { name: "Connectie maken" })).toBeVisible();
  await page.reload();
  expect(await names()).toEqual(before);
});

test("alleen de poule telt mee bij uitnodigen voor een opdracht", async ({ page }) => {
  await startDemo(page);
  await page.goto("/organisatie/opdrachten");
  const jobLinks = page.locator('a[href^="/organisatie/opdrachten/"]:not([href$="/nieuw"])');
  const hrefs = await jobLinks.evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  let openJob: string | null = null;
  for (const href of new Set(hrefs.map((value) => value.split(/[?#]/)[0]))) {
    await page.goto(href);
    if (await page.getByRole("heading", { name: "Instructeurs uitnodigen" }).isVisible()) {
      openJob = href;
      break;
    }
  }
  expect(openJob).not.toBeNull();
  const invitePool = page.getByRole("button", { name: "Mijn poule uitnodigen" });
  await expect(invitePool).toHaveCount(0);

  const cards = page.locator("#zoeken").getByTestId("candidate-card");
  await page.goto("/organisatie/kandidaten");
  await cards.first().getByRole("button", { name: "Connectie maken" }).click();
  await expect(cards.first().getByRole("button", { name: "Toevoegen aan poule" })).toBeVisible();
  await page.goto(openJob!);
  await expect(page.getByRole("heading", { name: "Instructeurs uitnodigen" })).toBeVisible();
  await expect(invitePool).toHaveCount(0);

  await page.goto("/organisatie/kandidaten");
  await cards.first().getByRole("button", { name: "Toevoegen aan poule" }).click();
  await expect(cards.first().getByRole("button", { name: "Verwijderen uit poule" })).toBeVisible();
  await page.goto(openJob!);
  await expect(invitePool).toBeVisible();
  await invitePool.click();
  await expect(page.getByRole("note")).toContainText("1 instructeur uit te nodigen");
});

test("een tweede tik op dezelfde plek draait niets terug en zet niemand in de poule", async ({
  page,
}, testInfo) => {
  await startDemo(page);
  const cards = page.locator("#zoeken").getByTestId("candidate-card");
  const tap = (x: number, y: number) =>
    testInfo.project.name === "mobile" ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

  for (const delay of [80, 250, 500, 800]) {
    await page.goto("/organisatie/kandidaten");
    const card = cards.first();
    const connect = card.getByRole("button", { name: "Connectie maken" });
    await connect.scrollIntoViewIfNeeded();
    const box = (await connect.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await tap(x, y);
    await page.waitForTimeout(delay);
    await tap(x, y);

    // Een korte rust; daarna werken beide knoppen gewoon.
    const pool = card.getByRole("button", { name: "Toevoegen aan poule" });
    await expect(pool, `tweede tik na ${delay} ms`).toBeEnabled();
    await page.reload();
    await expect(pool, `opgeslagen na ${delay} ms`).toBeVisible();
    await card.getByRole("button", { name: "Connectie verwijderen" }).click();
    await expect(connect).toBeEnabled();
  }
});

test("tijdens het opslaan is zichtbaar dat er iets gebeurt", async ({ page }) => {
  await startDemo(page);
  await page.goto("/organisatie/kandidaten");
  const card = page.locator("#zoeken").getByTestId("candidate-card").first();
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/organisatie/kandidaten*", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await card.getByRole("button", { name: "Connectie maken" }).click();
  await expect(card.getByText("Opslaan…")).toBeVisible();
  release();
  await expect(card.getByText("Verbonden", { exact: true })).toBeVisible();
  await expect(card.getByText("Opslaan…")).toHaveCount(0);
});
