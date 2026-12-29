// S02's products against the contract's mock (studio §6.3, §12 FS-04, §14.1; cat §2, §3.2, §11; T7,
// T54, T64, T71; FQ53, FQ56): the list, searched, filtered and empty, and the way back to it as it was;
// a variant and a family read, each thing once, with the steps on it beside it; its checks before a
// publication, with what there is to correct, or the version as buyers and shops will read it, then
// the publication; the API's refusals, a publication that got no answer, the draft given up and its
// retry; and the refused and missing states, with what Studio's server sent the API: each query, each
// publication's body, Idempotency-Key and If-Match. The draft's fields are e2e/editor.spec.ts's.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  box,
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
import { STORAGE } from "./photo-fixtures.ts";
import { pictures } from "./storage.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const LIST = "/v1/studio/catalog-entries";
const ENTRY = "/catalogue/produits/var_telesahel_43ts";
const PUBLICATIONS = "/v1/studio/catalog-entries/var_telesahel_43ts/publications";
const PREVIEWS = "/v1/studio/catalog-entries/var_telesahel_43ts/publish-preview";
const DISCARDS = "/v1/studio/catalog-entries/var_telesahel_43ts/draft-discards";
const NAME = "Télésahel 43TS · 43 pouces";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const photoOf = (page: Page) => page.getByRole("region", { name: "Photos", exact: true });
const publication = (page: Page) => page.getByRole("region", { name: "Publication", exact: true });
const search = (page: Page) => page.getByRole("search", { name: "Chercher dans la liste" });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const listed = async () => (await sent(LIST)).map((r) => r.path);

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

async function openEntry(page: Page, context: BrowserContext, choices: Readonly<Record<string, string>> = {}) {
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel", ...choices });
  await page.goto(ENTRY);
  await expect(title(page)).toHaveText(NAME);
}

/** "Vérifier avant publication", to the version as it will read. */
async function check(page: Page, ready = "Publier la version 2") {
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await expect(title(page)).toHaveText(ready);
}

/** What there is to correct before publishing, a line each. */
const toCorrect = (page: Page, what: string) =>
  page
    .getByRole("list", { name: "À corriger avant de publier" })
    .locator(":scope > li", { has: page.getByRole("heading", { level: 2, name: what, exact: true }) });

