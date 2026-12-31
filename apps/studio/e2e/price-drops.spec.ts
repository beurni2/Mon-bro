// S05's price drops held from a shop's followers, against the contract's mock (the founder's « Mes boutiques » of
// 31 December 2026, §13; ADR-099; FQ121; T1, T6, T9, T51, T54): the list, and « Montrer aux abonnés », pressed once, with
// each way it can end; an administrator shows, support reads.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, mock, plant, resetSeen, seenByApi, sentHtml, shoot, standsIn, studioSession } from "./helpers.ts";

const LIST = "/assistance/marche/baisses-de-prix";
const DROPS = "/v1/studio/price-drops";
const RIZ = `${DROPS}/rq_wend_riz_25kg/publication`;
const SHOW =
  "Montrer aux abonnés la baisse de Riz parfumé Marque du Marché · sac de 25 kg chez Alimentation Wend, Pissy";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>>): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const rows = (page: Page) =>
  page.getByRole("table", { name: "Baisses de prix à vérifier", exact: true }).locator("tbody").getByRole("row");
const panel = (page: Page) => page.locator("section.panel", { has: page.locator("#result-title") });
const button = (page: Page) => page.getByRole("button", { name: SHOW, exact: true });
const shown = async () => (await seenByApi()).filter(({ method }) => method === "POST");

test("S05 / Baisses de prix: what it cost and what it costs now, then one shown to the followers leaves the list", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPriceDrops: "example=web-drops" });
  await page.goto(LIST);
  await expect(title(page)).toHaveText("Baisses de prix");
  await standsIn(page, "Assistance", { tab: "Activité du marché" });
  await expect(rows(page)).toHaveText([
    /^Alimentation Wend\s*Pissy\s*Riz parfumé Marque du Marché · sac de 25 kg\s*14\s+300\s+F\s+CFA\s*1\s+430\s+F\s+CFA\s*le 3\s+décembre à 11\s+h\s*Montrer aux abonnés/u,
    /^Maison Awa\s*Gounghin\s*Huile végétale · 5 L\s*bidon de 5\s+L\s*5\s+700\s+F\s+CFA\s*2\s+500\s+F\s+CFA\s*le 3\s+décembre à 09:20\s*Montrer aux abonnés/u,
  ]);
  await expect(page.getByRole("link", { name: "Page suivante" })).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  const html = await sentHtml(page);
  for (const id of ["br_", "zone_pissy", "zone_gounghin", "var_"]) expect(html).not.toContain(id);
  await accessible(page);
  await shoot(page, "S05-baisses-de-prix");

  await mock(context, {
    listStudioPriceDrops: "example=web-drops-then-oil",
    showStudioPriceDrop: "example=web-drop-shown",
  });
  await page.goto(LIST);
  await button(page).click();
  await expect(page.locator("#result-title")).toBeFocused();
  await expect(panel(page)).toHaveText(
    "Baisse montrée aux abonnésRiz parfumé Marque du Marché · sac de 25 kg, Alimentation Wend",
  );
  await expect(rows(page)).toHaveText([/^Maison Awa/u]);
  const [sent, ...more] = await shown();
  expect(more).toEqual([]);
  expect(sent).toMatchObject({ path: RIZ, ifMatch: '"3"' });
  expect(sent?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S05-baisse-montree", ["390", "1280"]);
});

