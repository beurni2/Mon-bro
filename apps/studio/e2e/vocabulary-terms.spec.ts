// S02 / Mots des acheteurs: a word added and one changed, against the contract's mock (ai §16.2, §17;
// ADR-041; T6, T7, T9, T51, T54, T68; docs/plans/studio-redesign.md, slice 5b): a word and what it stands
// for, created under one key kept while the form is the same and in doubt until its own key answers; a term
// restated whole under If-Match and no key, read first so one changed meanwhile sends nothing; each refusal
// at its field, the phrase's holder named and linked; who may add or change one (the administration), the
// loading, and the keyboard.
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
} from "./helpers.ts";

const NBSP = "\u00A0";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const LIST = "/catalogue/vocabulaire";
const NEW = `${LIST}/nouveau`;
const VENTILO = `${LIST}/voc_ventilo`;
const EDIT = `${VENTILO}/modifier`;
const API = "/v1/studio/ai/vocabulary";
const CATEGORIES = { listStudioCategories: "example=web-vocabulary-categories" } as const;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const phrase = (page: Page) => page.getByRole("textbox", { name: "Mot ou expression" });
const kind = (page: Page) => page.getByRole("combobox", { name: "Désigne", exact: true });
const catalog = (page: Page) => page.getByRole("combobox", { name: "Catégorie", exact: true });
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif" });
const createButton = (page: Page) => page.getByRole("button", { name: "Ajouter ce mot" });
const saveButton = (page: Page) => page.getByRole("button", { name: "Enregistrer", exact: true });
const problem = (page: Page) => page.locator("#problem-title");
const fixFields = (page: Page) =>
  page.getByRole("status").getByText(`Corrigez les champs signalés${NBSP}: rien n’a été enregistré.`);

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

async function sent(method: "POST" | "PUT", path: string) {
  return (await seenByApi()).filter((seen) => seen.method === method && seen.path === path);
}

async function asked(prefix: string): Promise<string[]> {
  return (await seenByApi())
    .filter((seen) => seen.method === "GET" && seen.path.startsWith(prefix))
    .map((seen) => seen.path);
}

const optionsOf = async (page: Page, name: string) =>
  page.getByRole("combobox", { name, exact: true }).locator("option").allTextContents();

