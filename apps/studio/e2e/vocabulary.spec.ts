// S02 / Mots des acheteurs against the contract's mock (ai §16.2, §17; ADR-041; T6, T7, T9, T54, T68;
// docs/plans/studio-redesign.md, slice 5b): the local words with what each stands for and its state, a
// search and a kind as the page's address, the API's pages; a word's page with its history, and its
// retirement under If-Match and one key, retried with the same key after no answer, with each refusal
// the contract allows; who may read it (the administration), the loading, the API not answering, and an
// operator's id or a field Studio doesn't read never reaching a page (T9).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  fact,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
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
const retireButton = (page: Page) => page.getByRole("button", { name: "Retirer ce mot" });
/** The action, closed until it's chosen. */
const retire = (page: Page) => page.locator("summary").filter({ hasText: "Retirer ce mot" });
const search = (page: Page) => page.getByRole("searchbox", { name: "Le mot commence par" });
const kind = (page: Page) => page.getByRole("combobox", { name: "Désigne" });
const state = (page: Page) => page.locator(".head-line .badge");
const history = (page: Page) => page.getByRole("region", { name: "Historique" }).getByRole("listitem");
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

test("S02 / Mots des acheteurs: each word with what it stands for and its state (ai §17)", async ({
  page,
  context,
}) => {
  await open(page, context, LIST);
  await expect(title(page)).toHaveText("Mots des acheteurs");
  await standsIn(page, "Catalogue", { back: "Recherches" });
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual(["/v1/studio/ai/vocabulary"]);
  await expect(rows(page)).toHaveText([
    /^frigo\s*Réfrigérateurs\s*Utilisé\s*Ouvrir\s*frigo$/u,
    new RegExp(`^full hd\\s*Téléviseurs · Résolution${NBSP}: Full HD\\s*Utilisé\\s*Ouvrir`, "u"),
    /^portable\s*Téléphones ou Ordinateurs\s*Utilisé\s*Ouvrir/u,
    /^ventilo\s*Ventilateurs\s*Utilisé\s*Ouvrir/u,
  ]);
  await expect(page.getByRole("link", { name: "Ouvrir portable" })).toHaveAttribute("href", `${LIST}/voc_portable`);
  await expect(page.getByText("Les autres noms d’un seul produit se changent sur sa page.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ajouter un mot" })).toHaveAttribute("href", `${LIST}/nouveau`);
  await expect(page.getByRole("navigation", { name: "Pages de la liste" })).toHaveCount(0);
  await expect(search(page)).toHaveValue("");
  await expect(kind(page)).toHaveValue("");
  await accessible(page);
  await shoot(page, "S02-vocabulaire");
});