/** While something is to correct, nothing offers to publish: checking again comes first. */
async function nothingToPublish(page: Page): Promise<void> {
  await expect(title(page)).toHaveText("À corriger avant de publier");
  await expect(page.getByRole("button", { name: /^Publier/u })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(actions(page).getByRole("button", { name: "Vérifier à nouveau" })).toBeEnabled();
  await expect(actions(page).getByRole("link", { name: "Modifier le brouillon" })).toHaveAttribute(
    "href",
    `${ENTRY}/modifier`,
  );
}

test("S02 / Produits lists each product once, in words: its name, what it is, its category, its state and when it changed", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto("/catalogue/produits");
  await expect(title(page)).toHaveText("Produits");
  await expect(page.getByText(/^Dernière actualisation · .+ à /u)).toBeVisible();
  await standsIn(page, "Catalogue", { tab: "Produits" });
  await expect(page.getByRole("link", { name: "Ajouter un produit" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouveau",
  );
  await expect(search(page).getByRole("searchbox", { name: "Nom, marque, référence ou code-barres" })).toBeVisible();
  await expect(search(page).getByRole("combobox", { name: "Catégorie" }).getByRole("option")).toHaveText([
    "Toutes",
    "Électronique",
    "\u2003Téléviseurs",
  ]);
  await expect(search(page).getByRole("combobox", { name: "État" }).getByRole("option")).toHaveText([
    "Tous",
    "Brouillon · pas encore visible",
    "Publié",
    "Archivé",
  ]);
  const table = page.getByRole("table", { name: "Produits du catalogue", exact: true });
  const rows = table.locator("tbody").getByRole("row");
  await expect(rows).toHaveText([
    /^Écranor 43EX1 · 43 pouces\s*Écranor · 43EX1\s*Produit exact\s*Téléviseurs\s*Publié\s*1er\s+décembre à 10:10\s*Ouvrir Écranor 43EX1 · 43 pouces \(var_ecranor_43ex1\)$/u,
    /^Smart TV 43 pouces\s*Écran\s: 43\spouces\s*Produit général\s*Téléviseurs\s*Publié\s*1er\s+décembre à 09:45\s*Ouvrir Smart TV 43 pouces \(prd_smart_tv_43\)$/u,
    /^Télésahel 43TS · 43 pouces\s*Télésahel · 43TS\s*Produit exact\s*Téléviseurs\s*Publié\s*1er\s+décembre à 10:30/u,
    /^Télésahel 32TS · 32 pouces\s*Télésahel · 32TS\s*Produit exact\s*Téléviseurs\s*Brouillon · pas encore visible/u,
  ]);
  await expect(rows.first().getByRole("link")).toHaveAttribute("href", "/catalogue/produits/var_ecranor_43ex1");
  await expect(rows.getByRole("link")).toHaveCount(4);
  // A product's photograph and its reference are its own page's (studio §6.3).
  await expect(table.locator("img, .catalogphoto")).toHaveCount(0);
  // Nothing chosen: nothing to clear.
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  expect(await listed()).toEqual([LIST]);
  await accessible(page);
  await shoot(page, "S02-catalogue");

  // A published product whose next version is in draft says both, a line each.
  await mock(context, { listStudioCatalog: "example=web-catalog-with-draft" });
  await page.reload();
  const states = rows.locator('td[data-label="État"] .block');
  await expect(states).toHaveText(["Publié", "Nouvelle version pas encore visible"]);
  const [first, second] = [await box(states.first()), await box(states.last())];
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
});

test("an empty catalog and a search with no result are told apart, and what is asked reaches the API", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalog: "example=nothing" });
  await page.goto("/catalogue/produits");
  const empty = page.getByRole("region", { name: "Aucun produit", exact: true });
  await expect(empty).toContainText("Ajoutez le premier produit du catalogue.");
  await expect(empty.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-catalogue-vide", ["1280", "390"]);

  await search(page).getByRole("searchbox").fill("  télé   43 ");
  await search(page).getByRole("combobox", { name: "Catégorie" }).selectOption("cat_televiseurs");
  await search(page).getByRole("combobox", { name: "État" }).selectOption("draft");
  await expect(page).toHaveURL(/\/catalogue\/produits\?q=/u);
  const none = page.getByRole("region", { name: "Aucun produit ne correspond" });
  await expect(none).toContainText("Changez les mots cherchés ou les filtres.");
  // One way out, where the list would be.
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(1);
  await expect(none.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/catalogue/produits");
  await expect(search(page).getByRole("combobox", { name: "État" })).toHaveValue("draft");
  expect((await listed()).at(-1)).toBe(`${LIST}?q=t%C3%A9l%C3%A9+43&state=draft&category_id=cat_televiseurs`);
  await accessible(page);
  await shoot(page, "S02-catalogue-aucun-resultat", ["1280", "390"]);
});

test("the way back from a product, its editor or its archive returns to the list as it was (studio §9.1)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel" });
  const kept = "q=t%C3%A9l%C3%A9&statut=published&categorie=cat_televiseurs";
  await page.goto(`/catalogue/produits?${kept}`);
  await page.getByRole("link", { name: /^Ouvrir Télésahel 43TS/u }).click();
  await expect(title(page)).toHaveText(NAME);
  const back = new URL((await wayBack(page).getAttribute("href")) ?? "", BASE);
  expect(back.pathname).toBe("/catalogue/produits");
  expect(Object.fromEntries(back.searchParams)).toEqual({
    q: "télé",
    statut: "published",
    categorie: "cat_televiseurs",
  });
  for (const name of ["Modifier le brouillon", "Archiver"]) {
    const link = new URL((await actions(page).getByRole("link", { name }).getAttribute("href")) ?? "", BASE);
    expect(Object.fromEntries(link.searchParams)).toEqual(Object.fromEntries(back.searchParams));
  }
  await actions(page).getByRole("link", { name: "Modifier le brouillon" }).click();
  await expect(title(page)).toHaveText("Modifier le brouillon");
  await page.getByRole("link", { name: "Annuler" }).click();
  await expect(title(page)).toHaveText(NAME);
  await wayBack(page).click();
  await expect(title(page)).toHaveText("Produits");
  await expect(search(page).getByRole("searchbox")).toHaveValue("télé");
  await expect(search(page).getByRole("combobox", { name: "État" })).toHaveValue("published");
});

test("a category the list is filtered by is still shown, and cleared, when the categories can't be read", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCategories: "code=502" });
  await page.goto("/catalogue/produits?categorie=cat_televiseurs");
  await expect(title(page)).toHaveText("Produits");
  await expect(search(page).getByRole("combobox", { name: "Catégorie" })).toHaveValue("cat_televiseurs");
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/catalogue/produits");
  await search(page).getByRole("searchbox").fill("télé");
  await expect(page).toHaveURL(/categorie=cat_televiseurs/u);
});

test("the catalog is an administrator's: another role gets the refused state", async ({ page, context }) => {
  await signIn(context, {
    getStudioOverview: "example=web-support",
    listStudioCatalog: "example=web-catalog-forbidden",
  });
  await page.goto("/catalogue/produits");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Votre rôle est Support. Un administrateur peut vous donner cet accès.")).toBeVisible();
  await expect(page.getByText("Référence req_web_catalog_forbidden")).toBeVisible();
  await accessible(page);
});

