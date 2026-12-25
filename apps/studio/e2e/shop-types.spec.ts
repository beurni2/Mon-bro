// S02 / Types de boutique against the contract's mock (studio §6.4; cat §2.1, §3.1; T54, T65): the
// types with their categories and families; one type's page, with what a shop of that type has to
// browse; a family found by its words, ticked and saved as a PATCH under If-Match with no key, only
// the families sent, with the reason; a type changed by someone else meanwhile, never overwritten
// unasked; refusals beside their fields; a new type under one key; and the empty, unavailable, refused
// and missing states. Each test shows what Studio's server sent the API.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, fact, mock, plant, resetSeen, seenByApi, shoot, standsIn, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TYPES = "/catalogue/types";
const TV = `${TYPES}/sht_electronique_tv`;
const EDIT = `${TV}/modifier`;
const TV_API = "/v1/studio/shop-types/sht_electronique_tv";
const REASON = "Présenter les téléviseurs 32 pouces aux boutiques Électronique.";
const ABOUT =
  "Un type choisit ce qu’une boutique voit d’abord dans Mes produits. Il n’ajoute aucun produit et n’ouvre aucune demande.";
/** "Dernière actualisation · 9 décembre à 01:25": the mock's Date header is the real clock. */
const REFRESHED = /^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method: string) =>
  (await seenByApi()).filter((r) => r.path.split("?")[0] === path && r.method === method);
const row = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("rowheader", { name, exact: true }) });
const nameField = (page: Page) => page.getByRole("textbox", { name: "Nom du type" });
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif" });
const save = (page: Page) => page.getByRole("button", { name: "Enregistrer", exact: true });
const box = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });
const added = (page: Page) => page.getByRole("group", { name: "Produits généraux ajoutés" });
const found = (page: Page, q: string) =>
  page.getByRole("group", { name: `Produits généraux trouvés pour «\u00a0${q}\u00a0»` });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, {
    listStudioShopTypes: "example=web-shop-types",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview",
    ...choices,
  });
  await resetSeen();
}

test("the types, each with what it presents, and one type's page with what its shops browse (studio §6.4; T65)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto(TYPES);
  await expect(title(page)).toHaveText("Types de boutique");
  await standsIn(page, "Catalogue", { tab: "Types de boutique" });
  await expect(page.locator(".page-head").getByText(REFRESHED)).toBeVisible();
  await expect(page.getByText(ABOUT)).toHaveCount(1);
  // Each type once: its categories by their path, its families by name.
  await expect(page.getByRole("table", { name: "Types de boutique" }).getByRole("rowheader")).toHaveText([
    "Alimentation générale",
    "Électronique et télévision",
    "Vêtements",
  ]);
  await expect(row(page, "Alimentation générale").getByRole("cell")).toHaveText([
    "Alimentation",
    "Aucun",
    "Ouvrir Alimentation générale",
  ]);
  await expect(row(page, "Électronique et télévision").getByRole("cell")).toHaveText([
    /^Électronique\s*Électronique · Téléviseurs$/u,
    "Smart TV 43 pouces",
    "Ouvrir Électronique et télévision",
  ]);
  expect((await seenByApi()).map((r) => `${r.method} ${r.path}`).sort()).toEqual(
    ["GET /v1/studio/categories", "GET /v1/studio/overview", "GET /v1/studio/shop-types"].sort(),
  );
  await accessible(page);
  await shoot(page, "S02-types-de-boutique");

  await page.getByRole("link", { name: "Ouvrir Électronique et télévision" }).click();
  await expect(page).toHaveURL(TV);
  await expect(title(page)).toHaveText("Électronique et télévision");
  await standsIn(page, "Catalogue", { back: "Types de boutique" });
  await expect(fact(page, "Catégories")).toHaveText(/^Électronique\s*Électronique · Téléviseurs$/u);
  await expect(fact(page, "Produits généraux ajoutés")).toHaveText("Smart TV 43 pouces");
  await expect(fact(page, "Produits à parcourir")).toHaveText(
    /^1 produit général publié\s*2 produits exacts publiés$/u,
  );
  expect((await sent(`${TV_API}/preview`, "GET")).length).toBe(1);
  await accessible(page);
  await shoot(page, "S02-type");

  // Its form, on its own page: every category by its path, after its parent.
  await page.getByRole("link", { name: "Modifier", exact: true }).click();
  await expect(page).toHaveURL(EDIT);
  await expect(title(page)).toHaveText("Modifier Électronique et télévision");
  await expect(nameField(page)).toHaveValue("Électronique et télévision");
  await expect(page.getByRole("group", { name: "Catégories présentées" }).locator(".choice")).toHaveText([
    "Alimentation",
    "Alimentation · Riz",
    "Électronique",
    "Électronique · Téléviseurs",
    "Vêtements",
    "Vêtements · Polos",
  ]);
  await expect(box(page, "Électronique")).toBeChecked();
  await expect(box(page, "Électronique · Téléviseurs")).toBeChecked();
  await expect(box(page, "Alimentation")).not.toBeChecked();
  await expect(box(page, "Vêtements · Polos")).not.toBeChecked();
  await expect(added(page).getByRole("checkbox")).toHaveCount(1);
  await expect(box(page, "Smart TV 43 pouces")).toBeChecked();
  await accessible(page);
  await shoot(page, "S02-type-modifier");
  await page.getByRole("link", { name: "Annuler" }).click();
  await expect(page).toHaveURL(TV);
});

