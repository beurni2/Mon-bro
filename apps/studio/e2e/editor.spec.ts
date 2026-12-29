// The catalog's editors against the contract's mock (studio §6.3, §12 FS-04; cat §2.1, §2.2, §2.3,
// §8.2; T54, T64; CAT-07; FQ53): a product's fields on a page of their own, with what its published
// version fixes read beside them; a change saved as its draft, with only the fields changed, its
// If-Match and no key, then the product again; a field Studio refuses, and one the API refuses as a
// material change; a product saved meanwhile by someone else, the operator's changes kept over the
// version now; a save that got no answer; and the refused and missing states. Each test shows what
// Studio's server sent the API: the method, the path, the body, Idempotency-Key and If-Match. A
// product is added on its own page (add-product.spec.ts).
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
  await standsIn(page, "Catalogue", { back: "Produit" });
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
    "/catalogue/produits/nouveau?categorie=cat_televiseurs&famille=prd_smart_tv_43",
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
    "/catalogue/produits/nouveau?categorie=cat_televiseurs",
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

test("a draft's reference is only for goods that have one, and one saved isn't taken out: the draft is made again (FQ158)", async ({
  page,
  context,
}) => {
  const path = "/catalogue/produits/var_telesahel_32ts/modifier";
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  await openForm(page, path, "Modifier le brouillon");
  const reference = fields(page).getByRole("textbox", { name: "Référence fabricant" });
  const size = fields(page).getByRole("textbox", { name: "Poids ou volume" });
  await expect(reference).toHaveValue("32TS");
  await expect(reference).toHaveAccessibleDescription(/Facultative\./u);
  await expect(size).toHaveAccessibleDescription(/^Facultatif, avec son unité/u);
  await reference.fill("");
  await expect(size).toHaveAccessibleDescription(/c’est ce qui permet de comparer ses prix dans Le Prix du Jour\./u);
  await save(page);
  await expect(reference).toHaveAccessibleDescription(
    /Un brouillon garde sa référence\. Pour l’enlever, abandonnez ce brouillon et ajoutez le produit à nouveau\./u,
  );
  expect(await sent("/v1/studio/catalog-entries/var_telesahel_32ts/draft", "PUT")).toEqual([]);

  // One without is saved without, with what one weighs.
  await mock(context, { getStudioCatalogEntry: "example=web-entry-unreferenced" });
  await openForm(page, path, "Modifier le brouillon");
  await expect(reference).toHaveValue("");
  await size.fill("4,2");
  await fields(page).getByRole("combobox", { name: "Unité" }).selectOption("kg");
  await save(page);
  await expect
    .poll(async () => (await sent("/v1/studio/catalog-entries/var_telesahel_32ts/draft", "PUT")).map((r) => r.body))
    .toEqual([{ pack: { count: 1, size: { value: 4.2, unit: "kg" } } }]);
});

test("a product's photo isn't among its fields: it's on its own page; and one whose photo was withdrawn needs another first (cat §4.3; ADR-082)", async ({
  page,
  context,
}) => {
  await openEditor(page, context);
  await expect(fields(page).getByRole("radio")).toHaveCount(0);
  await expect(fields(page)).not.toContainText(/[Pp]hoto|[Ii]mage/u);

  // The API refuses a draft that keeps a photo withdrawn since: said before anything is typed.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-withdrawn-image",
    getStudioCatalogImage: "example=web-photo-revoked-telesahel",
  });
  await page.goto(EDITOR);
  await expect(
    page.getByText("Ce produit n’a plus de photo depuis un retrait. Ajoutez-en une, puis revenez changer le reste."),
  ).toBeVisible();
  await expect(fields(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ajouter des photos" })).toHaveAttribute("href", `${ENTRY}/photo`);
  await accessible(page);
  await shoot(page, "S02-modifier-photo-retiree", ["390", "1280"]);

  // Withdrawn while the page was open: the save is refused, with why and what's typed kept.
  await openEditor(page, context);
  await fields(page).getByRole("textbox", { name: "Autres noms" }).fill("télé télésahel 43 · tv télésahel 43");
  await mock(context, { ...TELESAHEL, saveCatalogVersion: "example=web-save-image" });
  await resetSeen();
  await save(page);
  const refused = page.getByRole("alert", { name: "Brouillon non enregistré" });
  await expect(refused).toContainText("Ce produit n’a plus de photo depuis un retrait");
  const [sentBody] = await sent(DRAFT, "PUT");
  expect(Object.keys(sentBody?.body ?? {})).toEqual(["aliases", "ready_for_review"]);
  await expect(fields(page).getByRole("textbox", { name: "Autres noms" })).toHaveValue(
    "télé télésahel 43 · tv télésahel 43",
  );
  await accessible(page);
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
