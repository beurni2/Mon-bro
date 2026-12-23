// S02 / Catégories et attributs against the contract's mock (handoff 3's F23; cat §3.1; T1, T54, T64):
// the category tree; one category's versions, its draft's attributes and what the draft changes; its
// publication with the draft's number, the reason, a key and If-Match, and its answers (a reason
// missing, no answer then the same key, a draft changed or published meanwhile); the draft's editor,
// what the published version fixes read fixed, refusals beside their fields, a save with If-Match and
// no key, a category saved by someone else meanwhile, a save that got no answer; a new category; and
// the empty, unavailable, refused and missing states. Each test shows what Studio's server sent the
// API.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  box,
  confirmedBy,
  mock,
  plant,
  refusedInDoubt,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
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
const publish = (page: Page) => page.getByRole("button", { name: "Publier la version 2 du schéma" });
const save = (page: Page) => page.getByRole("button", { name: "Enregistrer le brouillon" });
const attribute = (page: Page, n: number) =>
  page.getByRole("group", { name: new RegExp(`^Attribut ${String(n)}\\b`, "u") });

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

/** Adds "Dolby Vision", a yes-or-no attribute, its key following its label. */
async function addDolby(page: Page) {
  await page.getByRole("button", { name: "Ajouter un attribut" }).click();
  const added = attribute(page, 6);
  await expect(added.getByRole("textbox", { name: "Libellé" })).toBeFocused();
  await added.getByRole("textbox", { name: "Libellé" }).fill("Dolby Vision");
  await expect(added.getByRole("textbox", { name: "Clé" })).toHaveValue("dolby_vision");
  await added.getByRole("combobox", { name: "Type" }).selectOption({ label: "Oui / non" });
}

