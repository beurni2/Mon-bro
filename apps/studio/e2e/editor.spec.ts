// S02's editors against the contract's mock (handoff 3's F17 and F18; cat §2.1, §2.2, §2.3, §8.2;
// T54, T64; CAT-07; FQ53): an entry's change saved as its draft, with only the fields changed, its
// If-Match and no key; a field Studio refuses, and one the API refuses as a material change; an entry
// saved meanwhile by someone else, the operator's changes kept over the version now; a save that got
// no answer; a family created in a category and a variant in a family, each under one key, with a
// creation that got no answer sent again unchanged; and the refused and missing states. Each test
// shows what Studio's server sent the API: the method, the path, the body, Idempotency-Key and
// If-Match.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, box, mock, plant, refusedInDoubt, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const ENTRY = "/catalogue/produits/var_telesahel_43ts";
const DRAFT = "/v1/studio/catalog-entries/var_telesahel_43ts/draft";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method?: string) =>
  (await seenByApi()).filter((r) => r.path.split("?")[0] === path && (method === undefined || r.method === method));
const fields = (page: Page) => page.getByRole("region", { name: /^Champs de/u });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const TELESAHEL = { getStudioCatalogEntry: "example=web-entry-telesahel" } as const;

async function openEntry(page: Page, context: BrowserContext, choices: Readonly<Record<string, string>> = {}) {
  await signIn(context, { ...TELESAHEL, ...choices });
  await page.goto(ENTRY);
  await expect(title(page)).toHaveText("Éditer la variante exacte");
  // The editor tells a changed form from a clean one only once its scripts run (useHydrated): a field
  // changed before then leaves the form clean, and "Enregistrer le brouillon" never shows. The checks'
  // button, disabled until then, says the scripts ran.
  await expect(page.getByRole("button", { name: "Vérifier avant publication" })).toBeEnabled();
}

