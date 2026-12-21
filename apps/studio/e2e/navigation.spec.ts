// Studio's navigation against the contract's mock (docs/plans/stage-2a-web-frames.md, part 6.1):
// the rail's destinations alone, and a destination's own pages as tabs above each of its pages'
// titles, the page shown outlined (handoff 4's part 2 notes, "Place des nouvelles pages"; the
// "sectionnav" of parts 7 and 8); below 960 points, "Rubriques de <destination>" and a select of the
// same pages, sent with "Afficher" to Studio's server, which answers only with a page of
// src/destinations.ts (part 8's F13, F26, F30, F35). Each page for the roles that may read it.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, BASE, mock, plant, resetSeen, shoot, studioSession } from "./helpers.ts";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** The tabs, shown from 960 points; below, the selector's navigation of the same name. */
const tabs = (page: Page, destination: string) =>
  page.locator(`nav.page-tabs[aria-label="Rubriques de ${destination}"]`);
const picker = (page: Page, destination: string) =>
  page.getByRole("combobox", { name: `Rubriques de ${destination}`, exact: true });
const rail = (page: Page) => page.getByRole("navigation", { name: "Navigation de Founder Studio" }).first();

const JOB = "/catalogue/indexation/idx_telesahel_43ts_2";
const FAILED_JOB = { getStudioIndexingJob: "example=web-indexing-job-failed" } as const;

test("a destination's pages are tabs above the title, and the rail lists the destinations alone", async ({
  page,
  context,
}) => {
  await signedIn(context, FAILED_JOB);
  await page.goto(JOB);
  await expect(title(page)).toHaveText("Job d’indexation en échec");
  // A job's page keeps its place: Indexation, under Catalogue.
  const catalog = tabs(page, "Catalogue");
  await expect(catalog.getByRole("link")).toHaveText([
    "Propositions",
    "Familles et variantes",
    "Schémas de catégorie",
    "Types de boutique",
    "Photothèque",
    "Vocabulaire",
    "Indexation",
  ]);
  // Its tab is outlined and says the page is under it; on the jobs' own page, it is the page.
  await expect(catalog.getByRole("link", { name: "Indexation" })).toHaveAttribute("aria-current", "true");
  await expect(catalog.locator("[aria-current]")).toHaveCount(1);
  await expect(catalog.getByRole("link", { name: "Familles et variantes" })).toHaveAttribute(
    "href",
    "/catalogue/produits",
  );
  // Outlined, by shape and not only colour: a forest edge of 2 points.
  const shown = catalog.getByRole("link", { name: "Indexation" });
  expect(await shown.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe("2px");
  expect(await shown.evaluate((e) => getComputedStyle(e).borderTopColor)).toBe("rgb(20, 83, 60)");
  // The tabs come between where the page is and its title.
  const top = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())?.y ?? Number.NaN;
  expect(await top(page.getByText("Founder Studio · Catalogue"))).toBeLessThan(await top(catalog));
  expect(await top(catalog)).toBeLessThan(await top(title(page)));
  // From 960 points, the select waits for a narrow screen.
  await expect(picker(page, "Catalogue")).toBeHidden();
  // The rail: the destinations, no page under them; Catalogue marked.
  await expect(rail(page).getByRole("link")).toHaveText([
    "Marchés",
    "Catalogue",
    "Boutiques",
    "Demandes et offres",
    "Litiges",
    "Paramètres",
  ]);
  await expect(rail(page).getByRole("link", { name: "Catalogue" })).toHaveAttribute("aria-current", "true");
  await accessible(page);
  await shoot(page, "S02-rubriques-indexation", ["1280"]);

  await mock(context, { listStudioIndexingJobs: "example=web-indexing-first-page" });
  await page.goto("/catalogue/indexation");
  await expect(title(page)).toHaveText(/^Indexation/u);
  await expect(catalog.getByRole("link", { name: "Indexation" })).toHaveAttribute("aria-current", "page");
  await expect(catalog.locator("[aria-current]")).toHaveCount(1);
  // From 960 points the tabs, below it the selector.
  await page.setViewportSize({ width: 959, height: 800 });
  await expect(catalog).toBeHidden();
  await expect(picker(page, "Catalogue")).toBeVisible();
  await expect(picker(page, "Catalogue")).toHaveValue("/catalogue/indexation");
  await page.setViewportSize({ width: 960, height: 800 });
  await expect(catalog).toBeVisible();
  await expect(picker(page, "Catalogue")).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });

  // Marchés: the overview first, then S01's and S13's pages.
  await page.goto("/");
  await expect(tabs(page, "Marchés").getByRole("link")).toHaveText([
    "Vue d’ensemble",
    "Géographie",
    "Usage IA",
    "Recherches sans résultat",
    "Catalogue et demande",
  ]);
  await expect(tabs(page, "Marchés").getByRole("link", { name: "Vue d’ensemble" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // Paramètres opens its first page; its pages in part 2's order.
  await page.goto("/parametres");
  await expect(page).toHaveURL(`${BASE}/parametres/interrupteurs`);
  await expect(tabs(page, "Paramètres").getByRole("link")).toHaveText([
    "Interrupteurs",
    "Accès de l’équipe",
    "Modèles et consignes",
    "Budget IA",
  ]);
  // Boutiques has one page: no tabs.
  await page.goto("/boutiques");
  await expect(page.getByRole("navigation", { name: /^Rubriques de/u })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: /^Rubriques de/u })).toHaveCount(0);
});