test("a type's address as it was opens its page; a category no longer open to shops is said there", async ({
  page,
  context,
}) => {
  await signIn(context, { previewShopType: "example=web-shop-type-preview-narrow" });
  await page.goto(`${TYPES}?type=sht_electronique_tv&famille=smart`);
  await expect(page).toHaveURL(`${EDIT}?famille=smart`);
  await page.goto(`${TYPES}?type=sht_electronique_tv`);
  await expect(page).toHaveURL(TV);
  await expect(fact(page, "Catégories")).toHaveText(
    /^Électronique\s*Électronique · Téléviseurs \(pas présentée pour l’instant\)$/u,
  );
  await expect(fact(page, "Produits à parcourir")).toHaveText(
    /^Aucun produit général publié\s*1 produit exact publié$/u,
  );
});

test("a family found by its words, ticked and saved: a PATCH under If-Match with no key, the families and the reason (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalog: "example=web-family-search" });
  await page.goto(EDIT);
  // Typed before the search, kept through it: the search changes the address, not the form.
  await reason(page).fill(REASON);
  await page.getByRole("searchbox", { name: "Chercher un produit général à ajouter" }).fill("smart tv");
  await page.getByRole("button", { name: "Chercher" }).click();
  await expect(page).toHaveURL(`${EDIT}?famille=smart+tv`);
  const results = found(page, "smart tv");
  // The family the type shows and the archived one aren't offered.
  await expect(results.getByRole("checkbox")).toHaveCount(2);
  await expect(results.getByRole("checkbox", { name: "Smart TV 32 pouces" })).not.toBeChecked();
  // A draft family may be added; shops see it once it's published.
  await expect(
    results.getByRole("checkbox", { name: /^Smart TV 50 pouces \(brouillon\s: présenté une fois publié\)$/u }),
  ).not.toBeChecked();
  await expect(reason(page)).toHaveValue(REASON);
  const searched = (await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-entries"));
  expect(searched.map((r) => r.path)).toEqual(["/v1/studio/catalog-entries?kind=family&q=smart+tv&limit=20"]);
  await accessible(page);
  await shoot(page, "S02-type-recherche", ["1280", "390"]);

  // Ticked, it stays where it was found, with the focus.
  await results.getByRole("checkbox", { name: "Smart TV 32 pouces" }).check();
  await expect(results.getByRole("checkbox", { name: "Smart TV 32 pouces" })).toBeFocused();
  await expect(added(page).getByRole("checkbox")).toHaveCount(1);

  await mock(context, {
    listStudioShopTypes: "example=web-shop-types-saved",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview",
    listStudioCatalog: "example=web-family-search",
    updateShopType: "example=web-shop-type-updated",
  });
  await resetSeen();
  await save(page).click();
  // The type's page, which says so over its actions, once: the address loses `enregistre`.
  await expect(page.getByRole("heading", { name: "Type enregistré" })).toBeFocused();
  await expect(page).toHaveURL(TV);
  await expect(fact(page, "Produits généraux ajoutés")).toHaveText(/^Smart TV 43 pouces\s*Smart TV 32 pouces$/u);
  const patches = await sent(TV_API, "PATCH");
  expect(patches.map((r) => [r.ifMatch, r.idempotencyKey, r.body])).toEqual([
    ['"2"', null, { family_ids: ["prd_smart_tv_43", "prd_smart_tv_32"], reason: REASON }],
  ]);
  await accessible(page);
  await shoot(page, "S02-type-enregistre", ["1280"]);
  await page.reload();
  await expect(title(page)).toHaveText("Électronique et télévision");
  await expect(page.getByText("Type enregistré")).toHaveCount(0);
});