test("a change is saved as the draft: only the fields changed, with If-Match and no key, and the form starts again from the version saved (F18; T54)", async ({
  page,
  context,
}) => {
  await openEntry(page, context);
  const aliases = fields(page).getByRole("textbox", { name: "Alias" });
  await aliases.fill("télé télésahel 43 · tv télésahel 43");
  // Changed: saving comes first, then the checks.
  await expect(page.getByRole("button", { name: "Vérifier avant publication" })).toHaveCount(0);
  await expect(
    page.getByText("Modifications non enregistrées : enregistrez le brouillon avant de le vérifier."),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-variante-modifiee", ["1280", "390"]);
  // "Annuler les modifications" goes back to the version as saved, sending nothing.
  await page.getByRole("button", { name: "Annuler les modifications" }).click();
  await expect(aliases).toHaveValue("télé télésahel 43");
  await expect(page.getByRole("button", { name: "Vérifier avant publication" })).toBeVisible();
  await aliases.fill("télé télésahel 43, tv télésahel 43");

  // Read before the save as the page read it, and after it as saved.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-then-saved",
    saveCatalogVersion: "example=web-telesahel-saved",
  });
  await resetSeen();
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  const saved = page.getByRole("status", { name: "Brouillon enregistré" });
  await expect(saved).toContainText("La version 2 est enregistrée comme brouillon. Vérifiez-la avant de la publier.");
  await expect(saved.getByRole("heading")).toBeFocused();
  const puts = await sent(DRAFT, "PUT");
  expect(puts).toHaveLength(1);
  expect(puts[0]?.ifMatch).toBe('"3"');
  expect(puts[0]?.idempotencyKey).toBeNull();
  expect(puts[0]?.body).toEqual({ aliases: ["télé télésahel 43", "tv télésahel 43"] });
  // The entry read again: the form is the version saved, nothing left to save.
  await expect(aliases).toHaveValue("télé télésahel 43 · tv télésahel 43");
  await expect(page.getByRole("button", { name: "Enregistrer le brouillon" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Vérifier avant publication" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-brouillon-enregistre", ["1280", "390"]);
});

test("a field Studio refuses says why beside it, and nothing is sent", async ({ page, context }) => {
  await openEntry(page, context);
  const form = fields(page);
  await form.getByRole("textbox", { name: "Code-barres vérifié" }).fill("12AB");
  await form.getByRole("textbox", { name: "Titre" }).fill("   ");
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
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
  await openEntry(page, context, { saveCatalogVersion: "example=web-save-material" });
  await fields(page).getByRole("combobox", { name: "Résolution" }).selectOption("full_hd");
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  const refused = page.getByRole("alert", { name: "Brouillon non enregistré" });
  await expect(refused).toContainText("Fixé par la version publiée : pour un autre produit, créez une autre entrée.");
  const puts = await sent(DRAFT, "PUT");
  expect(puts.map((r) => r.body)).toEqual([
    {
      attributes: [
        { type: "number", key: "ecran_pouces", value: 43 },
        { type: "boolean", key: "wifi", value: true },
        { type: "choice", key: "resolution", value: "full_hd" },
      ],
    },
  ]);
  await expect(fields(page).getByRole("combobox", { name: "Résolution" })).toHaveValue("full_hd");
});

test("the image: another approved image allowed on the entry, saved as the draft's; the API's refusal said at the field (cat §4.1; T71)", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { listStudioCatalogImages: "example=web-photos-approved" });
  const image = page.getByRole("group", { name: "Choisir l’image principale" });
  // The version's image kept unless another is chosen: dev's placeholder here; then the library's
  // approved images allowed on this variant (its own exact one, the family's representative look),
  // never an exact image of another variant.
  // F59: the image now in its square over them, each choice on one line.
  await expect(image.getByRole("heading", { level: 3 })).toHaveText("Image actuelle");
  const placeholder = image.getByRole("radio", { name: "Visuel provisoire de démonstration (dev)", exact: true });
  await expect(placeholder).toBeChecked();
  await expect(image.getByRole("radio")).toHaveCount(3);
  await expect(
    image.getByText("img_telesahel_43ts · exacte · Télésahel 43TS · 43 pouces", { exact: true }),
  ).toBeVisible();
  const square = await box(image.locator(".catalogphoto"));
  expect(square.width).toBeGreaterThan(300);
  expect(square.height).toBeCloseTo(square.width, 0);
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
  await expect(page.getByRole("button", { name: "Enregistrer le brouillon" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-variante-image", ["1280", "390"]);

  // The API refuses it: said beside the field, the choice kept.
  await mock(context, {
    ...TELESAHEL,
    listStudioCatalogImages: "example=web-photos-approved",
    saveCatalogVersion: "example=web-save-image",
  });
  await resetSeen();
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByRole("alert", { name: "Brouillon non enregistré" })).toBeVisible();
  const puts = await sent(DRAFT, "PUT");
  expect(puts.map((r) => r.body)).toEqual([{ image: { source: "library", image_id: "img_telesahel_43ts" } }]);
  await expect(image).toHaveAccessibleDescription(
    /elle n’est plus approuvée, ou c’est l’image exacte d’une autre variante/u,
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
  await openEntry(page, context, answers);
  const image = page.getByRole("group", { name: "Choisir l’image principale" });
  // Not among the approved images, the version's own is read on its own: withdrawn.
  const reads = (await seenByApi()).filter(
    (r) => r.method === "GET" && r.path.startsWith("/v1/studio/catalog-images/"),
  );
  expect(reads.map((r) => r.path)).toEqual(["/v1/studio/catalog-images/img_telesahel_43ts"]);
  await expect(image.getByRole("heading", { level: 3, name: "Image actuelle · retirée" })).toBeVisible();
  const panel = image.getByRole("region", { name: "Image retirée" });
  await expect(panel).toContainText(
    "Cette image a été retirée : choisissez-en une autre pour enregistrer le brouillon.",
  );
  await expect(page.getByRole("region", { name: "Changements du brouillon" })).toContainText(
    "Photo changée · img_telesahel_43ts",
  );
  // F59: no longer a choice, and none made in its place.
  const current = image.getByRole("radio", { name: "img_telesahel_43ts · exacte · Télésahel 43TS · 43 pouces" });
  await expect(current).toBeDisabled();
  await expect(image.locator("input:checked")).toHaveCount(0);
  // Said to whoever reaches the field, which the withdrawn choice can't take them to (T51).
  await expect(image).toHaveAccessibleDescription(/^Cette image a été retirée/u);
  await expect(image.locator("img")).toHaveCount(1); // the other image's own thumbnail, no withdrawn one
  await accessible(page);
  await shoot(page, "S02-variante-image-retiree", ["1280", "390", "390-200"]);
  // At 320 points and 200 % text the square shrinks with its card, and nothing scrolls sideways.
  await page.setViewportSize({ width: 320, height: 720 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const small = await box(image.locator(".catalogphoto"));
  expect(small.width).toBeLessThan(300);
  expect(small.height).toBeCloseTo(small.width, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
  await page.setViewportSize({ width: 1280, height: 800 });

  // Another chosen, then the changes undone: none chosen again.
  await image.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  await page.getByRole("button", { name: "Annuler les modifications" }).click();
  await expect(image.locator("input:checked")).toHaveCount(0);

  // Another field saved alone names no image, so the API refuses the draft that would keep it: said at
  // the field, and still none chosen.
  await fields(page).getByRole("textbox", { name: "Alias" }).fill("télé télésahel 43 · tv télésahel 43");
  await mock(context, { ...answers, saveCatalogVersion: "example=web-save-image" });
  await resetSeen();
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByRole("alert", { name: "Brouillon non enregistré" })).toBeVisible();
  const [refused] = await sent(DRAFT, "PUT");
  expect(Object.keys(refused?.body ?? {})).toEqual(["aliases"]);
  await expect(image).toHaveAccessibleDescription(/elle n’est plus approuvée/u);
  await expect(image.locator("input:checked")).toHaveCount(0);

  // Another chosen, the save names it.
  await image.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  await mock(context, { ...answers, saveCatalogVersion: "example=web-telesahel-saved" });
  await resetSeen();
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Brouillon enregistré" })).toBeVisible();
  const puts = await sent(DRAFT, "PUT");
  expect(puts.map((r) => r.body)).toEqual([
    {
      aliases: ["télé télésahel 43", "tv télésahel 43"],
      image: { source: "library", image_id: "img_smart_tv_43" },
    },
  ]);
});

test("the version's approved image shows in the field's square, and one saved meanwhile is said under it (F59; T9, T71)", async ({
  page,
  context,
}) => {
  // Two people change the image: this operator the family's look, someone else the variant's own.
  await openEntry(page, context, { listStudioCatalogImages: "example=web-photos-approved" });
  const image = page.getByRole("group", { name: "Choisir l’image principale" });
  await image.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  await mock(context, {
    ...TELESAHEL,
    getStudioCatalogEntry: "example=web-entry-telesahel-image-moved",
    listStudioCatalogImages: "example=web-photos-approved",
  });
  await resetSeen();
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Entrée modifiée entre-temps" })).toContainText(
    "la valeur enregistrée est indiquée sous le champ",
  );
  expect(await sent(DRAFT)).toHaveLength(0);
  const line = "img_telesahel_43ts · exacte · Télésahel 43TS · 43 pouces";
  await expect(image).toHaveAccessibleDescription(/Enregistré entre-temps\s:\simg_telesahel_43ts · exacte/u);
  await expect(image.getByRole("radio", { name: /img_smart_tv_43/u })).toBeChecked();
  // The version's image is the one on dev's storage, its 640 px derivative, not the labelled box.
  await expect(image.locator(".photosquare img")).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/640\.jpg$/u);
  await expect(image.locator(".photosquare .imagekind")).toHaveText("exacte");
  await expect(image.locator(".catalogphoto")).toHaveCount(0);
  await expect(image.getByRole("radio", { name: line, exact: true })).toHaveAccessibleDescription("Image actuelle");
  // Read among the approved ones, it isn't read again on its own.
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-images/"))).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-variante-image-entre-temps", ["1280", "390"]);
});

test("the approved images unread: the image is kept and said, or, withdrawn, another asked for once they're read", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { listStudioCatalogImages: "code=502" });
  const image = page.getByRole("group", { name: "Choisir l’image principale" });
  await expect(image).toHaveAccessibleDescription(/n’ont pas pu être lues\s: l’image actuelle est gardée/u);
  await expect(image.locator("input:checked")).toHaveCount(1);
  await mock(context, {
    ...TELESAHEL,
    getStudioCatalogEntry: "example=web-entry-telesahel-withdrawn-image",
    listStudioCatalogImages: "code=502",
    getStudioCatalogImage: "example=web-photo-revoked-telesahel",
  });
  await page.goto(ENTRY);
  await expect(image).toHaveAccessibleDescription(/^Cette image a été retirée.*n’ont pas pu être lues\. Actualisez/u);
  await expect(image).not.toContainText("est gardée");
  await expect(image.locator("input:checked")).toHaveCount(0);
});

