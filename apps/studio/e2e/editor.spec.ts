// The catalog's editors against the contract's mock (studio §6.3, §12 FS-04; cat §2.1, §2.2, §2.3,
// §8.2; T54, T64; CAT-07; FQ53): a product's fields on a page of their own, with what its published
// version fixes read beside them; a change saved as its draft, with only the fields changed, its
// If-Match and no key, then the product again; a field Studio refuses, and one the API refuses as a
// material change; a product saved meanwhile by someone else, the operator's changes kept over the
// version now; a save that got no answer; "Ajouter un produit", from a category to a family's new
// variant or a new family, each created under one key, with a creation that got no answer sent again
// unchanged; and the refused and missing states. Each test shows what Studio's server sent the API:
// the method, the path, the body, Idempotency-Key and If-Match.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  fact,
  mock,
  plant,
  notTaken,
  resetSeen,
  scripted,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const ENTRY = "/catalogue/produits/var_telesahel_43ts";
const EDITOR = `${ENTRY}/modifier`;
const DRAFT = "/v1/studio/catalog-entries/var_telesahel_43ts/draft";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method?: string) =>
  (await seenByApi()).filter((r) => r.path.split("?")[0] === path && (method === undefined || r.method === method));
const FORM = "form.edit-form";
const fields = (page: Page) => page.locator(FORM);
const save = (page: Page) => page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
/** What the published version fixes, or a family states, read under the fields. */
const read = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const TELESAHEL = { getStudioCatalogEntry: "example=web-entry-telesahel" } as const;

async function openEditor(page: Page, context: BrowserContext, choices: Readonly<Record<string, string>> = {}) {
  await signIn(context, { ...TELESAHEL, ...choices });
  await page.goto(EDITOR);
  await expect(title(page)).toHaveText("Modifier le brouillon");
  await scripted(page, FORM);
}

/** A new product's form, its page's scripts run. */
async function openForm(page: Page, path: string, heading: string) {
  await page.goto(path);
  await expect(title(page)).toHaveText(heading);
  await scripted(page, FORM);
}