test("S02 / Variante is read first: each thing once, what its draft changes, and the steps on it beside it (T64)", async ({
  page,
  context,
}) => {
  await openEntry(page, context);
  await standsIn(page, "Catalogue", { back: "Produits" });
  await expect(page.locator(".page-head .head-line > p")).toHaveText([
    "Produit exact",
    "Publié",
    "Nouvelle version pas encore visible",
  ]);
  const record = page.getByRole("region", { name: "Fiche", exact: true });
  await expect(record.locator("dt")).toHaveText([
    "Catégorie",
    "Produit général",
    "Marque",
    "Référence fabricant",
    "Écran",
    "Wi-Fi",
    "Conditionnement",
    "États autorisés",
    "Autres noms",
  ]);
  await expect(fact(record, "Catégorie")).toHaveText("Téléviseurs");
  await expect(fact(record, "Produit général").getByRole("link", { name: "Smart TV 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/produits/prd_smart_tv_43",
  );
  await expect(fact(record, "Marque")).toHaveText("Télésahel");
  await expect(fact(record, "Référence fabricant")).toHaveText("43TS");
  await expect(fact(record, "Écran")).toHaveText(/^43\spouces$/u);
  await expect(fact(record, "Conditionnement")).toHaveText("À l’unité");
  await expect(fact(record, "États autorisés")).toHaveText("Neuf ou occasion");
  await expect(photoOf(page)).toContainText("Photo provisoire, sur ce site d’essai");
  // Reading it asks for nothing to be typed: its fields are their own page's (studio §6.3).
  await expect(page.getByRole("textbox")).toHaveCount(0);
  const changes = page.getByRole("region", { name: "Ce que change la version 2" });
  await expect(changes.getByRole("listitem")).toHaveText([
    "Autres noms ajoutés · télé télésahel 43",
    "Caractéristiques ajoutées · Wi-Fi : Oui",
  ]);
  await expect(changes).toContainText("Ce qui le distingue des autres est inchangé.");
  const versions = page.getByRole("region", { name: "Versions et utilisation" });
  await expect(fact(versions, "Version publiée")).toHaveText(/^Version 1\s· 1er\s+décembre à 10:10$/u);
  await expect(fact(versions, "Brouillon")).toHaveText(/^Version 2\s· 2\s+décembre à 08:35$/u);
  await expect(fact(versions, "Mises en vente par les boutiques")).toHaveText("1");
  // The key Le Prix du Jour compares it by is the API's own: no page says it. Its reference comes last, and nowhere
  // at the top (ADR-073).
  await expect(page.locator("main")).not.toContainText("televiseurs|");
  await expect(versions.locator("dt").last()).toHaveText("Identifiant");
  await expect(fact(versions, "Identifiant")).toHaveText("var_telesahel_43ts");
  // One step first, then the others, a line each.
  await expect(actions(page)).toContainText("Le brouillon n’est visible que dans Studio.");
  await expect(actions(page).locator(".primary")).toHaveText(["Vérifier avant publication"]);
  await expect(actions(page).getByRole("listitem")).toHaveText([
    "Modifier le brouillon",
    "Fusionner avec un autre produit",
    "Abandonner le brouillon",
    "Archiver",
  ]);
  await expect(actions(page).getByRole("link", { name: "Modifier le brouillon" })).toHaveAttribute(
    "href",
    `${ENTRY}/modifier`,
  );
  await expect(actions(page).getByRole("link", { name: "Fusionner avec un autre produit" })).toHaveAttribute(
    "href",
    "/catalogue/fusion?doublon=var_telesahel_43ts",
  );
  await expect(actions(page).getByRole("link", { name: "Archiver" })).toHaveAttribute("href", `${ENTRY}/archiver`);
  await accessible(page);
  await shoot(page, "S02-variante");
});

test("S02 / Famille reads its values and its variants, and offers the next one (FQ53)", async ({ page, context }) => {
  await signIn(context, { getStudioCatalogEntry: "example=family", listStudioCatalog: "example=web-tv43-variants" });
  await page.goto("/catalogue/produits/prd_smart_tv_43");
  await expect(title(page)).toHaveText("Smart TV 43 pouces");
  await expect(page.locator(".page-head .head-line > p")).toHaveText(["Produit général", "Publié"]);
  const record = page.getByRole("region", { name: "Fiche", exact: true });
  await expect(record.locator("dt")).toHaveText(["Catégorie", "Écran", "Exigées dans une demande", "Autres noms"]);
  await expect(fact(record, "Écran")).toHaveText(/^43\spouces$/u);
  await expect(fact(record, "Exigées dans une demande")).toHaveText("Écran");
  await expect(fact(record, "Autres noms")).toHaveText("télé 43, tv 43");
  await expect(photoOf(page)).toContainText("Un produit du même genre");
  const versions = page.getByRole("region", { name: "Versions et utilisation" });
  await expect(fact(versions, "Mises en vente de ses produits exacts")).toHaveText("3");
  await expect(fact(versions, "Identifiant")).toHaveText("prd_smart_tv_43");
  const variants = page.getByRole("region", { name: "Produits exacts", exact: true });
  await expect(variants.getByRole("listitem")).toHaveText([
    /^Télésahel 43TS · 43 pouces\s*Publié\s· Nouvelle version pas encore visible$/u,
    /^Écranor 43EX1 · 43 pouces\s*Publié$/u,
  ]);
  // Without a draft, changing it comes first; a family is never merged.
  await expect(actions(page).locator(".primary")).toHaveText(["Modifier"]);
  await expect(actions(page).getByRole("listitem")).toHaveText(["Ajouter un produit exact", "Archiver"]);
  await expect(actions(page).getByRole("link", { name: "Ajouter un produit exact" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouveau?categorie=cat_televiseurs&famille=prd_smart_tv_43",
  );
  expect(await listed()).toEqual([`${LIST}?kind=variant&family_id=prd_smart_tv_43`]);
  await accessible(page);
  await shoot(page, "S02-famille");
});

test("the page that publishes a product shows its photo as the cards will (cat §3.2, T71)", async ({
  page,
  context,
}) => {
  await pictures(page);
  await openEntry(page, context, { previewCatalogPublish: "example=web-preview-photo" });
  await check(page);
  for (const name of ["Aperçu : Résultat catalogue · acheteur", "Aperçu : Mes produits · aperçu boutique"]) {
    const card = page.getByRole("figure", { name });
    await expect(card.getByRole("img", { name: "Téléviseur Télésahel 43TS, vu de face" })).toHaveAttribute(
      "src",
      `${STORAGE}/storage/v1/object/public/monbro-public/catalog/img_telesahel_43ts/1/320.jpg`,
    );
    // The product itself bears no word, as buyers see it (T71).
    await expect(card).not.toContainText("exacte");
    await expect(card.getByText("Pas de photo")).toHaveCount(0);
  }
  // A list shows the main one; the product's own page all of them, in their order (ADR-084).
  await expect(page.getByText("Sur la page du produit, toutes ses photos\u00a0:")).toBeVisible();
  const all = page.getByRole("region", { name: "Sur le téléphone" }).getByRole("listitem").getByRole("img");
  await expect(all).toHaveCount(2);
  await expect(all.nth(1)).toHaveAccessibleName("Téléviseur Télésahel 43TS, vu de côté");
  await accessible(page);
  await shoot(page, "S02-apercu-mobile-photo", ["390", "390-200", "1280"]);

  // One of a similar product says so, for buyers and shops alike.
  await openEntry(page, context, { previewCatalogPublish: "example=web-preview-photo-similar" });
  await check(page);
  await expect(page.getByRole("region", { name: "Sur le téléphone" }).getByText("Photo représentative")).toHaveCount(2);

  // One of the draft's photos withdrawn since, the others left: what there is to do is said, never that it has none.
  await openEntry(page, context, { previewCatalogPublish: "example=web-preview-photo-left" });
  await check(page, "À corriger avant de publier");
  await expect(page.getByRole("heading", { name: "Une photo a été retirée" })).toBeVisible();
  await expect(page.getByText(/^Une photo de ce brouillon a été retirée de Mon Bro\./u)).toBeVisible();
  await expect(page.getByRole("link", { name: "Modifier les photos" })).toHaveAttribute("href", /\/photo$/u);
  await accessible(page);
  await shoot(page, "S02-a-corriger-photo-retiree", ["390", "1280"]);
});

test("a draft is checked, read as buyers and shops will, and published once (T54)", async ({ page, context }) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-telesahel-published" });
  await check(page);
  await expect(title(page)).toBeFocused();
  await expect(page.getByText(`${NAME} · Produit exact`, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Ce que change la version 2" }).getByRole("listitem")).toHaveText([
    "Autres noms ajoutés · télé télésahel 43",
    "Caractéristiques ajoutées · Wi-Fi : Oui",
  ]);
  const buyer = page.getByRole("figure", { name: "Aperçu : Résultat catalogue · acheteur" });
  await expect(buyer).toContainText(NAME);
  await expect(buyer).toContainText("Écran : 43 pouces · Wi-Fi : Oui");
  await expect(buyer).toContainText("Télésahel · 43TS · À l’unité");
  await expect(buyer).toContainText("Choisir ce modèle");
  await expect(buyer.getByText("Pas de photo", { exact: true })).toBeVisible();
  await expect(buyer.getByRole("button")).toHaveCount(0);
  const shop = page.getByRole("figure", { name: "Aperçu : Mes produits · aperçu boutique" });
  await expect(shop).toContainText("Actif");
  await expect(shop).toContainText("Neuf ou occasion");
  await expect(shop).toContainText("Inconnue");
  // Who publishes, said once, over the button (studio §14.1).
  const line = page.getByText("Ben · Administration · prise d’effet à la confirmation", { exact: true });
  await expect(line).toHaveCount(1);
  const button = await box(page.getByRole("button", { name: /^Publier/u }));
  expect((await box(line)).y).toBeLessThan(button.y);
  await accessible(page);
  await shoot(page, "S02-apercu-mobile");

  await publication(page).getByRole("textbox", { name: "Motif" }).fill(" Wi-Fi vérifié sur la fiche du fabricant. ");
  // The page reads the product again once it's published.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-published",
    publishCatalogEntry: "example=web-telesahel-published",
  });
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(title(page)).toHaveText(NAME);
  const done = actions(page).getByRole("status", { name: "Version 2 publiée" });
  await expect(done).toContainText("Les boutiques peuvent l’ajouter à leurs produits dès maintenant.");
  await expect(done).toContainText("Les engagements existants gardent leur version.");
  await expect(done).toContainText(/Ben\s· 2\s+décembre à 08:40/u);
  await expect(done).toContainText("Motif : Wi-Fi vérifié sur la fiche du fabricant.");
  await expect(done.getByRole("heading")).toBeFocused();
  const [published, ...more] = await sent(PUBLICATIONS);
  expect(more).toHaveLength(0);
  expect(published?.method).toBe("POST");
  expect(published?.idempotencyKey).toMatch(UUID);
  expect(published?.ifMatch).toBe('"3"');
  expect(published?.fields).toEqual({ draft_number: "2", reason: "Wi-Fi vérifié sur la fiche du fabricant." });
  // Read again as it is now: no draft left to check.
  await expect(page.getByRole("button", { name: "Vérifier avant publication" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-publication-enregistree");
});

test("a failed check stops the publication and says what to do, each once (FQ53)", async ({ page, context }) => {
  // The contract's preview of Télésahel 32TS, never published, with no image and a probable duplicate.
  const path = "/catalogue/produits/var_telesahel_32ts";
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-32",
    previewCatalogPublish: "example=duplicate",
  });
  await page.goto(path);
  await expect(title(page)).toHaveText("Télésahel 32TS · 32 pouces");
  await check(page, "À corriger avant de publier");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Télésahel 32TS · 32 pouces · Produit exact", { exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "À corriger avant de publier" }).locator(":scope > li")).toHaveCount(1);
  const image = toCorrect(page, "Pas de photo");
  await expect(image).toContainText("Donnez une photo à ce produit, ou remplacez celle qui a été retirée.");
  await expect(image.getByRole("link", { name: "Ajouter des photos" })).toHaveAttribute("href", `${path}/photo`);
  // A probable duplicate doesn't stop it by itself: it's to examine.
  const duplicate = page.getByRole("region", { name: "Doublons à examiner" });
  await expect(duplicate.getByRole("heading", { level: 3 })).toHaveText("Smart TV 32 pouces");
  await expect(duplicate.locator(".badge")).toHaveText("Doublon probable");
  await expect(duplicate).toContainText("Si c’est le même produit, ne publiez pas\u00a0: abandonnez ce brouillon.");
  await expect(
    duplicate.getByRole("link", { name: "Ouvrir ce produit Smart TV 32 pouces (nouvelle fenêtre)" }),
  ).toHaveAttribute("href", "/catalogue/produits/var_smart_tv_32_generique");
  await expect(page.getByRole("region", { name: "Contrôles validés" }).getByRole("listitem")).toHaveText([
    "Caractéristiques de la catégorie suivies",
    "Caractéristiques obligatoires renseignées",
    "Au moins un état autorisé",
    "Produit général publié, avec les mêmes valeurs",
  ]);
  await expect(page.getByRole("button", { name: /^Publier/u })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-verifications");
  // Checking again reads the product first, then its checks, for the version it has now.
  await resetSeen();
  await actions(page).getByRole("button", { name: "Vérifier à nouveau" }).click();
  await expect.poll(async () => (await sent(`${LIST}/var_telesahel_32ts`)).length).toBe(2);
  expect(await sent(`${LIST}/var_telesahel_32ts/publish-preview`)).toHaveLength(1);
  await expect(title(page)).toHaveText("À corriger avant de publier");
  await actions(page).getByRole("button", { name: "Revenir au produit" }).click();
  await expect(title(page)).toHaveText("Télésahel 32TS · 32 pouces");
  expect(await sent(`${LIST}/var_telesahel_32ts/publications`)).toHaveLength(0);
});

test("a first publication with neither a reference nor a weight or volume says its prices won't be compared (FQ158, T64)", async ({
  page,
  context,
}) => {
  const path = "/catalogue/produits/var_telesahel_32ts";
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entry-unreferenced",
    previewCatalogPublish: "example=web-preview-unreferenced",
  });
  await page.goto(path);
  await expect(title(page)).toHaveText("Télésahel · 32 pouces");
  await check(page, "Publier la version 1");
  const said = page.getByRole("region", { name: "Ses prix ne seront pas comparés" });
  await expect(said).toContainText("cela ne change plus une fois publié");
  await expect(said.getByRole("link", { name: "Modifier le brouillon" })).toHaveAttribute("href", `${path}/modifier`);
  // It's the founder's to judge: it stops nothing.
  await expect(page.getByRole("button", { name: "Publier la version 1" })).toBeEnabled();
  await accessible(page);
  await shoot(page, "S02-publication-sans-comparaison", ["1280", "390"]);

  // Sold without a brand, it has no reference to add.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-unbranded",
    previewCatalogPublish: "example=web-preview-unreferenced",
  });
  await page.goto(path);
  await check(page, "Publier la version 1");
  await expect(said).toContainText("S’il en a un, ajoutez-le d’abord.");
  await expect(said).not.toContainText("référence");

  // With its reference, nothing is said.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-32",
    previewCatalogPublish: "example=web-preview-first",
  });
  await page.goto(path);
  await check(page, "Publier la version 1");
  await expect(page.getByRole("heading", { name: "Sur le téléphone" })).toBeVisible();
  await expect(said).toHaveCount(0);
});

