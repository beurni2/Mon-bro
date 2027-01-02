// Studio's frame against the contract's mock (studio §3, §4; docs/plans/studio-redesign.md, section 3):
// the menu's areas, the pages of an area above a list's title, the way back on a page below one, the
// drawer and the pages' list on a phone, the short lists, and every address Studio had before its
// redesign. Each page for the roles that may read it (src/areas.ts; its own test checks every role).
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { OLD_ADDRESSES } from "../src/old-addresses.ts";
import {
  accessible,
  BASE,
  box,
  inPlace,
  menu,
  mock,
  pagesOf,
  plant,
  resetSeen,
  shoot,
  standsIn,
  studioSession,
  tabThroughFrame,
  wayBack,
} from "./helpers.ts";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const drawer = (page: Page) => page.getByRole("dialog", { name: "Menu" });
const openMenu = (page: Page) => page.getByRole("button", { name: "Menu", exact: true });

const JOB = "/reglages/ia/indexation/idx_telesahel_43ts_2";
const FAILED_JOB = { getStudioIndexingJob: "example=web-indexing-job-failed" } as const;
const ADMIN_AREAS = ["À traiter", "Catalogue", "Boutiques", "Assistance", "Finances", "Réglages"];
const SUPPORT_AREAS = ADMIN_AREAS.filter((area) => area !== "Finances");
const CATALOG_PAGES = ["Propositions", "Produits", "Catégories", "Types de boutique", "Recherches"];

test("the menu holds the areas, and an area's pages stand above its lists' titles", async ({ page, context }) => {
  await signedIn(context);
  await page.goto("/catalogue/produits");
  await expect(title(page)).toHaveText("Produits");
  await expect(menu(page).getByRole("link")).toHaveText(ADMIN_AREAS);
  await standsIn(page, "Catalogue", { tab: "Produits" });
  const pages = pagesOf(page, "Catalogue");
  await expect(pages.getByRole("link")).toHaveText(CATALOG_PAGES);
  await expect(pages.getByRole("link", { name: "Produits" })).toHaveAttribute("aria-current", "page");
  // The area's own link leads to its first page: this one is under it.
  await expect(menu(page).getByRole("link", { name: "Catalogue" })).toHaveAttribute("aria-current", "true");
  // Marked by a bar and its weight, never by colour alone (T49); the same for the area in the menu.
  const marked = (link: Locator, side: "Bottom" | "Left") =>
    link.evaluate((e, s) => {
      const style = getComputedStyle(e);
      return {
        bar: style.getPropertyValue(`border-${s.toLowerCase()}-width`),
        colour: style.getPropertyValue(`border-${s.toLowerCase()}-color`),
        weight: style.fontWeight,
      };
    }, side);
  const [forest, clear] = ["rgb(20, 83, 60)", "rgba(0, 0, 0, 0)"];
  const [tab, other] = [
    pages.getByRole("link", { name: "Produits" }),
    pages.getByRole("link", { name: "Types de boutique" }),
  ];
  expect(await marked(tab, "Bottom")).toEqual({ bar: "3px", colour: forest, weight: "700" });
  expect(await marked(other, "Bottom")).toEqual({ bar: "3px", colour: clear, weight: "400" });
  const [here, elsewhere] = [
    menu(page).getByRole("link", { name: "Catalogue" }),
    menu(page).getByRole("link", { name: "Boutiques" }),
  ];
  expect(await marked(here, "Left")).toEqual({ bar: "3px", colour: forest, weight: "700" });
  expect(await marked(elsewhere, "Left")).toEqual({ bar: "3px", colour: clear, weight: "400" });
  for (const link of await pages.getByRole("link").all()) expect((await box(link)).height).toBeGreaterThanOrEqual(48);
  // The pages come right above the title, the menu beside both, Réglages last and apart (§4.2).
  const [tabs, heading, side] = [await box(pages), await box(title(page)), await box(menu(page))];
  expect(tabs.y + tabs.height).toBeLessThanOrEqual(heading.y);
  expect(side.x + side.width).toBeLessThan(heading.x);
  const [assistance, settings] = [
    await box(menu(page).getByRole("link", { name: "Assistance" })),
    await box(menu(page).getByRole("link", { name: "Réglages" })),
  ];
  expect(settings.y - (assistance.y + assistance.height)).toBeGreaterThan(8);
  await accessible(page);
  await shoot(page, "S02-pages-du-catalogue");

  await page.goto("/boutiques");
  await expect(title(page)).toHaveText("Boutiques");
  await standsIn(page, "Boutiques", { tab: "Boutiques" });
  // An area with one page has nothing above its title.
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
  await standsIn(page, "À traiter", null);
  await expect(menu(page).getByRole("link", { name: "À traiter" })).toHaveAttribute("aria-current", "page");
});

