import { expect, test } from "@playwright/test";
import { logout } from "./helpers/logout";

test.skip(process.env.RUN_DEMO_E2E !== "true", "Geïsoleerde Supabase vereist");

const routes = {
  sportschool: [
    "/berichten", "/organisatie/statistieken", "/organisatie",
    "/organisatie/reviews", "/abonnement", "/organisatie/vestigingen",
    "/organisatie/medewerkers", "/organisatie/opdrachten", "/organisatie/kandidaten",
  ],
  instructeur: [
    "/berichten", "/documenten", "/abonnement", "/mijn-reacties",
    "/beschikbaarheid", "/profiel", "/reviews", "/opdrachten",
  ],
};

for (const role of ["sportschool", "instructeur"] as const) {
  test(`demosessie ${role} blijft geldig na navigatie, herladen en een nieuw tabblad`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.goto("/demo");
    await page.getByRole("button", { name: `Start demo als ${role}` }).click();
    await page.waitForURL("**/dashboard");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`${role}-dashboard.png`), fullPage: true });
    const messages = page.getByRole("link", { name: /^Berichten/ }).first();
    if (!(await messages.isVisible())) {
      await page.getByRole("button", { name: "Meer navigatie", exact: true }).click();
    }
    await messages.click();
    await expect(page).toHaveURL(/\/berichten$/);

    for (const path of [...routes[role], "/meldingen", "/instellingen", "/agenda"]) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(path + "$"));
      await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.getByText("Pagina tijdelijk niet beschikbaar")).toHaveCount(0);
    }
    await page.reload();
    await expect(page).toHaveURL(/\/agenda$/);
    await page.screenshot({ path: testInfo.outputPath(`${role}-agenda.png`), fullPage: true });
    const tab = await page.context().newPage();
    await tab.goto("/berichten");
    await expect(tab).toHaveURL(/\/berichten$/);
    await logout(page);
    await tab.reload();
    await expect(tab).toHaveURL(/\/login/);
    await tab.close();
  });
}
