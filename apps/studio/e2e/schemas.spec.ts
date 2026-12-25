// S02 / Catégories against the contract's mock (studio §6.4; cat §3.1; T1, T54, T64): the
// list, each category under its parent; one category's attributes, what its draft changes and its
// versions; its publication with the draft's number, the reason, a key and If-Match, and its answers
// (a reason missing, no answer then the same key, a draft changed or published meanwhile); the
// attributes' editor, each closed to a line until it's opened, what the published version fixes read
// as text, refusals beside their fields, a save with If-Match and no key, a category saved by someone
// else meanwhile, a save that got no answer; a new category; and the empty, unavailable, refused and
// missing states. Each test shows what Studio's server sent the API.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import {
  accessible,
  confirmedBy,
  fact,
  mock,
  plant,
  notTaken,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const SCHEMAS = "/catalogue/schemas";
const TV = `${SCHEMAS}/cat_televiseurs`;
const DRAFT = `${TV}/brouillon`;
const PUBLICATIONS = "/v1/studio/categories/cat_televiseurs/schema-publications";
const SAVES = "/v1/studio/categories/cat_televiseurs/schema-draft";
const CREATIONS = "/v1/studio/categories";
const REASON = "Comparer les écrans « au moins » et ajouter le HDR.";
/** "Dernière actualisation · 9 décembre à 01:25": the mock's Date header is the real clock. */
const REFRESHED = /^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method: string) =>
  (await seenByApi()).filter((r) => r.path.split("?")[0] === path && r.method === method);
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif" });
const actions = (page: Page) => page.getByRole("region", { name: "Actions" });
/** Opens "Publier la version 2", whose form is closed until it's chosen. */
const choosePublish = (page: Page) =>
  actions(page).locator("summary").filter({ hasText: "Publier la version 2" }).click();
const publish = (page: Page) => page.getByRole("button", { name: "Publier la version 2" });
const save = (page: Page) => page.getByRole("button", { name: "Enregistrer le brouillon" });
/** The attributes' lines, in order; each opens on its fields. */
const lines = (page: Page) =>
  page.getByRole("region", { name: "Caractéristiques" }).locator("details:not(details details)");
const line = (page: Page, n: number) =>
  lines(page)
    .nth(n - 1)
    .locator("summary")
    .first();
const attribute = (page: Page, n: number) =>
  page.getByRole("group", { name: new RegExp(`^Caractéristique ${String(n)}\\b`, "u") });
const open = async (page: Page, n: number) => {
  await line(page, n).click();
  await expect(attribute(page, n)).toBeVisible();
};
const identifiers = (within: Locator) => within.locator("summary").filter({ hasText: "Identifiants" });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listStudioCategories: "example=web-categories", ...choices });
  await resetSeen();
}