test("an area's own address opens its first page", async ({ page, context }) => {
  await signedIn(context, {
    listStudioSupportCases: "example=web-cases-queue",
    listStudioIntentReports: "example=queue",
  });
  for (const [asked, opened, area, tab] of [
    ["/assistance", "/assistance/dossiers", "Assistance", "Dossiers"],
    ["/assistance/signalements", "/assistance/signalements/demandes", "Assistance", "Signalements"],
    ["/assistance/marche", "/assistance/marche/prix-du-jour", "Assistance", "Activité du marché"],
    ["/finances", "/finances/paiements", "Finances", "Paiements"],
    ["/reglages", "/reglages/localites", "Réglages", "Localités et zones"],
  ] as const) {
    await page.goto(asked);
    await expect(page).toHaveURL(`${BASE}${opened}`);
    await standsIn(page, area, { tab });
  }
});

test("a page below a list leads back to it, and a short list's pages lead back to the short list", async ({
  page,
  context,
}) => {
  await signedIn(context, { ...FAILED_JOB, listStudioIndexingJobs: "example=web-indexing-first-page" });
  await page.goto(JOB);
  await expect(title(page)).toHaveText("Télésahel 43TS · 43 pouces");
  await standsIn(page, "Réglages", { back: "Indexation" });
  const [back, heading] = [await box(wayBack(page)), await box(title(page))];
  expect(back.y + back.height).toBeLessThanOrEqual(heading.y);
  expect(back.height).toBeGreaterThanOrEqual(48);
  await wayBack(page).click();
  await expect(page).toHaveURL(`${BASE}/reglages/ia/indexation`);
  await standsIn(page, "Réglages", { back: "Technique" });
  await wayBack(page).click();
  await expect(page).toHaveURL(`${BASE}/reglages/ia`);
  await expect(title(page)).toHaveText("Technique");
  await standsIn(page, "Réglages", { tab: "Technique" });
  await expect(page.locator("main").getByRole("link")).toHaveText([
    "Travail automatique",
    "Budget IA",
    "Usage IA",
    "Indexation",
    "Modèles et consignes",
  ]);
  await accessible(page);
  await shoot(page, "S14-ia-et-operations");

  await page.goto("/catalogue/recherche");
  await expect(title(page)).toHaveText("Recherches");
  await standsIn(page, "Catalogue", { tab: "Recherches" });
  await expect(page.locator("main").getByRole("listitem")).toHaveText([
    /^Mots des acheteurs\s*Les mots/u,
    /^Recherches sans résultat\s*Ce qui a/u,
    /^Catalogue et demande\s*Ce que/u,
  ]);
  await accessible(page);
  await shoot(page, "S02-recherche-et-indexation");
});

test("a role that reads none of a short list's pages is told every role that opens one", async ({ page, context }) => {
  await signedIn(context, { getStudioOverview: "example=web-support" });
  await page.goto("/reglages/ia");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Finances." }),
  ).toBeVisible();
  await mock(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/catalogue/recherche");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Support." }),
  ).toBeVisible();
});

test("a frame whose operator isn't known yet asks again at the next link, whatever page opened first", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "code=502" });
  await page.goto("/boutiques");
  await expect(title(page)).toHaveText("Boutiques");
  await expect(page.getByText("Environnement dev", { exact: true })).toHaveCount(0);
  await mock(context, { getStudioOverview: "example=web-support" });
  await menu(page).getByRole("link", { name: "Réglages" }).click();
  await expect(title(page)).toHaveText("Localités et zones");
  await expect(page.getByText("Environnement dev", { exact: true })).toBeVisible();
  await expect(page.locator(".bar-viewer").getByText("Ben · Support", { exact: true })).toBeVisible();
  await standsIn(page, "Réglages", null);
});