test("each probable duplicate is said to be another product before publishing", async ({ page, context }) => {
  await openEntry(page, context, {
    previewCatalogPublish: "example=web-preview-duplicate-only",
    publishCatalogEntry: "example=web-telesahel-published",
  });
  await check(page);
  const duplicates = page.getByRole("group", { name: "Doublons à examiner" });
  await expect(duplicates.getByRole("heading", { level: 3 })).toHaveText("Smart TV 43 pouces Wi-Fi");
  // A published variant is merged into the other; a draft never published has nothing to merge.
  await expect(duplicates).toContainText(/ne publiez pas\s: fusionnez les deux depuis la fiche du produit\./u);
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  const missing = page.getByRole("alert", { name: "Publication non enregistrée" });
  await expect(missing).toContainText("Cochez chaque doublon probable qui n’est pas le même produit.");
  await expect(missing.getByRole("heading")).toBeFocused();
  expect(await sent(PUBLICATIONS)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-doublon-a-examiner", ["1280", "390"]);
  await duplicates.getByRole("checkbox", { name: /^Vérifié\s: ce n’est pas le même produit/u }).check();
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(page.getByRole("status", { name: "Version 2 publiée" })).toBeVisible();
  const [published] = await sent(PUBLICATIONS);
  expect(published?.fields).toEqual({ draft_number: "2", not_duplicate_ids: "var_smart_tv_43_generique" });
});

test("the API's checks again at publication: nothing is published, and the failed check is named", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-publish-checks-failed" });
  await check(page);
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  const problem = page.getByRole("alert", { name: "Publication non enregistrée" });
  await expect(problem).toContainText("Rien n’a été publié.");
  await expect(problem).toContainText("En échec : Photo approuvée et autorisée pour ce produit");
  await expect(problem.getByRole("heading")).toBeFocused();
  // The API's checks outrank the preview's: the image is to correct now, and checking again comes first.
  await nothingToPublish(page);
  await expect(toCorrect(page, "Pas de photo")).toBeVisible();
  await expect(page.getByRole("region", { name: "Contrôles validés" })).not.toContainText("Photo approuvée");
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
});