test("S02 / Mots des acheteurs / a word added under one key, and its page says so (T54)", async ({ page, context }) => {
  await open(page, context, LIST, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "example=web-vocabulary-brasseur-created",
    getStudioVocabularyTerm: "example=web-vocabulary-term-brasseur",
  });
  await page.getByRole("link", { name: "Ajouter un mot" }).click();
  await expect(page).toHaveURL(`${BASE}${NEW}`);
  await expect(title(page)).toHaveText("Ajouter un mot");
  await standsIn(page, "Catalogue", { back: "Mots des acheteurs" });
  await expect(kind(page)).toHaveValue("category");
  expect(await optionsOf(page, "Désigne")).toEqual(["Une catégorie", "Une valeur", "Plusieurs catégories, au choix"]);
  expect(await optionsOf(page, "Catégorie")).toEqual([
    "Choisir une catégorie",
    "Électroménager",
    "Électroménager · Réfrigérateur",
    "Électroménager · Ventilateur",
    "Électronique",
    "Électronique · Ordinateur portable",
    "Électronique · Téléphone",
    "Électronique · Téléviseur",
  ]);
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", LIST);
  await phrase(page).fill("brasseur");
  await catalog(page).selectOption({ label: "Électroménager · Ventilateur" });
  await reason(page).fill("Mot courant au marché.");
  await confirmedBy(page, createButton(page));
  await accessible(page);
  await shoot(page, "S02-vocabulaire-nouveau-terme", ["1280", "390"]);

  await resetSeen();
  await createButton(page).click();
  // The step leads to the term's page with `?cree=1`, whose notice is said once: the address then
  // loses it, so a reload or a shared link says nothing.
  await expect(page).toHaveURL(`${BASE}${LIST}/voc_brasseur`);
  await expect(title(page)).toHaveText(`«${NBSP}brasseur${NBSP}»`);
  const done = page.getByRole("status").getByRole("heading", { name: "Mot ajouté" });
  await expect(done).toBeFocused();
  await expect(fact(page, "Désigne")).toHaveText("Ventilateur");
  await page.reload();
  await expect(title(page)).toHaveText(`«${NBSP}brasseur${NBSP}»`);
  await expect(page.getByRole("heading", { name: "Mot ajouté" })).toHaveCount(0);
  // Nor on a page that doesn't read so: a term past version 1 isn't "ajouté".
  await mock(context, { getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" });
  await page.goto(`${VENTILO}?cree=1`);
  await expect(title(page)).toHaveText(`«${NBSP}ventilo${NBSP}»`);
  await expect(page.getByRole("heading", { name: "Mot ajouté" })).toHaveCount(0);
  const [created, ...more] = await sent("POST", API);
  expect(more).toHaveLength(0);
  expect(created?.idempotencyKey).toMatch(UUID);
  expect(created?.ifMatch).toBeNull();
  expect(created?.body).toEqual({
    kind: "category",
    phrase: "brasseur",
    category_id: "cat_ventilateurs",
    reason: "Mot courant au marché.",
  });
  await accessible(page);
  await shoot(page, "S02-vocabulaire-terme-cree", ["1280"]);
});

test("S02 / Mots des acheteurs, a word added: a value, and a choice of categories, each kind's fields and body", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, { ...CATEGORIES, createStudioVocabularyTerm: "code=502" });
  await kind(page).selectOption({ label: "Une valeur" });
  const category = page.getByRole("combobox", { name: "Catégorie", exact: true });
  const attribute = page.getByRole("combobox", { name: "Caractéristique" });
  await expect(page.getByRole("combobox", { name: "Valeur" })).toBeDisabled();
  await category.selectOption({ label: "Électroménager" });
  await expect(
    page.getByText("Cette catégorie n’a pas encore de caractéristiques publiées. Choisissez-en une autre."),
  ).toBeVisible();
  await category.selectOption({ label: "Électronique · Téléviseur" });
  expect(await optionsOf(page, "Caractéristique")).toEqual([
    "Choisir une caractéristique",
    "Écran (pouces)",
    "Smart TV",
    "Résolution",
  ]);

  // A number: typed with a comma, refused at its field when it isn't one, nothing sent.
  await attribute.selectOption({ label: "Écran (pouces)" });
  const number = page.getByRole("textbox", { name: "Valeur" });
  await expect(page.getByText("Un nombre, en pouces, par exemple 43 ou 2,5.")).toBeVisible();
  await phrase(page).fill("grand écran");
  await number.fill("quarante");
  await reason(page).fill("Mot courant.");
  await resetSeen();
  await createButton(page).click();
  await expect(fixFields(page)).toBeVisible();
  await expect(page.locator("#field-value-error")).toHaveText("Écrivez un nombre, par exemple 43 ou 2,5.");
  await expect(number).toBeFocused();
  expect(await sent("POST", API)).toHaveLength(0);

  // A choice: its values from the published schema.
  await attribute.selectOption({ label: "Résolution" });
  expect(await optionsOf(page, "Valeur")).toEqual(["Choisir une valeur", "HD", "Full HD", "4K"]);
  await page.getByRole("combobox", { name: "Valeur" }).selectOption({ label: "Full HD" });
  await phrase(page).fill("full hd");
  await expect(fixFields(page)).toHaveCount(0);
  await createButton(page).click();
  await expect(problem(page)).toHaveText("Mot peut-être ajouté");
  const [valueSent] = await sent("POST", API);
  expect(valueSent?.body).toEqual({
    kind: "attribute_value",
    phrase: "full hd",
    category_id: "cat_televiseurs",
    value: { type: "choice", key: "resolution", value: "full_hd" },
    reason: "Mot courant.",
  });

  // A phrase to clarify: two to five categories, as boxes.
  await open(page, context, NEW, { ...CATEGORIES, createStudioVocabularyTerm: "code=502" });
  await kind(page).selectOption({ label: "Plusieurs catégories, au choix" });
  const choices = page.getByRole("group", { name: "Catégories au choix" });
  await expect(choices).toContainText("Entre 2 et 5. L’acheteur choisit celle qu’il cherche.");
  await phrase(page).fill("portable");
  await choices.getByRole("checkbox", { name: "Électronique · Téléphone" }).check();
  await reason(page).fill("Ambigu en ville.");
  await createButton(page).click();
  await expect(page.locator("#categories-error")).toHaveText("Cochez entre 2 et 5 catégories.");
  // The first box takes the focus, each box marked refused.
  await expect(page.locator("#field-categories")).toBeFocused();
  await expect(choices.getByRole("checkbox").first()).toHaveAttribute("aria-invalid", "true");
  await choices.getByRole("checkbox", { name: "Électronique · Ordinateur portable" }).check();
  await expect(page.locator("#categories-error")).toHaveText("");
  await accessible(page);
  await shoot(page, "S02-vocabulaire-nouveau-terme-clarifier", ["390"]);
  await createButton(page).click();
  await expect(problem(page)).toHaveText("Mot peut-être ajouté");
  const [clarifySent] = await sent("POST", API);
  expect(clarifySent?.body).toEqual({
    kind: "clarify",
    phrase: "portable",
    // In the boxes' order, by path.
    category_ids: ["cat_ordinateurs", "cat_telephones"],
    reason: "Ambigu en ville.",
  });
});

