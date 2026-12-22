// Stage 2A, S13's pages under Marchés against the contract's mock (ai §3, §17; cat §3.1, §13.3; T67,
// T68; FQ94, FQ95; the web lane's Stage 2A plan, slice 3), built from handoff 4's part 2 (F11 to F17)
// where the contract allows (slice 6.2b): Usage IA over each of the API's periods, chosen at the
// title's right, its summary and its tables by mode and by model as the API counts them, one under the
// other (F12's cards on a phone), the test adapter apart at no cost, empty, and with only the test
// adapter; Recherches sans résultat by category and term with the way to the catalog's editor for the
// administration (F15's cards on a phone), its pages and its empty state; Catalogue et demande's
// measures and their note under them; who may read each page (admin and finance the usage, admin and
// support the searches, admin the measures), the refusal, the loading, the API not answering, and a
// search's words, a transcript, a budget, a phone and an account planted in the answers never reaching
// a page (T9, T68).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { PLANTED_USE } from "./ai-fixtures.ts";
import { accessible, BASE, box, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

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

/** A shown element's box; the test fails where it has none. */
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

const usageTables = (page: Page) => page.locator("main table.usage-wide");
const byMode = (page: Page) => page.getByRole("table", { name: /par mode/u });
const byModel = (page: Page) => page.getByRole("table", { name: /par modèle/u });
const rows = (page: Page) => page.getByRole("table").getByRole("rowgroup").nth(1).getByRole("row");
const figures = (page: Page) => page.locator("main ul.tiles > li");

/** F11's measures, in its order, as each table's rows and each card's lines name them. */
const MEASURE_LABELS = [
  "Requêtes",
  "Jetons entrants",
  "Jetons sortants",
  "Transcription",
  "Cache",
  "Latence médiane",
  "Latence P95",
  "Erreurs",
  "Rejets de politique",
  "Coût",
] as const;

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

/** A card's measures, in its order, each value as the page writes it. */
const measures = (values: readonly string[], labels: readonly string[] = MEASURE_LABELS) =>
  new RegExp(
    labels.map((label, index) => `${label}\\s*${(values[index] ?? "").replace(/[$.()]/gu, "\\$&")}`).join("\\s*"),
    "u",
  );

/** The test adapter's measures under its head, which says its requests and cost. */
const TEST_LABELS = MEASURE_LABELS.filter((label) => label !== "Requêtes" && label !== "Coût");

test("Usage IA this month: F11's summary, its tables by mode and by model, the test adapter apart (ai §17; T67)", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/usage-ia");
  await expect(title(page)).toHaveText("Usage IA");
  await expect(page.getByText("Founder Studio · Marchés")).toBeVisible();
  await expect(page.getByText(`Du 1er au 2${NBSP}décembre${NBSP}2026`)).toBeVisible();
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Période" })).toHaveValue("this_month");
  expect(await asked("/v1/studio/ai/usage")).toEqual(["/v1/studio/ai/usage?period=this_month"]);

  // The whole period, as the API counts it, the test adapter's apart.
  const summary = page.getByRole("region", { name: "Toute la période" });
  await expect(summary).toContainText(`1${NNBSP}355${NBSP}requêtes · ${USD("0,03")}`);
  await expect(summary).toContainText(
    `Hors adaptateur de test · cache 23,64${NNBSP}% · médiane 900${NBSP}ms · P95 2,5${NBSP}s`,
  );
  await expect(summary).toContainText(
    `252${NNBSP}100${NBSP}jetons entrants · 49${NNBSP}600${NBSP}jetons sortants · 41${NBSP}min de transcription · 6${NBSP}erreurs · 2${NBSP}rejets`,
  );

  const under = `moins de ${USD("0,01")}`;
  await expect(byMode(page).getByRole("columnheader")).toHaveText([
    "Mesure",
    "Trouve-moi ça",
    "Indexation du catalogue",
  ]);
  await expect(byMode(page).getByRole("rowgroup").nth(1).getByRole("row")).toHaveText(
    measureRows([
      [
        `1${NNBSP}322`,
        `248${NNBSP}000`,
        `49${NNBSP}600`,
        `41${NBSP}min`,
        `23,64${NNBSP}%`,
        `950${NBSP}ms`,
        `2,6${NBSP}s`,
        "6",
        "2",
        USD("0,03"),
      ],
      ["33", `4${NNBSP}100`, "0", `0${NBSP}s`, "Sans objet", `120${NBSP}ms`, `300${NBSP}ms`, "0", "0", under],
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
        `248${NNBSP}000`,
        `49${NNBSP}600`,
        `0${NBSP}s`,
        `23,64${NNBSP}%`,
        `900${NBSP}ms`,
        `2,4${NBSP}s`,
        "6",
        "2",
        under,
      ],
      ["33", `4${NNBSP}100`, "0", `0${NBSP}s`, "Sans objet", `120${NBSP}ms`, `300${NBSP}ms`, "0", "0", under],
      ["82", "0", "0", `41${NBSP}min`, "Sans objet", `1,8${NBSP}s`, `4,1${NBSP}s`, "0", "0", USD("0,02")],
    ]),
  );
  // The test adapter: apart from every figure above, no provider called, at no cost, no model name.
  const test = page.getByRole("region", { name: "Adaptateur de test" });
  await expect(test).toContainText(`40${NBSP}requêtes · ${USD("0,00")}`);
  await expect(test).toContainText("Aucun fournisseur appelé · hors du total ci-dessus.");
  // Its other measures at every width, F11's strip included.
  const testMeasures = measures(
    ["0", "0", `0${NBSP}s`, `0${NBSP}réponse du cache`, `2${NBSP}ms`, `4${NBSP}ms`, "0", "0"],
    TEST_LABELS,
  );
  await expect(test.locator("dl")).toBeVisible();
  await expect(test).toContainText(testMeasures);
  // F11's strip: its name, its requests and cost, and what it is, on one line.
  const [name, line] = await Promise.all([
    box(test.getByRole("heading", { level: 2 })),
    box(test.locator(".usage-test-line > h2 + p")),
  ]);
  expect(Math.abs(name.y - line.y)).toBeLessThan(8);
  await expect(page.locator("main")).not.toContainText(/\bfake\b/u);
  await expect(page.getByRole("status", { name: "Seul l’adaptateur de test a répondu" })).toHaveCount(0);
  // US dollars only (FQ95); F12's cards wait for a narrow screen.
  await expect(page.locator("main")).not.toContainText(/F\sCFA|\bfrancs?\b/iu);
  await expect(page.locator("main ul.usage-narrow").first()).toBeHidden();

  // Marchés' tabs mark the page, with S13's other pages beside it; the rail, Marchés.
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

  // F12: below 960 points, a card a mode or a model, the tables gone, the test adapter's measures in its card.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(usageTables(page).first()).toBeHidden();
  const modeCards = page.getByRole("region", { name: "Par mode" }).getByRole("listitem");
  await expect(modeCards.getByRole("heading", { level: 3 })).toHaveText(["Trouve-moi ça", "Indexation du catalogue"]);
  const modelCards = page.getByRole("region", { name: "Par modèle" }).getByRole("listitem");
  await expect(modelCards.nth(2)).toContainText("Transcription vocale · Cloudflare Workers AI");
  await expect(modelCards.nth(2)).toContainText(
    measures(["82", "0", "0", `41${NBSP}min`, "Sans objet", `1,8${NBSP}s`, `4,1${NBSP}s`, "0", "0", USD("0,02")]),
  );
  await expect(test).toContainText(testMeasures);
  await accessible(page);
});