test("the editor shows what may still change as fields, and reads what the published version fixes (T64; CAT-07)", async ({
  page,
  context,
}) => {
  await openEditor(page, context);
  await standsIn(page, "Catalogue", { back: "Produits" });
  await expect(page.getByText("Télésahel 43TS · 43 pouces · Produit exact", { exact: true })).toBeVisible();
  const form = fields(page);
  await expect(form.getByRole("textbox", { name: "Titre" })).toHaveValue("Télésahel 43TS · 43 pouces");
  // An attribute the published version doesn't state can be stated (cat §8.2).
  await expect(form.getByRole("combobox", { name: "Wi-Fi" })).toHaveValue("true");
  await expect(form.getByRole("combobox", { name: "Résolution" })).toHaveValue("");
  await expect(form.getByRole("textbox", { name: "Code-barres vérifié" })).toHaveValue("");
  await expect(form.getByRole("textbox", { name: "Autres noms" })).toHaveValue("télé télésahel 43");
  // No mark to say it's ready for review: it held nothing back (ADR-073).
  await expect(form.getByRole("checkbox")).toHaveCount(0);
  // Fixed, it's read once and never a field that can't be typed in.
  const fixed = read(page, "Fixé par la version publiée");
  await expect(fixed.locator("dt")).toHaveText([
    "Marque",
    "Référence fabricant",
    "Écran",
    "Conditionnement",
    "États autorisés",
  ]);
  await expect(fact(fixed, "Marque")).toHaveText("Télésahel");
  await expect(fact(fixed, "Référence fabricant")).toHaveText("43TS");
  await expect(fact(fixed, "Écran")).toHaveText(/^43\spouces$/u);
  await expect(fact(fixed, "Conditionnement")).toHaveText("À l’unité");
  await expect(fact(fixed, "États autorisés")).toHaveText("Neuf ou occasion");
  await expect(form.getByRole("textbox", { name: "Marque" })).toHaveCount(0);
  await expect(form.locator("input:disabled, select:disabled")).toHaveCount(0);
  await expect(fixed).toContainText("créez un autre produit");
  await expect(fixed.getByRole("link", { name: "Créer un autre produit" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
  );
  await expect(form.getByRole("button")).toHaveText(["Enregistrer le brouillon"]);
  await expect(form.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", ENTRY);
  await accessible(page);
  await shoot(page, "S02-variante-modifier");
});

test("a published family's editor: its values not yet stated, its variants' rules read (FQ53)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=family" });
  await openForm(page, "/catalogue/produits/prd_smart_tv_43/modifier", "Modifier le produit");
  const form = fields(page);
  await expect(form.getByRole("textbox", { name: "Nom", exact: true })).toHaveValue("Smart TV 43 pouces");
  await expect(
    form.getByRole("group", { name: "Caractéristiques communes" }).getByRole("combobox", { name: "Wi-Fi" }),
  ).toHaveValue("");
  await expect(form.getByRole("textbox", { name: "Autres noms" })).toHaveValue("télé 43 · tv 43");
  const fixed = read(page, "Fixé par la version publiée");
  await expect(fact(fixed, "Écran")).toHaveText(/^43\spouces$/u);
  await expect(fact(fixed, "Exigées dans une demande")).toHaveText("Écran");
  await expect(fixed.getByRole("link", { name: "Créer un autre produit général" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-famille?categorie=cat_televiseurs",
  );
  // No draft yet: what saving makes, said over the button.
  await expect(page.getByText("Vos changements deviendront le brouillon de la version 3.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-famille-modifier", ["1280", "390"]);
});

test("a change is saved as the draft: only the fields changed, with If-Match and no key, then the product again (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, TELESAHEL);
  await openForm(page, `${EDITOR}?q=tv&statut=published`, "Modifier le brouillon");
  // Nothing changed: nothing is sent, and it's said.
  await save(page);
  const unchanged = page.getByRole("status", { name: "Aucune modification" });
  await expect(unchanged).toContainText("Vous n’avez rien changé");
  await expect(unchanged.getByRole("heading")).toBeFocused();
  expect(await sent(DRAFT)).toHaveLength(0);

  await fields(page).getByRole("textbox", { name: "Autres noms" }).fill("télé télésahel 43, tv télésahel 43");
  await accessible(page);
  await shoot(page, "S02-variante-modifiee", ["1280", "390"]);
  // Read before the save as the page read it, and after it as saved.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-then-saved",
    saveCatalogVersion: "example=web-telesahel-saved",
  });
  await resetSeen();
  await save(page);
  await expect(title(page)).toHaveText("Télésahel 43TS · 43 pouces");
  const saved = page.getByRole("status", { name: "Brouillon enregistré" });
  await expect(saved).toContainText("Rien n’est encore publié.");
  await expect(saved.getByRole("heading")).toBeFocused();
  const puts = await sent(DRAFT, "PUT");
  expect(puts).toHaveLength(1);
  expect(puts[0]?.ifMatch).toBe('"3"');
  expect(puts[0]?.idempotencyKey).toBeNull();
  // The draft someone had marked for review loses the mark with its next save (ADR-073).
  expect(puts[0]?.body).toEqual({ aliases: ["télé télésahel 43", "tv télésahel 43"], ready_for_review: false });
  // The product read again, its draft as saved; said once, and the list it came from kept.
  await expect(fact(page, "Autres noms")).toHaveText("télé télésahel 43, tv télésahel 43");
  await expect(page).toHaveURL(/\/var_telesahel_43ts\?q=tv&statut=published$/u);
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue/produits?q=tv&statut=published");
  await expect(page.getByRole("button", { name: "Vérifier avant publication" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-brouillon-enregistre", ["1280", "390"]);
  await page.reload();
  await expect(title(page)).toHaveText("Télésahel 43TS · 43 pouces");
  await expect(page.getByRole("status", { name: "Brouillon enregistré" })).toHaveCount(0);
});

test("the browser's Back after a save shows the product as saved, never as it was before", async ({
  page,
  context,
}) => {
  await signIn(context, TELESAHEL);
  await page.goto(ENTRY);
  await expect(title(page)).toHaveText("Télésahel 43TS · 43 pouces");
  await page.getByRole("link", { name: "Modifier le brouillon" }).click();
  await expect(title(page)).toHaveText("Modifier le brouillon");
  await fields(page).getByRole("textbox", { name: "Autres noms" }).fill("télé télésahel 43, tv télésahel 43");
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-then-saved",
    saveCatalogVersion: "example=web-telesahel-saved",
  });
  await resetSeen();
  await save(page);
  await expect(page.getByRole("status", { name: "Brouillon enregistré" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("status", { name: "Brouillon enregistré" })).toHaveCount(0);
  await expect(fact(page, "Autres noms")).toHaveText("télé télésahel 43, tv télésahel 43");
});

test("a field Studio refuses says why beside it, and nothing is sent", async ({ page, context }) => {
  await openEditor(page, context);
  const form = fields(page);
  await form.getByRole("textbox", { name: "Code-barres vérifié" }).fill("12AB");
  await form.getByRole("textbox", { name: "Titre" }).fill("   ");
  await save(page);
  const refused = page.getByRole("alert", { name: "Brouillon non enregistré" });
  await expect(refused).toContainText("Corrigez les champs signalés : rien n’a été enregistré.");
  await expect(refused.getByRole("heading")).toBeFocused();
  const gtin = form.getByRole("textbox", { name: "Code-barres vérifié" });
  await expect(gtin).toHaveAttribute("aria-invalid", "true");
  await expect(gtin).toHaveAccessibleDescription(/8 à 14 chiffres, sans espace\./u);
  await expect(form.getByRole("textbox", { name: "Titre" })).toHaveAccessibleDescription(/À renseigner\./u);
  // What was typed stays as typed.
  await expect(gtin).toHaveValue("12AB");
  expect(await sent(DRAFT)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-champ-refuse", ["1280", "390", "390-200"]);
  // Changed since, a field no longer says it was refused; the others still do.
  await gtin.fill("12345678");
  await expect(gtin).toHaveAttribute("aria-invalid", "false");
  await expect(gtin).not.toHaveAccessibleDescription(/sans espace/u);
  await expect(form.getByRole("textbox", { name: "Titre" })).toHaveAccessibleDescription(/À renseigner\./u);
});

test("the API's refusal of a material change says to create another entry; nothing is saved (CAT-07)", async ({
  page,
  context,
}) => {
  await openEditor(page, context, { saveCatalogVersion: "example=web-save-material" });
  await fields(page).getByRole("combobox", { name: "Résolution" }).selectOption("full_hd");
  await save(page);
  const refused = page.getByRole("alert", { name: "Brouillon non enregistré" });
  await expect(refused).toContainText("Fixé par la version publiée : créez un autre produit.");
  const puts = await sent(DRAFT, "PUT");
  expect(puts.map((r) => r.body)).toEqual([
    {
      attributes: [
        { type: "number", key: "ecran_pouces", value: 43 },
        { type: "boolean", key: "wifi", value: true },
        { type: "choice", key: "resolution", value: "full_hd" },
      ],
      ready_for_review: false,
    },
  ]);
  await expect(fields(page).getByRole("combobox", { name: "Résolution" })).toHaveValue("full_hd");
});

test("the image: another approved image allowed on the entry, saved as the draft's; the API's refusal said at the field (cat §4.1; T71)", async ({
  page,
  context,
}) => {
  await openEditor(page, context, { listStudioCatalogImages: "example=web-photos-approved" });
  const image = page.getByRole("group", { name: "Image", exact: true });
  // The version's image kept unless another is chosen: dev's placeholder here; then the library's
  // approved images allowed on this variant (its own exact one, the family's representative look),
  // never an exact image of another variant.
  const now = image.getByRole("radio", { name: "Image actuelle · Visuel provisoire de démonstration (dev)" });
  await expect(now).toBeChecked();
  await expect(image.getByRole("radio")).toHaveCount(3);
  await expect(
    image.getByText("img_telesahel_43ts · exacte · Télésahel 43TS · 43 pouces", { exact: true }),
  ).toBeVisible();
  await expect(image.getByRole("radio", { name: /img_telesahel_43ts/u })).toBeVisible();
  await expect(image.getByRole("radio", { name: /img_smart_tv_43/u })).toBeVisible();
  await expect(image.getByRole("radio", { name: /img_ecranor_43ex1_v2/u })).toHaveCount(0);
  const [listed] = (await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-images"));
  expect(listed?.path).toBe("/v1/studio/catalog-images?state=approved&limit=100");
  // The images reach the page as their id, kind, entry and smallest derivative only (T9).
  const html = await page.content();
  for (const checksum of ["9b1d3f5a7c9e1b3d", "1d3f5a7c9e1b3d5f", "5b7d2f4a6c8e0b1d"]) {
    expect(html).not.toContain(checksum);
  }
  await image.getByRole("radio", { name: /img_telesahel_43ts/u }).check();
  await accessible(page);
  await shoot(page, "S02-variante-image", ["1280", "390"]);

  // The API refuses it: said beside the field, the choice kept.
  await mock(context, {
    ...TELESAHEL,
    listStudioCatalogImages: "example=web-photos-approved",
    saveCatalogVersion: "example=web-save-image",
  });
  await resetSeen();
  await save(page);
  await expect(page.getByRole("alert", { name: "Brouillon non enregistré" })).toBeVisible();
  const puts = await sent(DRAFT, "PUT");
  expect(puts.map((r) => r.body)).toEqual([
    { image: { source: "library", image_id: "img_telesahel_43ts" }, ready_for_review: false },
  ]);
  await expect(image).toHaveAccessibleDescription(
    /Cette image n’est plus approuvée, ou c’est l’image exacte d’un autre produit/u,
  );
  await expect(image.getByRole("radio", { name: /img_telesahel_43ts/u })).toBeChecked();
  await accessible(page);
  await shoot(page, "S02-variante-image-refusee", ["390"]);
});

test("an image withdrawn since the version named it is said as such, and another is sent in its place (cat §4.3)", async ({
  page,
  context,
}) => {
  const answers = {
    getStudioCatalogEntry: "example=web-entry-telesahel-withdrawn-image",
    listStudioCatalogImages: "example=web-photos-approved-after",
    getStudioCatalogImage: "example=web-photo-revoked-telesahel",
  };
  await openEditor(page, context, answers);
  const image = page.getByRole("group", { name: "Image", exact: true });
  // Not among the approved images, the version's own is read on its own: withdrawn.
  const reads = (await seenByApi()).filter(
    (r) => r.method === "GET" && r.path.startsWith("/v1/studio/catalog-images/"),
  );
  expect(reads.map((r) => r.path)).toEqual(["/v1/studio/catalog-images/img_telesahel_43ts"]);
  await expect(image).toContainText(
    "L’image actuelle a été retirée : choisissez-en une autre pour enregistrer le brouillon.",
  );
  // No longer a choice, and none made in its place.
  const current = image.getByRole("radio", { name: /^Image actuelle · img_telesahel_43ts/u });
  await expect(current).toBeDisabled();
  await expect(image.locator("input:checked")).toHaveCount(0);
  // Said to whoever reaches the field, which the withdrawn choice can't take them to (T51).
  await expect(image).toHaveAccessibleDescription(/^L’image actuelle a été retirée/u);
  await expect(image.locator("img")).toHaveCount(1); // the other image's own thumbnail, no withdrawn one
  await accessible(page);
  await shoot(page, "S02-variante-image-retiree", ["1280", "390", "390-200"]);
  // At 320 points and 200 % text the images shrink with the page, and nothing scrolls sideways.
  await page.setViewportSize({ width: 320, height: 720 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });

  // Another field saved alone names no image, so the API refuses the draft that would keep it: said at
  // the field, and still none chosen.
  await fields(page).getByRole("textbox", { name: "Autres noms" }).fill("télé télésahel 43 · tv télésahel 43");
  await mock(context, { ...answers, saveCatalogVersion: "example=web-save-image" });
  await resetSeen();
  await save(page);
  await expect(page.getByRole("alert", { name: "Brouillon non enregistré" })).toBeVisible();
  const [refused] = await sent(DRAFT, "PUT");
  expect(Object.keys(refused?.body ?? {})).toEqual(["aliases", "ready_for_review"]);
  await expect(image).toHaveAccessibleDescription(/Cette image n’est plus approuvée/u);
  await expect(image.locator("input:checked")).toHaveCount(0);

  // Another chosen, the save names it.
  await image.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  await mock(context, { ...answers, saveCatalogVersion: "example=web-telesahel-saved" });
  await resetSeen();
  await save(page);
  await expect(page.getByRole("status", { name: "Brouillon enregistré" })).toBeVisible();
  const puts = await sent(DRAFT, "PUT");
  expect(puts.map((r) => r.body)).toEqual([
    {
      aliases: ["télé télésahel 43", "tv télésahel 43"],
      image: { source: "library", image_id: "img_smart_tv_43" },
      ready_for_review: false,
    },
  ]);
});

test("an image someone else saved meanwhile is said under the field, and the operator's choice kept (T9, T71)", async ({
  page,
  context,
}) => {
  // Two people change the image: this operator the family's look, someone else the variant's own.
  await openEditor(page, context, { listStudioCatalogImages: "example=web-photos-approved" });
  const image = page.getByRole("group", { name: "Image", exact: true });
  await image.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  await mock(context, {
    ...TELESAHEL,
    getStudioCatalogEntry: "example=web-entry-telesahel-image-moved",
    listStudioCatalogImages: "example=web-photos-approved",
  });
  await resetSeen();
  await save(page);
  await expect(page.getByRole("status", { name: "Produit modifié entre-temps" })).toContainText(
    "la valeur enregistrée est indiquée dessous",
  );
  expect(await sent(DRAFT)).toHaveLength(0);
  await expect(image).toHaveAccessibleDescription(/Enregistré entre-temps\s:\simg_telesahel_43ts · exacte/u);
  await expect(image.getByRole("radio", { name: /img_smart_tv_43/u })).toBeChecked();
  // The version's image is the one on dev's storage, its smallest derivative, not the labelled box.
  const theirs = image.locator("label", { hasText: "Image actuelle · img_telesahel_43ts · exacte" });
  await expect(theirs.locator("img")).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/\d+\.jpg$/u);
  // Read among the approved ones, it isn't read again on its own.
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-images/"))).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-variante-image-entre-temps", ["1280", "390"]);
});

test("the approved images unread: the image is kept and said, or, withdrawn, another asked for once they're read", async ({
  page,
  context,
}) => {
  await openEditor(page, context, { listStudioCatalogImages: "code=502" });
  const image = page.getByRole("group", { name: "Image", exact: true });
  await expect(image).toHaveAccessibleDescription(/n’ont pas pu être lues\s: l’image actuelle est gardée/u);
  await expect(image.locator("input:checked")).toHaveCount(1);
  await mock(context, {
    ...TELESAHEL,
    getStudioCatalogEntry: "example=web-entry-telesahel-withdrawn-image",
    listStudioCatalogImages: "code=502",
    getStudioCatalogImage: "example=web-photo-revoked-telesahel",
  });
  await page.goto(EDITOR);
  await expect(image).toHaveAccessibleDescription(
    /^L’image actuelle a été retirée.*n’ont pas pu être lues\. Actualisez/u,
  );
  await expect(image).not.toContainText("est gardée");
  await expect(image.locator("input:checked")).toHaveCount(0);
});

test("an entry saved meanwhile by someone else: nothing is sent, and the operator's changes are kept over the version now", async ({
  page,
  context,
}) => {
  await openEditor(page, context);
  const form = fields(page);
  await form.getByRole("textbox", { name: "Autres noms" }).fill("télé télésahel 43 · tv télésahel 43");
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-moved" });
  await save(page);
  const changed = page.getByRole("status", { name: "Produit modifié entre-temps" });
  await expect(changed).toContainText("Le produit a changé depuis votre lecture : rien n’a été enregistré");
  await expect(changed).toContainText("Vos changements sont gardés sur la version actuelle");
  await expect(changed.getByRole("heading")).toBeFocused();
  // The title someone else respelled, the aliases the operator typed.
  await expect(form.getByRole("textbox", { name: "Titre" })).toHaveValue("Télésahel 43TS · écran 43 pouces");
  await expect(form.getByRole("textbox", { name: "Autres noms" })).toHaveValue("télé télésahel 43 · tv télésahel 43");
  expect(await sent(DRAFT)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-modifiee-entre-temps", ["1280", "390"]);
  // Saved again against the version now: only the aliases, never the old title.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-moved-then-saved",
    saveCatalogVersion: "example=web-telesahel-saved",
  });
  await resetSeen();
  await save(page);
  await expect(page.getByRole("status", { name: "Brouillon enregistré" })).toBeVisible();
  const puts = await sent(DRAFT, "PUT");
  expect(puts.map((r) => [r.ifMatch, r.body])).toEqual([
    ['"4"', { aliases: ["télé télésahel 43", "tv télésahel 43"], ready_for_review: false }],
  ]);
  await expect(title(page)).toHaveText("Télésahel 43TS · écran 43 pouces");
});

test("a field someone else changed too says the value saved meanwhile, and keeps the operator's", async ({
  page,
  context,
}) => {
  await openEditor(page, context);
  const form = fields(page);
  const titleBox = form.getByRole("textbox", { name: "Titre" });
  await titleBox.fill("Télésahel 43TS · 43 pouces (corrigé)");
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-moved" });
  await save(page);
  const changed = page.getByRole("status", { name: "Produit modifié entre-temps" });
  await expect(changed).toContainText("Un champ que vous avez changé l’a aussi été entre-temps");
  await expect(titleBox).toHaveValue("Télésahel 43TS · 43 pouces (corrigé)");
  await expect(titleBox).toHaveAccessibleDescription(/Enregistré entre-temps\s:\sTélésahel 43TS · écran 43 pouces/u);
  expect(await sent(DRAFT)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-modifiee-entre-temps-meme-champ", ["1280", "390"]);
});

test("a product whose category can't be read isn't edited without its fields, and its own page still reads it", async ({
  page,
  context,
}) => {
  await signIn(context, { ...TELESAHEL, listStudioCategories: "code=502" });
  await page.goto(EDITOR);
  const unread = page.getByRole("alert", { name: "Modification indisponible" });
  await expect(unread).toContainText(
    "Les caractéristiques de la catégorie ou le produit général n’ont pas pu être lus",
  );
  await expect(unread.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", EDITOR);
  await expect(page.getByRole("button", { name: "Enregistrer le brouillon" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await unread.getByRole("link", { name: "Revenir au produit" }).click();
  await expect(title(page)).toHaveText("Télésahel 43TS · 43 pouces");
  await expect(fact(page, "Marque")).toHaveText("Télésahel");
});

test("an archived product no longer changes, and another role never edits one (T7)", async ({ page, context }) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel-archived" });
  await page.goto(EDITOR);
  const archived = page.getByRole("status", { name: "Produit archivé" });
  await expect(archived).toContainText("il ne se modifie plus");
  await expect(archived.getByRole("link", { name: "Revenir au produit" })).toHaveAttribute("href", ENTRY);
  await expect(page.locator(FORM)).toHaveCount(0);

  await signIn(context, { ...TELESAHEL, getStudioOverview: "example=web-support" });
  await page.goto(EDITOR);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.locator(FORM)).toHaveCount(0);
});

test("a save that got no answer may have gone through: its retry reads the entry first (T54)", async ({
  page,
  context,
}) => {
  await openEditor(page, context, { saveCatalogVersion: "code=502" });
  const aliases = fields(page).getByRole("textbox", { name: "Autres noms" });
  await aliases.fill("télé télésahel 43 · tv télésahel 43");
  await save(page);
  const unknown = page.getByRole("alert", { name: "Réponse non reçue" });
  await expect(unknown).toContainText("le brouillon a peut-être été enregistré");
  await expect(aliases).toHaveValue("télé télésahel 43 · tv télésahel 43");
  expect(await sent(DRAFT, "PUT")).toHaveLength(1);
  await accessible(page);
  await shoot(page, "S02-enregistrement-sans-reponse", ["1280", "390"]);
  // A field refused before anything is sent says nothing of the first save.
  const name = fields(page).getByRole("textbox", { name: "Titre" });
  const typed = await name.inputValue();
  await name.fill("");
  await save(page);
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  await expect(page.getByText("Corrigez les champs signalés.", { exact: true })).toBeVisible();
  await name.fill(typed);
  // It went through: the entry read again says so, and nothing is sent a second time.
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-saved" });
  await save(page);
  const changed = page.getByRole("status", { name: "Produit modifié entre-temps" });
  await expect(changed).toContainText("Votre envoi précédent, resté sans réponse, est peut-être passé");
  expect(await sent(DRAFT, "PUT")).toHaveLength(1);
  await expect(aliases).toHaveValue("télé télésahel 43 · tv télésahel 43");
  // The form is the version saved: nothing of the operator's is left over it, and nothing more to send.
  await expect(changed).not.toContainText("Vos changements sont gardés");
  await save(page);
  await expect(page.getByText("Vous n’avez rien changé : rien n’a été envoyé.")).toBeVisible();
  expect(await sent(DRAFT, "PUT")).toHaveLength(1);
});

test("Ajouter un produit asks for a category, then for the family a variant goes in (cat §2.1)", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalog: "example=web-tv-families" });
  await page.goto("/catalogue/produits?q=tv");
  await page.getByRole("link", { name: "Ajouter un produit" }).click();
  await expect(title(page)).toHaveText("Ajouter un produit");
  // A new product was opened from no line of the list: its way back is the whole list.
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue/produits");
  const category = page.getByRole("combobox", { name: "Catégorie du produit" });
  await expect(category.getByRole("option")).toHaveText(["Électronique", "\u2003Téléviseurs"]);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit", ["1280", "390"]);
  await category.selectOption("cat_televiseurs");
  await resetSeen();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page).toHaveURL(/\/catalogue\/produits\/nouveau\?categorie=cat_televiseurs$/u);
  await expect(page.getByText("Catégorie · Téléviseurs", { exact: true })).toBeVisible();
  const families = page.getByRole("region", { name: "Sous quel produit général ?" });
  await expect(families.getByRole("listitem").getByRole("heading")).toHaveText([
    "Smart TV 43 pouces",
    "Smart TV 32 pouces",
  ]);
  await expect(families.getByRole("listitem").first()).toContainText(/Écran\s: 43\spouces/u);
  await expect(families.getByRole("listitem").nth(1)).toContainText("Brouillon · pas encore visible");
  await expect(families.getByRole("link", { name: "Ajouter un produit exact Smart TV 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
  );
  await expect(families.getByRole("link", { name: "Créer un produit général dans cette catégorie" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-famille?categorie=cat_televiseurs",
  );
  const lists = async () => (await sent("/v1/studio/catalog-entries")).map((r) => r.path);
  expect(await lists()).toEqual(["/v1/studio/catalog-entries?kind=family&category_id=cat_televiseurs"]);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-famille", ["1280", "390"]);

  // Among many families, one is found by its name.
  await mock(context, { listStudioCatalog: "example=web-no-families" });
  await families.getByRole("searchbox", { name: "Chercher un produit général de cette catégorie" }).fill(" smart tv ");
  await families.getByRole("button", { name: "Rechercher" }).click();
  await expect(families).toContainText("Aucun produit général de cette catégorie ne correspond à « smart tv ».");
  expect((await lists()).at(-1)).toBe("/v1/studio/catalog-entries?kind=family&category_id=cat_televiseurs&q=smart+tv");
  await expect(families.getByRole("link", { name: "Voir les produits généraux de la catégorie" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouveau?categorie=cat_televiseurs",
  );
  await page.getByRole("link", { name: "Changer de catégorie" }).click();
  await expect(page).toHaveURL(/\/catalogue\/produits\/nouveau$/u);
});

test("a family is created in a category, from its published schema, under one key (cat §2.1; T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entries-by-id" });
  await openForm(page, "/catalogue/produits/nouvelle-famille?categorie=cat_televiseurs", "Créer un produit général");
  await expect(page.getByText("Catégorie Téléviseurs", { exact: true })).toBeVisible();

  // Nothing typed: refused beside the field, nothing sent.
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("alert", { name: "Brouillon non créé" })).toContainText(
    "Corrigez les champs signalés. Rien n’a été créé.",
  );
  const form = fields(page);
  await expect(form.getByRole("textbox", { name: "Nom", exact: true })).toHaveAccessibleDescription(/À renseigner\./u);
  expect(await sent("/v1/studio/catalog-families")).toHaveLength(0);

  await form.getByRole("textbox", { name: "Nom", exact: true }).fill("Smart TV 32 pouces");
  const values = form.getByRole("group", { name: "Caractéristiques communes" });
  await values.getByRole("textbox", { name: "Écran" }).fill("32");
  await form.getByRole("group", { name: "Exigées dans une demande" }).getByRole("checkbox", { name: "Écran" }).check();
  await form.getByRole("textbox", { name: "Autres noms" }).fill("télé 32");
  await accessible(page);
  await shoot(page, "S02-nouvelle-famille");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(title(page)).toHaveText("Smart TV 32 pouces");
  const created = page.getByRole("status", { name: "Brouillon créé" });
  await expect(created).toContainText("avant de le publier");
  await expect(created.getByRole("heading")).toBeFocused();
  // The creation led to the new draft with `?cree=1`, which the page then drops, so a reload doesn't
  // say "Brouillon créé" again; the address is checked once it has (the transient one can't be
  // caught reliably).
  await expect(page).toHaveURL(/\/catalogue\/produits\/prd_smart_tv_32$/u);
  const posts = await sent("/v1/studio/catalog-families", "POST");
  expect(posts).toHaveLength(1);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  expect(posts[0]?.body).toEqual({
    category_id: "cat_televiseurs",
    title: "Smart TV 32 pouces",
    attributes: [{ type: "number", key: "ecran_pouces", value: 32 }],
    required_attribute_keys: ["ecran_pouces"],
    aliases: ["télé 32"],
  });
  await accessible(page);
  await shoot(page, "S02-famille-creee", ["1280", "390"]);
});

test("a variant is created in its family, stating the family's values; one with no answer is sent again unchanged under the same key (FQ53; T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entries-by-id", createCatalogVariant: "code=502" });
  await openForm(page, "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43", "Ajouter un produit exact");
  await expect(page.getByText("Produit général · Smart TV 43 pouces", { exact: true })).toBeVisible();
  const form = fields(page);
  const kind = page.getByRole("group", { name: "Marque et référence" });
  // The family's values are stated by each of its variants: read, never typed here.
  await expect(form.getByRole("textbox", { name: "Écran" })).toHaveCount(0);
  await expect(fact(read(page, "Repris du produit général"), "Écran")).toHaveText(/^43\spouces$/u);
  // A generic variant names no brand and no reference.
  await kind.getByRole("radio", { name: /^Sans marque/u }).check();
  await expect(form.getByRole("textbox", { name: "Marque" })).toHaveCount(0);
  await kind.getByRole("radio", { name: /^Avec une marque/u }).check();

  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(form.getByRole("textbox", { name: "Marque" })).toHaveAccessibleDescription(/À renseigner\./u);
  await expect(form.getByRole("textbox", { name: "Référence fabricant" })).toHaveAccessibleDescription(
    /À renseigner\./u,
  );
  expect(await sent("/v1/studio/catalog-variants")).toHaveLength(0);

  await form.getByRole("textbox", { name: "Titre" }).fill("Télésahel 43TW · 43 pouces");
  await form.getByRole("textbox", { name: "Marque" }).fill("Télésahel");
  await form.getByRole("textbox", { name: "Référence fabricant" }).fill("43TW");
  await form.getByRole("combobox", { name: "Wi-Fi" }).selectOption("true");
  await accessible(page);
  await shoot(page, "S02-nouvelle-variante");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  const unknown = page.getByRole("alert", { name: "Réponse non reçue" });
  await expect(unknown).toContainText("le brouillon a peut-être été créé");
  await accessible(page);
  await shoot(page, "S02-creation-sans-reponse", ["1280", "390"]);

  // Changed while in doubt: it goes under the same key, which made one already, so nothing more is made.
  await form.getByRole("textbox", { name: "Référence fabricant" }).fill("43TX");
  await mock(context, {
    getStudioCatalogEntry: "example=web-entries-by-id",
    createCatalogVariant: "code=409, example=IDEMPOTENCY_MISMATCH",
  });
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  const doubt = page.getByRole("alert", { name: "Réponse non reçue" });
  await expect(doubt).toContainText("elle a peut-être abouti, et rien d’autre n’a été créé");
  await expect(doubt.getByRole("link", { name: "Recommencer avec un nouveau formulaire" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
  );
  expect(await sent("/v1/studio/catalog-variants", "POST")).toHaveLength(2);

  // The same form again, now answered: the same key, one entry.
  await form.getByRole("textbox", { name: "Référence fabricant" }).fill("43TW");
  await mock(context, { getStudioCatalogEntry: "example=web-entries-by-id" });
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Brouillon créé" })).toBeVisible();
  await expect(page).toHaveURL(/\/catalogue\/produits\/var_telesahel_32ts$/u);
  const posts = await sent("/v1/studio/catalog-variants", "POST");
  expect(posts).toHaveLength(3);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  expect(new Set(posts.map((post) => post.idempotencyKey)).size).toBe(1);
  expect(posts[2]?.body).toEqual(posts[0]?.body);
  expect(posts[2]?.body).toEqual({
    family_id: "prd_smart_tv_43",
    title: "Télésahel 43TW · 43 pouces",
    brand: "Télésahel",
    model: "43TW",
    generic: false,
    pack: { count: 1 },
    attributes: [
      { type: "number", key: "ecran_pouces", value: 43 },
      { type: "boolean", key: "wifi", value: true },
    ],
    conditions: ["new"],
  });
});

test("creating is an administrator's, and a family that isn't there takes no variant (T7)", async ({
  page,
  context,
}) => {
  for (const path of ["nouveau", "nouvelle-famille?categorie=cat_televiseurs"]) {
    await signIn(context, { getStudioOverview: "example=web-support" });
    await page.goto(`/catalogue/produits/${path}`);
    await expect(title(page)).toHaveText("Accès refusé");
  }
  await accessible(page);

  // Neither form opens without what it creates in: "Ajouter un produit" asks for it.
  await signIn(context);
  for (const path of ["nouvelle-variante", "nouvelle-famille"]) {
    await page.goto(`/catalogue/produits/${path}`);
    await expect(page).toHaveURL(/\/catalogue\/produits\/nouveau$/u);
    await expect(title(page)).toHaveText("Ajouter un produit");
  }
  // The contract's default entry is a variant: no variant is created in it.
  await page.goto("/catalogue/produits/nouvelle-variante?famille=var_ecranor_43ex1");
  await expect(title(page)).toHaveText("Produit général introuvable");
  await resetSeen();
  await page.goto("/catalogue/produits/nouvelle-variante?famille=var%20inconnue");
  await expect(title(page)).toHaveText("Produit général introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-entries/"))).toHaveLength(0);
  await page.goto("/catalogue/produits/nouveau?categorie=cat_inconnue");
  await expect(page.getByRole("status", { name: "Catégorie introuvable" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Catégorie du produit" })).toBeVisible();
});

test("a creation refused after one that got no answer says the first may have been made, never that nothing changed (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entries-by-id", createCatalogVariant: "code=502" });
  await openForm(page, "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43", "Ajouter un produit exact");
  const form = fields(page);
  await form.getByRole("textbox", { name: "Titre" }).fill("Télésahel 43TW · 43 pouces");
  await form.getByRole("textbox", { name: "Marque" }).fill("Télésahel");
  await form.getByRole("textbox", { name: "Référence fabricant" }).fill("43TW");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("alert", { name: "Réponse non reçue" })).toBeVisible();
  // The same form under the same key, refused without settling it: the first stays in doubt.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entries-by-id",
    createCatalogVariant: "code=429, example=RATE_LIMITED",
  });
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  // The key was taken by other words: one was made, so the page sends to the catalogue, never on.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entries-by-id",
    createCatalogVariant: "code=409, example=IDEMPOTENCY_MISMATCH",
  });
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  const made = page.getByRole("alert", { name: "Réponse non reçue" });
  await expect(made).toContainText("Cherchez d’abord le produit dans le catalogue");
  await expect(made.getByRole("link", { name: "Chercher dans le catalogue" })).toBeVisible();
  const posts = await sent("/v1/studio/catalog-variants", "POST");
  expect(posts).toHaveLength(3);
  expect(new Set(posts.map((post) => post.idempotencyKey)).size).toBe(1);
});