test("S02 / Mots des acheteurs, a word added: Studio's own checks at each field, nothing sent", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, CATEGORIES);
  await createButton(page).click();
  await expect(fixFields(page)).toBeVisible();
  await expect(phrase(page)).toBeFocused();
  await expect(page.locator("#field-phrase-error")).toHaveText("Écrivez le mot.");
  await expect(page.locator("#field-category-error")).toHaveText("Choisissez une catégorie.");
  await expect(page.locator("#reason-error")).toHaveText("Indiquez le motif, en 500 caractères au plus.");
  await expect(phrase(page)).toHaveAttribute("aria-invalid", "true");
  await accessible(page);
  await shoot(page, "S02-vocabulaire-nouveau-terme-incomplet", ["390"]);
  // A field typed in again lets its refusal go.
  await phrase(page).fill("brasseur");
  await expect(page.locator("#field-phrase-error")).toHaveText("");
  await expect(fixFields(page)).toBeVisible();
  expect(await sent("POST", API)).toHaveLength(0);
});

test("S02 / Mots des acheteurs / Conflit: a phrase another term holds named and linked at its field, then a category no longer active", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "example=web-vocabulary-phrase-taken",
    listStudioVocabulary: "example=web-vocabulary-first-page",
  });
  await phrase(page).fill("Ventilo");
  await catalog(page).selectOption({ label: "Électroménager · Ventilateur" });
  await reason(page).fill("Ajouter une expression locale approuvée.");
  await createButton(page).click();
  await expect(fixFields(page)).toBeVisible();
  await expect(page.locator("#field-phrase-error")).toContainText("Ce mot est déjà dans la liste, pour Ventilateur.");
  await expect(
    page.locator("#field-phrase-error").getByRole("link", { name: `Ouvrir «${NBSP}ventilo${NBSP}»` }),
  ).toHaveAttribute("href", VENTILO);
  await expect(phrase(page)).toBeFocused();
  expect(await asked(`${API}?`)).toEqual([`${API}?status=active&q=Ventilo`]);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-conflit", ["1280", "390"]);

  // The phrase changed while it was sent: the refusal isn't of what the field says now, so the form says
  // it wasn't recorded, and takes the focus.
  await mock(context, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "wait=1, example=web-vocabulary-phrase-taken",
    listStudioVocabulary: "example=web-vocabulary-first-page",
  });
  const notSaved = page.getByRole("alert", { name: "Mot non enregistré" });
  await phrase(page).fill("Ventilos");
  // Corrected once refused: the field's words go, and nothing new is announced.
  await expect(page.locator("#field-phrase-error")).toHaveText("");
  await expect(notSaved).toHaveCount(0);
  await createButton(page).click();
  await phrase(page).fill("brasseur");
  await expect(notSaved).toContainText(/Rien n’a été modifié\./u);
  await expect(notSaved.getByRole("heading")).toBeFocused();
  await expect(page.locator("#field-phrase-error")).toHaveText("");
  await expect(fixFields(page)).toHaveCount(0);
  await accessible(page);

  await mock(context, { ...CATEGORIES, createStudioVocabularyTerm: "example=web-vocabulary-category-inactive" });
  await createButton(page).click();
  await expect(page.locator("#field-category-error")).toHaveText(
    "Cette catégorie n’est plus active. Choisissez-en une autre.",
  );
  await expect(catalog(page)).toBeFocused();
  await expect(page.locator("#field-phrase-error")).toHaveText("");
  const tries = await sent("POST", API);
  expect(tries).toHaveLength(3);
  // Two bodies, two keys: the first was answered, so nothing of it is in doubt.
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
  await expect(page.getByText("le mot a peut-être été ajouté")).toHaveCount(0);
});

