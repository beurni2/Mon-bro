// S13's pages, under Réglages and Catalogue, against the contract's mock (ai §3, §17; cat §3.1, §13.3; studio
// §10.4; T67, T68; FQ94, FQ95; docs/plans/studio-redesign.md, slices 5b and 7): Usage IA over each of the
// API's periods, by mode and by model as the API counts them, the test adapter apart at no cost, empty, and
// with only the test adapter; Recherches sans résultat, each term with its category and the way to add a
// product for the administration, its pages and its empty state; Catalogue et demande's measures, those that
// stand now and those over a period; who may read each page (admin and finance the usage, admin and support
// the searches, admin the measures), the refusal, the loading, the API not answering, and a search's words,
// a transcript, a budget, a phone and an account planted in the answers never reaching a page (T9, T68).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { PLANTED_USE } from "./ai-fixtures.ts";
import {
  accessible,
  BASE,
  box,
  fact,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
} from "./helpers.ts";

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

const usageTables = (page: Page) => page.getByRole("table", { name: /^Par m/u });
const byMode = (page: Page) => page.getByRole("table", { name: "Par mode", exact: true });
const byModel = (page: Page) => page.getByRole("table", { name: "Par modèle", exact: true });
const rows = (page: Page) => page.getByRole("table").getByRole("rowgroup").nth(1).getByRole("row");

/** The measures, in the page's order, as each table's rows and the test adapter's lines name them. */
const MEASURE_LABELS = [
  "Requêtes",
  "Coût",
  "Erreurs",
  "Réponses rejetées au contrôle",
  "Temps de réponse médian",
  `95${NNBSP}% des réponses en moins de`,
  "Réponses du cache",
  "Jetons entrants",
  "Jetons sortants",
  "Audio transcrit",
];

/** A table's body, a measure a row: its label, then one value a column, as the page writes them. */
const measureRows = (columns: readonly (readonly string[])[]) =>
  MEASURE_LABELS.map(
    (label, index) =>
      new RegExp(
        `^${[label, ...columns.map((values) => values[index] ?? "")]
          .map((cell) => cell.replace(/[$.()]/gu, "\\$&"))
          .join("\\s*")}$`,
        "u",
      ),
  );

const adapter = (page: Page) => page.getByRole("region", { name: "Adaptateur de test" });

test("Usage IA this month: the whole period, then by mode and by model, the test adapter apart (ai §17; T67)", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/usage");
  await expect(title(page)).toHaveText("Usage IA");
  await expect(page.getByText(`Du 1er au 2${NBSP}décembre${NBSP}2026`)).toBeVisible();
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Période" })).toHaveValue("this_month");
  expect(await asked("/v1/studio/ai/usage")).toEqual(["/v1/studio/ai/usage?period=this_month"]);

  const under = `moins de ${USD("0,01")}`;
  await expect(byMode(page).getByRole("columnheader")).toHaveText([
    "Mesure",
    "Toute la période",
    "Trouve-moi ça",
    "Indexation du catalogue",
  ]);
  await expect(byMode(page).getByRole("rowgroup").nth(1).getByRole("row")).toHaveText(
    measureRows([
      [
        `1${NNBSP}355`,
        USD("0,03"),
        "6",
        "2",
        `900${NBSP}ms`,
        `2,5${NBSP}s`,
        `23,64${NNBSP}%`,
        `252${NNBSP}100`,
        `49${NNBSP}600`,
        `41${NBSP}min`,
      ],
      [
        `1${NNBSP}322`,
        USD("0,03"),
        "6",
        "2",
        `950${NBSP}ms`,
        `2,6${NBSP}s`,
        `23,64${NNBSP}%`,
        `248${NNBSP}000`,
        `49${NNBSP}600`,
        `41${NBSP}min`,
      ],
      ["33", under, "0", "0", `120${NBSP}ms`, `300${NBSP}ms`, "Sans objet", `4${NNBSP}100`, "0", `0${NBSP}s`],
    ]),
  );
  await expect(byModel(page).getByRole("columnheader")).toHaveText([
    "Mesure",
    /^@cf\/ibm-granite\/granite-4\.0-h-micro\s*Compréhension · Cloudflare Workers AI$/u,
    /^@cf\/google\/embeddinggemma-2\s*Recherche sémantique · Cloudflare Workers AI$/u,
    /^@cf\/openai\/whisper-large-v3-turbo\s*Transcription vocale · Cloudflare Workers AI$/u,
  ]);
  await expect(byModel(page).getByRole("rowgroup").nth(1).getByRole("row")).toHaveText(
    measureRows([
      [
        `1${NNBSP}240`,
        under,
        "6",
        "2",
        `900${NBSP}ms`,
        `2,4${NBSP}s`,
        `23,64${NNBSP}%`,
        `248${NNBSP}000`,
        `49${NNBSP}600`,
        `0${NBSP}s`,
      ],
      ["33", under, "0", "0", `120${NBSP}ms`, `300${NBSP}ms`, "Sans objet", `4${NNBSP}100`, "0", `0${NBSP}s`],
      ["82", USD("0,02"), "0", "0", `1,8${NBSP}s`, `4,1${NBSP}s`, "Sans objet", "0", "0", `41${NBSP}min`],
    ]),
  );
  // The test adapter: apart from every figure above, no provider called, at no cost, no model name.
  await expect(adapter(page)).toContainText(
    /Aucun fournisseur appelé, aucun coût\s: ses réponses ne sont pas comptées ci-dessus\./u,
  );
  await expect(adapter(page).getByRole("term")).toHaveText(MEASURE_LABELS);
  await expect(adapter(page).getByRole("definition")).toHaveText([
    "40",
    USD("0,00"),
    "0",
    "0",
    `2${NBSP}ms`,
    `4${NBSP}ms`,
    "0",
    "0",
    "0",
    `0${NBSP}s`,
  ]);
  await expect(page.locator("main")).not.toContainText(/\bfake\b/u);
  // US dollars only (FQ95).
  await expect(page.locator("main")).not.toContainText(/F\sCFA|\bfrancs?\b/iu);
  await standsIn(page, "Réglages", { back: "Technique" });
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble");
});

