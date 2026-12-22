// Stage 2A, S02 / Vocabulaire / Nouveau terme and Modifier against the contract's mock (ai §16.2, §17;
// ADR-041; T6, T7, T9, T51, T54, T68; the web lane's Stage 2A plan, slice 4, part b), built from handoff
// 4's F20 and F21 (F21's warning beside its title from slice 6.2c): a term's kind and what it stands for,
// created under one key kept while the form is the same and in doubt until its own key answers; a term
// restated whole under If-Match and no key, read first so one changed meanwhile sends nothing; each refusal
// at its field, the phrase's holder named and linked; who may add or change one (the administration), the
// loading, and the keyboard.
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

const NBSP = "\u00A0";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const LIST = "/catalogue/vocabulaire";
const NEW = `${LIST}/nouveau`;
const VENTILO = `${LIST}/voc_ventilo`;
const EDIT = `${VENTILO}/modifier`;
const API = "/v1/studio/ai/vocabulary";
const CATEGORIES = { listStudioCategories: "example=web-vocabulary-categories" } as const;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const phrase = (page: Page) => page.getByRole("textbox", { name: "Terme local" });
const kind = (page: Page) => page.getByRole("combobox", { name: "Type", exact: true });
const catalog = (page: Page) => page.getByRole("combobox", { name: "Terme du catalogue" });
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif" });
const createButton = (page: Page) => page.getByRole("button", { name: "Créer le terme" });
const saveButton = (page: Page) => page.getByRole("button", { name: "Enregistrer", exact: true });
const problem = (page: Page) => page.locator("#problem-title");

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