// The draft as the fixture holds it (e2e/fixtures.ts): what a save sends back unchanged.
const screen = {
  type: "number",
  key: "ecran_pouces",
  label: "Taille d’écran",
  required: true,
  on_card: true,
  comparison: "at_least",
  unit: "pouces",
};
const draftAttributes = [
  screen,
  { type: "boolean", key: "smart_tv", label: "Smart TV", required: false, on_card: true, comparison: "equal" },
  { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" },
  {
    type: "choice",
    key: "resolution",
    label: "Résolution",
    required: false,
    on_card: false,
    comparison: "equal",
    choices: [
      { value: "hd", label: "HD" },
      { value: "full_hd", label: "Full HD" },
      { value: "uhd_4k", label: "4K" },
      { value: "uhd_8k", label: "8K" },
    ],
  },
  { type: "boolean", key: "hdr", label: "HDR", required: false, on_card: false, comparison: "equal" },
];
const dolby = {
  type: "boolean",
  key: "dolby_vision",
  label: "Dolby Vision",
  required: false,
  on_card: false,
  comparison: "equal",
};

/** Adds "Dolby Vision", a yes-or-no attribute, its identifier following its name. */
async function addDolby(page: Page) {
  await page.getByRole("button", { name: "Ajouter une caractéristique" }).click();
  const added = attribute(page, 6);
  await expect(added.getByRole("textbox", { name: "Nom", exact: true })).toBeFocused();
  await added.getByRole("textbox", { name: "Nom", exact: true }).fill("Dolby Vision");
  await added.getByRole("combobox", { name: "Type de réponse" }).selectOption({ label: "Oui ou non" });
}

test("the list, a category’s attributes, what its draft changes, and its publication with the draft’s number, the reason, a key and If-Match (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs",
    publishCategorySchema: "example=web-schema-published",
  });
  await page.goto(SCHEMAS);
  await expect(title(page)).toHaveText("Catégories");
  await expect(page.locator(".page-head").getByText(REFRESHED)).toBeVisible();
  await standsIn(page, "Catalogue", { tab: "Catégories" });
  // Each under its parent, though the API gives the subcategories after every category.
  const list = page.getByRole("table", { name: "Catégories du catalogue" });
  await expect(list.locator("tbody tr")).toHaveText([
    /^Alimentation\s*2\s*Sans caractéristiques\s*Ouvrir Alimentation$/u,
    /^Riz\s*Dans Alimentation\s*3\s*Publiée\s*Ouvrir Riz$/u,
    /^Électronique\s*1\s*Sans caractéristiques\s*Ouvrir Électronique$/u,
    /^Téléviseurs\s*Dans Électronique\s*5\s*Publiée\s*Nouvelle version pas encore publiée\s*Ouvrir Téléviseurs$/u,
    /^Vêtements\s*0\s*Sans caractéristiques\s*Ouvrir Vêtements$/u,
    /^Polos\s*Dans Vêtements\s*0\s*Sans caractéristiques\s*Ouvrir Polos$/u,
  ]);
  await accessible(page);
  await shoot(page, "S02-schemas");

  await list.getByRole("link", { name: "Ouvrir Téléviseurs" }).click();
  await expect(page).toHaveURL(TV);
  await expect(title(page)).toHaveText("Téléviseurs");
  await expect(wayBack(page)).toHaveAttribute("href", SCHEMAS);
  await expect(page.locator(".head-line > p")).toHaveText([
    "Dans Électronique",
    "5 produits",
    "Publiée",
    "Nouvelle version pas encore publiée",
  ]);
  const changes = page.getByRole("region", { name: "Ce que la version 2 change" });
  await expect(changes.locator(".facts > div")).toHaveText([
    /^Taille d’écran\s*Ce qui convient à l’acheteur\s: Exactement la valeur demandée → La valeur demandée ou plus$/u,
    /^Smart TV\s*Ajoutée\s: Oui ou non$/u,
    /^Résolution\s*Choix de la liste\s: HD, Full HD, 4K → HD, Full HD, 4K, 8K$/u,
    /^HDR\s*Ajoutée\s: Oui ou non$/u,
  ]);
  const table = page.getByRole("table", { name: "Caractéristiques de la version 2, en brouillon" });
  await expect(table.getByRole("row")).toHaveText([
    /^CaractéristiqueRéponseObligatoire$/u,
    /^Taille d’écranAffichée sur les cartesNombre, en poucesConvient\s: la valeur demandée ou plusOui$/u,
    /^Smart TVAffichée sur les cartesOui ou nonNon$/u,
    /^Wi-FiAffichée sur les cartesOui ou nonNon$/u,
    /^RésolutionListe de choixHD, Full HD, 4K, 8KNon$/u,
    /^HDROui ou nonNon$/u,
  ]);
  const versions = page.getByRole("region", { name: "Versions" });
  await expect(fact(versions, "Version publiée")).toHaveText(/^Version 1\s· 1er\s+décembre à 09:05$/u);
  await expect(fact(versions, "Brouillon")).toHaveText(/^Version 2\s· 2\s+décembre à 08:30$/u);
  await expect(fact(versions, "Identifiant")).toHaveText("cat_televiseurs");
  await expect(actions(page).getByRole("link", { name: "Modifier le brouillon" })).toHaveAttribute("href", DRAFT);
  await expect(actions(page)).toContainText("Les nouveaux produits suivent encore la version 1.");
  // One form, closed until it's chosen.
  await expect(reason(page)).toBeHidden();
  await accessible(page);
  await shoot(page, "S02-schemas-de-categorie");
  await choosePublish(page);
  await expect(actions(page)).toContainText("Une version publiée ne change plus.");
  await confirmedBy(page, publish(page), "Ben · Administration · prise d’effet à la confirmation");
  await accessible(page);
  await shoot(page, "S02-schema-publier", ["1280", "390"]);

  // No reason: nothing sent, the field says what it lacks.
  await publish(page).click();
  await expect(reason(page)).toBeFocused();
  await expect(page.getByText("Indiquez le motif de la publication, en 500 caractères au plus.")).toBeVisible();
  expect(await sent(PUBLICATIONS, "POST")).toEqual([]);

  await reason(page).fill(`  ${REASON} `);
  await publish(page).click();
  const done = page.getByRole("status").filter({ hasText: "Version 2 publiée" });
  await expect(done).toContainText(/Publiée le 2\s+décembre à 08:40/u);
  // Said once: the address loses `?publiee=2`, so a reload doesn't say it again.
  await expect(page).toHaveURL(TV);
  await expect(page.getByRole("heading", { name: "Version 2 publiée" })).toBeFocused();
  await expect(fact(page.getByRole("region", { name: "Versions" }), "Version publiée")).toHaveText(
    /^Version 2\s· 2\s+décembre à 08:40$/u,
  );
  await expect(fact(page.getByRole("region", { name: "Versions" }), "Brouillon")).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Caractéristiques" })).toBeVisible();
  await expect(actions(page).getByRole("link", { name: "Modifier les caractéristiques" })).toHaveAttribute(
    "href",
    DRAFT,
  );
  await expect(publish(page)).toHaveCount(0);
  const posts = await sent(PUBLICATIONS, "POST");
  expect(posts.map((r) => [r.body, r.ifMatch])).toEqual([[{ draft_number: 2, reason: REASON }, '"4"']]);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S02-schema-publie", ["1280"]);
});