test("Usage IA's tables stay within the page at every width, their figures on one line", async ({ page, context }) => {
  // Four modes, one of them under a cent, the indexing, and three models.
  await open(page, context, "/reglages/ia/usage?periode=last_month", {
    getStudioAiUsage: "example=web-ai-usage-last-month",
  });
  for (const width of [320, 390, 768, 1023, 1024, 1100, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    for (const table of [byMode(page), byModel(page)]) {
      const [inner, main] = await Promise.all([box(table), box(page.locator("main"))]);
      expect(inner.x + inner.width, `${String(width)} points`).toBeLessThanOrEqual(main.x + main.width + 0.5);
    }
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sideways, `${String(width)} points`).toBeLessThanOrEqual(0);
    if (width < 1024) continue;
    // « moins de 0,01 $ US » may take a second line, its amount whole.
    const underCent = page.getByRole("cell", { name: "moins de" });
    expect(await underCent.count()).toBeGreaterThan(0);
    for (const cell of await underCent.all()) {
      const amount = await cell.evaluate((words) => {
        const text = words.firstChild as Text;
        const range = document.createRange();
        range.setStart(text, text.data.indexOf("0,01"));
        range.setEnd(text, text.length);
        return new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size;
      });
      expect(amount, `${String(width)} points`).toBe(1);
    }
    const figure = page.locator("main table tbody td").filter({ hasNotText: "moins de" });
    const lines = await figure.evaluateAll((cells) =>
      cells.map((cell) => {
        const words = document.createRange();
        words.selectNodeContents(cell);
        return new Set([...words.getClientRects()].map((line) => Math.round(line.top))).size;
      }),
    );
    expect(lines.length).toBeGreaterThan(0);
    expect(new Set(lines), `${String(width)} points`).toEqual(new Set([1]));
  }
});