test("S02 / Mots des acheteurs, a word added: a creation with no answer is sent again under its key, and no other form meanwhile (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, { ...CATEGORIES, createStudioVocabularyTerm: "code=502" });
  await phrase(page).fill("brasseur");
  await catalog(page).selectOption({ label: "Électroménager · Ventilateur" });
  await reason(page).fill("Mot courant au marché.");
  await createButton(page).click();
  await expect(problem(page)).toHaveText("Mot peut-être ajouté");
  await expect(problem(page)).toBeFocused();
  await expect(page.getByRole("alert").filter({ hasText: "Mot peut-être ajouté" })).toContainText(
    `Envoyez à nouveau sans rien modifier${NBSP}: le mot ne sera ajouté qu’une fois.`,
  );
  await accessible(page);
  await shoot(page, "S02-vocabulaire-creation-sans-reponse", ["390"]);

  // Another form while the first is in doubt: nothing sent.
  await phrase(page).fill("brasseurs");
  await createButton(page).click();
  await expect(problem(page)).toHaveText("Un envoi reste sans réponse");
  expect(await sent("POST", API)).toHaveLength(1);

  // The same form again: the same key, whose receipt opens the term.
  await mock(context, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "example=web-vocabulary-brasseur-created",
    getStudioVocabularyTerm: "example=web-vocabulary-term-brasseur",
  });
  await phrase(page).fill("brasseur");
  await createButton(page).click();
  await expect(page).toHaveURL(`${BASE}${LIST}/voc_brasseur`);
  const tries = await sent("POST", API);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
});

test("S02 / Mots des acheteurs, a word changed: the term restated whole under If-Match and no key, read first, and said saved", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, {
    ...CATEGORIES,
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-saved",
    updateStudioVocabularyTerm: "example=web-vocabulary-ventilo-saved",
  });
  const change = page.getByRole("link", { name: "Modifier" });
  await expect(change).toHaveAttribute("href", EDIT);
  await resetSeen();
  await change.click();
  await expect(page).toHaveURL(`${BASE}${EDIT}`);
  await expect(title(page)).toHaveText(`Modifier «${NBSP}ventilo${NBSP}»`);
  await standsIn(page, "Catalogue", { back: "Mot" });
  await expect(phrase(page)).toHaveValue("ventilo");
  await expect(kind(page)).toHaveCount(0);
  await expect(page.getByText("Ce choix ne se modifie pas.")).toBeVisible();
  await expect(catalog(page)).toHaveValue("cat_ventilateurs");
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", VENTILO);
  await catalog(page).selectOption({ label: "Électroménager · Réfrigérateur" });
  await reason(page).fill("Rattacher aux réfrigérateurs.");
  await confirmedBy(page, page.getByRole("button", { name: /^Enregistrer/u }));
  await accessible(page);
  await shoot(page, "S02-vocabulaire-modifier", ["1280", "390"]);

  await saveButton(page).click();
  await expect(page).toHaveURL(`${BASE}${VENTILO}`);
  await expect(page.getByRole("status").getByRole("heading", { name: "Mot enregistré" })).toBeFocused();
  await expect(fact(page, "Désigne")).toHaveText("Réfrigérateur");
  const reads = (await seenByApi()).filter((seen) => seen.path === `${API}/voc_ventilo`).map((seen) => seen.method);
  expect(reads).toEqual(["GET", "GET", "PUT", "GET"]);
  const [saved] = await sent("PUT", `${API}/voc_ventilo`);
  expect(saved?.ifMatch).toBe('"2"');
  expect(saved?.idempotencyKey).toBeNull();
  expect(saved?.body).toEqual({
    kind: "category",
    phrase: "ventilo",
    category_id: "cat_refrigerateurs",
    reason: "Rattacher aux réfrigérateurs.",
  });
});