test("a draft just saved, then published on the same page: each is said in its turn, focused, and once (T51)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs",
    publishCategorySchema: "example=web-schema-published",
  });
  await page.goto(`${TV}?enregistre=2`);
  await expect(page.getByRole("heading", { name: "Brouillon enregistré" })).toBeFocused();
  await expect(page).toHaveURL(TV);
  await choosePublish(page);
  await reason(page).fill(REASON);
  await publish(page).click();
  await expect(page.getByRole("heading", { name: "Version 2 publiée" })).toBeFocused();
  await expect(page).toHaveURL(TV);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Version 2 publiée" })).toHaveCount(0);
});

test("a publication that got no answer goes again with the same key; a draft changed or published meanwhile is read again, the reason kept (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCategory: "example=web-category-televiseurs", publishCategorySchema: "code=502" });
  await page.goto(TV);
  await choosePublish(page);
  await reason(page).fill(REASON);
  await publish(page).click();
  const unknown = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(unknown).toContainText("la version a peut-être été publiée");
  await expect(page.getByRole("heading", { name: "Réponse non reçue" })).toBeFocused();
  await accessible(page);
  await shoot(page, "S02-schema-publication-sans-reponse", ["1280", "390"]);
  await mock(context, {
    listStudioCategories: "example=web-categories",
    getStudioCategory: "example=web-category-televiseurs",
    publishCategorySchema: "example=web-schema-published",
  });
  await publish(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Version 2 publiée" })).toBeVisible();
  await expect(page.getByText("Réponse non reçue")).toHaveCount(0);
  await expect(page).toHaveURL(TV);
  const posts = await sent(PUBLICATIONS, "POST");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.idempotencyKey).toBe(posts[0]?.idempotencyKey);
  expect(posts[1]?.body).toEqual(posts[0]?.body);

  // A draft saved by someone else since the page read it: read again, the reason kept.
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs-draft",
    publishCategorySchema: "code=409, example=VERSION_CONFLICT",
  });
  await page.goto(TV);
  await choosePublish(page);
  await reason(page).fill(REASON);
  await publish(page).click();
  const changed = page.getByRole("alert").filter({ hasText: "Brouillon modifié entre-temps" });
  await expect(changed).toContainText("Relisez-le, puis confirmez à nouveau.");
  await expect(reason(page)).toHaveValue(REASON);
  await expect(publish(page)).toBeEnabled();
  await accessible(page);

  // Published meanwhile (F40): no draft any more and no form; the reason typed stays, to read. A
  // publication moves the category's version, so the API answers VERSION_CONFLICT (services/api's
  // categories.ts checks it first); STATE_CONFLICT says the same.
  for (const code of ["STATE_CONFLICT", "VERSION_CONFLICT"]) {
    await signIn(context, {
      getStudioCategory: "example=web-category-televiseurs",
      publishCategorySchema: `code=409, example=${code}`,
    });
    await page.goto(TV);
    await choosePublish(page);
    await reason(page).fill(REASON);
    await publish(page).click();
    const none = page.getByRole("status").filter({ hasText: "Plus de brouillon à publier" });
    await expect(none).toContainText("Le brouillon a été publié entre-temps.");
    await expect(page.getByRole("table", { name: "Caractéristiques" })).toBeVisible();
    await expect(page.getByText("Brouillon modifié entre-temps")).toHaveCount(0);
    await expect(reason(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Plus de brouillon à publier" })).toBeFocused();
    await expect(none).toContainText(`Votre motif, non enregistré${REASON}`);
    await accessible(page);
  }
  await shoot(page, "S02-schema-deja-publie", ["1280", "390"]);
});

