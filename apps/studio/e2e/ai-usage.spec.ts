// Stage 2A, S13's pages under Marchés against the contract's mock (ai §3, §17; cat §3.1, §13.3; T67,
// T68; FQ94, FQ95; the web lane's Stage 2A plan, slice 3), built while handoff 4's part 2 waits for
// its check, following its F11 to F17 where the contract allows: Usage IA over each of the API's
// periods, row by row as the API counts it, the test adapter's labelled at no cost, empty, and with
// only the test adapter; Recherches sans résultat with the way to the catalog's editor for the
// administration, its pages and its empty state; Catalogue et demande's measures; who may read each
// page (admin and finance the usage, admin and support the searches, admin the measures), the
// refusal, the loading, the API not answering, and a search's words, a transcript, a budget, a phone
// and an account planted in the answers never reaching a page (T9, T68).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { PLANTED_USE } from "./ai-fixtures.ts";
import { accessible, BASE, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const NBSP = "\u00A0";
const NNBSP = "\u202F";
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const USD = (amount: string) => `${amount}${NBSP}$${NBSP}US`;

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
  await page.goto(path);
}

/** Nothing planted in the answers reaches the page's HTML or its server components' payload (T9). */
async function nothingPlanted(page: Page): Promise<void> {
  const html = await page.content();
  for (const planted of Object.values(PLANTED_USE)) expect(html).not.toContain(String(planted));
  // The budget as Studio would group it, too (T8).
  expect(html).not.toContain(`987${NNBSP}654`);
  expect(html).not.toContain("PLANTED");
}

/** The paths Studio's server asked the API, for one of its paths. */
async function asked(prefix: string): Promise<string[]> {
  return (await seenByApi()).filter((seen) => seen.path.startsWith(prefix)).map((seen) => seen.path);
}

const cards = (page: Page) => page.getByRole("region", { name: "Par mode et par modèle" }).getByRole("listitem");
const rows = (page: Page) => page.getByRole("table").getByRole("rowgroup").nth(1).getByRole("row");
const figures = (page: Page) => page.locator("main ul.tiles > li");

/** A card's measures, in the card's order, each value as the page writes it. */
const measures = (values: readonly string[]) =>
  new RegExp(
    [
      "Requêtes",
      "Jetons entrants",
      "Jetons sortants",
      "Transcription",
      "Réponses du cache",
      "Latence médiane",
      "Latence P95",
      "Erreurs",
      "Rejets à la validation",
      "Coût",
    ]
      .map((label, index) => `${label}\\s*${(values[index] ?? "").replace(/[$.]/gu, "\\$&")}`)
      .join("\\s*"),
    "u",
  );