test("an entry saved meanwhile by someone else: nothing is sent, and the operator's changes are kept over the version now", async ({
  page,
  context,
}) => {
  await openEntry(page, context);
  const form = fields(page);
  await form.getByRole("textbox", { name: "Alias" }).fill("télé télésahel 43 · tv télésahel 43");
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-moved" });
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  const changed = page.getByRole("status", { name: "Entrée modifiée entre-temps" });
  await expect(changed).toContainText("L’entrée a changé depuis votre lecture : rien n’a été enregistré");
  await expect(changed).toContainText("Vos modifications sont gardées par-dessus la version actuelle");
  // The title someone else respelled, the aliases the operator typed.
  await expect(form.getByRole("textbox", { name: "Titre" })).toHaveValue("Télésahel 43TS · écran 43 pouces");
  await expect(form.getByRole("textbox", { name: "Alias" })).toHaveValue("télé télésahel 43 · tv télésahel 43");
  expect(await sent(DRAFT)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-modifiee-entre-temps", ["1280", "390"]);
  // Saved again against the version now: only the aliases, never the old title.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-moved-then-saved",
    saveCatalogVersion: "example=web-telesahel-saved",
  });
  await resetSeen();
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Brouillon enregistré" })).toBeVisible();
  const puts = await sent(DRAFT, "PUT");
  expect(puts.map((r) => [r.ifMatch, r.body])).toEqual([
    ['"4"', { aliases: ["télé télésahel 43", "tv télésahel 43"] }],
  ]);
  await expect(page.getByRole("button", { name: "Enregistrer le brouillon" })).toHaveCount(0);
});