test("a type changed by someone else meanwhile is shown, never overwritten unasked; the second press is the operator’s (T54)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto(EDIT);
  await box(page, "Smart TV 43 pouces").uncheck();
  await reason(page).fill("Retirer la famille 43 pouces.");
  await mock(context, {
    listStudioShopTypes: "example=web-shop-types-renamed",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview",
    updateShopType: "example=web-shop-type-updated",
  });
  await resetSeen();
  await save(page).click();
  const changed = page.getByRole("alert").filter({ hasText: "Type modifié entre-temps" });
  await expect(changed).toBeVisible();
  await expect(fact(changed, "Nom du type")).toHaveText("Télévision");
  await expect(fact(changed, "Catégories")).toHaveText("Électronique · Téléviseurs");
  await expect(fact(changed, "Produits généraux ajoutés")).toHaveText("Smart TV 43 pouces");
  await expect(page.getByRole("heading", { name: "Type modifié entre-temps" })).toBeFocused();
  expect(await sent(TV_API, "PATCH")).toEqual([]);
  // The other operator's name and categories, which this one didn't touch, are laid under the form;
  // the family this one unticked stays so, and the title names the type as it is now.
  await expect(title(page)).toHaveText("Modifier Télévision");
  await expect(nameField(page)).toHaveValue("Télévision");
  await expect(box(page, "Électronique")).not.toBeChecked();
  await expect(box(page, "Électronique · Téléviseurs")).toBeChecked();
  await expect(box(page, "Smart TV 43 pouces")).not.toBeChecked();
  await expect(reason(page)).toHaveValue("Retirer la famille 43 pouces.");
  await accessible(page);
  await shoot(page, "S02-type-modifie", ["1280", "390"]);

  // A press the form refuses doesn't lose the version read again.
  await reason(page).fill("");
  await save(page).click();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await reason(page).fill("Retirer la famille 43 pouces.");
  await save(page).click();
  await expect(page.getByRole("heading", { name: "Type enregistré" })).toBeVisible();
  await expect(title(page)).toHaveText("Télévision");
  // Only what this operator changed, under the version read again: the other's change stands.
  const patches = await sent(TV_API, "PATCH");
  expect(patches.map((r) => [r.ifMatch, r.body])).toEqual([
    ['"3"', { family_ids: [], reason: "Retirer la famille 43 pouces." }],
  ]);
});

test("refusals show beside their fields and take the focus; a form Studio refuses sends nothing", async ({
  page,
  context,
}) => {
  await signIn(context, { updateShopType: "example=web-shop-type-name-taken" });
  await page.goto(EDIT);
  await nameField(page).fill(" ");
  await save(page).click();
  await expect(page.getByText("Indiquez le nom du type.")).toBeVisible();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByText(/^Corrigez les champs signalés\s: rien n’a été enregistré\.$/u)).toBeVisible();
  await expect(nameField(page)).toBeFocused();
  expect(await sent(TV_API, "PATCH")).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-type-refus", ["1280", "390"]);

  await nameField(page).fill("Alimentation générale");
  await reason(page).fill("Renommer le type.");
  await save(page).click();
  await expect(page.getByText("Un autre type porte déjà ce nom.")).toBeVisible();
  await expect(nameField(page)).toBeFocused();
  // A refusal shows while its field is as sent.
  await nameField(page).fill("Alimentation");
  await expect(page.getByText("Un autre type porte déjà ce nom.")).toHaveCount(0);
  expect((await sent(TV_API, "PATCH")).map((r) => r.body)).toEqual([
    { name: "Alimentation générale", reason: "Renommer le type." },
  ]);

  await mock(context, {
    listStudioShopTypes: "example=web-shop-types",
    listStudioCategories: "example=web-categories",
    updateShopType: "example=web-shop-type-family-refused",
  });
  await nameField(page).fill("Électronique et télévision");
  await box(page, "Smart TV 43 pouces").uncheck();
  await save(page).click();
  await expect(page.getByText("Un produit général coché est archivé ou n’existe plus : décochez-le.")).toBeVisible();
  await expect(page.locator("#families-legend")).toBeFocused();

  // Nothing to save: said, nothing sent.
  await resetSeen();
  await box(page, "Smart TV 43 pouces").check();
  await save(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Aucune modification" })).toContainText(
    /^Aucune modification\s*Le formulaire dit déjà ce que dit le type\s:\srien n’a été envoyé\.$/u,
  );
  expect(await sent(TV_API, "PATCH")).toEqual([]);
});