test("the attributes’ editor: a line each, what the published version fixes read as text, and a new attribute’s identifier following its name (cat §3.1)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCategory: "example=web-category-televiseurs-draft" });
  await page.goto(TV);
  await page.getByRole("link", { name: "Modifier le brouillon" }).click();
  await expect(title(page)).toHaveText("Caractéristiques de Téléviseurs");
  await expect(wayBack(page)).toHaveAttribute("href", TV);
  await expect(page.getByText(/^Brouillon de la version 2, enregistré le 2\s+décembre à 08:30$/u)).toBeVisible();
  await expect(lines(page).locator("> summary")).toHaveText([
    /^Taille d’écran\s*Nombre, en pouces · obligatoire$/u,
    /^Smart TV\s*Oui ou non$/u,
    /^Wi-Fi\s*Oui ou non$/u,
    /^Résolution\s*Liste de choix$/u,
    /^HDR\s*Oui ou non$/u,
  ]);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-schema-brouillon");

  // Published: its type and its unit read as text, and why; the rest is typed.
  await open(page, 1);
  const first = attribute(page, 1);
  await expect(first).toHaveAccessibleName("Caractéristique 1 · Taille d’écran");
  await expect(fact(first, "Type de réponse")).toHaveText("Nombre, en pouces");
  await expect(first.getByText(/^Déjà publiée\s: le type de réponse et l’unité ne changent plus\./u)).toBeVisible();
  await expect(first.getByRole("textbox")).toHaveCount(1);
  await expect(first.getByRole("textbox", { name: "Nom", exact: true })).toHaveValue("Taille d’écran");
  await expect(first.getByRole("combobox")).toHaveCount(1);
  await expect(first.getByRole("combobox", { name: "Ce qui convient à l’acheteur" })).toHaveValue("at_least");
  await expect(first.getByRole("checkbox", { name: "Obligatoire pour publier un produit exact" })).toBeChecked();
  await identifiers(first).click();
  await expect(fact(first, "Identifiant de la caractéristique")).toHaveText("ecran_pouces");
  await expect(first.getByRole("button", { name: "Monter la caractéristique 1" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  // Smart TV isn't published yet: nothing fixed.
  await open(page, 2);
  const smart = attribute(page, 2);
  await expect(smart.getByText(/^Déjà publié/u)).toHaveCount(0);
  await expect(smart.getByRole("combobox", { name: "Type de réponse" })).toHaveValue("boolean");
  await identifiers(smart).click();
  // Résolution: its published choices are renamed, never removed; the new 8K may go.
  await open(page, 4);
  const resolution = attribute(page, 4);
  await expect(resolution.getByRole("textbox")).toHaveCount(5);
  await expect(resolution.getByRole("button", { name: "Retirer le choix 1" })).toHaveCount(0);
  await expect(resolution.getByRole("button", { name: "Retirer le choix 4" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-schema-attribut-ouvert");
  await identifiers(resolution).click();
  await expect(fact(resolution, "Identifiant du choix 1")).toHaveText("hd");
  await expect(resolution.getByRole("textbox", { name: "Identifiant du choix 4" })).toHaveValue("uhd_8k");

  // An identifier not yet published stays editable, even through a published one on the way ("wifi").
  const smartKey = smart.getByRole("textbox", { name: "Identifiant de la caractéristique" });
  await smartKey.fill("");
  await smartKey.pressSequentially("wifi_direct");
  await expect(smartKey).toHaveValue("wifi_direct");
  await expect(smart.getByRole("combobox", { name: "Type de réponse" })).toBeEnabled();
  await expect(smart.getByText(/^Déjà publié/u)).toHaveCount(0);
  await smartKey.fill("smart_tv");

  // Moving an attribute keeps it open, and the focus on its button.
  await page.getByRole("button", { name: "Descendre la caractéristique 2" }).click();
  await expect(attribute(page, 3)).toHaveAccessibleName("Caractéristique 3 · Smart TV");
  await expect(page.getByRole("button", { name: "Descendre la caractéristique 3" })).toBeFocused();
  await page.getByRole("button", { name: "Monter la caractéristique 3" }).click();
  await expect(attribute(page, 2)).toHaveAccessibleName("Caractéristique 2 · Smart TV");

  // A new choice's identifier follows its name until typed, even through a published one on the way
  // ("HD" gives "hd"): only what was read fixed stays fixed.
  await resolution.getByRole("button", { name: "Ajouter un choix" }).click();
  const fifth = resolution.getByRole("textbox", { name: "Choix 5", exact: true });
  await expect(fifth).toBeFocused();
  await fifth.pressSequentially("HD Ready");
  await expect(resolution.getByRole("textbox", { name: "Identifiant du choix 5" })).toHaveValue("hd_ready");
  await resolution.getByRole("button", { name: "Retirer le choix 5" }).click();
  await expect(resolution.getByRole("button", { name: "Ajouter un choix" })).toBeFocused();
  await addDolby(page);
  await identifiers(attribute(page, 6)).click();
  await expect(attribute(page, 6).getByRole("textbox", { name: "Identifiant de la caractéristique" })).toHaveValue(
    "dolby_vision",
  );
  await page.getByRole("button", { name: "Retirer la caractéristique 6" }).click();
  await expect(page.getByRole("button", { name: "Ajouter une caractéristique" })).toBeFocused();
  await expect(lines(page)).toHaveCount(5);
  expect(await sent(SAVES, "PUT")).toEqual([]);
});

test("refusals show beside their fields, the form kept and nothing sent; the API’s refusal of a key’s meaning is said", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs-draft",
    saveCategorySchemaDraft: "example=web-schema-refused",
  });
  await page.goto(DRAFT);
  await open(page, 2);
  await attribute(page, 2).getByRole("textbox", { name: "Nom", exact: true }).fill("");
  await line(page, 2).click();
  await page.getByRole("button", { name: "Ajouter une caractéristique" }).click();
  await attribute(page, 6).getByRole("textbox", { name: "Nom", exact: true }).fill("Wifi");
  await save(page).click();
  const unsaved = page.getByRole("alert").filter({ hasText: "Brouillon non enregistré" });
  await expect(unsaved).toContainText("Corrigez les champs signalés");
  await expect(page.getByRole("heading", { name: "Brouillon non enregistré" })).toBeFocused();
  // Closed before the save, it opens on what was refused; so does the identifier two names gave.
  await expect(line(page, 2)).toContainText("À corriger");
  await expect(attribute(page, 2).getByRole("textbox", { name: "Nom", exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(attribute(page, 2).getByRole("textbox", { name: "Nom", exact: true })).toHaveAccessibleDescription(
    "À renseigner. Le nom lu dans les formulaires et sur les cartes.",
  );
  await expect(attribute(page, 6).getByText("Une autre caractéristique porte déjà cet identifiant.")).toBeVisible();
  await expect(line(page, 1)).not.toContainText("À corriger");
  expect(await sent(SAVES, "PUT")).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-schema-champ-refuse");
  // A field typed again no longer says it.
  await attribute(page, 2).getByRole("textbox", { name: "Nom", exact: true }).fill("Smart TV");
  await expect(attribute(page, 2).getByText("À renseigner.")).toHaveCount(0);
  await expect(line(page, 2)).not.toContainText("À corriger");

  // An identifier the API says an older version gave another meaning.
  await attribute(page, 6).getByRole("textbox", { name: "Identifiant de la caractéristique" }).fill("wifi_6");
  await save(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Brouillon non enregistré" })).toContainText(
    "Un identifiant publié garde son type de réponse, son unité et ses choix",
  );
  const puts = await sent(SAVES, "PUT");
  expect(puts).toHaveLength(1);
  expect(puts[0]?.ifMatch).toBe('"4"');
});

test("a published attribute’s identifier, which the form can’t change, says it’s taken when a new one stands before it", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCategory: "example=web-category-televiseurs-draft" });
  await page.goto(DRAFT);
  await page.getByRole("button", { name: "Ajouter une caractéristique" }).click();
  await attribute(page, 6).getByRole("textbox", { name: "Nom", exact: true }).fill("Diagonale");
  await attribute(page, 6).locator("summary").filter({ hasText: "Identifiants" }).click();
  await attribute(page, 6).getByRole("textbox", { name: "Identifiant de la caractéristique" }).fill("ecran_pouces");
  for (let place = 6; place > 1; place -= 1) {
    await attribute(page, place).getByRole("button", { name: "Monter" }).click();
  }
  await expect(line(page, 1)).toContainText("Diagonale");
  await save(page).click();
  await expect(line(page, 2)).toContainText(/^Taille d’écran.*À corriger$/u);
  await expect(attribute(page, 2).getByText("Une autre caractéristique porte déjà cet identifiant.")).toBeVisible();
  expect(await sent(SAVES, "PUT")).toEqual([]);
});

test("a draft saved goes as a PUT with If-Match and no key, and the category’s page says so (cat §3.1; T54)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs-saved",
    saveCategorySchemaDraft: "example=web-schema-saved",
  });
  await page.goto(DRAFT);
  await addDolby(page);
  await save(page).click();
  const done = page.getByRole("status").filter({ hasText: "Brouillon enregistré" });
  await expect(done).toContainText("Il reste à le publier.");
  await expect(page).toHaveURL(TV);
  await expect(page.getByRole("table", { name: "Caractéristiques de la version 2, en brouillon" })).toContainText(
    "Dolby Vision",
  );
  await expect(page.getByRole("region", { name: "Ce que la version 2 change" })).toContainText(
    "Dolby VisionAjoutée\u00a0: Oui ou non",
  );
  const puts = await sent(SAVES, "PUT");
  expect(puts.map((r) => [r.body, r.ifMatch, r.idempotencyKey])).toEqual([
    [{ attributes: [...draftAttributes, dolby] }, '"4"', null],
  ]);
  await accessible(page);
  await shoot(page, "S02-schema-brouillon-enregistre", ["1280", "390"]);
});