test("the tree, a category’s versions, its draft’s attributes and changes, and its publication with the draft’s number, the reason, a key and If-Match (F23; T54)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCategory: "example=web-category-televiseurs",
    publishCategorySchema: "example=web-schema-published",
  });
  await page.goto(SCHEMAS);
  await expect(title(page)).toHaveText("Catégories et attributs");
  await expect(page.getByText("Une modification crée une nouvelle version du schéma")).toBeVisible();
  await expect(page.locator(".page-head").getByText(REFRESHED)).toBeVisible();
  await standsIn(page, "Catalogue", { tab: "Catégories et attributs" });
  const tree = page.getByRole("navigation", { name: "Arbre des catégories" });
  await expect(tree.getByRole("link")).toHaveText([
    /^Alimentation/u,
    /^Riz/u,
    /^Électronique/u,
    /^Téléviseurs.*brouillon$/u,
    /^Vêtements/u,
    /^Polos/u,
  ]);
  await expect(
    page.getByText("Choisissez une catégorie pour lire son schéma et préparer sa prochaine version."),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-schemas");

  await tree.getByRole("link", { name: /^Téléviseurs/u }).click();
  await expect(page).toHaveURL(TV);
  await expect(
    page.getByRole("navigation", { name: "Arbre des catégories" }).getByRole("link", { name: /^Téléviseurs/u }),
  ).toHaveAttribute("aria-current", "page");
  const versions = page.getByRole("region", { name: "Versions du schéma Téléviseurs" });
  await expect(versions.locator(".row")).toHaveText([
    /^v1 · active\s*1er\s+décembre à 09:05$/u,
    /^v2 · brouillon\s*2\s+décembre à 08:30$/u,
  ]);
  await expect(page.locator(".page-head").getByText(REFRESHED)).toBeVisible();
  await expect(versions).toContainText("Les anciennes requêtes gardent leur schéma de référence.");
  const table = page.getByRole("table", { name: "Attributs de la version 2, en brouillon" });
  await expect(table.getByRole("row")).toHaveCount(6);
  await expect(table.getByRole("row", { name: /Taille d’écran/u })).toContainText("Nombre · pouces");
  await expect(table.getByRole("row", { name: /Taille d’écran/u })).toContainText("Oui · au moins");
  await expect(table.getByRole("row", { name: /Taille d’écran/u })).toContainText("Clé ecran_pouces");
  await expect(table.getByRole("row", { name: /Résolution/u })).toContainText("HD · Full HD · 4K · 8K");
  await expect(table.getByRole("row", { name: /Wi-Fi/u })).toContainText("Non · égalité");
  const changes = page.getByRole("region", { name: "Ce que la version 2 change" });
  await expect(changes.getByRole("listitem")).toHaveText([
    /^Modifié\s:\sTaille d’écran \(comparaison\)$/u,
    /^Ajouté\s:\sSmart TV$/u,
    /^Modifié\s:\sRésolution \(choix\)$/u,
    /^Ajouté\s:\sHDR$/u,
  ]);
  await expect(page.getByRole("link", { name: "Modifier le brouillon" })).toHaveAttribute("href", DRAFT);
  await expect(page.getByText("À la confirmation", { exact: true })).toBeVisible();
  await confirmedBy(page, page.getByRole("button", { name: /^Publier/u }));
  await accessible(page);
  await shoot(page, "S02-schemas-de-categorie");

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
  await expect(page.getByRole("region", { name: "Versions du schéma Téléviseurs" }).locator(".row")).toHaveText([
    /^v2 · active\s*2\s+décembre à 08:40$/u,
  ]);
  await expect(page.getByRole("table", { name: "Attributs de la version 2, active" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Préparer la version 3" })).toHaveAttribute("href", DRAFT);
  await expect(publish(page)).toHaveCount(0);
  const posts = await sent(PUBLICATIONS, "POST");
  expect(posts.map((r) => [r.body, r.ifMatch])).toEqual([[{ draft_number: 2, reason: REASON }, '"4"']]);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S02-schema-publie", ["1280"]);
});

test("a publication that got no answer goes again with the same key; a draft changed or published meanwhile is read again, the reason kept (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCategory: "example=web-category-televiseurs", publishCategorySchema: "code=502" });
  await page.goto(TV);
  await reason(page).fill(REASON);
  await publish(page).click();
  const unknown = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(unknown).toContainText("la version a peut-être été publiée");
  await expect(page.getByRole("heading", { name: "Réponse non reçue" })).toBeFocused();
  await expect(unknown.locator(".circle svg")).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-schema-publication-sans-reponse", ["1280", "390"]);
  await mock(context, {
    listStudioCategories: "example=web-categories",
    getStudioCategory: "example=web-category-televiseurs",
    publishCategorySchema: "example=web-schema-published",
  });
  await publish(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Version 2 publiée" })).toBeVisible();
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
  await reason(page).fill(REASON);
  await publish(page).click();
  const changed = page.getByRole("alert").filter({ hasText: "Brouillon modifié entre-temps" });
  await expect(changed).toContainText("Relisez-le ci-dessus, puis confirmez à nouveau.");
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
    await reason(page).fill(REASON);
    await publish(page).click();
    const none = page.getByRole("status").filter({ hasText: "Plus de brouillon à publier" });
    await expect(none).toContainText("Le brouillon a été publié entre-temps.");
    await expect(page.getByRole("table", { name: "Attributs de la version 2, active" })).toBeVisible();
    await expect(page.getByText("Brouillon modifié entre-temps")).toHaveCount(0);
    await expect(none.locator(".circle svg")).toBeVisible();
    await expect(reason(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Plus de brouillon à publier" })).toBeFocused();
    await expect(page.getByRole("group", { name: "Motif" })).toHaveText(`Motif${REASON}`);
    await accessible(page);
  }
  await shoot(page, "S02-schema-deja-publie", ["1280", "390"]);
});

test("the draft’s editor reads fixed what the published version fixes, and a new attribute’s key follows its label (F23; cat §3.1)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCategory: "example=web-category-televiseurs-draft" });
  await page.goto(TV);
  await page.getByRole("link", { name: "Modifier le brouillon" }).click();
  await expect(title(page)).toHaveText("Brouillon du schéma Téléviseurs");
  await expect(page.getByText(/^Version 2, brouillon enregistré le 2\s+décembre à 08:30$/u)).toBeVisible();
  const first = attribute(page, 1);
  await expect(first).toHaveAccessibleName(/^Attribut 1 · Taille d’écran/u);
  // F36: each field the version fixes in a dashed box over its padlock's line, and the card says why.
  await expect(first.getByText("Fixé par la version publiée", { exact: true })).toHaveCount(3);
  await expect(first.getByText(/^Fixé par la version publiée\s: la clé, le type et l’unité\./u)).toBeVisible();
  for (const name of ["Clé", "Unité (facultative)"]) {
    await expect(first.getByRole("textbox", { name })).toHaveCSS("border-style", "dashed");
    await expect(first.getByRole("textbox", { name })).toHaveAccessibleDescription("Fixé par la version publiée");
  }
  await expect(first.getByRole("combobox", { name: "Type" })).toHaveCSS("border-style", "dashed");
  await expect(first.getByRole("combobox", { name: "Type" })).toHaveAccessibleDescription(
    "Fixé par la version publiée",
  );
  await expect(first.getByRole("textbox", { name: "Libellé" })).toHaveCSS("border-style", "solid");
  await expect(first.getByRole("textbox", { name: "Clé" })).toHaveAttribute("readonly", "");
  await expect(first.getByRole("textbox", { name: "Clé" })).toHaveValue("ecran_pouces");
  await expect(first.getByRole("combobox", { name: "Type" })).toBeDisabled();
  await expect(first.getByRole("textbox", { name: "Unité (facultative)" })).toHaveAttribute("readonly", "");
  await expect(first.getByRole("combobox", { name: "Comparaison" })).toHaveValue("at_least");
  await expect(first.getByRole("checkbox", { name: "Requis pour publier une variante" })).toBeChecked();
  // Smart TV isn't published yet: nothing fixed.
  const smart = attribute(page, 2);
  await expect(smart.getByText(/^Fixé par la version publiée/u)).toHaveCount(0);
  await expect(smart.getByRole("textbox", { name: "Clé" })).not.toHaveAttribute("readonly", "");
  // Résolution: its published choices' values fixed, the new 8K's not.
  const resolution = attribute(page, 4);
  await expect(resolution.getByRole("textbox", { name: "Valeur du choix 1" })).toHaveAttribute("readonly", "");
  await expect(resolution.getByRole("button", { name: "Retirer le choix 1" })).toHaveCount(0);
  await expect(resolution.getByRole("textbox", { name: "Valeur du choix 1" })).toHaveAccessibleDescription(
    "Fixé par la version publiée",
  );
  await expect(resolution.getByRole("textbox", { name: "Valeur du choix 4" })).not.toHaveAttribute("readonly", "");
  await expect(resolution.getByRole("textbox", { name: "Valeur du choix 4" })).toHaveAccessibleDescription("");
  await expect(resolution.getByRole("button", { name: "Retirer le choix 4" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Monter l’attribut 1" })).toHaveAttribute("aria-disabled", "true");
  // Two cards a row, in the forms' order; one under the other on a phone, or once the text grows.
  const [one, two, three] = [await box(first), await box(smart), await box(attribute(page, 3))];
  expect(two.y).toBe(one.y);
  expect(two.x).toBeGreaterThan(one.x + one.width);
  expect(three.x).toBe(one.x);
  expect(three.y).toBeGreaterThan(one.y + one.height);
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await box(smart)).x).toBe((await box(first)).x);
  await page.setViewportSize({ width: 1280, height: 800 });
  await accessible(page);
  await shoot(page, "S02-schema-brouillon");

  // A key not yet published stays editable, even through a published key on the way ("wifi").
  const smartKey = smart.getByRole("textbox", { name: "Clé" });
  await smartKey.fill("");
  await smartKey.pressSequentially("wifi_direct");
  await expect(smartKey).toHaveValue("wifi_direct");
  await expect(smart.getByRole("combobox", { name: "Type" })).toBeEnabled();
  await expect(smart.getByText(/^Fixé par la version publiée/u)).toHaveCount(0);
  await smartKey.fill("smart_tv");

  // Moving an attribute keeps the focus on its button.
  await page.getByRole("button", { name: "Descendre l’attribut 2" }).click();
  await expect(attribute(page, 3)).toHaveAccessibleName(/^Attribut 3 · Smart TV/u);
  await expect(page.getByRole("button", { name: "Descendre l’attribut 3" })).toBeFocused();
  await page.getByRole("button", { name: "Monter l’attribut 3" }).click();
  await expect(attribute(page, 2)).toHaveAccessibleName(/^Attribut 2 · Smart TV/u);

  // A new choice's value follows its label until typed, even through a published value on the way
  // ("HD" gives "hd"): only what was read fixed stays fixed.
  await resolution.getByRole("button", { name: "Ajouter un choix" }).click();
  const label5 = resolution.getByRole("textbox", { name: "Libellé du choix 5" });
  await expect(label5).toBeFocused();
  await label5.pressSequentially("HD Ready");
  await expect(resolution.getByRole("textbox", { name: "Valeur du choix 5" })).toHaveValue("hd_ready");
  await expect(resolution.getByRole("textbox", { name: "Valeur du choix 5" })).not.toHaveAttribute("readonly", "");
  await resolution.getByRole("button", { name: "Retirer le choix 5" }).click();
  await expect(resolution.getByRole("button", { name: "Ajouter un choix" })).toBeFocused();
  await addDolby(page);
  await page.getByRole("button", { name: "Retirer l’attribut 6" }).click();
  await expect(page.getByRole("button", { name: "Ajouter un attribut" })).toBeFocused();
  await expect(attribute(page, 6)).toHaveCount(0);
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
  await attribute(page, 2).getByRole("textbox", { name: "Libellé" }).fill("");
  await page.getByRole("button", { name: "Ajouter un attribut" }).click();
  await attribute(page, 6).getByRole("textbox", { name: "Libellé" }).fill("Wi-Fi 6");
  await attribute(page, 6).getByRole("textbox", { name: "Clé" }).fill("wifi");
  await save(page).click();
  const unsaved = page.getByRole("alert").filter({ hasText: "Brouillon non enregistré" });
  await expect(unsaved).toContainText("Corrigez les champs signalés.");
  await expect(page.getByRole("heading", { name: "Brouillon non enregistré" })).toBeFocused();
  await expect(attribute(page, 2).getByRole("textbox", { name: "Libellé" })).toHaveAttribute("aria-invalid", "true");
  await expect(attribute(page, 2).getByText("Champ obligatoire.")).toBeVisible();
  await expect(attribute(page, 6).getByText("Cette clé est déjà prise dans ce schéma.")).toBeVisible();
  // F37: the refusal right under its box, before its help.
  await expect(attribute(page, 2).getByRole("textbox", { name: "Libellé" })).toHaveAccessibleDescription(
    "Champ obligatoire. Le nom lu dans les formulaires et sur les cartes.",
  );
  await expect(unsaved.locator(".circle svg")).toBeVisible();
  expect(await sent(SAVES, "PUT")).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-schema-champ-refuse");
  // A field typed again no longer says it.
  await attribute(page, 2).getByRole("textbox", { name: "Libellé" }).fill("Smart TV");
  await expect(attribute(page, 2).getByText("Champ obligatoire.")).toHaveCount(0);

  // A key the API says an older version gave another meaning.
  await attribute(page, 6).getByRole("textbox", { name: "Clé" }).fill("wifi_6");
  await save(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Brouillon non enregistré" })).toContainText(
    "Une clé déjà publiée garde son type, son unité et les valeurs de ses choix",
  );
  const puts = await sent(SAVES, "PUT");
  expect(puts).toHaveLength(1);
  expect(puts[0]?.ifMatch).toBe('"4"');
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
  await expect(done).toContainText("La version 2 attend sa publication.");
  await expect(page).toHaveURL(TV);
  await expect(page.getByRole("table", { name: "Attributs de la version 2, en brouillon" })).toContainText(
    "Dolby Vision",
  );
  await expect(page.getByRole("region", { name: "Ce que la version 2 change" })).toContainText(
    "Ajouté\u00a0: Dolby Vision",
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
  const changed = page.getByRole("alert").filter({ hasText: "Schéma modifié entre-temps" });
  await expect(changed).toContainText("rien n’a été enregistré");
  // What keeping one's own would replace is said, field by field, in a card of its own (F38): the
  // saved draft has no HDR.
  const mine = page.getByRole("region", { name: "Ce que vos modifications changent au brouillon enregistré" });
  await expect(mine.locator(".row")).toHaveText([/^HDR\s*Ajouté$/u, /^Dolby Vision\s*Ajouté$/u]);
  const [take, keep] = [
    await box(mine.getByRole("button", { name: "Reprendre le brouillon enregistré" })),
    await box(mine.getByRole("button", { name: "Garder mes modifications" })),
  ];
  expect(keep.y).toBe(take.y);
  expect(keep.x).toBeGreaterThan(take.x + take.width);
  await expect(page.getByRole("heading", { name: "Schéma modifié entre-temps" })).toBeFocused();
  await expect(save(page)).toBeDisabled();
  await expect(attribute(page, 6)).toHaveAccessibleName(/^Attribut 6 · Dolby Vision/u);
  await accessible(page);
  await shoot(page, "S02-schema-modifie-entre-temps", ["1280", "390"]);
  await page.getByRole("button", { name: "Reprendre le brouillon enregistré" }).click();
  await expect(changed).toHaveCount(0);
  await expect(attribute(page, 5)).toHaveCount(0);
  await expect(attribute(page, 4)).toHaveAccessibleName(/^Attribut 4 · Résolution/u);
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
  await expect(attribute(page, 6)).toHaveAccessibleName(/^Attribut 6 · Dolby Vision/u);
  await expect(page.getByRole("heading", { name: "Attributs, dans l’ordre des formulaires" })).toBeFocused();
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
  await expect(page.getByRole("heading", { name: "Schéma modifié entre-temps" })).toHaveCount(0);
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
  await expect(unknown.locator(".circle svg")).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-schema-sans-reponse", ["1280"]);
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
    "Électronique",
    "Vêtements",
    "Vêtements · Polos",
    "Alimentation · Riz",
    "Électronique · Téléviseurs",
  ]);
  await page.getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(page.getByText("Champ obligatoire.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom" })).toBeFocused();
  expect(await sent(CREATIONS, "POST")).toEqual([]);
  // F41: the actions beside the fields' card, "Annuler" outlined under the first, each at its words' width.
  const fields = await box(page.getByRole("region", { name: "Créer une catégorie" }));
  const create = await box(page.getByRole("button", { name: "Créer la catégorie" }));
  const cancel = await box(page.getByRole("link", { name: "Annuler" }));
  expect(create.x).toBeGreaterThan(fields.x + fields.width);
  expect(create.y).toBe(fields.y);
  expect(cancel.x).toBe(create.x);
  expect(cancel.y).toBeGreaterThan(create.y);
  await accessible(page);

  await page.getByRole("textbox", { name: "Nom" }).fill("Polos");
  await parent.selectOption({ label: "Vêtements" });
  await page.getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(page.getByText("Une catégorie porte déjà ce nom à cet endroit de l’arbre.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom" })).toBeFocused();
  await accessible(page);
  await shoot(page, "S02-nouvelle-categorie");

  await mock(context, {
    listStudioCategories: "example=web-categories-refrigerateurs",
    createStudioCategory: "example=web-category-created",
    getStudioCategory: "example=web-category-refrigerateurs",
  });
  await page.getByRole("textbox", { name: "Nom" }).fill(" Réfrigérateurs ");
  await parent.selectOption({ label: "Électronique" });
  await page.getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Catégorie créée" })).toBeVisible();
  await expect(page).toHaveURL(`${SCHEMAS}/cat_refrigerateurs`);
  const versions = page.getByRole("region", { name: "Versions du schéma Réfrigérateurs" });
  await expect(versions.locator(".row")).toHaveText([
    /^Aucune version publiée$/u,
    /^v1 · brouillon\s*2\s+décembre à 08:40$/u,
  ]);
  await expect(page.getByText("Ce schéma n’a encore aucun attribut.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Réfrigérateurs/u })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Ce que la version 1 change" })).toContainText(
    "Première version du schéma.",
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
  await expect(page.getByRole("heading", { name: "Versions du schéma Réfrigérateurs" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Catégorie créée" })).toHaveCount(0);
  await mock(context, { getStudioCategory: "example=web-category-televiseurs-draft" });
  await page.goto(`${TV}?cree=1`);
  await expect(page.getByRole("heading", { name: "Versions du schéma Téléviseurs" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Catégorie créée" })).toHaveCount(0);
});

test("an empty tree, the service not answering, a refusal and a missing category each say so", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCategories: "example=web-categories-empty" });
  await page.goto(SCHEMAS);
  const empty = page.getByRole("region", { name: "Aucune catégorie" });
  await expect(empty.locator(".circle svg")).toBeVisible();
  await expect(page.locator(".page-head").getByText(REFRESHED)).toBeVisible();
  await expect(page.getByRole("link", { name: "Créer une catégorie" })).toHaveAttribute(
    "href",
    "/catalogue/schemas/nouvelle",
  );
  await accessible(page);
  await shoot(page, "S02-schemas-vide", ["1280", "390"]);

  await signIn(context, { listStudioCategories: "code=502" });
  await page.goto(SCHEMAS);
  await expect(page.getByRole("alert").filter({ hasText: "Schéma indisponible" })).toContainText(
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
  await expect(page.getByRole("heading", { level: 2, name: "Catégorie introuvable" })).toBeVisible();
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
  await expect(publish(page)).toHaveCount(0);
});

test("a schema's publication refused after one that got no answer says the first may have published it, never that nothing changed", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCategory: "example=web-category-televiseurs", publishCategorySchema: "code=502" });
  await page.goto(TV);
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
  await refusedInDoubt(page, "Un envoi précédent resté sans réponse l’a peut-être publié.");
  const posts = await sent(PUBLICATIONS, "POST");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);
});