test("a product the catalog already holds stops the publication: saying it's another resolves nothing (FQ78)", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { previewCatalogPublish: "example=web-preview-held" });
  await check(page, "À corriger avant de publier");
  await nothingToPublish(page);
  const taken = toCorrect(page, "Nom ou identité déjà au catalogue");
  // Published already, its name alone can still change.
  await expect(taken).toContainText(
    "Si c’est le même, abandonnez ce brouillon. Sinon, changez son nom, ou ce que ce brouillon ajoute.",
  );
  // The product the catalog holds first, then the probable duplicate.
  await expect(taken.getByRole("heading", { level: 3 })).toHaveText([
    "Télésahel 43T · 43 pouces",
    "Smart TV 43 pouces Wi-Fi",
  ]);
  await expect(taken.locator(".badge")).toHaveText(["Déjà au catalogue", "Doublon probable"]);
  await expect(taken).toContainText("Dire que ce n’est pas le même produit ne suffit pas.");
  await expect(taken.getByRole("link", { name: /^Ouvrir ce produit Télésahel 43T /u })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_43t",
  );
  await accessible(page);
  await shoot(page, "S02-publication-deja-au-catalogue");
  expect(await sent(PUBLICATIONS)).toHaveLength(0);

  // Before its first publication, the words also say what would tell the two apart (FQ158).
  await openEntry(page, context, {
    getStudioCatalogEntry: "example=web-entry-added",
    previewCatalogPublish: "example=web-preview-held",
  });
  await check(page, "À corriger avant de publier");
  await expect(taken).toContainText(
    /Sinon, changez son nom et ajoutez ce qui les distingue\s: qualité, poids ou volume, caractéristique, ou référence s’il en a une\./u,
  );
});