test("a decision is offered while the operator's roles are unknown, never said to be an administrator's (T6)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioOverview: "code=502",
    getStudioSupportCase: "example=web-case-held",
    getStudioReviewReport: "example=open",
    getStudioMessageReport: "example=open",
    getStudioDetailsReport: "example=open",
    getStudioIntent: "example=web-intent",
    getStudioPriceCheck: "example=web-check",
    getStudioPayment: "example=no_answer",
    getStudioRefund: "example=late",
    getStudioPayout: "example=to_verify",
    getStudioDifference: "example=amount",
  });
  for (const [path, heading, offered] of [
    ["/assistance/dossiers/cas_debby_a", "Problème au retrait", "Résoudre le dossier"],
    ["/assistance/signalements/avis/rpt_rev_awa_b", "Examiner un avis signalé", "Vérifier la décision"],
    ["/assistance/signalements/messages/rpt_msg_awa_r", "Examiner un message signalé", "Vérifier la décision"],
    ["/assistance/signalements/details/rpt_details_wend_riz", "Examiner des détails signalés", "Vérifier la décision"],
    ["/assistance/signalements/demandes/int_tv43_r", "Examiner une demande signalée", "Préparer le retrait"],
    [
      "/assistance/marche/prix-du-jour/chk_wend_riz_25kg",
      "Riz parfumé Marque du Marché · sac de 25 kg",
      "Vérifier avant d’enregistrer",
    ],
    ["/finances/paiements/pay_debby_riz", "Paiement P7QM-4TXD", "Vérifier le statut"],
    ["/finances/remboursements/ref_debby_huile", "Remboursement K6RM-2XBT", "Vérifier le statut"],
    ["/finances/versements/pyo_a_1209", "Versement Z3HK-9QLD", "Vérifier le statut"],
    ["/finances/differences/dif_ventilateur", "Différence K2DP-8XHT", "Vérifier le statut"],
  ] as const) {
    await page.goto(path);
    await expect(title(page)).toHaveText(heading);
    await expect(page.locator("main").locator("button, summary").filter({ hasText: offered })).toBeVisible();
    await expect(page.getByText("Seul un administrateur")).toHaveCount(0);
  }
});