test("a category saved by someone else meanwhile is never overwritten unasked: take the draft saved, or keep one’s own", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs-moved",
    saveCategorySchemaDraft: "code=409, example=VERSION_CONFLICT",
  });
  await page.goto(DRAFT);
  await addDolby(page);
  await save(page).click();
  const changed = page.getByRole("alert").filter({ hasText: "Catégorie modifiée entre-temps" });
  await expect(changed).toContainText("le vôtre ne l’a pas été");
  // What keeping one's own would replace is said, attribute by attribute: the saved draft has no HDR.
  const mine = page.getByRole("region", { name: "Ce que vos modifications changent au brouillon enregistré" });
  await expect(mine.locator(".facts > div")).toHaveText([
    /^HDR\s*Ajoutée\s: Oui ou non$/u,
    /^Dolby Vision\s*Ajoutée\s: Oui ou non$/u,
  ]);
  await expect(page.getByRole("heading", { name: "Catégorie modifiée entre-temps" })).toBeFocused();
  await expect(save(page)).toBeDisabled();
  await expect(line(page, 6)).toContainText("Dolby Vision");
  await accessible(page);
  await shoot(page, "S02-schema-modifie-entre-temps", ["1280", "390"]);
  await page.getByRole("button", { name: "Reprendre le brouillon enregistré" }).click();
  await expect(changed).toHaveCount(0);
  await expect(lines(page)).toHaveCount(4);
  await expect(line(page, 4)).toContainText("Résolution");
  // The draft taken is the category's now: nothing to save.
  await save(page).click();
  await expect(page.getByText("Aucune modification à enregistrer.")).toBeVisible();
  const puts = await sent(SAVES, "PUT");
  expect(puts.map((r) => r.ifMatch)).toEqual(['"4"']);

  // Keeping one's own: the next save goes against the version read again, and goes through.
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs-moved",
    saveCategorySchemaDraft: "code=409, example=VERSION_CONFLICT",
  });
  await page.goto(DRAFT);
  await addDolby(page);
  await save(page).click();
  await page.getByRole("button", { name: "Garder mes modifications" }).click();
  await expect(changed).toHaveCount(0);
  await expect(line(page, 6)).toContainText("Dolby Vision");
  await expect(page.getByRole("heading", { name: "Caractéristiques", exact: true })).toBeFocused();
  await mock(context, {
    listStudioCategories: "example=web-categories",
    getStudioCategory: "example=web-category-televiseurs-moved",
    saveCategorySchemaDraft: "example=web-schema-saved",
  });
  await save(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Brouillon enregistré" })).toBeVisible();
  await expect(page).toHaveURL(TV);
  const kept = await sent(SAVES, "PUT");
  expect(kept.map((r) => r.ifMatch)).toEqual(['"4"', '"6"']);
  expect(kept[1]?.body).toEqual({ attributes: [...draftAttributes, dolby] });
});