test("S02 / Mots des acheteurs, a word changed: a term changed meanwhile sends nothing, is laid under the fields left alone, and the next press sends at its version", async ({
  page,
  context,
}) => {
  await open(page, context, EDIT, {
    ...CATEGORIES,
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-changed-meanwhile",
    updateStudioVocabularyTerm: "example=web-vocabulary-ventilo-saved",
  });
  await catalog(page).selectOption({ label: "Électroménager · Réfrigérateur" });
  await reason(page).fill("Rattacher aux réfrigérateurs.");
  await saveButton(page).click();
  await expect(problem(page)).toHaveText("Le mot a changé");
  await expect(problem(page)).toBeFocused();
  await expect(page.getByRole("alert").filter({ hasText: "Le mot a changé" })).toContainText(
    `Il dit maintenant «${NBSP}ventilos${NBSP}», pour Ventilateur.`,
  );
  await expect(page.getByRole("alert").filter({ hasText: "Le mot a changé" })).toContainText(
    "Vos champs modifiés sont gardés, les autres suivent le mot.",
  );
  // The phrase, left alone, is the one now read; the category the operator chose stays, with the reason.
  await expect(phrase(page)).toHaveValue("ventilos");
  await expect(catalog(page)).toHaveValue("cat_refrigerateurs");
  await expect(reason(page)).toHaveValue("Rattacher aux réfrigérateurs.");
  expect(await sent("PUT", `${API}/voc_ventilo`)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-modifier-change", ["390"]);

  await saveButton(page).click();
  await expect(page).toHaveURL(`${BASE}${VENTILO}`);
  const [saved] = await sent("PUT", `${API}/voc_ventilo`);
  expect(saved?.ifMatch).toBe('"3"');
  expect(saved?.body).toEqual({
    kind: "category",
    phrase: "ventilos",
    category_id: "cat_refrigerateurs",
    reason: "Rattacher aux réfrigérateurs.",
  });
});

test("S02 / Mots des acheteurs, a word changed: nothing to save, no answer, a term retired meanwhile, and one retired already", async ({
  page,
  context,
}) => {
  const answers = { ...CATEGORIES, getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" };
  await open(page, context, EDIT, answers);
  await reason(page).fill("Rien.");
  await saveButton(page).click();
  await expect(problem(page)).toHaveText("Aucune modification");
  expect(await sent("PUT", `${API}/voc_ventilo`)).toHaveLength(0);

  // The term unread before the change, nothing in doubt: nothing sent, and nothing claimed.
  await mock(context, { ...CATEGORIES, getStudioVocabularyTerm: "code=502" });
  await catalog(page).selectOption({ label: "Électroménager · Réfrigérateur" });
  await saveButton(page).click();
  await expect(problem(page)).toHaveText("Mot indisponible");
  await expect(page.getByRole("alert").filter({ hasText: "Mot indisponible" })).toContainText(
    `Le mot n’a pas pu être relu${NBSP}: rien n’a été envoyé.`,
  );
  await expect(page.getByText(/peut-être\s(?:été\s)?enregistré/u)).toHaveCount(0);
  expect(await sent("PUT", `${API}/voc_ventilo`)).toHaveLength(0);

  await mock(context, { ...answers, updateStudioVocabularyTerm: "code=502" });
  await saveButton(page).click();
  await expect(problem(page)).toHaveText("Changements peut-être enregistrés");
  await expect(page.getByRole("alert").filter({ hasText: "Changements peut-être enregistrés" })).toContainText(
    "rien n’est envoyé s’il est déjà à jour.",
  );
  // Again: the term read first, still at the form's version, so the change is sent again.
  await resetSeen();
  await saveButton(page).click();
  // The same panel answers again: the requests the API saw say the press went through.
  await expect
    .poll(async () =>
      (await seenByApi()).filter((seen) => seen.path === `${API}/voc_ventilo`).map((seen) => seen.method),
    )
    .toEqual(["GET", "PUT"]);
  await expect(saveButton(page)).toBeEnabled();
  await expect(problem(page)).toHaveText("Changements peut-être enregistrés");

  await mock(context, { ...answers, updateStudioVocabularyTerm: "code=409, example=STATE_CONFLICT" });
  await saveButton(page).click();
  const retired = page.getByRole("status").filter({ has: page.getByRole("heading", { name: "Mot retiré" }) });
  await expect(retired).toContainText("Il ne se modifie plus.");
  await expect(page.getByRole("heading", { name: "Mot retiré" })).toBeFocused();
  await expect(saveButton(page)).toHaveCount(0);
  await expect(retired.getByRole("link", { name: "Revenir au mot" })).toHaveAttribute("href", VENTILO);

  // A term retired already: no form, and no "Modifier" on its page.
  await open(page, context, `${LIST}/voc_glacier/modifier`, {
    ...CATEGORIES,
    getStudioVocabularyTerm: "example=web-vocabulary-term-retired",
  });
  await expect(
    page.getByText("Ce mot ne sert plus à comprendre les nouvelles recherches. Il ne se modifie plus."),
  ).toBeVisible();
  await expect(saveButton(page)).toHaveCount(0);
  await page.goto(`${LIST}/voc_glacier`);
  await expect(page.getByRole("link", { name: /^Modifier/u })).toHaveCount(0);
});

test("S02 / Mots des acheteurs, a word added or changed: a role they're not for, the API refusing, the categories unread, and loading", async ({
  page,
  context,
}) => {
  const support = { getStudioOverview: "example=web-support", ...CATEGORIES } as const;
  for (const path of [NEW, EDIT]) {
    await open(page, context, path, { ...support, getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" });
    await expect(title(page)).toHaveText("Accès refusé");
    await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toBeVisible();
  }
  await accessible(page);

  // The API refusing the creation itself: the refused state, the way back.
  await open(page, context, NEW, { ...CATEGORIES, createStudioVocabularyTerm: "code=403, example=FORBIDDEN" });
  await phrase(page).fill("brasseur");
  await catalog(page).selectOption({ label: "Électroménager · Ventilateur" });
  await reason(page).fill("Mot courant.");
  await createButton(page).click();
  await expect(title(page)).toHaveText("Accès refusé");
  // The refusal replaces the form: its title takes the focus the button had (T51).
  await expect(problem(page)).toBeFocused();
  await expect(page.getByRole("link", { name: "Voir les mots des acheteurs" })).toHaveAttribute("href", LIST);

  // The categories unread: no form, and the way to try again.
  await open(page, context, NEW, { listStudioCategories: "code=502" });
  await expect(page.getByRole("alert", { name: "Formulaire indisponible" })).toContainText(
    /Le\sservice\sne\srépond\spas/u,
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", NEW);
  await expect(createButton(page)).toHaveCount(0);
  await open(page, context, `${LIST}/voc_nulle_part/modifier`, {
    ...CATEGORIES,
    getStudioVocabularyTerm: "code=404, example=NOT_FOUND",
  });
  await expect(title(page)).toHaveText("Mot introuvable");

  for (const [path, operation] of [
    [NEW, "listStudioCategories"],
    [EDIT, "getStudioVocabularyTerm"],
  ] as const) {
    await open(page, context, "/a-traiter", { [operation]: "wait=5" });
    const going = page.goto(path);
    await expect(page.getByRole("status").filter({ hasText: "Chargement du formulaire…" })).toBeAttached();
    await going;
  }
});

test("S02 / Mots des acheteurs, a word added from the keyboard alone", async ({ page, context }) => {
  await open(page, context, NEW, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "example=web-vocabulary-brasseur-created",
    getStudioVocabularyTerm: "example=web-vocabulary-term-brasseur",
  });
  await expect(title(page)).toHaveText("Ajouter un mot");
  await phrase(page).focus();
  await page.keyboard.type("brasseur");
  await page.keyboard.press("Tab");
  await expect(kind(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(catalog(page)).toBeFocused();
  await catalog(page).selectOption({ label: "Électroménager · Ventilateur" });
  await page.keyboard.press("Tab");
  await expect(reason(page)).toBeFocused();
  await page.keyboard.type("Mot courant au marché.");
  await page.keyboard.press("Tab");
  await expect(createButton(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Annuler" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE}${LIST}/voc_brasseur`);
});