test("a field refused after a save with no answer never says nothing was saved (T54)", async ({ page, context }) => {
  await signIn(context, { updateShopType: "code=502" });
  await page.goto(EDIT);
  await nameField(page).fill("Télévision et son");
  await reason(page).fill("Renommer le type.");
  await save(page).click();
  await expect(page.getByRole("alert", { name: "Réponse non reçue" })).toBeVisible();
  await nameField(page).fill(" ");
  await save(page).click();
  await expect(page.getByText("Indiquez le nom du type.")).toBeVisible();
  await expect(page.getByText("Corrigez les champs signalés.", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/rien n’a été enregistré/u)).toHaveCount(0);
  expect(await sent(TV_API, "PATCH")).toHaveLength(1);
});

test("a save or a creation Studio may not make says so, and takes the focus the button had", async ({
  page,
  context,
}) => {
  await signIn(context, { updateShopType: "code=403, example=FORBIDDEN" });
  await page.goto(EDIT);
  await nameField(page).fill("Alimentation générale");
  await reason(page).fill("Renommer le type.");
  await save(page).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.locator("#problem-title")).toBeFocused();
  await expect(page.getByRole("link", { name: "Voir les types de boutique" })).toHaveAttribute("href", TYPES);
  await accessible(page);

  await mock(context, {
    listStudioShopTypes: "example=web-shop-types",
    listStudioCategories: "example=web-categories",
    createShopType: "code=403, example=FORBIDDEN",
  });
  await page.goto(`${TYPES}/nouveau`);
  await nameField(page).fill("Alimentation générale");
  await box(page, "Alimentation").check();
  await reason(page).fill("Un type pour l’électroménager.");
  await page.getByRole("button", { name: "Créer le type" }).click();
  await expect(page.locator("#problem-title")).toBeFocused();
  await expect(page.getByRole("button", { name: "Créer le type" })).toHaveCount(0);
  await accessible(page);
});

test("a new type with its name, its categories and the reason, under one key, opens its page", async ({
  page,
  context,
}) => {
  await signIn(context, { createShopType: "example=web-shop-type-create-name-taken" });
  await page.goto(TYPES);
  await page.getByRole("link", { name: "Créer un type" }).click();
  await expect(title(page)).toHaveText("Créer un type de boutique");
  await standsIn(page, "Catalogue", { back: "Types de boutique" });
  await page.getByRole("button", { name: "Créer le type" }).click();
  await expect(page.getByText("Indiquez le nom du type.")).toBeVisible();
  await expect(nameField(page)).toBeFocused();
  expect(await sent("/v1/studio/shop-types", "POST")).toEqual([]);
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", TYPES);
  await accessible(page);
  await shoot(page, "S02-nouveau-type");

  await nameField(page).fill("Alimentation générale");
  await box(page, "Alimentation").check();
  await reason(page).fill("Un type pour l’électroménager.");
  await page.getByRole("button", { name: "Créer le type" }).click();
  await expect(page.getByText("Un autre type porte déjà ce nom.")).toBeVisible();

  await mock(context, {
    listStudioShopTypes: "example=web-shop-types-created",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview-empty",
    createShopType: "example=web-shop-type-created",
  });
  await nameField(page).fill("Électroménager");
  await box(page, "Alimentation").uncheck();
  await box(page, "Électronique").check();
  await page.getByRole("button", { name: "Créer le type" }).click();
  await expect(page.getByRole("heading", { name: "Type créé" })).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Type créé" })).toContainText(
    /Ajoutez-lui des produits généraux si besoin, avec «\sModifier\s»\./u,
  );
  await expect(page).toHaveURL(`${TYPES}/sht_electromenager`);
  await expect(title(page)).toHaveText("Électroménager");
  await expect(fact(page, "Produits généraux ajoutés")).toHaveText("Aucun");
  await expect(fact(page, "Produits à parcourir")).toHaveText(
    /^Aucun produit général publié\s*Aucun produit exact publié$/u,
  );
  const posts = await sent("/v1/studio/shop-types", "POST");
  expect(posts.map((r) => r.body)).toEqual([
    {
      name: "Alimentation générale",
      category_ids: ["cat_alimentation"],
      family_ids: [],
      reason: "Un type pour l’électroménager.",
    },
    {
      name: "Électroménager",
      category_ids: ["cat_electronique"],
      family_ids: [],
      reason: "Un type pour l’électroménager.",
    },
  ]);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);
  await accessible(page);
  await shoot(page, "S02-type-cree", ["1280"]);
});