test("Usage IA's layout: F12's cards below 960 points, F11's tables from 960, one under the other", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/usage-ia?periode=last_month", {
    getStudioAiUsage: "example=web-ai-usage-last-month",
  });
  const cards = page.locator("main ul.usage-narrow");
  await page.setViewportSize({ width: 959, height: 900 });
  await expect(usageTables(page).first()).toBeHidden();
  await expect(cards.first()).toBeVisible();
  await page.setViewportSize({ width: 960, height: 900 });
  await expect(usageTables(page)).toHaveCount(2);
  await expect(usageTables(page).first()).toBeVisible();
  await expect(cards.first()).toBeHidden();
  // Four modes and three models: the tables one under the other at every width, each within its
  // section, in F11's dense rows with every figure on one line; the summary on its forest edge with
  // no card around it; the period at the title's right, in the title's rows.
  for (const width of [960, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    const [mode, model] = await Promise.all([box(byMode(page)), box(byModel(page))]);
    expect(model.y).toBeGreaterThan(mode.y + mode.height);
    for (const [table, name] of [
      [byMode(page), "Par mode"],
      [byModel(page), "Par modèle"],
    ] as const) {
      const [inner, section] = await Promise.all([box(table), box(page.getByRole("region", { name }))]);
      expect(inner.x + inner.width).toBeLessThanOrEqual(section.x + section.width + 0.5);
      const lines = await table
        .locator("tbody td")
        .evaluateAll((cells) =>
          cells.map((cell) => cell.getBoundingClientRect().height / parseFloat(getComputedStyle(cell).lineHeight)),
        );
      // A cell's padding is 6 points; one line of 20 makes 1.3 lines' height, two 2.3.
      expect(lines.length).toBeGreaterThan(0);
      for (const height of lines) expect(height).toBeLessThan(1.6);
    }
    const edge = await page
      .getByRole("region", { name: "Toute la période" })
      .evaluate((summary) => [getComputedStyle(summary).borderLeftWidth, getComputedStyle(summary).borderTopWidth]);
    expect(edge).toEqual(["3px", "0px"]);
    const [heading, period] = await Promise.all([box(title(page)), box(page.getByRole("form", { name: "Période" }))]);
    expect(period.x).toBeGreaterThan(heading.x + heading.width);
    expect(period.y).toBeLessThan(heading.y + heading.height);
    expect(period.y + period.height).toBeGreaterThan(heading.y);
  }
  // At 200 % text on a 1280-point window, the period goes under the title's lines rather than squeeze
  // the title: the head holds less than 42rem of that text.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  {
    const [heading, refreshed, period] = await Promise.all([
      box(title(page)),
      box(page.getByText("Dernière actualisation · 2 décembre à 08:40")),
      box(page.getByRole("form", { name: "Période" })),
    ]);
    expect(period.y).toBeGreaterThan(refreshed.y + refreshed.height);
    expect(heading.width).toBeGreaterThan(200);
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
  // Below 960 points, under the title's lines, the whole width.
  await page.setViewportSize({ width: 390, height: 844 });
  const [refreshed, period, head] = await Promise.all([
    box(page.getByText("Dernière actualisation · 2 décembre à 08:40")),
    box(page.getByRole("form", { name: "Période" })),
    box(page.locator(".page-head")),
  ]);
  expect(period.y).toBeGreaterThan(refreshed.y + refreshed.height);
  expect(period.width).toBeGreaterThan(head.width - 1);
});