test("Usage IA last month, chosen in the page: every mode, the indexing, and nothing planted reaching it (T68)", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/usage", { getStudioAiUsage: "example=web-ai-usage-last-month" });
  await page.getByRole("combobox", { name: "Période" }).selectOption({ label: "Le mois dernier" });
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/reglages/ia/usage?periode=last_month`);
  // November whole: its end, December's first instant, excluded.
  await expect(page.getByText(`Du 1er au 30${NBSP}novembre${NBSP}2026`)).toBeVisible();
  expect((await asked("/v1/studio/ai/usage")).at(-1)).toBe("/v1/studio/ai/usage?period=last_month");
  await expect(byMode(page).getByRole("columnheader")).toHaveText([
    "Mesure",
    "Toute la période",
    "Trouve-moi ça",
    "Le Prix du Jour",
    "Recherche dans Mes produits",
    "Offre privée",
    "Conditions d’un Plan d’offre",
    "Indexation du catalogue",
  ]);
  const line = (measure: string) =>
    byMode(page)
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: measure, exact: true }) });
  await expect(line("Requêtes").getByRole("cell").first()).toHaveText(`1${NNBSP}736`);
  await expect(line("Coût").getByRole("cell").first()).toHaveText(USD("0,53"));
  await expect(line("Coût").getByRole("cell").nth(2)).toHaveText(`moins de ${USD("0,01")}`);
  await expect(line("Réponses du cache")).toHaveText(
    new RegExp(`23,8${NNBSP}%\\s*0${NNBSP}%\\s*23,07${NNBSP}%\\s*0${NNBSP}%\\s*0${NNBSP}%\\s*Sans objet$`, "u"),
  );
  await expect(line("Audio transcrit")).toContainText(`41${NBSP}min${NBSP}15${NBSP}s`);
  await expect(fact(adapter(page), "Requêtes")).toHaveText("40");
  await nothingPlanted(page);
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble-mois-dernier");
});

test("Usage IA asks the API for the period chosen, and refuses an answer for another one", async ({
  page,
  context,
}) => {
  // The contract's first example counts this month: each other period's answer would be for another one.
  for (const [address, period] of [
    ["today", "today"],
    ["last_7_days", "last_7_days"],
    ["last_month", "last_month"],
    ["yesterday", "this_month"],
  ] as const) {
    await open(page, context, `/reglages/ia/usage?periode=${address}`);
    expect(await asked("/v1/studio/ai/usage")).toEqual([`/v1/studio/ai/usage?period=${period}`]);
    await expect(page.getByRole("combobox", { name: "Période" })).toHaveValue(period);
    if (period === "this_month") {
      await expect(usageTables(page)).toHaveCount(2);
    } else {
      await expect(page.getByRole("alert", { name: "Usage IA indisponible" })).toContainText(
        /Le\sservice\sne\srépond\spas/u,
      );
      await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
        "href",
        `/reglages/ia/usage?periode=${period}`,
      );
      await expect(usageTables(page)).toHaveCount(0);
    }
  }
});

test("Usage IA today with no use: the empty state", async ({ page, context }) => {
  await open(page, context, "/reglages/ia/usage?periode=today", {
    getStudioAiUsage: "example=web-ai-usage-today-none",
  });
  await expect(page.getByRole("region", { name: "Aucune utilisation IA sur cette période" })).toContainText(
    "Aucune requête n’a été enregistrée.",
  );
  await expect(page.getByText(`Aujourd’hui · 2${NBSP}décembre${NBSP}2026`, { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Période" })).toHaveValue("today");
  await expect(usageTables(page)).toHaveCount(0);
  await expect(adapter(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble-vide");
});

test("Usage IA over 7 days with only the test adapter: no provider called, nothing spent", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/usage?periode=last_7_days", {
    getStudioAiUsage: "example=web-ai-usage-7-days-test",
  });
  await expect(page.getByText(`Du 26${NBSP}novembre au 2${NBSP}décembre${NBSP}2026`)).toBeVisible();
  await expect(usageTables(page)).toHaveCount(0);
  // No total stands above it: no "ci-dessus", and its measures in full.
  await expect(adapter(page)).toContainText(
    /Lui seul a répondu sur cette période\s: aucun fournisseur appelé, aucun coût\./u,
  );
  await expect(adapter(page)).not.toContainText("ci-dessus");
  await expect(adapter(page).getByRole("definition")).toHaveText([
    "15",
    USD("0,00"),
    "0",
    "0",
    `3${NBSP}ms`,
    `6${NBSP}ms`,
    "0",
    "0",
    "0",
    `45${NBSP}s`,
  ]);
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble-adaptateur-de-test");
});

test("Recherches sans résultat: this month's terms, and the editor for the administration (FQ94)", async ({
  page,
  context,
}) => {
  await open(page, context, "/catalogue/recherches-sans-resultat");
  await expect(title(page)).toHaveText("Recherches sans résultat");
  await expect(
    page.getByText(
      `Ce que des comptes ont cherché en décembre${NBSP}2026 sans rien trouver de publié, à partir de 3 comptes.`,
    ),
  ).toBeVisible();
  expect(await asked("/v1/studio/ai/unmet-searches")).toEqual(["/v1/studio/ai/unmet-searches"]);
  await expect(page.getByRole("columnheader")).toHaveText([
    "Mot cherché",
    "Catégorie",
    "Recherches",
    "Dernière recherche",
    "Action",
  ]);
  await expect(rows(page)).toHaveText([
    new RegExp(
      `^ventilateur sur pied\\s*Électroménager\\s*7\\s*1er${NBSP}décembre${NBSP}2026\\s*Ajouter un produit`,
      "u",
    ),
    new RegExp(`^chargeur rapide\\s*Électronique\\s*4\\s*1er${NBSP}décembre${NBSP}2026\\s*Ajouter un produit`, "u"),
  ]);
  const add = page.getByRole("link", { name: "Ajouter un produit pour ventilateur sur pied" });
  await expect(add).toHaveAttribute("href", "/catalogue/produits/nouveau?categorie=cat_electromenager");
  await expect(page.getByText("Rien ne s’ajoute tout seul au catalogue.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Pages de la liste" })).toHaveCount(0);
  await standsIn(page, "Catalogue", { back: "Recherches" });
  await accessible(page);
  await shoot(page, "S13-recherches-sans-resultat");
  // Where a product is added, in the category: nothing was created on the way.
  await add.click();
  await expect(page).toHaveURL(`${BASE}/catalogue/produits/nouveau?categorie=cat_electromenager`);
  await expect(title(page)).toHaveText("Ajouter un produit");
  expect((await seenByApi()).filter((seen) => seen.method !== "GET")).toEqual([]);
});

test("Recherches sans résultat with none to show this month", async ({ page, context }) => {
  await open(page, context, "/catalogue/recherches-sans-resultat", { listStudioUnmetSearches: "example=empty" });
  await expect(page.getByRole("region", { name: "Rien à montrer ce mois-ci" })).toContainText("au moins 3 comptes");
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-recherches-sans-resultat-vide");

  // A later page with none left: the first page.
  await page.goto("/catalogue/recherches-sans-resultat?curseur=page-2");
  await expect(page).toHaveURL(`${BASE}/catalogue/recherches-sans-resultat`);
  expect((await asked("/v1/studio/ai/unmet-searches")).at(-2)).toBe("/v1/studio/ai/unmet-searches?cursor=page-2");
  await accessible(page);
});

test("Recherches sans résultat refuses a term that carries digits, an address or a link (T68)", async ({
  page,
  context,
}) => {
  await open(page, context, "/catalogue/recherches-sans-resultat", {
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
  await open(page, context, "/catalogue/recherches-sans-resultat", {
    listStudioUnmetSearches: "example=web-unmet-first-page",
  });
  await expect(rows(page)).toHaveText([
    new RegExp(`^ventilateur sur pied\\s*Ventilateurs\\s*1${NNBSP}204\\s*2${NBSP}décembre${NBSP}2026`, "u"),
    new RegExp(`^pagne wax hollandais\\s*Aucune\\s*3\\s*1er${NBSP}décembre${NBSP}2026`, "u"),
  ]);
  await expect(page.getByRole("link", { name: "Ajouter un produit pour pagne wax hollandais" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouveau",
  );
  await nothingPlanted(page);
  const next = page.getByRole("link", { name: "Page suivante" });
  await expect(next).toHaveAttribute("href", "/catalogue/recherches-sans-resultat?curseur=page-2%2Fafter%2Bwax");
  await resetSeen();
  await next.click();
  await expect(page).toHaveURL(`${BASE}/catalogue/recherches-sans-resultat?curseur=page-2%2Fafter%2Bwax`);
  expect(await asked("/v1/studio/ai/unmet-searches")).toEqual([
    "/v1/studio/ai/unmet-searches?cursor=page-2%2Fafter%2Bwax",
  ]);
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute(
    "href",
    "/catalogue/recherches-sans-resultat",
  );

  // A page's cursor the API no longer takes: the first page.
  await mock(context, { listStudioUnmetSearches: "example=web-unmet-bad-cursor" });
  await resetSeen();
  await page.goto("/catalogue/recherches-sans-resultat?curseur=old-page");
  await expect(page).toHaveURL(`${BASE}/catalogue/recherches-sans-resultat`);
  const paths = await asked("/v1/studio/ai/unmet-searches");
  expect(paths[0]).toBe("/v1/studio/ai/unmet-searches?cursor=old-page");
  expect(paths.at(-1)).toBe("/v1/studio/ai/unmet-searches");
  // Refused without a cursor, the page is unavailable, with its retry.
  await expect(page.getByRole("alert", { name: "Recherches sans résultat indisponibles" })).toContainText(
    "Référence req_web_unmet_cursor",
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/catalogue/recherches-sans-resultat",
  );
});

test("support reads the searches without adding a product; finance the usage alone (FQ94)", async ({
  page,
  context,
}) => {
  await open(page, context, "/catalogue/recherches-sans-resultat", { getStudioOverview: "example=web-support" });
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole("columnheader")).toHaveCount(4);
  await expect(page.getByRole("link", { name: /^Ajouter un produit/u })).toHaveCount(0);
  await standsIn(page, "Catalogue", null);
  await expect(page.getByRole("link", { name: "Usage IA" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Catalogue et demande" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-recherches-sans-resultat-support", ["390", "1280"]);
  await mock(context, { getStudioOverview: "example=web-support", getStudioAiUsage: "code=403, example=FORBIDDEN" });
  await page.goto("/reglages/ia/usage");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Finances." }),
  ).toBeVisible();
  await expect(usageTables(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-ia-vue-d-ensemble-refusee", ["390", "1280"]);

  await open(page, context, "/reglages/ia/usage", { getStudioOverview: "example=web-finance" });
  await expect(title(page)).toHaveText("Usage IA");
  await standsIn(page, "Réglages", { back: "Technique" });
  await expect(page.getByRole("link", { name: "Recherches sans résultat" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Catalogue et demande" })).toHaveCount(0);
  await mock(context, {
    getStudioOverview: "example=web-finance",
    listStudioUnmetSearches: "code=403, example=FORBIDDEN",
  });
  await page.goto("/catalogue/recherches-sans-resultat");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Support." }),
  ).toContainText(/Votre rôle est Finances\. Un administrateur peut vous donner cet accès\./u);
  await mock(context, {
    getStudioOverview: "example=web-finance",
    getStudioCatalogMeasures: "code=403, example=FORBIDDEN",
  });
  await page.goto("/catalogue/demande");
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toBeVisible();
  await accessible(page);
});

test("Catalogue et demande: cat §13.3's measures as the API counts them, and their ways onward", async ({
  page,
  context,
}) => {
  await open(page, context, "/catalogue/demande");
  await expect(title(page)).toHaveText("Catalogue et demande");
  expect(await asked("/v1/studio/catalog-measures")).toEqual(["/v1/studio/catalog-measures?period=this_month"]);
  // What stands now, whatever the period, then what happened over the period chosen.
  const now = page.getByRole("region", { name: "En ce moment" });
  const over = page.getByRole("region", { name: "Ce mois-ci" });
  const period = over.getByRole("combobox", { name: "Période" });
  await expect(period).toHaveValue("this_month");
  await expect(now.getByRole("term")).toHaveText([
    "Produits publiés",
    "Produits exacts en boutique",
    "Propositions en attente",
  ]);
  await expect(fact(now, "Produits publiés")).toHaveText(/^33\s*Produits généraux et produits exacts compris\.$/u);
  await expect(fact(now, "Produits exacts en boutique")).toHaveText(
    /^21\s*Vendus par au moins une boutique active\.$/u,
  );
  await expect(fact(now, "Propositions en attente")).toHaveText(
    /^2\s*La plus ancienne\s: 29\snovembre à 10\sh\s*Voir les propositions$/u,
  );
  await expect(over.getByRole("term")).toHaveText([
    "Recherches sans résultat",
    "Choix dans Mes produits",
    "Doublons fusionnés",
    "Demandes signalées hors sujet",
    "Essais refusés",
  ]);
  await expect(fact(over, "Recherches sans résultat")).toHaveText(
    /^18\s*Rien de publié n’a été trouvé\.\s*Voir celles de ce mois-ci \(3 comptes au moins\)$/u,
  );
  // The contract's own reading: at most, never an exact count.
  await expect(fact(over, "Choix dans Mes produits")).toHaveText(
    /^29 au plus sur 40\s*Ceux qui ont mené à un produit ajouté\.$/u,
  );
  await expect(fact(over, "Doublons fusionnés").locator(".strong")).toHaveText("1");
  await expect(fact(over, "Demandes signalées hors sujet").locator(".strong")).toHaveText("1");
  await expect(fact(over, "Essais refusés").locator(".strong")).toHaveText("3");
  await expect(page.getByRole("link", { name: "Voir celles de ce mois-ci (3 comptes au moins)" })).toHaveAttribute(
    "href",
    "/catalogue/recherches-sans-resultat",
  );
  await expect(page.getByRole("link", { name: "Voir les propositions" })).toHaveAttribute("href", "/catalogue");
  // Counts side by side, never a share Studio would have worked out (T67).
  await expect(page.locator("main")).not.toContainText(/%/u);
  await standsIn(page, "Catalogue", { back: "Recherches" });
  await accessible(page);
  await shoot(page, "S13-catalogue-et-demande");

  await mock(context, { getStudioCatalogMeasures: "example=web-catalog-measures-last-month" });
  await period.selectOption({ label: "Le mois dernier" });
  // Chosen but not yet asked for: the figures still say what they cover.
  await expect(fact(over, "Doublons fusionnés")).toBeVisible();
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/demande?periode=last_month`);
  const last = page.getByRole("region", { name: "Le mois dernier" });
  await expect(last.getByRole("combobox", { name: "Période" })).toHaveValue("last_month");
  await expect(fact(now, "Produits publiés").locator(".strong")).toHaveText(`1${NNBSP}250`);
  await expect(fact(last, "Choix dans Mes produits").locator(".strong")).toHaveText("0 au plus sur 0");
  // None waiting: a zero, and nowhere to go.
  await expect(fact(now, "Propositions en attente")).toHaveText("0");
  await nothingPlanted(page);

  // Today, submissions waiting with no oldest one given: the count and the way to them, no date.
  await mock(context, { getStudioCatalogMeasures: "example=web-catalog-measures-today" });
  await page.goto("/catalogue/demande?periode=today");
  await expect(fact(now, "Propositions en attente")).toHaveText(/^3\s*Voir les propositions$/u);
  await expect(
    fact(page.getByRole("region", { name: "Aujourd’hui" }), "Demandes signalées hors sujet").locator(".strong"),
  ).toHaveText("0");
  await accessible(page);
  await shoot(page, "S13-catalogue-et-demande-aujourd-hui", ["390", "1280"]);
});