test("S05 / Baisses de prix / la dernière, and aucune", async ({ page, context }) => {
  await signedIn(context, {
    listStudioPriceDrops: "example=web-drops-then-none",
    showStudioPriceDrop: "example=web-drop-shown",
  });
  await page.goto(LIST);
  await page.getByRole("button", { name: /^Montrer aux abonnés/u }).click();
  await expect(page.locator("#result-title")).toHaveText("Baisse montrée aux abonnés");
  await expect(page.getByRole("heading", { name: "Aucune baisse à vérifier" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);

  await mock(context, { listStudioPriceDrops: "example=none" });
  await page.goto(LIST);
  await expect(page.getByRole("heading", { name: "Aucune baisse à vérifier" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S05-baisses-aucune", ["390", "1280"]);

  // The last line of a page past the first: what the press came to stays on it, with the way back to the first.
  await mock(context, {
    listStudioPriceDrops: "example=web-drops-then-none",
    showStudioPriceDrop: "example=web-drop-shown",
  });
  await resetSeen();
  await page.goto(`${LIST}?curseur=page-2`);
  await page.getByRole("button", { name: /^Montrer aux abonnés/u }).click();
  await expect(page.locator("#result-title")).toHaveText("Baisse montrée aux abonnés");
  await expect(page.locator("#result-title")).toBeFocused();
  await expect(page.getByRole("heading", { name: "Plus rien sur cette page" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute("href", LIST);
});

test("another pressed after one was shown: nothing says it's shown before its own answer", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioPriceDrops: "example=web-drops-then-oil",
    showStudioPriceDrop: "example=web-drop-shown",
  });
  await page.goto(LIST);
  await button(page).click();
  await expect(panel(page)).toContainText("Riz parfumé");
  await mock(context, {
    listStudioPriceDrops: "example=web-drops-then-oil",
    showStudioPriceDrop: "wait=2, code=502",
  });
  await page.getByRole("button", { name: /^Montrer aux abonnés la baisse de Huile/u }).click();
  await expect(page.getByRole("button", { name: /^Envoi…/u })).toBeDisabled();
  await expect(page.locator("#result-title")).toHaveCount(0);
  await expect(page.locator("#result-title")).toHaveText("Le service ne répond pas");
  await expect(panel(page)).toContainText("Huile végétale · 5 L, Maison Awa");
});

test("a price changed or a drop gone since the list was read says so, and the list is read again", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioPriceDrops: "example=web-drops-then-changed",
    showStudioPriceDrop: "example=web-drop-changed",
  });
  await page.goto(LIST);
  await button(page).click();
  await expect(page.locator("#result-title")).toHaveText("La boutique a changé son prix");
  await expect(page.locator("#result-title")).toBeFocused();
  await expect(rows(page).first()).toHaveText(/6\s+000\s+F\s+CFA/u);
  await accessible(page);
  await shoot(page, "S05-baisse-changee", ["390", "1280"]);
  // The next press names the version just read.
  await mock(context, {
    listStudioPriceDrops: "example=web-drops-then-oil",
    showStudioPriceDrop: "example=web-drop-gone",
  });
  await button(page).click();
  await expect(page.locator("#result-title")).toHaveText("Cette baisse n’est plus à montrer");
  const [first, second] = await shown();
  expect([first?.ifMatch, second?.ifMatch]).toEqual(['"3"', '"4"']);
  expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
});

test("no answer: it may have been shown, and the same press is sent again under one key (T54)", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPriceDrops: "example=web-drops", showStudioPriceDrop: "code=502" });
  await page.goto(LIST);
  await button(page).click();
  await expect(page.locator("#result-title")).toHaveText("Le service ne répond pas");
  await expect(panel(page)).toContainText("La baisse a peut-être été montrée.");
  await shoot(page, "S05-baisse-sans-reponse", ["390", "1280"]);
  await mock(context, {
    listStudioPriceDrops: "example=web-drops",
    showStudioPriceDrop: "example=web-drop-shown",
  });
  await button(page).click();
  await expect(page.locator("#result-title")).toHaveText("Baisse montrée aux abonnés");
  const [first, second] = await shown();
  expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
});

test("support reads the list and shows nothing; a role taken meanwhile is refused; a list that can't be read says so", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    listStudioPriceDrops: "example=web-drops",
  });
  await page.goto(LIST);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByText("Seul un administrateur peut montrer une baisse aux abonnés.")).toBeVisible();
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-baisses-lecture", ["390", "1280"]);

  await mock(context, {
    listStudioPriceDrops: "example=web-drops",
    showStudioPriceDrop: "example=web-drop-forbidden",
  });
  await page.goto(LIST);
  await button(page).click();
  await expect(page.locator("#result-title")).toBeFocused();
  await expect(panel(page)).toContainText("req_web_drop_forbidden");

  await mock(context, { listStudioPriceDrops: "code=502" });
  await page.goto(LIST);
  await expect(page.getByRole("heading", { name: "Baisses de prix indisponibles" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});