test("S02 / Vocabulaire / Nouveau terme: F20's form, a synonym created under one key, and its page says so (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, LIST, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "example=web-vocabulary-brasseur-created",
    getStudioVocabularyTerm: "example=web-vocabulary-term-brasseur",
  });
  await page.getByRole("link", { name: "Nouveau terme" }).click();
  await expect(page).toHaveURL(`${BASE}${NEW}`);
  await expect(title(page)).toHaveText("Nouveau terme");
  await expect(page.getByText("Founder Studio · Catalogue")).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Rubriques de Catalogue" }).getByRole("link", { name: "Vocabulaire" }),
  ).toHaveAttribute("aria-current", "true");
  await expect(phrase(page)).toHaveAttribute("placeholder", "Saisir le terme");
  await expect(kind(page)).toHaveValue("category");
  expect(await optionsOf(page, "Type")).toEqual(["Synonyme", "Synonyme de valeur", "Phrase à clarifier"]);
  expect(await optionsOf(page, "Terme du catalogue")).toEqual([
    "Choisir une catégorie",
    "Électroménager",
    "Électroménager · Réfrigérateur",
    "Électroménager · Ventilateur",
    "Électronique",
    "Électronique · Ordinateur portable",
    "Électronique · Téléphone",
    "Électronique · Téléviseur",
  ]);
  await expect(page.getByText("Le serveur vérifie les conflits et la disponibilité des références")).toBeVisible();
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", LIST);
  await phrase(page).fill("brasseur");
  await catalog(page).selectOption({ label: "Électroménager · Ventilateur" });
  await reason(page).fill("Mot courant au marché.");
  await confirmedBy(page, page.getByRole("button", { name: "Créer le terme", exact: true }));
  await accessible(page);
  await shoot(page, "S02-vocabulaire-nouveau-terme", ["1280", "390"]);

  await resetSeen();
  await createButton(page).click();
  // The step leads to the term's page with `?cree=1`, whose notice is said once: the address then
  // loses it, so a reload or a shared link says nothing.
  await expect(page).toHaveURL(`${BASE}${LIST}/voc_brasseur`);
  await expect(title(page)).toHaveText("Terme · brasseur");
  const done = page.getByRole("status").filter({ has: page.getByRole("heading", { name: "Terme créé" }) });
  await expect(done).toContainText(/Version 1 · Ben · 2\sdécembre à 08:40/u);
  await page.reload();
  await expect(title(page)).toHaveText("Terme · brasseur");
  await expect(page.getByRole("heading", { name: "Terme créé" })).toHaveCount(0);
  // Nor on a page that doesn't read so: a term past version 1 isn't "créé".
  await mock(context, { getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" });
  await page.goto(`${VENTILO}?cree=1`);
  await expect(title(page)).toHaveText("Terme · ventilo");
  await expect(page.getByRole("heading", { name: "Terme créé" })).toHaveCount(0);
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

test("S02 / Vocabulaire / Nouveau terme: a value's synonym and a phrase to clarify, each kind's fields and body", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, { ...CATEGORIES, createStudioVocabularyTerm: "code=502" });
  await kind(page).selectOption({ label: "Synonyme de valeur" });
  const category = page.getByRole("combobox", { name: "Catégorie", exact: true });
  const attribute = page.getByRole("combobox", { name: "Attribut" });
  await expect(page.getByRole("combobox", { name: "Valeur" })).toBeDisabled();
  await category.selectOption({ label: "Électroménager" });
  await expect(
    page.getByText(`Cette catégorie n’a pas de schéma publié${NBSP}: choisissez-en une autre.`),
  ).toBeVisible();
  await category.selectOption({ label: "Électronique · Téléviseur" });
  expect(await optionsOf(page, "Attribut")).toEqual([
    "Choisir un attribut",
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
  await expect(title(page)).toHaveText("Corriger le terme");
  await expect(page.getByText("La validation a refusé un champ.")).toBeVisible();
  await expect(page.locator("#field-value-error")).toHaveText("Saisissez un nombre, par exemple 43 ou 2,5.");
  await expect(number).toBeFocused();
  expect(await sent("POST", API)).toHaveLength(0);

  // A choice: its values from the published schema.
  await attribute.selectOption({ label: "Résolution" });
  expect(await optionsOf(page, "Valeur")).toEqual(["Choisir une valeur", "HD", "Full HD", "4K"]);
  await page.getByRole("combobox", { name: "Valeur" }).selectOption({ label: "Full HD" });
  await phrase(page).fill("full hd");
  await expect(title(page)).toHaveText("Nouveau terme");
  await createButton(page).click();
  await expect(problem(page)).toHaveText("Création sans réponse");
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
  await kind(page).selectOption({ label: "Phrase à clarifier" });
  const choices = page.getByRole("group", { name: "Catégories proposées" });
  await expect(choices).toContainText(`Entre 2 et 5 catégories${NBSP}: l’acheteur précise sa recherche`);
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
  await expect(problem(page)).toHaveText("Création sans réponse");
  const [clarifySent] = await sent("POST", API);
  expect(clarifySent?.body).toEqual({
    kind: "clarify",
    phrase: "portable",
    // In the boxes' order, by path.
    category_ids: ["cat_ordinateurs", "cat_telephones"],
    reason: "Ambigu en ville.",
  });
});

test("S02 / Vocabulaire / Nouveau terme: Studio's own checks at each field, nothing sent", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, CATEGORIES);
  await createButton(page).click();
  await expect(title(page)).toHaveText("Corriger le terme");
  await expect(page.getByText("La validation a refusé trois champs.")).toBeVisible();
  await expect(phrase(page)).toBeFocused();
  await expect(page.locator("#field-phrase-error")).toHaveText("Saisissez le terme.");
  await expect(page.locator("#field-category-error")).toHaveText("Choisissez une catégorie.");
  await expect(page.locator("#reason-error")).toHaveText("Indiquez le motif, en 500 caractères au plus.");
  await expect(phrase(page)).toHaveAttribute("aria-invalid", "true");
  await accessible(page);
  await shoot(page, "S02-vocabulaire-nouveau-terme-incomplet", ["390"]);
  // A field typed in again lets its refusal go.
  await phrase(page).fill("brasseur");
  await expect(page.locator("#field-phrase-error")).toHaveText("");
  await expect(page.getByText("La validation a refusé deux champs.")).toBeVisible();
  expect(await sent("POST", API)).toHaveLength(0);
});

