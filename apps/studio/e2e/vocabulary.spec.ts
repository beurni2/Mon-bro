// Stage 2A, S02 / Vocabulaire against the contract's mock (ai §16.2, §17; ADR-041; T6, T7, T9, T54, T68;
// the web lane's Stage 2A plan, slice 4, part a), rebuilt from handoff 4's part 2 F18, F19 and F22 (slice
// 6.2c, docs/plans/stage-2a-web-frames.md): the local terms with their kind, what each stands for and its
// state, F18's row and F19's cards, a search and a kind as the page's address, the API's pages; a term's
// page with its history as a table of its own, and its retirement under If-Match and one key, retried with
// the same key after no answer, with each refusal the contract allows; who may read it (the
// administration), the loading, the API not answering, and an operator's id or a field Studio doesn't read
// never reaching a page (T9).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  box,
  confirmedBy,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  studioSession,
} from "./helpers.ts";
import { PLANTED_VOCABULARY } from "./vocabulary-fixtures.ts";

const NBSP = "\u00A0";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const LIST = "/catalogue/vocabulaire";
const VENTILO = `${LIST}/voc_ventilo`;
const RETIREMENT = "/v1/studio/ai/vocabulary/voc_ventilo/retirement";
const VENTILO_ANSWERS = { getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" } as const;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const rows = (page: Page) => page.getByRole("table").getByRole("rowgroup").nth(1).getByRole("row");
const reason = (page: Page) => page.getByLabel("Motif", { exact: true });
const retireButton = (page: Page) => page.getByRole("button", { name: "Retirer", exact: true });
const result = (page: Page) => page.locator("#result-title");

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

/** The paths Studio's server asked the API, for one of its paths. */
async function asked(prefix: string, method = "GET"): Promise<string[]> {
  return (await seenByApi())
    .filter((seen) => seen.method === method && seen.path.startsWith(prefix))
    .map((seen) => seen.path);
}

async function sent(path: string) {
  return (await seenByApi()).filter((seen) => seen.method === "POST" && seen.path === path);
}

/** Nothing planted in the answers reaches the page's HTML or its server components' payload (T9). */
async function nothingPlanted(page: Page): Promise<void> {
  const html = await page.content();
  for (const planted of Object.values(PLANTED_VOCABULARY)) expect(html).not.toContain(planted);
  expect(html).not.toContain("PLANTED");
}

test("S02 / Vocabulaire: each term with its kind, what it stands for and its state (F18; ai §17)", async ({
  page,
  context,
}) => {
  await open(page, context, LIST);
  await expect(title(page)).toHaveText("Vocabulaire local");
  await expect(page.getByText("Founder Studio · Catalogue")).toBeVisible();
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual(["/v1/studio/ai/vocabulary"]);
  await expect(rows(page)).toHaveText([
    /^frigo\s*Synonyme\s*Réfrigérateurs\s*Approuvé\s*Ouvrir/u,
    new RegExp(`^full hd\\s*Synonyme de valeur\\s*Téléviseurs · Résolution${NBSP}: Full HD\\s*Approuvé\\s*Ouvrir`, "u"),
    /^portable\s*Phrase à clarifier\s*Téléphones · Ordinateurs\s*Approuvé\s*Ouvrir/u,
    /^ventilo\s*Synonyme\s*Ventilateurs\s*Approuvé\s*Ouvrir/u,
  ]);
  await expect(page.getByRole("link", { name: `Ouvrir${NBSP}: portable` })).toHaveAttribute(
    "href",
    "/catalogue/vocabulaire/voc_portable",
  );
  // F18's note: one line beside its pictogram, no title of its own.
  const note = page.locator(".panel.status").filter({ hasText: "ne créent ni version produit ni index" });
  await expect(note).toContainText("Un alias propre à un produit se modifie dans son entrée.");
  await expect(note.getByRole("heading")).toHaveCount(0);
  const sections = page.getByRole("navigation", { name: "Rubriques de Catalogue" });
  await expect(sections.getByRole("link", { name: "Vocabulaire" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Pages du vocabulaire" })).toHaveCount(0);
  await expect(page.getByRole("searchbox", { name: "Rechercher un terme" })).toHaveValue("");
  await expect(page.getByRole("combobox", { name: "Type" })).toHaveValue("");
  await accessible(page);
  await shoot(page, "S02-vocabulaire");
});

test("S02 / Vocabulaire's layout: F18's row from 960 points, F19's cards below", async ({ page, context }) => {
  await open(page, context, LIST);
  await expect(rows(page)).toHaveCount(4);
  const form = page.getByRole("search", { name: "Rechercher un terme" }).locator("form");
  const field = page.locator(".catalog-filters > .field");
  const kind = page.getByRole("combobox", { name: "Type" });
  for (const width of [960, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    // F18's search takes the row's width beside the kind and the button, all on one line.
    const [row, search, select, button] = await Promise.all([
      box(form),
      box(field),
      box(kind),
      box(page.getByRole("button", { name: "Rechercher" })),
    ]);
    expect(search.width).toBeGreaterThan(row.width / 2);
    expect(select.x).toBeGreaterThan(search.x + search.width - 1);
    expect(button.x).toBeGreaterThan(select.x + select.width - 1);
    // Each row's button fills its column, under its badge.
    for (const cell of await rows(page).locator("td.change").all()) {
      const [inside, link, badge] = await Promise.all([
        box(cell),
        box(cell.getByRole("link")),
        box(cell.locator(".badge")),
      ]);
      expect(link.width).toBeGreaterThan(inside.width - 2 * 12 - 1);
      expect(link.y).toBeGreaterThan(badge.y + badge.height - 1);
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const [row, search] = await Promise.all([box(form), box(field)]);
  expect(search.width).toBeGreaterThan(row.width - 1);
  // F19's cards: apart from one another, the term a heading's size, its kind as a pair (the word at
  // the left, the kind bold at the right), what it stands for as a line of its own, then the button
  // the whole width.
  const cards = await rows(page).all();
  expect(cards).toHaveLength(4);
  for (const [index, card] of cards.entries()) {
    const [outside, link] = await Promise.all([box(card), box(card.getByRole("link"))]);
    expect(link.width).toBeGreaterThan(outside.width - 2 * (16 + 1) - 1);
    const next = cards[index + 1];
    if (next !== undefined) expect((await box(next)).y).toBeGreaterThan(outside.y + outside.height);
    await expect(card.getByRole("rowheader").locator(".strong")).toHaveCSS("font-size", "20px");
    const kindCell = card.getByRole("cell").first();
    await expect(kindCell).toHaveCSS("font-weight", "700");
    await expect(kindCell).toHaveCSS("text-align", "right");
    await expect(card.getByRole("cell").nth(1)).not.toHaveAttribute("data-label");
    await expect(card.getByRole("cell").nth(1)).toHaveCSS("font-weight", "400");
  }
  await expect(rows(page).first().getByRole("cell").first()).toHaveText("Synonyme");
  await expect(rows(page).first().getByRole("cell").nth(1)).toHaveText("Réfrigérateurs");
});

test("S02 / Vocabulaire: a search and a kind, sent as the page's address, and none found", async ({
  page,
  context,
}) => {
  await open(page, context, LIST, { listStudioVocabulary: "example=empty" });
  await expect(page.getByRole("region", { name: "Aucun terme dans le vocabulaire" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-vide", ["390", "1280"]);

  await page.getByRole("searchbox", { name: "Rechercher un terme" }).fill("  port ");
  await page.getByRole("combobox", { name: "Type" }).selectOption({ label: "Phrase à clarifier" });
  await resetSeen();
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}?recherche=++port+&type=clarifier`);
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual(["/v1/studio/ai/vocabulary?kind=clarify&q=port"]);
  await expect(page.getByRole("searchbox", { name: "Rechercher un terme" })).toHaveValue("port");
  await expect(page.getByRole("combobox", { name: "Type" })).toHaveValue("clarifier");
  const none = page.getByRole("region", { name: "Aucun terme ne correspond" });
  await expect(none).toContainText("Aucun terme ne correspond à ces filtres.");
  await accessible(page);
  await shoot(page, "S02-vocabulaire-recherche-vide", ["390", "1280"]);
  await none.getByRole("link", { name: "Effacer les filtres" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}`);
});

test("S02 / Vocabulaire over pages, a term retired, and nothing planted reaching it (T9)", async ({
  page,
  context,
}) => {
  await open(page, context, `${LIST}?type=categorie`, { listStudioVocabulary: "example=web-vocabulary-synonyms" });
  await expect(rows(page)).toHaveText([
    /^ventilo\s*Synonyme\s*Ventilateur\s*Approuvé/u,
    /^frigo\s*Synonyme\s*Réfrigérateur\s*Approuvé/u,
  ]);
  await nothingPlanted(page);
  const next = page.getByRole("link", { name: "Termes suivants" });
  await expect(next).toHaveAttribute("href", `${LIST}?type=categorie&curseur=page-2%2Fafter%2Bfrigo`);
  await resetSeen();
  await next.click();
  await expect(page).toHaveURL(`${BASE}${LIST}?type=categorie&curseur=page-2%2Fafter%2Bfrigo`);
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual([
    "/v1/studio/ai/vocabulary?kind=category&cursor=page-2%2Fafter%2Bfrigo",
  ]);
  await expect(page.getByRole("link", { name: "Revenir au début" })).toHaveAttribute("href", `${LIST}?type=categorie`);

  // A later page with none left: said so, and the way back.
  await mock(context, { listStudioVocabulary: "example=empty" });
  await page.reload();
  await expect(page.getByRole("region", { name: "Aucun autre terme" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir au début" })).toBeVisible();

  // A page's cursor the API no longer takes: the first page, with the same kind.
  await mock(context, { listStudioVocabulary: "example=web-vocabulary-bad-cursor" });
  await resetSeen();
  await page.goto(`${LIST}?type=categorie&curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${LIST}?type=categorie`);
  const paths = await asked("/v1/studio/ai/vocabulary");
  expect(paths[0]).toBe("/v1/studio/ai/vocabulary?kind=category&cursor=old-page");
  expect(paths.at(-1)).toBe("/v1/studio/ai/vocabulary?kind=category");

  // A term retired is listed with its state.
  await open(page, context, LIST, { listStudioVocabulary: "example=web-vocabulary-retired" });
  await expect(rows(page)).toHaveText([/^glacière\s*Synonyme\s*Réfrigérateur\s*Retiré/u, /^frigo.*Approuvé/u]);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-retire-liste", ["1280"]);

  // A phrase with a mark that turns text around: the page is unavailable rather than show it.
  await open(page, context, LIST, { listStudioVocabulary: "example=web-vocabulary-bad-phrase" });
  await expect(page.getByRole("alert", { name: "Vocabulaire indisponible" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("S02 / Vocabulaire / Terme: the term, who saved it and its history, newest first (F22; ai §16.2)", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, VENTILO_ANSWERS);
  await expect(title(page)).toHaveText("Terme · ventilo");
  await expect(page.getByText("Approuvé · version 2")).toBeVisible();
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual(["/v1/studio/ai/vocabulary/voc_ventilo"]);
  const details = page.getByRole("region", { name: "Le terme" });
  await expect(details).toContainText(/Type\s*Synonyme/u);
  await expect(details).toContainText(/Terme du catalogue\s*Ventilateur/u);
  await expect(details).toContainText(/Dernier enregistrement\s*Ben · 15\snovembre à 08:40/u);
  const history = page.getByRole("region", { name: "Historique" });
  await expect(history.getByRole("rowgroup").nth(1).getByRole("row")).toHaveText([
    /^Ben\s*15\snovembre à 08:40\s*Modifié · version 2\s*Préciser le libellé du terme de catalogue\.$/u,
    /^Opérateur\s*1er\snovembre à 10\sh\s*Créé · version 1\s*Ajouter le synonyme local ventilo\.$/u,
  ]);
  // F22's history: the table alone under the term's card, its title for assistive technology only.
  await expect(history).not.toHaveClass(/\bcard\b/u);
  await expect(history.getByRole("heading", { name: "Historique" })).toHaveClass("visually-hidden");
  const [termCard, table] = await Promise.all([
    box(page.getByRole("region", { name: "Le terme" })),
    box(history.getByRole("table")),
  ]);
  expect(table.y).toBeGreaterThan(termCard.y + termCard.height);
  expect(Math.abs(table.x - termCard.x)).toBeLessThan(1);
  const retire = page.getByRole("form", { name: "Retirer le terme" });
  await expect(retire).toContainText("Le terme ne servira plus aux nouvelles interprétations.");
  await expect(page.getByText("Le retrait du vocabulaire n’archive pas le produit")).toBeVisible();
  await nothingPlanted(page);
  await confirmedBy(page, page.getByRole("button", { name: "Retirer", exact: true }));
  await accessible(page);
  await shoot(page, "S02-vocabulaire-terme");
});

test("S02 / Vocabulaire / Terme: retired under If-Match and one key, said done, nothing sent without a reason (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, {
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-retired",
    retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired",
  });
  await retireButton(page).click();
  await expect(page.getByText("Indiquez le motif du retrait, en 500 caractères au plus.")).toBeVisible();
  await expect(reason(page)).toBeFocused();
  expect(await sent(RETIREMENT)).toHaveLength(0);
  await reason(page).fill("Retirer temporairement ce synonyme pour vérification.");
  await retireButton(page).click();
  const done = page.getByRole("status").filter({ has: page.getByRole("heading", { name: "Terme retiré" }) });
  await expect(done).toContainText("« ventilo » ne sert plus aux nouvelles interprétations.");
  await expect(done).toContainText(/Ben · 2\sdécembre à 08:40/u);
  await expect(page.getByRole("heading", { name: "Terme retiré" })).toBeFocused();
  const [retired] = await sent(RETIREMENT);
  expect(retired?.ifMatch).toBe('"2"');
  expect(retired?.idempotencyKey).toMatch(UUID);
  expect(retired?.body).toEqual({ reason: "Retirer temporairement ce synonyme pour vérification." });
  await expect(retireButton(page)).toHaveCount(0);
  // The page read again: the term retired at version 3, its retirement first in the history, and the
  // result kept where the form was.
  await expect(page.getByRole("paragraph").filter({ hasText: "Retiré · version 3" })).toBeVisible();
  await expect(page.getByRole("table").getByRole("row").nth(1)).toContainText("Retiré · version 3");
  await expect(done).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-vocabulaire-terme-retrait", ["390", "1280"]);
});

test("S02 / Vocabulaire / Terme: a retirement with no answer is retried with the same key", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, { ...VENTILO_ANSWERS, retireStudioVocabularyTerm: "code=502" });
  await reason(page).fill("Doublon de « ventilateur ».");
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Retrait sans réponse");
  await expect(result(page)).toBeFocused();
  await expect(reason(page)).toHaveValue("Doublon de « ventilateur ».");
  await accessible(page);
  await shoot(page, "S02-vocabulaire-retrait-sans-reponse", ["390"]);

  await mock(context, { ...VENTILO_ANSWERS, retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired" });
  await retireButton(page).click();
  await expect(page.getByRole("heading", { name: "Terme retiré" })).toBeVisible();
  const tries = await sent(RETIREMENT);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
});

test("S02 / Vocabulaire / Terme: a reason typed over two lines is counted and sent as it was typed", async ({
  page,
  context,
}) => {
  // The contract's 500 characters, the line break one of them: a browser posts it as two.
  const typed = `${"Doublon. ".repeat(27)}\n${"Vérifié. ".repeat(27)}`.padEnd(499, ".") + "!";
  expect(typed).toHaveLength(500);
  await open(page, context, VENTILO, {
    ...VENTILO_ANSWERS,
    retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired",
  });
  await reason(page).fill(typed);
  await retireButton(page).click();
  await expect(page.getByRole("heading", { name: "Terme retiré" })).toBeFocused();
  const [retired] = await sent(RETIREMENT);
  expect(retired?.body).toEqual({ reason: typed });
});

test("S02 / Vocabulaire / Terme: a version changed meanwhile reads the term again, and the retry sends it under a new key (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, {
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-changed",
    retireStudioVocabularyTerm: "code=409, example=VERSION_CONFLICT",
  });
  await reason(page).fill("Doublon de « ventilateur ».");
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Le terme a changé");
  // Read again: version 3 and its change first in the history, the reason kept in its field.
  await expect(page.getByRole("paragraph").filter({ hasText: "Approuvé · version 3" })).toBeVisible();
  await expect(page.getByRole("table").getByRole("row").nth(1)).toContainText("Rattacher aux ventilateurs sur pied.");
  expect(await asked("/v1/studio/ai/vocabulary/voc_ventilo")).toHaveLength(2);
  await expect(reason(page)).toHaveValue("Doublon de « ventilateur ».");

  await mock(context, {
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-changed",
    retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired",
  });
  await retireButton(page).click();
  await expect(page.getByRole("heading", { name: "Terme retiré" })).toBeFocused();
  const [first, second] = await sent(RETIREMENT);
  expect(first?.ifMatch).toBe('"2"');
  expect(second?.ifMatch).toBe('"3"');
  expect(second?.idempotencyKey).toMatch(UUID);
  expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
});

test("S02 / Vocabulaire / Terme: the API's refusals of a retirement, each said", async ({ page, context }) => {
  for (const [answer, check] of [
    [
      "code=409, example=STATE_CONFLICT",
      async () => {
        await expect(page.getByRole("heading", { name: "Terme déjà retiré" })).toBeFocused();
        await expect(retireButton(page)).toHaveCount(0);
      },
    ],
    [
      "code=409, example=VERSION_CONFLICT",
      async () => {
        await expect(result(page)).toHaveText("Le terme a changé");
        await expect(reason(page)).toHaveValue("Motif.");
      },
    ],
    [
      "code=404, example=NOT_FOUND",
      async () => {
        await expect(result(page)).toHaveText("Terme introuvable");
        await expect(retireButton(page)).toBeDisabled();
      },
    ],
    [
      "code=403, example=FORBIDDEN",
      async () => {
        await expect(page.getByRole("heading", { name: "Le service a refusé cette action." })).toBeFocused();
        await expect(retireButton(page)).toHaveCount(0);
      },
    ],
  ] as const) {
    await open(page, context, VENTILO, { ...VENTILO_ANSWERS, retireStudioVocabularyTerm: answer });
    await reason(page).fill("Motif.");
    await retireButton(page).click();
    await check();
    await accessible(page);
  }

  // The reason itself refused: said at its field, kept there, and said until it's changed.
  const refusedReason = page.getByText("Le service a refusé ce motif. Modifiez-le, puis relancez le retrait.");
  await open(page, context, VENTILO, {
    ...VENTILO_ANSWERS,
    retireStudioVocabularyTerm: "example=web-vocabulary-retire-reason-refused",
  });
  await reason(page).fill("Motif.");
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Retrait non enregistré");
  await expect(reason(page)).toBeFocused();
  await expect(page.getByText("Référence req_web_vocabulary_reason")).toBeVisible();
  await expect(reason(page)).toHaveValue("Motif.");
  await expect(reason(page)).toHaveAttribute("aria-invalid", "true");
  await expect(refusedReason).toBeVisible();
  await accessible(page);
  await reason(page).fill("Doublon de « ventilateur ».");
  await expect(refusedReason).toHaveCount(0);
  await expect(reason(page)).not.toHaveAttribute("aria-invalid", "true");

  // A reason missing is said until one is typed.
  await open(page, context, VENTILO, VENTILO_ANSWERS);
  await retireButton(page).click();
  const missing = page.getByText("Indiquez le motif du retrait, en 500 caractères au plus.");
  await expect(missing).toBeVisible();
  await expect(reason(page)).toBeFocused();
  await reason(page).fill("Doublon.");
  await expect(missing).toHaveCount(0);
});

test("S02 / Vocabulaire / Terme retired: its history, and no retirement offered", async ({ page, context }) => {
  await open(page, context, `${LIST}/voc_glacier`, { getStudioVocabularyTerm: "example=web-vocabulary-term-retired" });
  await expect(title(page)).toHaveText("Terme · glacière");
  await expect(page.getByRole("paragraph").filter({ hasText: "Retiré · version 3" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Terme retiré" })).toContainText(
    "Ce terme ne sert plus aux nouvelles interprétations.",
  );
  await expect(page.getByRole("form", { name: "Retirer le terme" })).toHaveCount(0);
  const history = page.getByRole("region", { name: "Historique" });
  await expect(history.getByRole("rowgroup").nth(1).getByRole("row")).toHaveCount(3);
  await expect(history.getByRole("rowgroup").nth(1).getByRole("row").first()).toContainText(
    /Retiré · version 3\s*Mot trop large :\s*les acheteurs/u,
  );
  await accessible(page);
  await shoot(page, "S02-vocabulaire-terme-retire", ["1280", "390"]);
});

test("S02 / Vocabulaire: a term not found, the API not answering or refusing, and a role the pages lack", async ({
  page,
  context,
}) => {
  await open(page, context, `${LIST}/voc_nulle_part`, { getStudioVocabularyTerm: "code=404, example=NOT_FOUND" });
  await expect(title(page)).toHaveText("Terme introuvable");
  await expect(page.getByRole("link", { name: "Retour au vocabulaire" })).toHaveAttribute("href", LIST);
  await accessible(page);
  // An address no term can have: the same page, and the API not asked (T7).
  await resetSeen();
  await page.goto(`${LIST}/voc.ventilo`);
  await expect(title(page)).toHaveText("Terme introuvable");
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual([]);

  await open(page, context, VENTILO, { getStudioVocabularyTerm: "code=502" });
  await expect(page.getByRole("alert", { name: "Terme indisponible" })).toContainText(/Le\sservice\sne\srépond\spas/u);
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", VENTILO);

  await open(page, context, `${LIST}?type=valeur&recherche=hd`, {
    listStudioVocabulary: "code=422, example=INVALID_REQUEST",
  });
  await expect(page.getByRole("alert", { name: "Vocabulaire indisponible" })).toContainText(/Référence\sreq_/u);
  await expect(page.getByRole("alert").getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute(
    "href",
    LIST,
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    `${LIST}?type=valeur&recherche=hd`,
  );
  await accessible(page);
  await shoot(page, "S02-vocabulaire-indisponible", ["390", "1280"]);

  // Support: no vocabulary among the catalog's pages, and the API's refusal if asked anyway.
  await open(page, context, "/catalogue", { getStudioOverview: "example=web-support" });
  await expect(
    page.getByRole("navigation", { name: "Rubriques de Catalogue" }).getByRole("link", { name: "Vocabulaire" }),
  ).toHaveCount(0);
  await mock(context, {
    getStudioOverview: "example=web-support",
    listStudioVocabulary: "code=403, example=FORBIDDEN",
  });
  await page.goto(LIST);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-vocabulaire-refuse", ["390", "1280"]);
  await mock(context, {
    getStudioOverview: "example=web-support",
    getStudioVocabularyTerm: "code=403, example=FORBIDDEN",
  });
  await page.goto(VENTILO);
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toBeVisible();
});

test("S02 / Vocabulaire's pages while they load", async ({ page, context }) => {
  for (const [path, operation, loading] of [
    [LIST, "listStudioVocabulary", "Chargement du vocabulaire…"],
    [VENTILO, "getStudioVocabularyTerm", "Chargement du terme…"],
  ] as const) {
    await open(page, context, "/", { [operation]: "wait=5" });
    const going = page.goto(path);
    await expect(page.getByRole("status").filter({ hasText: loading })).toBeAttached();
    await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
    if (path === LIST) await shoot(page, "S02-vocabulaire-chargement", ["390", "1280"]);
    await going;
  }
});

test("S02 / Vocabulaire from the keyboard alone: the search, a term and its retirement", async ({ page, context }) => {
  await open(page, context, LIST);
  await expect(title(page)).toHaveText("Vocabulaire local");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await page.keyboard.press("Enter");
  for (const name of [
    "Propositions",
    "Familles et variantes",
    "Schémas de catégorie",
    "Types de boutique",
    "Photothèque",
    "Vocabulaire",
    "Indexation",
  ]) {
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("navigation", { name: "Rubriques de Catalogue" }).getByRole("link", { name, exact: true }),
    ).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("searchbox", { name: "Rechercher un terme" })).toBeFocused();
  await page.keyboard.type("frigo");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Type" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Rechercher" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE}${LIST}?recherche=frigo&type=`);

  await open(page, context, VENTILO, {
    ...VENTILO_ANSWERS,
    retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired",
  });
  await expect(title(page)).toHaveText("Terme · ventilo");
  await reason(page).focus();
  await page.keyboard.type("Retirer pour vérification.");
  await page.keyboard.press("Tab");
  await expect(retireButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Terme retiré" })).toBeFocused();
});