test("a duplicates check failed with no product listed stops the publication, and says why", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { previewCatalogPublish: "example=web-preview-unlisted" });
  await check(page, "À corriger avant de publier");
  await nothingToPublish(page);
  await expect(toCorrect(page, "Nom ou identité refusés")).toContainText("un nom déjà pris hors du catalogue");
  await expect(page.getByRole("region", { name: "Contrôles validés" })).not.toContainText("Aucun doublon probable");
  await accessible(page);
  await shoot(page, "S02-publication-nom-refuse", ["1280", "390"]);
});

test("a duplicate the API no longer lists: nothing published, the checks read again as they are now", async ({
  page,
  context,
}) => {
  await openEntry(page, context, {
    previewCatalogPublish: "example=web-preview-then-held",
    publishCatalogEntry: "example=web-publish-stale-duplicate",
  });
  await check(page);
  await page.getByRole("checkbox", { name: /^Vérifié\s: ce n’est pas le même produit/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Fiches comparées.");
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  const problem = page.getByRole("alert", { name: "Publication non enregistrée" });
  await expect(problem).toContainText("Les vérifications ont changé depuis l’aperçu");
  await expect(problem).toContainText("rien n’a été publié");
  await expect(problem.getByRole("heading")).toBeFocused();
  // Read again, the duplicate named is held now: its tick gone, nothing to publish.
  await nothingToPublish(page);
  const taken = toCorrect(page, "Nom ou identité déjà au catalogue");
  await expect(taken.getByRole("heading", { level: 3 })).toHaveText("Smart TV 43 pouces Wi-Fi");
  await expect(taken.locator(".badge")).toHaveText("Déjà au catalogue");
  // The reason typed goes with the next check.
  await expect(actions(page).locator('input[name="reason"]')).toHaveValue("Fiches comparées.");
  const [published] = await sent(PUBLICATIONS);
  expect(published?.fields).toEqual({
    draft_number: "2",
    not_duplicate_ids: "var_smart_tv_43_generique",
    reason: "Fiches comparées.",
  });
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
  expect(await sent(PREVIEWS)).toHaveLength(2);
  await accessible(page);
  await shoot(page, "S02-verifications-changees", ["1280", "390"]);
});

test("the reason typed for a publication is still there once what stopped it is right", async ({ page, context }) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-publish-checks-failed" });
  await check(page);
  await page.getByRole("textbox", { name: "Motif" }).fill("Fiches comparées.");
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await nothingToPublish(page);
  // The preview passes now: the version is ready again, the reason as it was typed.
  await actions(page).getByRole("button", { name: "Vérifier à nouveau" }).click();
  await expect(title(page)).toHaveText("Publier la version 2");
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Fiches comparées.");
});

test("duplicates refused though each was named, with none new: the checks say a name is held", async ({
  page,
  context,
}) => {
  await openEntry(page, context, {
    previewCatalogPublish: "example=web-preview-duplicate-only",
    publishCatalogEntry: "example=web-publish-duplicates-refused",
  });
  await check(page);
  await page.getByRole("checkbox", { name: /^Vérifié\s: ce n’est pas le même produit/u }).check();
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  const problem = page.getByRole("alert", { name: "Publication non enregistrée" });
  await expect(problem).toContainText("En échec : Aucun doublon probable");
  await expect(problem.getByRole("heading")).toBeFocused();
  await nothingToPublish(page);
  await expect(toCorrect(page, "Nom ou identité refusés")).toBeVisible();
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
  // The checks were read again to tell why: the same duplicate, nothing new.
  expect(await sent(PREVIEWS)).toHaveLength(2);
  // Checking again with nothing listed changed keeps the publication unavailable.
  await actions(page).getByRole("button", { name: "Vérifier à nouveau" }).click();
  await expect.poll(async () => (await sent(PREVIEWS)).length).toBe(3);
  await nothingToPublish(page);
  await expect(toCorrect(page, "Nom ou identité refusés")).toBeVisible();
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
});

test("a publication in doubt stays said when the checks can't be read again after another is refused (T54)", async ({
  page,
  context,
}) => {
  const earlier = "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.";
  const answers = { getStudioCatalogEntry: "example=web-entry-telesahel" };
  await openEntry(page, context, {
    previewCatalogPublish: "example=web-preview-duplicate-only",
    publishCatalogEntry: "code=502",
  });
  await check(page);
  await page.getByRole("checkbox", { name: /^Vérifié\s: ce n’est pas le même produit/u }).check();
  const publish = page.getByRole("button", { name: "Publier la version 2" });
  await publish.click();
  await expect(page.getByRole("alert", { name: "Réponse non reçue" })).toBeVisible();
  // The reason typed, a new key: refused for its duplicates, whose checks don't come back.
  await mock(context, {
    ...answers,
    publishCatalogEntry: "example=web-publish-duplicates-refused",
    previewCatalogPublish: "code=502",
  });
  await page.getByRole("textbox", { name: "Motif" }).fill("Fiches comparées.");
  await publish.click();
  await expect(title(page)).toHaveText(NAME);
  await notTaken(page, earlier);
  await expect(page.getByText("En échec\u00a0: Aucun doublon probable")).toBeVisible();
});

test("a draft no longer there shows the product read again, and nothing is sent again", async ({ page, context }) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-publish-no-draft" });
  await check(page);
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(title(page)).toHaveText(NAME);
  const notice = page.getByRole("status", { name: "Plus de brouillon à traiter" });
  await expect(notice).toContainText("la page a été rechargée");
  await expect(notice.getByRole("heading")).toBeFocused();
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
});