test("a conflict the API reports while the category reads unchanged claims nothing, and says so", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs-draft",
    saveCategorySchemaDraft: "code=409, example=VERSION_CONFLICT",
  });
  await page.goto(DRAFT);
  await addDolby(page);
  await save(page).click();
  const problem = page.getByRole("alert").filter({ hasText: "Brouillon non enregistré" });
  await expect(problem).toContainText("Référence");
  await expect(page.getByRole("heading", { name: "Brouillon non enregistré" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Catégorie modifiée entre-temps" })).toHaveCount(0);
  expect(await sent(SAVES, "PUT")).toHaveLength(1);
});

test("a save that got no answer may have gone through: the next one reads the category first and finds it saved (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs-saved",
    saveCategorySchemaDraft: "code=502",
  });
  await page.goto(DRAFT);
  await addDolby(page);
  await save(page).click();
  const unknown = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(unknown).toContainText("le brouillon a peut-être été enregistré");
  await accessible(page);
  await shoot(page, "S02-schema-sans-reponse", ["1280"]);
  // A field refused before anything is sent says nothing of the first save.
  const name = attribute(page, 6).getByRole("textbox", { name: "Nom", exact: true });
  await name.fill("");
  await save(page).click();
  const refused = page.getByRole("alert", { name: "Cet envoi n’a pas abouti" });
  await expect(refused).toContainText("Corrigez les champs signalés.");
  await expect(refused).toContainText("a peut-être enregistré une partie de ces modifications");
  await expect(page.getByText(/rien n’a été enregistré/u)).toHaveCount(0);
  await name.fill("Dolby Vision");
  await save(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Brouillon enregistré" })).toBeVisible();
  await expect(page).toHaveURL(TV);
  expect(await sent(SAVES, "PUT")).toHaveLength(1);
});