test("S02 / Mots des acheteurs: a search and a kind, sent as the page's address, kept by a word's page, and none found", async ({
  page,
  context,
}) => {
  await open(page, context, LIST, { listStudioVocabulary: "example=empty" });
  await expect(page.getByRole("region", { name: "Aucun mot pour l’instant" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  // Nothing to search in.
  await expect(search(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-vide", ["390", "1280"]);

  await mock(context, VENTILO_ANSWERS);
  await page.reload();
  await search(page).fill("  port ");
  await kind(page).selectOption({ label: "Plusieurs catégories, au choix" });
  await resetSeen();
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}?recherche=++port+&type=clarifier`);
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual(["/v1/studio/ai/vocabulary?kind=clarify&q=port"]);
  await expect(search(page)).toHaveValue("port");
  await expect(kind(page)).toHaveValue("clarifier");
  // A word opened from it leads back to the same search.
  await page.getByRole("link", { name: "Ouvrir ventilo" }).click();
  await expect(page).toHaveURL(`${BASE}${VENTILO}?recherche=port&type=clarifier`);
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?recherche=port&type=clarifier`);

  await mock(context, { listStudioVocabulary: "example=empty" });
  await page.goto(`${LIST}?recherche=port&type=clarifier`);
  const none = page.getByRole("region", { name: "Aucun mot trouvé" });
  await expect(none).toContainText("Aucun mot ne correspond à cette recherche.");
  await accessible(page);
  await shoot(page, "S02-vocabulaire-recherche-vide", ["390", "1280"]);
  await none.getByRole("link", { name: "Effacer les filtres" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}`);
});

test("S02 / Mots des acheteurs over pages, a term retired, and nothing planted reaching it (T9)", async ({
  page,
  context,
}) => {
  await open(page, context, `${LIST}?type=categorie`, { listStudioVocabulary: "example=web-vocabulary-synonyms" });
  await expect(rows(page)).toHaveText([/^ventilo\s*Ventilateur\s*Utilisé/u, /^frigo\s*Réfrigérateur\s*Utilisé/u]);
  await nothingPlanted(page);
  const next = page.getByRole("link", { name: "Page suivante" });
  await expect(next).toHaveAttribute("href", `${LIST}?type=categorie&curseur=page-2%2Fafter%2Bfrigo`);
  await resetSeen();
  await next.click();
  await expect(page).toHaveURL(`${BASE}${LIST}?type=categorie&curseur=page-2%2Fafter%2Bfrigo`);
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual([
    "/v1/studio/ai/vocabulary?kind=category&cursor=page-2%2Fafter%2Bfrigo",
  ]);
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute("href", `${LIST}?type=categorie`);

  // A later page with none left: the first page, with the same kind.
  await mock(context, { listStudioVocabulary: "example=empty" });
  await page.reload();
  await expect(page).toHaveURL(`${BASE}${LIST}?type=categorie`);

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
  await expect(rows(page)).toHaveText([/^glacière\s*Réfrigérateur\s*Retiré/u, /^frigo.*Utilisé/u]);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-retire-liste", ["1280"]);

  // A phrase with a mark that turns text around: the page is unavailable rather than show it.
  await open(page, context, LIST, { listStudioVocabulary: "example=web-vocabulary-bad-phrase" });
  await expect(page.getByRole("alert", { name: "Mots des acheteurs indisponibles" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("S02 / Mots des acheteurs, one word: what it stands for, its history, and its actions (ai §16.2)", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, VENTILO_ANSWERS);
  await expect(title(page)).toHaveText(`«${NBSP}ventilo${NBSP}»`);
  await expect(state(page)).toHaveText("Utilisé");
  await standsIn(page, "Catalogue", { back: "Mots des acheteurs" });
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual(["/v1/studio/ai/vocabulary/voc_ventilo"]);
  await expect(fact(page, "Désigne")).toHaveText("Ventilateur");
  // Oldest first, as every record's history.
  await expect(history(page)).toHaveText([
    /^Ajouté\s*Opérateur · 1er\snovembre à 10\sh\s*Ajouter le synonyme local ventilo\.$/u,
    /^Modifié\s*Ben · 15\snovembre à 08:40\s*Préciser le libellé du terme de catalogue\.$/u,
  ]);
  await expect(page.getByRole("link", { name: "Modifier" })).toHaveAttribute("href", `${VENTILO}/modifier`);
  // The retirement's form opens on selection.
  await expect(reason(page)).toBeHidden();
  await nothingPlanted(page);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-terme");
  await retire(page).click();
  await expect(page.getByText("Il ne servira plus à comprendre les nouvelles recherches.")).toBeVisible();
  await confirmedBy(page, retireButton(page));
  await accessible(page);
  await shoot(page, "S02-vocabulaire-terme-a-retirer", ["390", "1280"]);
});

test("S02 / Mots des acheteurs, one word: the categories a buyer chooses between", async ({ page, context }) => {
  await open(page, context, `${LIST}/voc_portable`, {
    getStudioVocabularyTerm: "example=web-vocabulary-term-portable",
  });
  await expect(title(page)).toHaveText(`«${NBSP}portable${NBSP}»`);
  await expect(fact(page, "L’acheteur choisit entre")).toHaveText("TéléphoneOrdinateur portable");
});

test("S02 / Mots des acheteurs, one word: retired under If-Match and one key, said done, nothing sent without a reason (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, {
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-retired",
    retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired",
  });
  await retire(page).click();
  await retireButton(page).click();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(reason(page)).toBeFocused();
  expect(await sent(RETIREMENT)).toHaveLength(0);
  await reason(page).fill("Retirer temporairement ce synonyme pour vérification.");
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Mot retiré");
  await expect(result(page)).toBeFocused();
  const [retired] = await sent(RETIREMENT);
  expect(retired?.ifMatch).toBe('"2"');
  expect(retired?.idempotencyKey).toMatch(UUID);
  expect(retired?.body).toEqual({ reason: "Retirer temporairement ce synonyme pour vérification." });
  await expect(retireButton(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Modifier" })).toHaveCount(0);
  // The page read again: the word retired, its retirement last in the history, the result kept.
  await expect(state(page)).toHaveText("Retiré");
  await expect(history(page).last()).toContainText(/^Retiré\s*Ben · 2\sdécembre à 08:40/u);
  await expect(result(page)).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-vocabulaire-terme-retrait", ["390", "1280"]);
});

test("S02 / Mots des acheteurs, one word: a retirement with no answer is retried with the same key", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, { ...VENTILO_ANSWERS, retireStudioVocabularyTerm: "code=502" });
  await retire(page).click();
  await reason(page).fill("Doublon de « ventilateur ».");
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Mot peut-être retiré");
  await expect(result(page)).toBeFocused();
  await expect(reason(page)).toHaveValue("Doublon de « ventilateur ».");
  await accessible(page);
  await shoot(page, "S02-vocabulaire-retrait-sans-reponse", ["390"]);

  await mock(context, { ...VENTILO_ANSWERS, retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired" });
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Mot retiré");
  const tries = await sent(RETIREMENT);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
});

test("S02 / Mots des acheteurs, one word: a reason typed over two lines is counted and sent as it was typed", async ({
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
  await retire(page).click();
  await reason(page).fill(typed);
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Mot retiré");
  await expect(result(page)).toBeFocused();
  const [retired] = await sent(RETIREMENT);
  expect(retired?.body).toEqual({ reason: typed });
});

test("S02 / Mots des acheteurs, one word: a version changed meanwhile reads the term again, and the retry sends it under a new key (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, {
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-changed",
    retireStudioVocabularyTerm: "code=409, example=VERSION_CONFLICT",
  });
  await retire(page).click();
  await reason(page).fill("Doublon de « ventilateur ».");
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Le mot a changé");
  // Read again: the change last in the history, the reason kept in its field.
  await expect(history(page).last()).toContainText("Rattacher aux ventilateurs sur pied.");
  expect(await asked("/v1/studio/ai/vocabulary/voc_ventilo")).toHaveLength(2);
  await expect(reason(page)).toHaveValue("Doublon de « ventilateur ».");

  await mock(context, {
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-changed",
    retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired",
  });
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Mot retiré");
  await expect(result(page)).toBeFocused();
  const [first, second] = await sent(RETIREMENT);
  expect(first?.ifMatch).toBe('"2"');
  expect(second?.ifMatch).toBe('"3"');
  expect(second?.idempotencyKey).toMatch(UUID);
  expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
});

test("S02 / Mots des acheteurs, one word: the API's refusals of a retirement, each said", async ({ page, context }) => {
  for (const [answer, check] of [
    [
      "code=409, example=STATE_CONFLICT",
      async () => {
        await expect(result(page)).toHaveText("Mot déjà retiré");
        await expect(result(page)).toBeFocused();
        await expect(retireButton(page)).toHaveCount(0);
      },
    ],
    [
      "code=409, example=VERSION_CONFLICT",
      async () => {
        await expect(result(page)).toHaveText("Le mot a changé");
        await expect(reason(page)).toHaveValue("Motif.");
      },
    ],
    [
      "code=404, example=NOT_FOUND",
      async () => {
        await expect(result(page)).toHaveText("Mot introuvable");
        await expect(retireButton(page)).toHaveCount(0);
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
    await retire(page).click();
    await reason(page).fill("Motif.");
    await retireButton(page).click();
    await check();
    await accessible(page);
  }

  // The reason itself refused: said at its field, kept there, and said until it's changed.
  const refusedReason = page.getByText("Le service n’a pas accepté ce motif. Modifiez-le, puis réessayez.");
  await open(page, context, VENTILO, {
    ...VENTILO_ANSWERS,
    retireStudioVocabularyTerm: "example=web-vocabulary-retire-reason-refused",
  });
  await retire(page).click();
  await reason(page).fill("Motif.");
  await retireButton(page).click();
  await expect(result(page)).toHaveText("Mot non retiré");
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
  await retire(page).click();
  await retireButton(page).click();
  const missing = page.getByText("Indiquez le motif, en 500 caractères au plus.");
  await expect(missing).toBeVisible();
  await expect(reason(page)).toBeFocused();
  await reason(page).fill("Doublon.");
  await expect(missing).toHaveCount(0);
});

test("S02 / Mots des acheteurs, a word retired: its history, and no retirement offered", async ({ page, context }) => {
  await open(page, context, `${LIST}/voc_glacier`, { getStudioVocabularyTerm: "example=web-vocabulary-term-retired" });
  await expect(title(page)).toHaveText(`«${NBSP}glacière${NBSP}»`);
  await expect(state(page)).toHaveText("Retiré");
  await expect(page.getByText("Ce mot ne sert plus à comprendre les nouvelles recherches.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Actions" })).toHaveCount(0);
  await expect(history(page)).toHaveCount(3);
  await expect(history(page).last()).toContainText(/^Retiré.*Mot trop large :\s*les acheteurs/su);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-terme-retire", ["1280", "390"]);
});

test("S02 / Mots des acheteurs: a term not found, the API not answering or refusing, and a role the pages lack", async ({
  page,
  context,
}) => {
  await open(page, context, `${LIST}/voc_nulle_part`, { getStudioVocabularyTerm: "code=404, example=NOT_FOUND" });
  await expect(title(page)).toHaveText("Mot introuvable");
  await expect(page.getByRole("link", { name: "Voir les mots des acheteurs" })).toHaveAttribute("href", LIST);
  await accessible(page);
  // An address no term can have: the same page, and the API not asked (T7).
  await resetSeen();
  await page.goto(`${LIST}/voc.ventilo`);
  await expect(title(page)).toHaveText("Mot introuvable");
  expect(await asked("/v1/studio/ai/vocabulary")).toEqual([]);

  await open(page, context, VENTILO, { getStudioVocabularyTerm: "code=502" });
  await expect(page.getByRole("alert", { name: "Mot indisponible" })).toContainText(/Le\sservice\sne\srépond\spas/u);
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", VENTILO);

  await open(page, context, `${LIST}?recherche=hd&type=valeur`, {
    listStudioVocabulary: "code=422, example=INVALID_REQUEST",
  });
  await expect(page.getByRole("alert", { name: "Mots des acheteurs indisponibles" })).toContainText(/Référence\sreq_/u);
  await expect(page.getByRole("alert").getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute(
    "href",
    LIST,
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    `${LIST}?recherche=hd&type=valeur`,
  );
  await accessible(page);
  await shoot(page, "S02-vocabulaire-indisponible", ["390", "1280"]);

  // Support: no vocabulary among the catalog's pages, and the API's refusal if asked anyway.
  await open(page, context, "/catalogue/recherche", { getStudioOverview: "example=web-support" });
  await expect(title(page)).toHaveText("Recherches sans résultat");
  await expect(page.getByRole("link", { name: "Mots des acheteurs" })).toHaveCount(0);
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

test("S02 / Mots des acheteurs's pages while they load", async ({ page, context }) => {
  for (const [path, operation, loading] of [
    [LIST, "listStudioVocabulary", "Chargement des mots des acheteurs…"],
    [VENTILO, "getStudioVocabularyTerm", "Chargement du mot…"],
  ] as const) {
    await open(page, context, "/a-traiter", { [operation]: "wait=5" });
    const going = page.goto(path);
    await expect(page.getByRole("status").filter({ hasText: loading })).toBeAttached();
    await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
    if (path === LIST) await shoot(page, "S02-vocabulaire-chargement", ["390", "1280"]);
    await going;
  }
});

test("S02 / Mots des acheteurs from the keyboard alone: the search, a term and its retirement", async ({
  page,
  context,
}) => {
  await open(page, context, LIST);
  await expect(title(page)).toHaveText("Mots des acheteurs");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Ajouter un mot" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(search(page)).toBeFocused();
  await page.keyboard.type("frigo");
  await page.keyboard.press("Tab");
  await expect(kind(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Rechercher" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE}${LIST}?recherche=frigo&type=`);

  await open(page, context, VENTILO, {
    ...VENTILO_ANSWERS,
    retireStudioVocabularyTerm: "example=web-vocabulary-ventilo-retired",
  });
  await expect(title(page)).toHaveText(`«${NBSP}ventilo${NBSP}»`);
  await retire(page).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(reason(page)).toBeFocused();
  await page.keyboard.type("Retirer pour vérification.");
  await page.keyboard.press("Tab");
  await expect(retireButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(result(page)).toHaveText("Mot retiré");
  await expect(result(page)).toBeFocused();
});