test("a form gone back to after its creation says it made a product already, then makes another under a new key (T54)", async ({
  page,
  context,
}) => {
  const answers = { getStudioCatalogEntry: "example=web-entries-by-id" };
  await signIn(context, answers);
  await openForm(page, "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43", "Ajouter un produit exact");
  const reference = fields(page).getByRole("textbox", { name: "Référence fabricant" });
  await fields(page).getByRole("textbox", { name: "Titre" }).fill("Télésahel 43TW · 43 pouces");
  await fields(page).getByRole("textbox", { name: "Marque" }).fill("Télésahel");
  await reference.fill("43TW");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Brouillon créé" })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ajouter un produit exact");
  await scripted(page, "main form");
  await fields(page).getByRole("textbox", { name: "Titre" }).fill("Télésahel 43TX · 43 pouces");
  await fields(page).getByRole("textbox", { name: "Marque" }).fill("Télésahel");
  await reference.fill("43TX");
  await mock(context, { ...answers, createCatalogVariant: "code=409, example=IDEMPOTENCY_MISMATCH" });
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  const used = page.getByRole("alert", { name: "Brouillon non créé" });
  await expect(used).toContainText("Ce formulaire a déjà créé un produit.");
  await expect(used).not.toContainText("sans réponse");
  await accessible(page);
  await mock(context, answers);
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Brouillon créé" })).toBeVisible();
  const posts = await sent("/v1/studio/catalog-variants", "POST");
  expect(posts).toHaveLength(3);
  // Gone back to, the form is the one it was, its key included.
  expect(posts[1]?.idempotencyKey).toBe(posts[0]?.idempotencyKey);
  expect(posts[2]?.idempotencyKey).not.toBe(posts[1]?.idempotencyKey);
});