test("a new category under a parent at most two deep, a name already taken there, and the created category’s empty draft (cat §3.1; FQ76)", async ({
  page,
  context,
}) => {
  await signIn(context, { createStudioCategory: "example=web-category-name-taken" });
  await page.goto(SCHEMAS);
  await page.getByRole("link", { name: "Créer une catégorie" }).click();
  await expect(title(page)).toHaveText("Créer une catégorie");
  const parent = page.getByRole("combobox", { name: "Catégorie parente" });
  await expect(parent.getByRole("option")).toHaveText([
    "Aucune : catégorie principale",
    "Alimentation",
    "Alimentation · Riz",
    "Électronique",
    "Électronique · Téléviseurs",
    "Vêtements",
    "Vêtements · Polos",
  ]);
  await page.getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(page.getByText("À renseigner.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom", exact: true })).toBeFocused();
  expect(await sent(CREATIONS, "POST")).toEqual([]);
  await accessible(page);

  await page.getByRole("textbox", { name: "Nom", exact: true }).fill("Polos");
  await parent.selectOption({ label: "Vêtements" });
  await page.getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(page.getByText("Une catégorie porte déjà ce nom à cet endroit.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom", exact: true })).toBeFocused();
  await accessible(page);
  await shoot(page, "S02-nouvelle-categorie");

  await mock(context, {
    listStudioCategories: "example=web-categories-refrigerateurs",
    createStudioCategory: "example=web-category-created",
    getStudioCategory: "example=web-category-refrigerateurs",
  });
  await page.getByRole("textbox", { name: "Nom", exact: true }).fill(" Réfrigérateurs ");
  await parent.selectOption({ label: "Électronique" });
  await page.getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Catégorie créée" })).toBeVisible();
  await expect(page).toHaveURL(`${SCHEMAS}/cat_refrigerateurs`);
  await expect(title(page)).toHaveText("Réfrigérateurs");
  await expect(page.locator(".head-line > p")).toHaveText([
    "Dans Électronique",
    "Aucun produit",
    "Caractéristiques pas encore publiées",
  ]);
  await expect(page.getByText("Aucune caractéristique pour l’instant.")).toBeVisible();
  await expect(actions(page)).toContainText("Rien n’est encore publié pour cette catégorie.");
  await expect(page.getByRole("region", { name: "Ce que la version 1 change" })).toHaveCount(0);
  await expect(fact(page.getByRole("region", { name: "Versions" }), "Brouillon")).toHaveText(
    /^Version 1\s· 2\s+décembre à 08:40$/u,
  );
  const posts = await sent(CREATIONS, "POST");
  expect(posts.map((r) => r.body)).toEqual([
    { name: "Polos", parent_id: "cat_vetements" },
    { name: "Réfrigérateurs", parent_id: "cat_electronique" },
  ]);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);
  await accessible(page);
  await shoot(page, "S02-categorie-creee", ["1280"]);
  // Said once: a reload doesn't say it again, and `?cree=1` on a category that isn't new says nothing.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Réfrigérateurs" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Catégorie créée" })).toHaveCount(0);
  await mock(context, { getStudioCategory: "example=web-category-televiseurs-draft" });
  await page.goto(`${TV}?cree=1`);
  await expect(page.getByRole("heading", { name: "Téléviseurs" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Catégorie créée" })).toHaveCount(0);
});

test("an empty list, the service not answering, a refusal and a missing category each say so", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCategories: "example=web-categories-empty" });
  await page.goto(SCHEMAS);
  const empty = page.getByRole("region", { name: "Aucune catégorie" });
  await expect(empty).toContainText("Créez une première catégorie, puis ses caractéristiques.");
  await expect(page.locator(".page-head").getByText(REFRESHED)).toBeVisible();
  await expect(page.getByRole("link", { name: "Créer une catégorie" })).toHaveAttribute(
    "href",
    "/catalogue/schemas/nouvelle",
  );
  await accessible(page);
  await shoot(page, "S02-schemas-vide", ["1280", "390"]);

  await signIn(context, { listStudioCategories: "code=502" });
  await page.goto(SCHEMAS);
  await expect(page.getByRole("alert").filter({ hasText: "Catégories indisponibles" })).toContainText(
    "Le service ne répond pas.",
  );
  await accessible(page);

  await signIn(context, { listStudioCategories: "code=403, example=FORBIDDEN" });
  await page.goto(SCHEMAS);
  await expect(title(page)).toHaveText("Accès refusé");

  await signIn(context, { getStudioCategory: "code=404, example=NOT_FOUND" });
  await page.goto(`${SCHEMAS}/cat_inconnue`);
  await expect(page.getByRole("heading", { name: "Catégorie introuvable" })).toBeVisible();
  await page.goto(`${SCHEMAS}/cat%20inconnue/brouillon`);
  await expect(page.getByRole("heading", { level: 1, name: "Catégorie introuvable" })).toBeVisible();
  expect(
    (await seenByApi()).filter((r) => r.path.includes("cat inconnue") || r.path.includes("cat%20inconnue")),
  ).toEqual([]);
  await accessible(page);

  // Support may read neither the editor nor the creation, and sees no way to them.
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs-draft",
    getStudioOverview: "example=web-support",
  });
  await page.goto(DRAFT);
  await expect(title(page)).toHaveText("Accès refusé");
  await page.goto(`${SCHEMAS}/nouvelle`);
  await expect(title(page)).toHaveText("Accès refusé");
  await page.goto(TV);
  await expect(page.getByRole("link", { name: "Modifier le brouillon" })).toHaveCount(0);
  await expect(actions(page).locator("summary")).toHaveCount(0);
});