test("S02 / Vocabulaire / Conflit: a phrase another term holds named and linked at its field, then a category no longer active (F21)", async ({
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
  await expect(title(page)).toHaveText("Corriger le terme");
  await expect(page.getByText("La validation a refusé un champ.")).toBeVisible();
  await expect(page.locator("#field-phrase-error")).toContainText(
    "Ce terme existe déjà comme synonyme de Ventilateur.",
  );
  await expect(
    page.locator("#field-phrase-error").getByRole("link", { name: `Ouvrir «${NBSP}ventilo${NBSP}»` }),
  ).toHaveAttribute("href", VENTILO);
  await expect(phrase(page)).toBeFocused();
  const refused = page.getByRole("alert").filter({ has: page.getByRole("heading", { name: "Terme non enregistré" }) });
  await expect(refused).toContainText("La validation a refusé l’enregistrement. Aucun changement de vocabulaire.");
  // F21's warning, in a cream circle beside the title, which keeps its id for the focus.
  const circle = refused.locator(".with-circle > .circle");
  await expect(circle.locator("svg")).toHaveCount(1);
  const [mark, heading] = await Promise.all([box(circle), box(refused.locator("#problem-title"))]);
  expect(mark.x + mark.width).toBeLessThanOrEqual(heading.x);
  expect(await asked(`${API}?`)).toEqual([`${API}?status=active&q=Ventilo`]);
  await accessible(page);
  await shoot(page, "S02-vocabulaire-conflit", ["1280", "390"]);

  await mock(context, { ...CATEGORIES, createStudioVocabularyTerm: "example=web-vocabulary-category-inactive" });
  await phrase(page).fill("brasseur");
  await createButton(page).click();
  await expect(page.locator("#field-category-error")).toHaveText(
    "Cette catégorie n’est plus active. Choisissez une catégorie active.",
  );
  await expect(catalog(page)).toBeFocused();
  await expect(page.locator("#field-phrase-error")).toHaveText("");
  const tries = await sent("POST", API);
  expect(tries).toHaveLength(2);
  // Two bodies, two keys: the first was answered, so nothing of it is in doubt.
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
  await expect(page.getByText("le terme a peut-être été créé")).toHaveCount(0);
});

test("S02 / Vocabulaire / Nouveau terme: a creation with no answer is sent again under its key, and no other form meanwhile (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, { ...CATEGORIES, createStudioVocabularyTerm: "code=502" });
  await phrase(page).fill("brasseur");
  await catalog(page).selectOption({ label: "Électroménager · Ventilateur" });
  await reason(page).fill("Mot courant au marché.");
  await createButton(page).click();
  await expect(problem(page)).toHaveText("Création sans réponse");
  await expect(problem(page)).toBeFocused();
  await expect(page.getByRole("alert").filter({ hasText: "Création sans réponse" })).toContainText(
    "Le terme a peut-être été créé.",
  );
  await accessible(page);
  await shoot(page, "S02-vocabulaire-creation-sans-reponse", ["390"]);

  // Another form while the first is in doubt: nothing sent.
  await phrase(page).fill("brasseurs");
  await createButton(page).click();
  await expect(problem(page)).toHaveText("Création toujours sans réponse");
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

test("S02 / Vocabulaire / Modifier: the term restated whole under If-Match and no key, read first, and said saved", async ({
  page,
  context,
}) => {
  await open(page, context, VENTILO, {
    ...CATEGORIES,
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-saved",
    updateStudioVocabularyTerm: "example=web-vocabulary-ventilo-saved",
  });
  const change = page.getByRole("link", { name: `Modifier${NBSP}: ventilo` });
  await expect(change).toHaveAttribute("href", EDIT);
  await resetSeen();
  await change.click();
  await expect(page).toHaveURL(`${BASE}${EDIT}`);
  await expect(title(page)).toHaveText("Modifier le terme");
  await expect(page.getByText("ventilo · version 2")).toBeVisible();
  await expect(phrase(page)).toHaveValue("ventilo");
  await expect(kind(page)).toHaveCount(0);
  await expect(page.getByText(`Le type d’un terme ne change pas${NBSP}:`)).toBeVisible();
  await expect(catalog(page)).toHaveValue("cat_ventilateurs");
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", VENTILO);
  await catalog(page).selectOption({ label: "Électroménager · Réfrigérateur" });
  await reason(page).fill("Rattacher aux réfrigérateurs.");
  await confirmedBy(page, page.getByRole("button", { name: /^Enregistrer/u }));
  await accessible(page);
  await shoot(page, "S02-vocabulaire-modifier", ["1280", "390"]);

  await saveButton(page).click();
  await expect(page).toHaveURL(`${BASE}${VENTILO}`);
  const done = page.getByRole("status").filter({ has: page.getByRole("heading", { name: "Terme enregistré" }) });
  await expect(done).toContainText(/Version 3 · Ben · 2\sdécembre à 08:40/u);
  await expect(page.getByRole("region", { name: "Le terme" })).toContainText(/Terme du catalogue\s*Réfrigérateur/u);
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

test("S02 / Vocabulaire / Modifier: a term changed meanwhile sends nothing, is laid under the fields left alone, and the next press sends at its version", async ({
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
  await expect(problem(page)).toHaveText("Le terme a changé");
  await expect(problem(page)).toBeFocused();
  await expect(page.getByRole("alert").filter({ hasText: "Le terme a changé" })).toContainText(
    `Il dit maintenant «${NBSP}ventilos${NBSP}» · Ventilateur, en version 3.`,
  );
  await expect(page.getByRole("alert").filter({ hasText: "Le terme a changé" })).toContainText(
    "Les champs que vous avez modifiés sont gardés, les autres reprennent le terme tel qu’il est maintenant.",
  );
  await expect(page.getByText("ventilos · version 3")).toBeVisible();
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

test("S02 / Vocabulaire / Modifier: nothing to save, no answer, a term retired meanwhile, and one retired already", async ({
  page,
  context,
}) => {
  const answers = { ...CATEGORIES, getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" };
  await open(page, context, EDIT, answers);
  await reason(page).fill("Rien.");
  await saveButton(page).click();
  await expect(problem(page)).toHaveText("Rien à enregistrer");
  expect(await sent("PUT", `${API}/voc_ventilo`)).toHaveLength(0);

  // The term unread before the change, nothing in doubt: nothing sent, and nothing claimed.
  await mock(context, { ...CATEGORIES, getStudioVocabularyTerm: "code=502" });
  await catalog(page).selectOption({ label: "Électroménager · Réfrigérateur" });
  await saveButton(page).click();
  await expect(problem(page)).toHaveText("Terme indisponible");
  await expect(page.getByRole("alert").filter({ hasText: "Terme indisponible" })).toContainText(
    `Le terme n’a pas pu être relu avant l’enregistrement${NBSP}: rien n’a été envoyé.`,
  );
  await expect(page.getByText("peut-être été enregistrée")).toHaveCount(0);
  expect(await sent("PUT", `${API}/voc_ventilo`)).toHaveLength(0);

  await mock(context, { ...answers, updateStudioVocabularyTerm: "code=502" });
  await saveButton(page).click();
  await expect(problem(page)).toHaveText("Modification sans réponse");
  await expect(page.getByRole("alert").filter({ hasText: "Modification sans réponse" })).toContainText(
    "La modification a peut-être été enregistrée.",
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
  await expect(problem(page)).toHaveText("Modification sans réponse");

  await mock(context, { ...answers, updateStudioVocabularyTerm: "code=409, example=STATE_CONFLICT" });
  await saveButton(page).click();
  const retired = page.getByRole("status").filter({ has: page.getByRole("heading", { name: "Terme retiré" }) });
  await expect(retired).toContainText(`Ce terme est retiré${NBSP}: il ne se modifie plus.`);
  await expect(page.getByRole("heading", { name: "Terme retiré" })).toBeFocused();
  await expect(saveButton(page)).toHaveCount(0);
  await expect(retired.getByRole("link", { name: "Retour au terme" })).toHaveAttribute("href", VENTILO);

  // A term retired already: no form, and no "Modifier" on its page.
  await open(page, context, `${LIST}/voc_glacier/modifier`, {
    ...CATEGORIES,
    getStudioVocabularyTerm: "example=web-vocabulary-term-retired",
  });
  await expect(page.getByRole("region", { name: "Terme retiré" })).toContainText("il ne se modifie plus");
  await expect(saveButton(page)).toHaveCount(0);
  await page.goto(`${LIST}/voc_glacier`);
  await expect(page.getByRole("link", { name: /^Modifier/u })).toHaveCount(0);
});

test("S02 / Vocabulaire / Nouveau terme and Modifier: a role they're not for, the API refusing, the categories unread, and loading", async ({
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
  await expect(page.getByRole("link", { name: "Retour au vocabulaire" })).toHaveAttribute("href", LIST);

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
  await expect(title(page)).toHaveText("Terme introuvable");

  for (const [path, operation] of [
    [NEW, "listStudioCategories"],
    [EDIT, "getStudioVocabularyTerm"],
  ] as const) {
    await open(page, context, "/", { [operation]: "wait=5" });
    const going = page.goto(path);
    await expect(page.getByRole("status").filter({ hasText: "Chargement du formulaire…" })).toBeAttached();
    await going;
  }
});

test("S02 / Vocabulaire / Nouveau terme from the keyboard alone", async ({ page, context }) => {
  await open(page, context, NEW, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "example=web-vocabulary-brasseur-created",
    getStudioVocabularyTerm: "example=web-vocabulary-term-brasseur",
  });
  await expect(title(page)).toHaveText("Nouveau terme");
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