test("Signalements is one page, with a choice between the five types", async ({ page, context }) => {
  await signedIn(context, {
    listStudioIntentReports: "example=queue",
    listStudioReviewReports: "example=one",
    listStudioMessageReports: "example=one",
  });
  await page.goto("/assistance/signalements/avis");
  await standsIn(page, "Assistance", { tab: "Signalements" });
  const types = page.getByRole("navigation", { name: "Type de signalement" });
  await expect(types.getByRole("link")).toHaveText(["Demandes", "Avis", "Messages", "Détails", "Plans d’achat"]);
  await expect(types.locator("[aria-current]")).toHaveText(["Avis"]);
  await types.getByRole("link", { name: "Messages" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/messages`);
  await expect(types.locator("[aria-current]")).toHaveText(["Messages"]);
  await standsIn(page, "Assistance", { tab: "Signalements" });
  await accessible(page);
});

test("each role sees only the areas and the pages it may read", async ({ page, context }) => {
  // Finance reads the payments, the dossiers about money, the shops' Plans d'offre, and the AI's budget and use:
  // no other page of Assistance beside the two, nor of Réglages.
  await signedIn(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
  await expect(menu(page).getByRole("link")).toHaveText(["À traiter", "Assistance", "Finances", "Réglages"]);
  await page.goto("/assistance/marche/plans-offre");
  await standsIn(page, "Assistance", { tab: "Activité du marché" });
  await expect(page.getByRole("navigation", { name: "Pages · Assistance" }).getByRole("link")).toHaveText([
    "Dossiers",
    "Activité du marché",
  ]);
  await menu(page).getByRole("link", { name: "Réglages" }).click();
  await expect(page).toHaveURL(`${BASE}/reglages/ia`);
  await standsIn(page, "Réglages", null);
  await expect(page.locator("main").getByRole("link")).toHaveText(["Budget IA", "Usage IA"]);
  // A page it can't read: refused, with a way back of its own and nothing above the title.
  await page.goto("/assistance/comptes");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("navigation", { name: /^Pages · /u })).toHaveCount(0);
  await expect(wayBack(page)).toHaveCount(0);

  // Support: no product's page, but the searches that found nothing.
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    listStudioSupportCases: "example=web-cases-queue",
  });
  await page.goto("/assistance/dossiers");
  await expect(menu(page).getByRole("link")).toHaveText(SUPPORT_AREAS);
  await expect(menu(page).getByRole("link", { name: "Catalogue" })).toHaveAttribute(
    "href",
    "/catalogue/recherches-sans-resultat",
  );
  await expect(pagesOf(page, "Assistance").getByRole("link")).toHaveText([
    "Dossiers",
    "Signalements",
    "Comptes",
    "Activité du marché",
  ]);
  await page.goto("/catalogue/recherches-sans-resultat");
  await standsIn(page, "Catalogue", null);
  await page.goto("/reglages");
  await expect(page).toHaveURL(`${BASE}/reglages/localites`);
  await standsIn(page, "Réglages", null);
  await mock(context, {
    getStudioOverview: "example=web-support",
    listStudioCatalogSubmissions: "code=403, example=FORBIDDEN",
  });
  await page.goto("/catalogue");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("navigation", { name: /^Pages · /u })).toHaveCount(0);
});

test("the menu keeps its words from 768 points, and folds behind Menu below", async ({ page, context }) => {
  await signedIn(context);
  await page.goto("/catalogue/produits");
  await inPlace(page);
  for (const width of [1440, 1024, 1023, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(menu(page).getByRole("link")).toHaveText(ADMIN_AREAS);
    await expect(pagesOf(page, "Catalogue").getByRole("link")).toHaveText(CATALOG_PAGES);
    await expect(openMenu(page)).toBeHidden();
    const lead = await box(menu(page).getByRole("link", { name: "Assistance" }));
    expect(lead.height, String(width)).toBeGreaterThanOrEqual(48);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 767, height: 800 });
  await expect(menu(page)).toHaveCount(0);
  await expect(openMenu(page)).toBeVisible();
  await expect(page.locator(".tabs")).toBeHidden();
  await expect(page.locator(".tabs-narrow summary")).toHaveText("Catalogue · Produits");
});

test("below 768 points, Menu opens the areas over the page, and every way out gives the page back", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "example=pilot" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
  await expect(page.getByText("Ben · Administration et Finances").filter({ visible: true })).toHaveCount(0);
  await openMenu(page).click();
  await expect(drawer(page)).toBeVisible();
  await expect(menu(page).getByRole("link")).toHaveText(ADMIN_AREAS);
  await expect(drawer(page).getByText("Ben · Administration et Finances", { exact: true })).toBeVisible();
  const leave = drawer(page).getByRole("button", { name: "Se déconnecter" });
  for (const target of [openMenu(page), drawer(page).getByRole("button", { name: "Fermer" }), leave]) {
    expect((await box(target)).height).toBeGreaterThanOrEqual(48);
  }
  await accessible(page);
  await shoot(page, "S01-bureau-menu-ouvert", ["390", "320", "390-200"]);
  // shoot leaves the window wide, where the drawer closes by itself.
  await expect(drawer(page)).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });

  // The focus goes in, stays in, and comes back to "Menu".
  await openMenu(page).click();
  const inside = () => page.evaluate(() => document.activeElement?.closest("dialog") !== null);
  for (let press = 0; press < 9; press += 1) {
    // Past the last control the focus may rest on the page itself, never on what's behind the drawer.
    const behind = await page.evaluate(
      () => document.activeElement !== document.body && document.activeElement?.closest("dialog") === null,
    );
    expect(behind, `after ${String(press)} presses of Tab`).toBe(false);
    await page.keyboard.press("Tab");
  }
  await menu(page).getByRole("link", { name: "Boutiques" }).focus();
  expect(await inside()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeHidden();
  await expect(openMenu(page)).toBeFocused();
  // Fermer, and a press beside the drawer.
  await openMenu(page).click();
  await drawer(page).getByRole("button", { name: "Fermer" }).click();
  await expect(drawer(page)).toBeHidden();
  await openMenu(page).click();
  await page.mouse.click(385, 600);
  await expect(drawer(page)).toBeHidden();
  // An area opens and the drawer closes.
  await openMenu(page).click();
  await menu(page).getByRole("link", { name: "Boutiques" }).click();
  await expect(page).toHaveURL(`${BASE}/boutiques`);
  await expect(drawer(page)).toBeHidden();
  await expect(title(page)).toHaveText("Boutiques");
});

test.describe("on a phone, before the page's scripts run", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => route.abort());
  });

  test("the page's name opens the list of the area's pages", async ({ page, context }) => {
    await signedIn(context, {
      listStudioSupportCases: "example=web-cases-queue",
      searchStudioAccounts: "example=none",
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/assistance/dossiers");
    await expect(title(page)).toHaveText("Dossiers d’assistance");
    await expect(pagesOf(page, "Assistance")).toHaveCount(0);
    const shown = page.locator(".tabs-narrow summary");
    await expect(shown).toHaveText("Assistance · Dossiers");
    expect((await box(shown)).height).toBeGreaterThanOrEqual(48);
    await shown.click();
    await expect(pagesOf(page, "Assistance").getByRole("link")).toHaveText([
      "Dossiers",
      "Signalements",
      "Comptes",
      "Activité du marché",
    ]);
    await expect(pagesOf(page, "Assistance").locator("[aria-current]")).toHaveText(["Dossiers"]);
    await accessible(page);
    await shoot(page, "S04-pages-de-l-assistance", ["390", "320", "390-200"]);
    await page.setViewportSize({ width: 390, height: 844 });
    await pagesOf(page, "Assistance").getByRole("link", { name: "Comptes" }).click();
    await expect(page).toHaveURL(`${BASE}/assistance/comptes`);
    await expect(page.locator(".tabs-narrow summary")).toHaveText("Assistance · Comptes");
    await expect(pagesOf(page, "Assistance")).toHaveCount(0);
  });
});

test("the frame from the keyboard: the skip link, the areas, the way out, the pages, then the page", async ({
  page,
  context,
}) => {
  await signedIn(context, {});
  await page.goto("/catalogue/recherche");
  await expect(title(page)).toHaveText("Recherches");
  await standsIn(page, "Catalogue", { tab: "Recherches" });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await tabThroughFrame(page);
  for (const name of CATALOG_PAGES) {
    await page.keyboard.press("Tab");
    await expect(pagesOf(page, "Catalogue").getByRole("link", { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(page.locator("main").getByRole("link", { name: "Mots des acheteurs", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE}/catalogue/vocabulaire`);
  // The skip link passes the menu, the header and the way back.
  await page.goto("/catalogue/recherche");
  // Its content is there: while the page is still its skeleton, there's nothing in it to reach.
  await expect(title(page)).toHaveText("Recherches");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.locator("main").getByRole("link", { name: "Mots des acheteurs", exact: true })).toBeFocused();
});