test("a publication refused after one that got no answer says the first may have published it, never that nothing changed or that its reason was lost", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCategory: "example=web-category-televiseurs", publishCategorySchema: "code=502" });
  await page.goto(TV);
  await choosePublish(page);
  await reason(page).fill(REASON);
  await publish(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, {
    listStudioCategories: "example=web-categories",
    getStudioCategory: "example=web-category-televiseurs",
    publishCategorySchema: "code=422, example=INVALID_REQUEST",
  });
  await reason(page).fill(`${REASON} Vérifié.`);
  await publish(page).click();
  await notTaken(page, "Un envoi précédent resté sans réponse l’a peut-être publié.");
  const posts = await sent(PUBLICATIONS, "POST");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);

  // The first words again, to a draft published since: the first send may have carried them, so they're
  // never said unrecorded.
  await mock(context, {
    listStudioCategories: "example=web-categories",
    getStudioCategory: "example=web-category-televiseurs",
    publishCategorySchema: "code=409, example=STATE_CONFLICT",
  });
  await reason(page).fill(REASON);
  await publish(page).click();
  const none = page.getByRole("status").filter({ hasText: "Plus de brouillon à publier" });
  await expect(none).toContainText("Un envoi précédent resté sans réponse l’a peut-être publié.");
  await expect(none).toContainText(`Votre motif${REASON}`);
  await expect(none).not.toContainText("non enregistré");
});