test("Usage IA last month, chosen in the page: every mode, the indexing, and nothing planted reaching it (T68)", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/usage-ia", { getStudioAiUsage: "example=web-ai-usage-last-month" });
  await page.getByRole("combobox", { name: "Période" }).selectOption({ label: "Le mois dernier" });
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/marches/usage-ia?periode=last_month`);
  // November whole: its end, December's first instant, excluded.
  await expect(page.getByText(`Du 1er au 30${NBSP}novembre${NBSP}2026`)).toBeVisible();
  expect((await asked("/v1/studio/ai/usage")).at(-1)).toBe("/v1/studio/ai/usage?period=last_month");
  await expect(page.getByRole("region", { name: "Toute la période" })).toContainText(
    `1${NNBSP}680${NBSP}requêtes · ${USD("0,50")}`,
  );
  await expect(byMode(page).getByRole("columnheader")).toHaveText([
    "Mesure",
    "Trouve-moi ça",
    "Recherche dans Mes produits",
    "Offre privée",
    "Indexation du catalogue",
  ]);
  await expect(byMode(page).getByRole("row", { name: /^Cache/u })).toHaveText(
    new RegExp(`^Cache\\s*23,8${NNBSP}%\\s*23,07${NNBSP}%\\s*0${NNBSP}%\\s*Sans objet$`, "u"),
  );
  await expect(byMode(page).getByRole("row", { name: /^Transcription/u })).toContainText(
    `41${NBSP}min${NBSP}15${NBSP}s`,
  );
  await expect(page.getByRole("region", { name: "Adaptateur de test" })).toContainText(
    `40${NBSP}requêtes · ${USD("0,00")}`,
  );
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
    await open(page, context, `/marches/usage-ia?periode=${address}`);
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
        `/marches/usage-ia?periode=${period}`,
      );
      await expect(usageTables(page)).toHaveCount(0);
    }
  }
});

test("Usage IA today with no use: the empty state (F13)", async ({ page, context }) => {
  await open(page, context, "/marches/usage-ia?periode=today", { getStudioAiUsage: "example=web-ai-usage-today-none" });
  await expect(page.getByRole("region", { name: "Aucune utilisation IA sur cette période" })).toContainText(
    "Aucun appel ni résultat mis en cache enregistré pour cette période.",
  );
  await expect(page.getByText(`Aujourd’hui · 2${NBSP}décembre${NBSP}2026`, { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Période" })).toHaveValue("today");
  await expect(usageTables(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Toute la période" })).toHaveCount(0);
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
  await expect(page.getByText(`Du 26${NBSP}novembre au 2${NBSP}décembre${NBSP}2026`)).toBeVisible();
  await expect(page.getByRole("status", { name: "Seul l’adaptateur de test a répondu" })).toContainText(
    "Aucun fournisseur n’a été appelé sur cette période",
  );
  await expect(page.getByRole("region", { name: "Toute la période" })).toHaveCount(0);
  await expect(usageTables(page)).toHaveCount(0);
  const test = page.getByRole("region", { name: "Adaptateur de test" });
  await expect(test).toContainText(`15${NBSP}requêtes · ${USD("0,00")}`);
  // No total stands above it: no "ci-dessus", and its measures in full.
  await expect(test).toContainText("Aucun fournisseur appelé · aucun coût.");
  await expect(test).not.toContainText("ci-dessus");
  await expect(test).toContainText(
    measures(["0", "0", `45${NBSP}s`, `0${NBSP}réponse du cache`, `3${NBSP}ms`, `6${NBSP}ms`, "0", "0"], TEST_LABELS),
  );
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
  // F14: each row's category first, its term under it.
  await expect(page.getByRole("columnheader")).toHaveText([
    "Catégorie et terme normalisé",
    "Recherches",
    "Dernière recherche",
    "Catalogue",
  ]);
  await expect(rows(page)).toHaveText([
    new RegExp(
      `^Électroménager\\s*ventilateur sur pied\\s*7\\s*1er${NBSP}décembre${NBSP}2026\\s*Ouvrir l’éditeur`,
      "u",
    ),
    new RegExp(`^Électronique\\s*chargeur rapide\\s*4\\s*1er${NBSP}décembre${NBSP}2026\\s*Ouvrir l’éditeur`, "u"),
  ]);
  await expect(page.getByRole("rowheader").first().locator(".category")).toHaveCSS("font-weight", "700");
  const add = page.getByRole("link", { name: `Ouvrir l’éditeur${NBSP}: ventilateur sur pied` });
  await expect(add).toHaveAttribute("href", "/catalogue/produits/nouvelle-famille?categorie=cat_electromenager");
  await expect(page.getByRole("region", { name: "Rien n’est créé depuis une recherche" })).toContainText(
    "par l’administration",
  );
  await expect(page.getByRole("navigation", { name: "Pages des recherches sans résultat" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Recherches sans résultat" })).toHaveAttribute("aria-current", "page");
  await accessible(page);
  await shoot(page, "S13-recherches-sans-resultat");
  // F15: below 960 points, a card a row: its category a heading's size, its term in bold, each figure
  // after its word, the editor's button the whole width.
  await page.setViewportSize({ width: 390, height: 844 });
  const card = rows(page).first();
  const [category, term] = [
    page.getByRole("rowheader").first().locator(".category"),
    page.getByRole("rowheader").first().locator(".term"),
  ];
  await expect(category).toHaveCSS("font-size", "20px");
  await expect(term).toHaveCSS("font-weight", "700");
  const [row, button] = await Promise.all([box(card), box(add)]);
  // The card's padding and edge on each side.
  expect(button.width).toBeGreaterThan(row.width - 2 * (16 + 1) - 1);
  await accessible(page);
  await page.setViewportSize({ width: 1280, height: 900 });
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
  // F16: with no row, no editor, and no note on what it creates.
  await expect(page.getByRole("region", { name: "Rien n’est créé depuis une recherche" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S13-recherches-sans-resultat-vide");

  // A later page with none left: said so, and the way back to the first.
  await page.goto("/marches/recherches-sans-resultat?curseur=page-2");
  expect((await asked("/v1/studio/ai/unmet-searches")).at(-1)).toBe("/v1/studio/ai/unmet-searches?cursor=page-2");
  await expect(page.getByRole("region", { name: "Aucune autre recherche sans résultat ce mois-ci" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Rien n’est créé depuis une recherche" })).toHaveCount(0);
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
    new RegExp(`^Ventilateurs\\s*ventilateur sur pied\\s*1${NNBSP}204\\s*2${NBSP}décembre${NBSP}2026`, "u"),
    new RegExp(`^Sans catégorie\\s*pagne wax hollandais\\s*3\\s*1er${NBSP}décembre${NBSP}2026`, "u"),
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
  await expect(usageTables(page)).toHaveCount(0);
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
  await expect(page.locator(".page-head > p").getByText("Ce mois-ci", { exact: true })).toBeVisible();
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
    /^Demandes signalées hors sujet\s*1\s*Demandes qu’une boutique a signalées comme ne la concernant pas\.$/u,
    /^Tentatives d’éligibilité refusées\s*3\s*/u,
  ]);
  await expect(page.getByRole("link", { name: "Voir les termes de ce mois-ci" })).toHaveAttribute(
    "href",
    "/marches/recherches-sans-resultat",
  );
  await expect(page.getByRole("link", { name: "Ouvrir les propositions" })).toHaveAttribute("href", "/catalogue");
  // Counts side by side, never a share Studio would have worked out (T67).
  await expect(page.locator("main")).not.toContainText(/%/u);
  // F17's note on what the figures are, under them; the period at the title's right.
  const note = page.getByText("Des comptes faits par l’API, jamais une demande, une recherche ni une personne.");
  const [last, said, heading, period] = await Promise.all([
    box(figures(page).last()),
    box(note),
    box(title(page)),
    box(page.getByRole("form", { name: "Période" })),
  ]);
  expect(said.y).toBeGreaterThan(last.y + last.height);
  expect(period.x).toBeGreaterThan(heading.x + heading.width);
  expect(period.y).toBeLessThan(heading.y + heading.height);
  await expect(page.getByRole("link", { name: "Catalogue et demande" })).toHaveAttribute("aria-current", "page");
  await accessible(page);
  await shoot(page, "S13-catalogue-et-demande");

  await mock(context, { getStudioCatalogMeasures: "example=web-catalog-measures-last-month" });
  await page.getByRole("combobox", { name: "Période" }).selectOption({ label: "Le mois dernier" });
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/marches/catalogue-et-demande?periode=last_month`);
  await expect(page.locator(".page-head > p").getByText("Le mois dernier", { exact: true })).toBeVisible();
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
  // The app has no such report yet: its zero says so, never that no shop reported any.
  await expect(figures(page).nth(6)).toHaveText(
    /^Demandes signalées hors sujet\s*0\s*Demandes qu’une boutique a signalées comme ne la concernant pas\.\s*Les boutiques ne peuvent pas encore envoyer ce signalement depuis l’application\.$/u,
  );
  await accessible(page);
  await shoot(page, "S13-catalogue-et-demande-aujourd-hui", ["390", "1280"]);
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

/** From the skip link, Marchés' tabs one after the other, in their order. */
async function tabThroughMarkets(page: Page): Promise<void> {
  for (const name of ["Vue d’ensemble", "Géographie", "Usage IA", "Recherches sans résultat", "Catalogue et demande"]) {
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("navigation", { name: "Rubriques de Marchés" }).getByRole("link", { name, exact: true }),
    ).toBeFocused();
  }
}

test("S13's pages from the keyboard alone: the period, the editor's links and the next page", async ({
  page,
  context,
}) => {
  await open(page, context, "/marches/usage-ia");
  await expect(title(page)).toHaveText("Usage IA");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await page.keyboard.press("Enter");
  // Marchés' pages first, then the page's own controls.
  await tabThroughMarkets(page);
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
  await tabThroughMarkets(page);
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