test("every address Studio had leads to its new one, with its id and its filters", async ({ page, context }) => {
  await signedIn(context, FAILED_JOB);
  const asked = OLD_ADDRESSES.map(({ source, destination, has }) => ({
    source: source.replace("/:path*", "/un-id"),
    destination: destination.replace("/:path*", "/un-id"),
    // A rule for one query alone is asked with it.
    query: (has ?? []).map(({ key }) => `&${key}=awa`).join(""),
  }));
  for (const { source, destination, query = "" } of [
    ...asked,
    // A list's own address, where the pattern also covers what is below it.
    { source: "/litiges/dossiers", destination: "/assistance/dossiers" },
    { source: "/geographie", destination: "/reglages/localites" },
    { source: "/parametres/interrupteurs", destination: "/reglages/fonctions" },
  ]) {
    const kept = `?etat=en-echec&curseur=page-2%2Fafter${query}`;
    const answer = await page.request.get(`${source}${kept}`, { maxRedirects: 0 });
    // Never remembered by the browser, and never a host other than Studio's own.
    expect(answer.status(), source).toBe(307);
    expect(answer.headers()["location"], source).toBe(`${destination}${kept}`);
  }
  // Signed out, the old address asks for the sign-in like any page.
  await context.clearCookies();
  await page.goto("/litiges/dossiers/case_7hq2");
  await expect(page).toHaveURL(`${BASE}/connexion`);
});