test("S13's pages while they load, and the API not answering or refusing the request", async ({ page, context }) => {
  for (const [path, operation, loading, unavailable, retry] of [
    [
      "/reglages/ia/usage",
      "getStudioAiUsage",
      "Chargement de l’usage de l’IA…",
      "Usage IA indisponible",
      "/reglages/ia/usage?periode=this_month",
    ],
    [
      "/catalogue/recherches-sans-resultat",
      "listStudioUnmetSearches",
      "Chargement des recherches sans résultat…",
      "Recherches sans résultat indisponibles",
      "/catalogue/recherches-sans-resultat",
    ],
    [
      "/catalogue/demande",
      "getStudioCatalogMeasures",
      "Chargement des mesures du catalogue…",
      "Mesures du catalogue indisponibles",
      "/catalogue/demande?periode=this_month",
    ],
  ] as const) {
    await open(page, context, "/a-traiter", { [operation]: "wait=5" });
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

test("S13's pages from the keyboard alone: the period, a product to add and the next page", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/usage");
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
  await expect(page).toHaveURL(`${BASE}/reglages/ia/usage?periode=last_month`);
  expect((await asked("/v1/studio/ai/usage")).at(-1)).toBe("/v1/studio/ai/usage?period=last_month");

  await open(page, context, "/catalogue/recherches-sans-resultat", {
    listStudioUnmetSearches: "example=web-unmet-first-page",
  });
  await expect(rows(page)).toHaveCount(2);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  for (const name of [
    "Ajouter un produit pour ventilateur sur pied",
    "Ajouter un produit pour pagne wax hollandais",
    "Page suivante",
  ]) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name })).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE}/catalogue/recherches-sans-resultat?curseur=page-2%2Fafter%2Bwax`);
});