test("each role sees only the pages it may read, and none for a destination left with one", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/");
  await expect(title(page)).toHaveText("Vue d’ensemble");
  await expect(tabs(page, "Marchés").getByRole("link")).toHaveText(["Vue d’ensemble", "Usage IA"]);
  // Finance reads Budget IA alone among Paramètres' pages: the rail opens it, with no tabs; nor
  // Catalogue's and Litiges' pages, whose refusals lead back.
  await expect(rail(page).getByRole("link", { name: "Paramètres" })).toHaveAttribute("href", "/parametres/ia/budget");
  await page.goto("/parametres/ia/budget");
  await expect(title(page)).toHaveText("Budget IA");
  await expect(page.locator(".page-tabs, .page-picker")).toHaveCount(0);
  await mock(context, {
    getStudioOverview: "example=web-finance",
    listStudioSupportCases: "code=403, example=FORBIDDEN",
  });
  await page.goto("/litiges/dossiers");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.locator(".page-tabs, .page-picker")).toHaveCount(0);
  await signedIn(context, { getStudioOverview: "example=web-support" });
  await page.goto("/");
  await expect(tabs(page, "Marchés").getByRole("link")).toHaveText([
    "Vue d’ensemble",
    "Géographie",
    "Recherches sans résultat",
  ]);
  await expect(rail(page).getByRole("link", { name: "Paramètres" })).toHaveCount(0);
  await expect(rail(page).getByRole("link", { name: "Catalogue" })).toHaveCount(0);
  // Litiges' four pages are support's; Catalogue's are the administration's.
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    listStudioSupportCases: "example=web-cases-queue",
  });
  await page.goto("/litiges/dossiers");
  await expect(tabs(page, "Litiges").getByRole("link")).toHaveText([
    "Comptes acheteurs",
    "Dossiers",
    "Avis signalés",
    "Messages signalés",
  ]);
  await mock(context, {
    getStudioOverview: "example=web-support",
    listStudioCatalogSubmissions: "code=403, example=FORBIDDEN",
  });
  await page.goto("/catalogue");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.locator(".page-tabs, .page-picker")).toHaveCount(0);
});

test.describe("below 960 points, before the page's scripts run", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => route.abort());
  });

  test("the page selector shows the page and opens another with Afficher", async ({ page, context }) => {
    await signedIn(context, {
      listStudioSupportCases: "example=web-cases-queue",
      listStudioReviewReports: "example=one",
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/litiges/dossiers");
    await expect(title(page)).toHaveText("Dossiers d’assistance");
    await expect(tabs(page, "Litiges")).toBeHidden();
    const select = picker(page, "Litiges");
    await expect(select).toBeVisible();
    await expect(select).toHaveValue("/litiges/dossiers");
    await expect(select.getByRole("option")).toHaveText([
      "Comptes acheteurs",
      "Dossiers",
      "Avis signalés",
      "Messages signalés",
    ]);
    await accessible(page);
    await shoot(page, "S04-rubriques-de-litiges", ["390", "320", "390-200"]);
    await page.setViewportSize({ width: 390, height: 844 });
    // Choosing moves nothing on its own (WCAG 3.2.2); Afficher opens the page.
    await select.selectOption({ label: "Avis signalés" });
    await expect(page).toHaveURL(`${BASE}/litiges/dossiers`);
    await page.getByRole("button", { name: "Afficher" }).click();
    await expect(page).toHaveURL(`${BASE}/litiges/avis`);
    await expect(title(page)).toHaveText("Avis signalés");
    await expect(picker(page, "Litiges")).toHaveValue("/litiges/avis");
  });
});

test("the page selector works with the page's scripts too", async ({ page, context }) => {
  await signedIn(context, { getStudioOverview: "example=web-finance" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(title(page)).toHaveText("Vue d’ensemble");
  await picker(page, "Marchés").selectOption({ label: "Usage IA" });
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/marches/usage-ia`);
  await expect(picker(page, "Marchés")).toHaveValue("/marches/usage-ia");
});

test("the selector's answer is only ever one of Studio's pages", async ({ page, context }) => {
  await signedIn(context);
  for (const [asked, answered] of [
    ["/catalogue/indexation", "/catalogue/indexation"],
    ["/litiges/avis", "/litiges/avis"],
    ["https://example.com/", "/"],
    ["//example.com/catalogue", "/"],
    ["/catalogue/indexation/idx_telesahel_43ts_2", "/"],
    ["/connexion", "/"],
    ["", "/"],
  ] as const) {
    const answer = await page.request.get(`/rubrique?page=${encodeURIComponent(asked)}`, { maxRedirects: 0 });
    expect(answer.status(), asked).toBe(303);
    // A path, never an address naming a host: behind Fly's proxy, the server's own isn't the browser's.
    expect(answer.headers()["location"], asked).toBe(answered);
  }
  const bare = await page.request.get("/rubrique", { maxRedirects: 0 });
  expect(bare.headers()["location"]).toBe("/");
});

test("while a page loads, its skeleton keeps the tabs' place, with nothing to press", async ({ page, context }) => {
  await signedIn(context, { listStudioIndexingJobs: "wait=5" });
  const going = page.goto("/catalogue/indexation");
  const skeleton = page.locator(".loading");
  await expect(skeleton.locator(".page-tabs .bone.tab")).toHaveCount(7);
  await expect(skeleton.getByRole("link")).toHaveCount(0);
  await expect(skeleton.getByRole("button")).toHaveCount(0);
  await shoot(page, "S02-rubriques-chargement", ["390", "1280"]);
  await going;
  await expect(title(page)).toHaveText(/^Indexation/u);
});