test("a field someone else changed too says the value saved meanwhile, and keeps the operator's", async ({
  page,
  context,
}) => {
  await openEntry(page, context);
  const form = fields(page);
  const titleBox = form.getByRole("textbox", { name: "Titre" });
  await titleBox.fill("Télésahel 43TS · 43 pouces (corrigé)");
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-moved" });
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  const changed = page.getByRole("status", { name: "Entrée modifiée entre-temps" });
  await expect(changed).toContainText("Un champ que vous avez changé l’a aussi été entre-temps");
  await expect(titleBox).toHaveValue("Télésahel 43TS · 43 pouces (corrigé)");
  await expect(titleBox).toHaveAccessibleDescription(/Enregistré entre-temps\s:\sTélésahel 43TS · écran 43 pouces/u);
  expect(await sent(DRAFT)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-modifiee-entre-temps-meme-champ", ["1280", "390"]);
  // "Annuler les modifications" goes back to the version now, and the word with it.
  await page.getByRole("button", { name: "Annuler les modifications" }).click();
  await expect(titleBox).toHaveValue("Télésahel 43TS · écran 43 pouces");
  await expect(form.getByText(/Enregistré entre-temps/u)).toHaveCount(0);
});

test("an entry whose category can't be read is shown, with a word, and never edited without its fields", async ({
  page,
  context,
}) => {
  await signIn(context, { ...TELESAHEL, listStudioCategories: "code=502" });
  await page.goto(ENTRY);
  await expect(title(page)).toHaveText("Télésahel 43TS · 43 pouces");
  const unread = page.getByRole("status", { name: "Modification indisponible" });
  await expect(unread).toContainText("Le schéma de la catégorie ou la famille n’a pas pu être lu");
  await expect(unread.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", ENTRY);
  await expect(page.getByRole("button", { name: "Enregistrer le brouillon" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});

test("a save that got no answer may have gone through: its retry reads the entry first (T54)", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { saveCatalogVersion: "code=502" });
  const aliases = fields(page).getByRole("textbox", { name: "Alias" });
  await aliases.fill("télé télésahel 43 · tv télésahel 43");
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  const unknown = page.getByRole("alert", { name: "Réponse non reçue" });
  await expect(unknown).toContainText("le brouillon a peut-être été enregistré");
  await expect(aliases).toHaveValue("télé télésahel 43 · tv télésahel 43");
  expect(await sent(DRAFT, "PUT")).toHaveLength(1);
  await accessible(page);
  await shoot(page, "S02-enregistrement-sans-reponse", ["1280", "390"]);
  // It went through: the entry read again says so, and nothing is sent a second time.
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-saved" });
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  const changed = page.getByRole("status", { name: "Entrée modifiée entre-temps" });
  await expect(changed).toContainText("Votre tentative précédente, restée sans réponse, est peut-être passée");
  expect(await sent(DRAFT, "PUT")).toHaveLength(1);
  await expect(aliases).toHaveValue("télé télésahel 43 · tv télésahel 43");
  await expect(page.getByRole("button", { name: "Enregistrer le brouillon" })).toHaveCount(0);
});

test("a family is created in a category, from its published schema, under one key (cat §2.1; T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entries-by-id" });
  await page.goto("/catalogue/produits");
  await page.getByRole("link", { name: "Créer une famille" }).click();
  await expect(title(page)).toHaveText("Créer une famille");
  const choose = page.getByRole("region", { name: "Choisir la catégorie" });
  await expect(choose.getByRole("combobox", { name: "Catégorie de la famille" }).getByRole("option")).toHaveText([
    "Électronique",
    "\u2003Téléviseurs",
  ]);
  await accessible(page);
  await shoot(page, "S02-nouvelle-famille-categorie", ["1280", "390"]);
  await choose.getByRole("combobox", { name: "Catégorie de la famille" }).selectOption("cat_televiseurs");
  await choose.getByRole("button", { name: "Continuer" }).click();
  await expect(page).toHaveURL(/\/catalogue\/produits\/nouvelle-famille\?categorie=cat_televiseurs$/u);
  await expect(page.getByText("Catégorie Téléviseurs", { exact: true })).toBeVisible();

  // Nothing typed: refused beside the field, nothing sent.
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("alert", { name: "Brouillon non créé" })).toContainText(
    "Corrigez les champs signalés : rien n’a été créé.",
  );
  const form = fields(page);
  await expect(form.getByRole("textbox", { name: "Nom générique" })).toHaveAccessibleDescription(/À renseigner\./u);
  expect(await sent("/v1/studio/catalog-families")).toHaveLength(0);

  await form.getByRole("textbox", { name: "Nom générique" }).fill("Smart TV 32 pouces");
  const values = form.getByRole("group", { name: "Attributs requis de la famille" });
  await values.getByRole("textbox", { name: "Écran" }).fill("32");
  await form
    .getByRole("group", { name: "Attributs exigés dans une demande" })
    .getByRole("checkbox", { name: "Écran" })
    .check();
  await form.getByRole("textbox", { name: "Alias" }).fill("télé 32");
  await accessible(page);
  await shoot(page, "S02-nouvelle-famille");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(title(page)).toHaveText("Éditer la famille");
  await expect(page.getByRole("status", { name: "Brouillon créé" })).toContainText(
    "La version 1 est enregistrée comme brouillon",
  );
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
  await page.goto("/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43");
  await expect(title(page)).toHaveText("Ajouter une variante");
  await expect(page.getByText("Famille Smart TV 43 pouces · prd_smart_tv_43", { exact: true })).toBeVisible();
  const form = fields(page);
  // F24: the variant's kind in its own card, over the fields', saying the family's values are stated,
  // never typed here.
  const kind = page.getByRole("region", { name: "Type de variante" });
  await expect(kind.getByText("Les valeurs de la famille sont indiquées par chaque variante")).toBeVisible();
  expect(await box(kind).then((b) => b.y)).toBeLessThan(await box(form).then((b) => b.y));
  await expect(form.getByRole("textbox", { name: "Écran" })).toHaveCount(0);
  await expect(
    form
      .locator(".fieldbox", { has: page.locator(".field-label").getByText("Écran", { exact: true }) })
      .locator(".readout"),
  ).toHaveText(/^43\spouces$/u);
  // A generic variant names no brand and no reference.
  await kind.getByRole("radio", { name: /^Variante générique/u }).check();
  await expect(form.getByRole("textbox", { name: "Marque" })).toHaveCount(0);
  await kind.getByRole("radio", { name: /^Variante exacte/u }).check();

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
  await expect(unknown).toContainText("l’entrée a peut-être été créée");
  await accessible(page);
  await shoot(page, "S02-creation-sans-reponse", ["1280", "390"]);

  // Changed while in doubt: nothing is sent, since another key could make a second entry.
  await form.getByRole("textbox", { name: "Référence fabricant" }).fill("43TX");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  const doubt = page.getByRole("alert", { name: "Brouillon non créé" });
  await expect(doubt).toContainText("le formulaire a changé depuis : rien n’a été envoyé");
  await expect(doubt.getByRole("link", { name: "Recommencer avec un nouveau formulaire" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
  );
  expect(await sent("/v1/studio/catalog-variants", "POST")).toHaveLength(1);

  // The same form again, now answered: the same key, one entry.
  await form.getByRole("textbox", { name: "Référence fabricant" }).fill("43TW");
  await mock(context, { getStudioCatalogEntry: "example=web-entries-by-id" });
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Brouillon créé" })).toBeVisible();
  await expect(page).toHaveURL(/\/catalogue\/produits\/var_telesahel_32ts$/u);
  const posts = await sent("/v1/studio/catalog-variants", "POST");
  expect(posts).toHaveLength(2);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  expect(posts[1]?.idempotencyKey).toBe(posts[0]?.idempotencyKey);
  expect(posts[1]?.body).toEqual({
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
  await signIn(context, { getStudioOverview: "example=web-support" });
  await page.goto("/catalogue/produits/nouvelle-famille");
  await expect(title(page)).toHaveText("Accès refusé");
  await accessible(page);

  await signIn(context);
  await page.goto("/catalogue/produits/nouvelle-variante");
  await expect(title(page)).toHaveText("Choisir une famille");
  await expect(page.getByRole("link", { name: "Revenir au catalogue" })).toHaveAttribute("href", "/catalogue/produits");
  // The contract's default entry is a variant: no variant is created in it.
  await page.goto("/catalogue/produits/nouvelle-variante?famille=var_ecranor_43ex1");
  await expect(title(page)).toHaveText("Famille introuvable");
  await resetSeen();
  await page.goto("/catalogue/produits/nouvelle-variante?famille=var%20inconnue");
  await expect(title(page)).toHaveText("Famille introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-entries/"))).toHaveLength(0);
  await page.goto("/catalogue/produits/nouvelle-famille?categorie=cat_inconnue");
  await expect(page.getByRole("status", { name: "Catégorie introuvable" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Choisir la catégorie" })).toBeVisible();
});

test("a creation refused after one that got no answer says the first may have been made, never that nothing changed (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entries-by-id", createCatalogVariant: "code=502" });
  await page.goto("/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43");
  await expect(title(page)).toHaveText("Ajouter une variante");
  const form = fields(page);
  await form.getByRole("textbox", { name: "Titre" }).fill("Télésahel 43TW · 43 pouces");
  await form.getByRole("textbox", { name: "Marque" }).fill("Télésahel");
  await form.getByRole("textbox", { name: "Référence fabricant" }).fill("43TW");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("alert", { name: "Réponse non reçue" })).toBeVisible();
  // The same form under the same key, refused without settling it: the first stays in doubt.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entries-by-id",
    createCatalogVariant: "code=409, example=IDEMPOTENCY_MISMATCH",
  });
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("alert", { name: "Brouillon non créé" })).toBeVisible();
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const posts = await sent("/v1/studio/catalog-variants", "POST");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.idempotencyKey).toBe(posts[0]?.idempotencyKey);
});