test("an empty list, the service not answering, a refusal, a missing type and a search that fails each say so", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioShopTypes: "example=web-shop-types-empty" });
  await page.goto(TYPES);
  await expect(page.getByRole("heading", { name: "Aucun type de boutique" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Créer un type" })).toHaveAttribute("href", `${TYPES}/nouveau`);
  await accessible(page);
  await shoot(page, "S02-types-vide", ["1280", "390"]);

  for (const path of [TYPES, TV, EDIT]) {
    await signIn(context, { listStudioShopTypes: "code=502" });
    await page.goto(path);
    await expect(page.getByRole("alert").filter({ hasText: "Types de boutique indisponibles" })).toContainText(
      "Le service ne répond pas.",
    );
    await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", path);
    await signIn(context, { listStudioShopTypes: "code=403, example=FORBIDDEN" });
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
    // Support may read neither the types nor their forms.
    await signIn(context, { getStudioOverview: "example=web-support" });
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
  }
  // A form without the categories' names could drop one unseen: it waits.
  await signIn(context, { listStudioCategories: "code=502" });
  await page.goto(EDIT);
  await expect(page.getByRole("alert").filter({ hasText: "Types de boutique indisponibles" })).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  await accessible(page);
  // Where they're only read, the names are said missing, never their ids shown as names.
  for (const path of [TYPES, TV]) {
    await page.goto(path);
    await expect(page.getByText("Leurs noms n’ont pas pu être lus. Actualisez la page.").first()).toBeVisible();
    await expect(page.locator("main")).not.toContainText("cat_");
  }
  // Refused rather than silent: the answer's reference is said.
  await signIn(context, { listStudioCategories: "code=403, example=FORBIDDEN" });
  await page.goto(EDIT);
  await expect(page.getByText(/^Référence/u)).toBeVisible();

  await signIn(context);
  for (const path of [`${TYPES}/sht_inconnu`, `${TYPES}/sht%20inconnu`, `${TYPES}/sht_inconnu/modifier`]) {
    await page.goto(path);
    await expect(title(page)).toHaveText("Type introuvable");
    await expect(page.getByRole("link", { name: "Voir les types de boutique" })).toHaveAttribute("href", TYPES);
  }
  await accessible(page);
  await shoot(page, "S02-type-introuvable", ["1280"]);
  expect((await seenByApi()).filter((r) => r.path.includes("preview"))).toEqual([]);

  await signIn(context, { listStudioCatalog: "code=502", previewShopType: "code=502" });
  await page.goto(TV);
  await expect(fact(page, "Produits à parcourir")).toHaveText("Le compte n’a pas pu être lu. Actualisez la page.");
  // Without the count, no category is said to be closed to shops.
  await expect(page.getByText("pas présentée pour l’instant")).toHaveCount(0);
  await page.goto(`${EDIT}?famille=smart`);
  await expect(page.getByText("La recherche n’a pas abouti : réessayez dans un instant.")).toBeVisible();
  await accessible(page);

  await signIn(context, { getStudioOverview: "example=web-support" });
  await page.goto(`${TYPES}/nouveau`);
  await expect(title(page)).toHaveText("Accès refusé");
});