test("a draft changed since the page read it shows the product read again, and nothing is sent again", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-publish-changed" });
  await check(page);
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(title(page)).toHaveText(NAME);
  const notice = page.getByRole("status", { name: "Produit modifié entre-temps" });
  await expect(notice).toContainText("Le brouillon a changé depuis votre lecture.");
  await expect(notice).not.toContainText("peut-être");
  await expect(notice.getByRole("heading")).toBeFocused();
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
  await accessible(page);
  await shoot(page, "S02-entree-modifiee", ["1280", "390"]);
});

test("a publication that got no answer may have gone through: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { publishCatalogEntry: "code=502" });
  await check(page);
  const publish = page.getByRole("button", { name: "Publier la version 2" });
  await publish.click();
  const problem = page.getByRole("alert", { name: "Réponse non reçue" });
  await expect(problem).toContainText("la version a peut-être été publiée");
  await expect(problem.getByRole("heading")).toBeFocused();
  await publish.click();
  await expect.poll(async () => (await sent(PUBLICATIONS)).length).toBe(2);
  await page.getByRole("textbox", { name: "Motif" }).fill("Wi-Fi vérifié.");
  await publish.click();
  await expect.poll(async () => (await sent(PUBLICATIONS)).length).toBe(3);
  const keys = (await sent(PUBLICATIONS)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
  await shoot(page, "S02-publication-sans-reponse", ["1280", "390"]);
});

/** "Abandonner le brouillon", confirmed beside the product. */
async function discard(page: Page) {
  await actions(page).getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(actions(page).getByRole("heading", { level: 3 })).toHaveText(/^Abandonner la version \d\s\?$/u);
}

test("a draft is given up after a confirmation that says what stays", async ({ page, context }) => {
  await openEntry(page, context, { discardCatalogDraft: "example=web-telesahel-discarded" });
  await discard(page);
  await expect(actions(page).getByRole("heading", { level: 3 })).toBeFocused();
  await expect(actions(page)).toContainText("La version publiée 1 reste inchangée.");
  await expect(actions(page).getByRole("button")).toHaveText(["Abandonner le brouillon", "Garder le brouillon"]);
  await accessible(page);
  await shoot(page, "S02-abandon-du-brouillon", ["1280", "390"]);
  // Kept: the steps again, nothing sent.
  await actions(page).getByRole("button", { name: "Garder le brouillon" }).click();
  await expect(actions(page).getByRole("button", { name: "Vérifier avant publication" })).toBeVisible();
  expect(await sent(DISCARDS)).toHaveLength(0);
  await discard(page);
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-discarded",
    discardCatalogDraft: "example=web-telesahel-discarded",
  });
  await actions(page).getByRole("button", { name: "Abandonner le brouillon" }).click();
  const done = actions(page).getByRole("status", { name: "Brouillon abandonné" });
  await expect(done).toContainText("La version publiée 1 reste inchangée.");
  await expect(done.getByRole("heading")).toBeFocused();
  const [given] = await sent(DISCARDS);
  expect(given?.method).toBe("POST");
  expect(given?.idempotencyKey).toMatch(UUID);
  expect(given?.ifMatch).toBe('"3"');
  // The product as it is now: no draft, nothing it would change.
  await expect(page.locator(".page-head .badge")).toHaveText(["Publié"]);
  await expect(page.getByRole("region", { name: /^Ce que change/u })).toHaveCount(0);
  await expect(actions(page).locator(".primary")).toHaveText(["Modifier"]);
  await accessible(page);
});