test("Usage IA this month: one card for each row the API counts, the test adapter's last (ai §17; T67)", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/usage-ia");
  await expect(title(page)).toHaveText("Usage IA");
  await expect(page.getByText("Founder Studio · Marchés")).toBeVisible();
  await expect(page.getByText(`Du 1er${NBSP}décembre à 0${NBSP}h jusqu’au 2${NBSP}décembre à 08:40`)).toBeVisible();
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Période" })).toHaveValue("this_month");
  expect(await asked("/v1/studio/ai/usage")).toEqual(["/v1/studio/ai/usage?period=this_month"]);

  await expect(cards(page).getByRole("heading", { level: 3 })).toHaveText([
    "Trouve-moi ça · Compréhension",
    "Trouve-moi ça · Transcription vocale",
    "Indexation du catalogue · Recherche sémantique",
    "Recherche dans Mes produits · Compréhension",
  ]);
  const under = `moins de ${USD("0,01")}`;
  await expect(cards(page).nth(0)).toContainText("Cloudflare Workers AI");
  await expect(cards(page).nth(0)).toContainText("@cf/ibm-granite/granite-4.0-h-micro");
  await expect(cards(page).nth(0)).toContainText(
    measures([
      `1${NNBSP}240`,
      `248${NNBSP}000`,
      `49${NNBSP}600`,
      `0${NBSP}s`,
      "384",
      `900${NBSP}ms`,
      `2,4${NBSP}s`,
      "6",
      "2",
      under,
    ]),
  );
  await expect(cards(page).nth(1)).toContainText("@cf/openai/whisper-large-v3-turbo");
  await expect(cards(page).nth(1)).toContainText(
    measures(["82", "0", "0", `41${NBSP}min`, "0", `1,8${NBSP}s`, `4,1${NBSP}s`, "0", "0", USD("0,02")]),
  );
  await expect(cards(page).nth(2)).toContainText("@cf/google/embeddinggemma-2");
  await expect(cards(page).nth(2)).toContainText(
    measures(["33", `4${NNBSP}100`, "0", `0${NBSP}s`, "0", `120${NBSP}ms`, `300${NBSP}ms`, "0", "0", under]),
  );
  // The test adapter's row: labelled, no provider called, at no cost, and no model name to read.
  const test = cards(page).nth(3);
  await expect(test).toContainText("Adaptateur de test");
  await expect(test).toContainText("Aucun fournisseur appelé, sans coût.");
  await expect(test).not.toContainText(/\bfake\b/u);
  await expect(test).toContainText(
    measures(["40", "0", "0", `0${NBSP}s`, "0", "Non mesurée", "Non mesurée", "0", "0", USD("0,00")]),
  );
  await expect(page.getByRole("status", { name: "Seul l’adaptateur de test a répondu" })).toHaveCount(0);
  // No total, no share Studio would have worked out (T67), and US dollars only (FQ95).
  await expect(page.locator("main")).not.toContainText(/%|[Tt]otal/u);
  await expect(page.locator("main")).not.toContainText(/F\sCFA|\bfrancs?\b/iu);

  // The rail marks the page under Marchés, with S13's other pages beside it.
  await expect(page.getByRole("link", { name: "Usage IA" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Marchés" })).toHaveAttribute("data-section", "true");
  await expect(page.getByRole("link", { name: "Recherches sans résultat" })).toHaveAttribute(
    "href",
    "/marches/recherches-sans-resultat",
  );
  await expect(page.getByRole("link", { name: "Catalogue et demande" })).toHaveAttribute(
    "href",
    "/marches/catalogue-et-demande",
  );
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble");
});

test("Usage IA last month, chosen in the page: every mode, the indexing, and nothing planted reaching it (T68)", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/usage-ia", { getStudioAiUsage: "example=web-ai-usage-last-month" });
  await page.getByRole("combobox", { name: "Période" }).selectOption({ label: "Le mois dernier" });
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/marches/usage-ia?periode=last_month`);
  await expect(
    page.getByText(`Du 1er${NBSP}novembre à 0${NBSP}h jusqu’au 1er${NBSP}décembre à 0${NBSP}h`),
  ).toBeVisible();
  expect((await asked("/v1/studio/ai/usage")).at(-1)).toBe("/v1/studio/ai/usage?period=last_month");
  await expect(cards(page).getByRole("heading", { level: 3 })).toHaveText([
    "Trouve-moi ça · Compréhension",
    "Trouve-moi ça · Transcription vocale",
    "Recherche dans Mes produits · Compréhension",
    "Offre privée · Compréhension",
    "Indexation du catalogue · Recherche sémantique",
    "Recherche dans Mes produits · Compréhension",
  ]);
  await expect(cards(page).nth(1)).toContainText(`41${NBSP}min 15${NBSP}s`);
  await expect(cards(page).nth(0)).toContainText(USD("0,30"));
  await expect(cards(page).nth(5)).toContainText("Aucun fournisseur appelé, sans coût.");
  await nothingPlanted(page);
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble-mois-dernier");
});

test("Usage IA asks the API for the period chosen, and refuses an answer for another one", async ({
  page,
  context,
}) => {
  // The contract's example counts this month: each other period's answer would be for another one.
  for (const [address, period] of [
    ["today", "today"],
    ["last_7_days", "last_7_days"],
    ["last_month", "last_month"],
    ["yesterday", "this_month"],
  ] as const) {
    await open(page, context, `/marches/usage-ia?periode=${address}`);
    expect(await asked("/v1/studio/ai/usage")).toEqual([`/v1/studio/ai/usage?period=${period}`]);
    await expect(page.getByRole("combobox", { name: "Période" })).toHaveValue(period);
    if (period === "this_month") {
      await expect(cards(page)).toHaveCount(4);
    } else {
      await expect(page.getByRole("alert", { name: "Usage IA indisponible" })).toContainText(
        /Le\sservice\sne\srépond\spas/u,
      );
      await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
        "href",
        `/marches/usage-ia?periode=${period}`,
      );
      await expect(cards(page)).toHaveCount(0);
    }
  }
});

test("Usage IA today with no use: the empty state (F13)", async ({ page, context }) => {
  await open(page, context, "/marches/usage-ia?periode=today", { getStudioAiUsage: "example=web-ai-usage-today-none" });
  await expect(page.getByRole("region", { name: "Aucune utilisation de l’IA sur cette période" })).toContainText(
    "Aucun appel ni aucune réponse du cache comptés pour cette période.",
  );
  await expect(page.getByText(`Du 2${NBSP}décembre à 0${NBSP}h jusqu’au 2${NBSP}décembre à 08:40`)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Période" })).toHaveValue("today");
  await expect(cards(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble-vide");
});

test("Usage IA over 7 days with only the test adapter: no provider called, nothing spent", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/usage-ia?periode=last_7_days", {
    getStudioAiUsage: "example=web-ai-usage-7-days-test",
  });
  await expect(page.getByRole("status", { name: "Seul l’adaptateur de test a répondu" })).toContainText(
    "Aucun fournisseur n’a été appelé sur cette période",
  );
  await expect(cards(page)).toHaveCount(2);
  await expect(cards(page).nth(1).getByRole("heading")).toHaveText("Trouve-moi ça · Transcription vocale");
  await expect(cards(page).nth(1)).toContainText("Adaptateur de test");
  await expect(cards(page).nth(1)).toContainText(`45${NBSP}s`);
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble-adaptateur-de-test");
});

test("Recherches sans résultat: this month's terms, and the editor for the administration (FQ94)", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/recherches-sans-resultat");
  await expect(title(page)).toHaveText("Recherches sans résultat");
  await expect(
    page.getByText(
      `Mois de décembre${NBSP}2026 · les termes cherchés par au moins 3 comptes sans rien trouver de publié`,
    ),
  ).toBeVisible();
  expect(await asked("/v1/studio/ai/unmet-searches")).toEqual(["/v1/studio/ai/unmet-searches"]);
  await expect(rows(page)).toHaveText([
    new RegExp(
      `^ventilateur sur pied\\s*Électroménager\\s*7\\s*1er${NBSP}décembre${NBSP}2026\\s*Ouvrir l’éditeur`,
      "u",
    ),
    new RegExp(`^chargeur rapide\\s*Électronique\\s*4\\s*30${NBSP}novembre${NBSP}2026\\s*Ouvrir l’éditeur`, "u"),
  ]);
  const add = page.getByRole("link", { name: `Ouvrir l’éditeur${NBSP}: ventilateur sur pied` });
  await expect(add).toHaveAttribute("href", "/catalogue/produits/nouvelle-famille?categorie=cat_electromenager");
  await expect(page.getByRole("region", { name: "Rien n’est créé depuis une recherche" })).toContainText(
    "par l’administration",
  );
  await expect(page.getByRole("navigation", { name: "Pages des recherches sans résultat" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Recherches sans résultat" })).toHaveAttribute("aria-current", "page");
  await accessible(page);
  await shoot(page, "S13-recherches-sans-resultat");
  // The editor opens on a new family in the category: nothing was created on the way.
  await add.click();
  await expect(page).toHaveURL(`${BASE}/catalogue/produits/nouvelle-famille?categorie=cat_electromenager`);
  expect((await seenByApi()).filter((seen) => seen.method !== "GET")).toEqual([]);
});

test("Recherches sans résultat with none to show this month", async ({ page, context }) => {
  await open(page, context, "/marches/recherches-sans-resultat", { listStudioUnmetSearches: "example=empty" });
  await expect(page.getByRole("region", { name: "Aucune recherche sans résultat à montrer ce mois-ci" })).toContainText(
    "au moins 3 comptes",
  );
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-recherches-sans-resultat-vide");

  // A later page with none left: said so, and the way back to the first.
  await page.goto("/marches/recherches-sans-resultat?curseur=page-2");
  expect((await asked("/v1/studio/ai/unmet-searches")).at(-1)).toBe("/v1/studio/ai/unmet-searches?cursor=page-2");
  await expect(page.getByRole("region", { name: "Aucune autre recherche sans résultat ce mois-ci" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir au début" })).toHaveAttribute(
    "href",
    "/marches/recherches-sans-resultat",
  );
  await accessible(page);
});

test("Recherches sans résultat refuses a term that carries digits, an address or a link (T68)", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/recherches-sans-resultat", {
    listStudioUnmetSearches: "example=web-unmet-term-digits",
  });
  await expect(page.getByRole("alert", { name: "Recherches sans résultat indisponibles" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  expect(await page.content()).not.toContain("70 12");
  await accessible(page);
});

test("Recherches sans résultat over pages, a term with no category, nothing planted reaching it (T68)", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/recherches-sans-resultat", {
    listStudioUnmetSearches: "example=web-unmet-first-page",
  });
  await expect(rows(page)).toHaveText([
    new RegExp(`^ventilateur sur pied\\s*Ventilateurs\\s*1${NNBSP}204\\s*2${NBSP}décembre${NBSP}2026`, "u"),
    new RegExp(`^pagne wax hollandais\\s*Sans catégorie\\s*3\\s*1er${NBSP}décembre${NBSP}2026`, "u"),
  ]);
  await expect(page.getByRole("link", { name: `Ouvrir l’éditeur${NBSP}: pagne wax hollandais` })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-famille",
  );
  await nothingPlanted(page);
  const next = page.getByRole("link", { name: "Recherches suivantes" });
  await expect(next).toHaveAttribute("href", "/marches/recherches-sans-resultat?curseur=page-2%2Fafter%2Bwax");
  await resetSeen();
  await next.click();
  await expect(page).toHaveURL(`${BASE}/marches/recherches-sans-resultat?curseur=page-2%2Fafter%2Bwax`);
  expect(await asked("/v1/studio/ai/unmet-searches")).toEqual([
    "/v1/studio/ai/unmet-searches?cursor=page-2%2Fafter%2Bwax",
  ]);
  await expect(page.getByRole("link", { name: "Revenir au début" })).toHaveAttribute(
    "href",
    "/marches/recherches-sans-resultat",
  );

  // A page's cursor the API no longer takes: the first page.
  await mock(context, { listStudioUnmetSearches: "example=web-unmet-bad-cursor" });
  await resetSeen();
  await page.goto("/marches/recherches-sans-resultat?curseur=old-page");
  await expect(page).toHaveURL(`${BASE}/marches/recherches-sans-resultat`);
  const paths = await asked("/v1/studio/ai/unmet-searches");
  expect(paths[0]).toBe("/v1/studio/ai/unmet-searches?cursor=old-page");
  expect(paths.at(-1)).toBe("/v1/studio/ai/unmet-searches");
  // Refused without a cursor, the page is unavailable, with its retry.
  await expect(page.getByRole("alert", { name: "Recherches sans résultat indisponibles" })).toContainText(
    "Référence req_web_unmet_cursor",
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/marches/recherches-sans-resultat",
  );
});

test("support reads the searches without the editor; finance the usage alone (FQ94)", async ({ page, context }) => {
  await open(page, context, "/marches/recherches-sans-resultat", { getStudioOverview: "example=web-support" });
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole("columnheader", { name: "Catalogue" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Ouvrir l’éditeur/u })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Rien n’est créé depuis une recherche" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Recherches sans résultat" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Usage IA" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Catalogue et demande" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-recherches-sans-resultat-support", ["390", "1280"]);
  await mock(context, { getStudioOverview: "example=web-support", getStudioAiUsage: "code=403, example=FORBIDDEN" });
  await page.goto("/marches/usage-ia");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Finances." }),
  ).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble-refusee", ["390", "1280"]);

  await open(page, context, "/marches/usage-ia", { getStudioOverview: "example=web-finance" });
  await expect(title(page)).toHaveText("Usage IA");
  await expect(page.getByRole("link", { name: "Usage IA" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Recherches sans résultat" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Catalogue et demande" })).toHaveCount(0);
  await mock(context, {
    getStudioOverview: "example=web-finance",
    listStudioUnmetSearches: "code=403, example=FORBIDDEN",
  });
  await page.goto("/marches/recherches-sans-resultat");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Support." }),
  ).toContainText(/Votre\srôle\sFinances\sne\spermet\spas\sd’ouvrir\scet\sécran\./u);
  await mock(context, {
    getStudioOverview: "example=web-finance",
    getStudioCatalogMeasures: "code=403, example=FORBIDDEN",
  });
  await page.goto("/marches/catalogue-et-demande");
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toBeVisible();
  await accessible(page);
});

test("Catalogue et demande: cat §13.3's measures as the API counts them, and their ways onward", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/catalogue-et-demande");
  await expect(title(page)).toHaveText("Catalogue et demande");
  await expect(page.locator(".page-head").getByText("Ce mois-ci", { exact: true })).toBeVisible();
  expect(await asked("/v1/studio/catalog-measures")).toEqual(["/v1/studio/catalog-measures?period=this_month"]);
  await expect(figures(page)).toHaveText([
    /^Entrées publiées\s*33\s*Familles et variantes publiées/u,
    /^Variantes enregistrées\s*21\s*Variantes publiées qu’au moins une boutique active a enregistrées\.$/u,
    /^Sélections terminées\s*29 sur 40\s*Sessions de Mes produits/u,
    /^Recherches sans résultat\s*18\s*Recherches de la période qui n’ont rien trouvé de publié\.\s*Voir les termes de ce mois-ci$/u,
    new RegExp(
      `^Propositions en attente\\s*2\\s*La plus ancienne${NBSP}: 29${NBSP}novembre à 10${NBSP}h\\s*Ouvrir les propositions$`,
      "u",
    ),
    /^Doublons fusionnés\s*1\s*/u,
    /^Demandes signalées hors sujet\s*1\s*/u,
    /^Tentatives d’éligibilité refusées\s*3\s*/u,
  ]);
  await expect(page.getByRole("link", { name: "Voir les termes de ce mois-ci" })).toHaveAttribute(
    "href",
    "/marches/recherches-sans-resultat",
  );
  await expect(page.getByRole("link", { name: "Ouvrir les propositions" })).toHaveAttribute("href", "/catalogue");
  // Counts side by side, never a share Studio would have worked out (T67).
  await expect(page.locator("main")).not.toContainText(/%/u);
  await expect(page.getByRole("link", { name: "Catalogue et demande" })).toHaveAttribute("aria-current", "page");
  await accessible(page);
  await shoot(page, "S13-catalogue-et-demande");

  await mock(context, { getStudioCatalogMeasures: "example=web-catalog-measures-last-month" });
  await page.getByRole("combobox", { name: "Période" }).selectOption({ label: "Le mois dernier" });
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/marches/catalogue-et-demande?periode=last_month`);
  await expect(page.locator(".page-head").getByText("Le mois dernier", { exact: true })).toBeVisible();
  await expect(figures(page).nth(0)).toContainText(`1${NNBSP}250`);
  await expect(figures(page).nth(2)).toContainText("0 sur 0");
  await expect(figures(page).nth(4)).toContainText("Aucune proposition en attente.");
  await expect(page.getByRole("link", { name: "Ouvrir les propositions" })).toHaveCount(0);
  await nothingPlanted(page);

  // Today, submissions waiting with no oldest one given: the count and the way to them, no date and
  // never "none waiting".
  await mock(context, { getStudioCatalogMeasures: "example=web-catalog-measures-today" });
  await page.goto("/marches/catalogue-et-demande?periode=today");
  await expect(figures(page).nth(4)).toHaveText(/^Propositions en attente\s*3\s*Ouvrir les propositions$/u);
  await expect(page.getByText("Aucune proposition en attente.")).toHaveCount(0);
  await expect(page.getByText(/La plus ancienne/u)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ouvrir les propositions" })).toHaveAttribute("href", "/catalogue");
  await accessible(page);
});

test("S13's pages while they load, and the API not answering or refusing the request", async ({ page, context }) => {
  for (const [path, operation, loading, unavailable, retry] of [
    [
      "/marches/usage-ia",
      "getStudioAiUsage",
      "Chargement de l’usage de l’IA…",
      "Usage IA indisponible",
      "/marches/usage-ia?periode=this_month",
    ],
    [
      "/marches/recherches-sans-resultat",
      "listStudioUnmetSearches",
      "Chargement des recherches sans résultat…",
      "Recherches sans résultat indisponibles",
      "/marches/recherches-sans-resultat",
    ],
    [
      "/marches/catalogue-et-demande",
      "getStudioCatalogMeasures",
      "Chargement des mesures du catalogue…",
      "Mesures du catalogue indisponibles",
      "/marches/catalogue-et-demande?periode=this_month",
    ],
  ] as const) {
    await open(page, context, "/", { [operation]: "wait=5" });
    const going = page.goto(path);
    await expect(page.getByRole("status").filter({ hasText: loading })).toBeAttached();
    await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
    if (operation === "getStudioAiUsage") await shoot(page, "S13-ia-vue-d-ensemble-chargement", ["390", "1280"]);
    await going;
    await mock(context, { [operation]: "code=502" });
    await page.goto(path);
    await expect(page.getByRole("alert", { name: unavailable })).toContainText(/Le\sservice\sne\srépond\spas/u);
    await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", retry);
    await mock(context, { [operation]: "code=422, example=INVALID_REQUEST" });
    await page.goto(path);
    await expect(page.getByRole("alert", { name: unavailable })).toContainText(/La\sdemande\sn’a\spas\sabouti/u);
    await expect(page.getByRole("alert", { name: unavailable })).toContainText(/Référence\sreq_/u);
    await accessible(page);
  }
  await shoot(page, "S13-catalogue-et-demande-indisponible", ["390", "1280"]);
});

test("S13's pages from the keyboard alone: the period, the editor's links and the next page", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/usage-ia");
  await expect(title(page)).toHaveText("Usage IA");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  const period = page.getByRole("combobox", { name: "Période" });
  await expect(period).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(period).toHaveValue("last_month");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Afficher" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE}/marches/usage-ia?periode=last_month`);
  expect((await asked("/v1/studio/ai/usage")).at(-1)).toBe("/v1/studio/ai/usage?period=last_month");

  await open(page, context, "/marches/recherches-sans-resultat", {
    listStudioUnmetSearches: "example=web-unmet-first-page",
  });
  await expect(rows(page)).toHaveCount(2);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  for (const name of [
    `Ouvrir l’éditeur${NBSP}: ventilateur sur pied`,
    `Ouvrir l’éditeur${NBSP}: pagne wax hollandais`,
    "Recherches suivantes",
  ]) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name })).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE}/marches/recherches-sans-resultat?curseur=page-2%2Fafter%2Bwax`);
});