test("a discard that got no answer may have gone through: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { discardCatalogDraft: "code=502" });
  await discard(page);
  await actions(page).getByRole("button", { name: "Abandonner le brouillon" }).click();
  const problem = page.getByRole("alert", { name: "Réponse non reçue" });
  await expect(problem).toContainText("le brouillon a peut-être été abandonné");
  await expect(problem.getByRole("heading")).toBeFocused();
  await actions(page).getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect.poll(async () => (await sent(DISCARDS)).length).toBe(2);
  const [first, second] = await sent(DISCARDS);
  expect(first?.idempotencyKey).toMatch(UUID);
  expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
  expect(second?.ifMatch).toBe('"3"');
});

test("a discard refused to this account shows the refused state, without signing out", async ({ page, context }) => {
  await openEntry(page, context, { discardCatalogDraft: "example=web-discard-forbidden" });
  await discard(page);
  await actions(page).getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Référence req_web_discard_forbidden")).toBeVisible();
  await page.getByRole("button", { name: "Revenir au produit" }).click();
  await expect(title(page)).toHaveText(NAME);
});

test("a draft never published is archived as such when given up; nothing is deleted", async ({ page, context }) => {
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-32",
    discardCatalogDraft: "example=never_published",
  });
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(title(page)).toHaveText("Télésahel 32TS · 32 pouces");
  await expect(page.locator(".page-head .badge")).toHaveText(["Brouillon · pas encore visible"]);
  await expect(actions(page)).toContainText("Jamais publié : visible dans Studio seulement.");
  await expect(photoOf(page)).toContainText("Pas encore de photo. Il en faut une pour publier ce produit.");
  await expect(page.getByRole("region", { name: /^Ce que change/u })).toHaveCount(0);
  // Never published: nothing to merge or to archive, its draft is all there is.
  await expect(actions(page).getByRole("listitem")).toHaveText(["Modifier le brouillon", "Abandonner le brouillon"]);
  await shoot(page, "S02-variante-jamais-publiee", ["1280", "390"]);
  await discard(page);
  await expect(actions(page)).toContainText("Rien n’est supprimé.");
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-32-archived",
    discardCatalogDraft: "example=never_published",
  });
  await actions(page).getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Brouillon abandonné" })).toContainText(
    "Produit archivé, visible dans Studio seulement.",
  );
  await expect(page.locator(".page-head .badge")).toHaveText(["Archivé"]);
  await expect(actions(page).getByRole("button")).toHaveCount(0);
});

test("a product the API doesn't show, or an id Studio wouldn't send, is missing either way (T7)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-missing" });
  await page.goto("/catalogue/produits/var_inconnue");
  await expect(title(page)).toHaveText("Produit introuvable");
  await expect(page.getByRole("link", { name: "Revenir aux produits" })).toHaveAttribute("href", "/catalogue/produits");
  await accessible(page);
  // Its editor and its archive say the same, on its own page.
  for (const step of ["modifier", "archiver"]) {
    await page.goto(`/catalogue/produits/var_inconnue/${step}`);
    await expect(title(page)).toHaveText("Produit introuvable");
  }
  await resetSeen();
  await page.goto("/catalogue/produits/var%20inconnue");
  await expect(title(page)).toHaveText("Produit introuvable");
  expect(await sent(`${LIST}/var inconnue`)).toHaveLength(0);
  expect((await seenByApi()).filter((r) => r.path.startsWith(`${LIST}/`))).toHaveLength(0);
});

test("a publication refused after one that got no answer says the first may have gone through, never that nothing changed", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { publishCatalogEntry: "code=502" });
  await check(page);
  const publish = page.getByRole("button", { name: "Publier la version 2" });
  await publish.click();
  await expect(page.getByRole("alert", { name: "Réponse non reçue" })).toBeVisible();
  // With a note, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel",
    publishCatalogEntry: "code=422, example=INVALID_REQUEST",
  });
  await page.getByRole("textbox", { name: "Motif" }).fill("Wi-Fi vérifié.");
  await publish.click();
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const keys = (await sent(PUBLICATIONS)).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
  // A check the API names failed for this one says nothing of the first either.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel",
    publishCatalogEntry: "example=web-publish-checks-failed",
  });
  await page.getByRole("textbox", { name: "Motif" }).fill("Wi-Fi et image vérifiés.");
  await publish.click();
  await expect(page.getByText("En échec\u00a0: Photo approuvée et autorisée pour ce produit")).toBeVisible();
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  await expect(page.getByText("Rien n’a été publié.")).toHaveCount(0);
});

test("a discard refused after one that got no answer says the first may have gone through, never that nothing changed", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { discardCatalogDraft: "code=502" });
  await discard(page);
  await actions(page).getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(page.getByRole("alert", { name: "Réponse non reçue" })).toBeVisible();
  // The same key, refused without settling it: the first stays in doubt.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel",
    discardCatalogDraft: "code=409, example=IDEMPOTENCY_MISMATCH",
  });
  await actions(page).getByRole("button", { name: "Abandonner le brouillon" }).click();
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const [first, second] = await sent(DISCARDS);
  expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
});
