// S02's catalog entries against the contract's mock (handoff 3's F16 to F21; cat §2, §3.2, §11;
// ux §19, §27; T7, T54, T64, T71; FQ53, FQ56): the catalog's list, filtered and empty (F16), a variant
// and a family read (F17, F18), the checks before publishing (F19), the mobile preview and the
// publication (F20, F21), the API's refusals at publication, a publication that got no answer, the
// discard and its retry, and the refused and missing states, with what Studio's server sent the API:
// each query, each publication's body, Idempotency-Key and If-Match.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, box, mock, plant, refusedInDoubt, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const ENTRY = "/catalogue/produits/var_telesahel_43ts";
const PUBLICATIONS = "/v1/studio/catalog-entries/var_telesahel_43ts/publications";
const DISCARDS = "/v1/studio/catalog-entries/var_telesahel_43ts/draft-discards";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

async function openEntry(page: Page, context: BrowserContext, choices: Readonly<Record<string, string>> = {}) {
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel", ...choices });
  await page.goto(ENTRY);
  await expect(title(page)).toHaveText("Éditer la variante exacte");
}

/** A field of F17's and F18's editor that can't be typed in, by its label: its value's box. */
const fixed = (page: Page, label: string) =>
  page
    .getByRole("region", { name: /^Champs de la version/u })
    .locator(".fieldbox", { has: page.locator(".field-label").getByText(label, { exact: true }) })
    .locator(".readout");

test("the catalog lists each entry with its photograph's label, kind, version and states (F16)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto("/catalogue/produits");
  await expect(title(page)).toHaveText("Catalogue Mon Bro");
  await expect(page.getByText(/^Familles et variantes · dernière actualisation le .+ à /u)).toBeVisible();
  await expect(page.getByRole("link", { name: "Familles et variantes", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const search = page.getByRole("search", { name: "Rechercher dans le catalogue" });
  await expect(search.getByRole("searchbox", { name: "Rechercher dans le catalogue" })).toBeVisible();
  await expect(search.getByRole("combobox", { name: "Catégorie" }).getByRole("option")).toHaveText([
    "Toutes les catégories",
    "Électronique",
    " Téléviseurs",
  ]);
  await expect(search.getByRole("combobox", { name: "État" }).getByRole("option")).toHaveText([
    "Tous les états",
    "Brouillon",
    "En revue",
    "Publié",
    "Archivé",
  ]);
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(5);
  const ecranor = rows.filter({ hasText: "Écranor 43EX1" });
  await expect(ecranor).toContainText("Photo du catalogue · exacte");
  await expect(ecranor).toContainText("Visuel non disponible");
  await expect(ecranor).toContainText("Variante exacte");
  await expect(ecranor).toContainText("var_ecranor_43ex1 · version 1");
  await expect(ecranor).toContainText("Publié");
  await expect(ecranor.getByRole("link", { name: "Ouvrir la variante · Écranor 43EX1 · 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_ecranor_43ex1",
  );
  const family = rows.filter({ hasText: "Smart TV 43 pouces" });
  await expect(family).toContainText("Photo du catalogue · représentative");
  await expect(family).toContainText("Famille");
  await expect(family.getByRole("link", { name: /^Ouvrir la famille/u })).toBeVisible();
  const draft = rows.filter({ hasText: "Télésahel 32TS" });
  await expect(draft).toContainText("Aucune photo approuvée");
  await expect(draft).not.toContainText("Visuel non disponible");
  await expect(draft).toContainText("Brouillon");
  expect((await sent("/v1/studio/catalog-entries")).map((r) => r.path)).toEqual(["/v1/studio/catalog-entries"]);
  await accessible(page);
  await shoot(page, "S02-catalogue");
});

test("an empty catalog and a search with no result are told apart, and the filters reach the API (F16)", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalog: "example=nothing" });
  await page.goto("/catalogue/produits");
  const empty = page.getByRole("region", { name: "Catalogue vide" });
  await expect(empty).toContainText("Ajoutez une première famille ou variante.");
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-catalogue-vide", ["1280", "390"]);

  await page.getByRole("searchbox", { name: "Rechercher dans le catalogue" }).fill("  télé   43 ");
  await page.getByRole("combobox", { name: "Catégorie" }).selectOption("cat_televiseurs");
  await page.getByRole("combobox", { name: "État" }).selectOption("review");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(/\/catalogue\/produits\?q=/u);
  const none = page.getByRole("region", { name: "Aucun résultat pour ces filtres" });
  await expect(none).toContainText("Modifiez les critères de recherche.");
  await expect(none.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/catalogue/produits");
  await expect(page.getByRole("combobox", { name: "État" })).toHaveValue("review");
  const queries = (await sent("/v1/studio/catalog-entries")).map((r) => r.path);
  expect(queries.at(-1)).toBe(
    "/v1/studio/catalog-entries?q=t%C3%A9l%C3%A9+43&state=review&category_id=cat_televiseurs",
  );
  await accessible(page);
  await shoot(page, "S02-catalogue-aucun-resultat", ["1280", "390"]);
});

test("the catalog is an administrator's: another role gets the refused state", async ({ page, context }) => {
  await signIn(context, {
    getStudioOverview: "example=web-support",
    listStudioCatalog: "example=web-catalog-forbidden",
  });
  await page.goto("/catalogue/produits");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Votre rôle Support ne permet pas d’ouvrir cet écran.")).toBeVisible();
  await expect(page.getByText("Référence req_web_catalog_forbidden")).toBeVisible();
  await accessible(page);
});

test("a variant opens in its editor as F18 draws it, with what its draft changes from the published version (T64)", async ({
  page,
  context,
}) => {
  await openEntry(page, context);
  await expect(
    page.getByText(
      "Télésahel 43TS · 43 pouces · var_telesahel_43ts · version 2 brouillon · famille Smart TV 43 pouces",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.locator(".page-head .badge")).toHaveText([
    "Environnement dev",
    "Accès Administration",
    "Publié",
    "En revue",
  ]);
  const fields = page.getByRole("region", { name: "Champs de la version 2" });
  await expect(fields.getByRole("textbox", { name: "Titre" })).toHaveValue("Télésahel 43TS · 43 pouces");
  // What the published version fixes reads as a box that can't be typed in (CAT-07).
  await expect(fixed(page, "Marque")).toHaveText("Télésahel");
  await expect(fixed(page, "Référence fabricant")).toHaveText("43TS");
  await expect(fixed(page, "Écran")).toHaveText(/^43\spouces$/u);
  await expect(fixed(page, "Conditionnement")).toHaveText("À l’unité");
  // F25: each under a small lock, its box dashed.
  const marque = fields.getByRole("group", { name: "Marque" });
  await expect(marque.locator(".fixed-line")).toHaveText("Fixé par la version publiée");
  await expect(marque.locator(".fixed-line .icon")).toHaveCount(1);
  await expect(fixed(page, "Marque")).toHaveCSS("border-top-style", "dashed");
  await expect(fields.getByRole("textbox", { name: "Marque" })).toHaveCount(0);
  await expect(fields.getByRole("checkbox", { name: /^Neuf/u })).toBeDisabled();
  await expect(fields.getByRole("checkbox", { name: /^Occasion/u })).toBeChecked();
  // An attribute the published version doesn't state can be stated (cat §8.2).
  await expect(fields.getByRole("combobox", { name: "Wi-Fi" })).toHaveValue("true");
  await expect(fields.getByRole("combobox", { name: "Résolution" })).toHaveValue("");
  await expect(fields.getByRole("textbox", { name: "Code-barres vérifié" })).toHaveValue("");
  await expect(fields.getByRole("textbox", { name: "Alias" })).toHaveValue("télé télésahel 43");
  await expect(fields.getByRole("checkbox", { name: "Brouillon prêt pour la revue" })).toBeChecked();
  await expect(
    fields.getByText("Autre modèle, conditionnement ou caractéristique distinctive : créer une nouvelle entrée."),
  ).toBeVisible();
  await expect(fields.getByRole("link", { name: "Créer une autre entrée" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
  );
  const photo = page.getByRole("group", { name: "Choisir l’image principale" });
  await expect(photo.locator(".imagekind")).toHaveText("provisoire");
  await expect(photo).toContainText("Visuel provisoire de démonstration (dev)");
  // F25: the versions as rows, each with when it was saved, then the family.
  const versions = page.getByRole("region", { name: "Versions conservées" });
  await expect(versions.locator(".row")).toHaveText([
    /^v1 · publiée\s*1er\s+décembre à 10:10$/u,
    /^v2 · brouillon prêt pour la revue\s*2\s+décembre à 08:35$/u,
    /^Famille\s*Smart TV 43 pouces$/u,
  ]);
  await expect(versions.getByRole("link", { name: "Smart TV 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/produits/prd_smart_tv_43",
  );
  const changes = page.getByRole("region", { name: "Changements du brouillon" });
  await expect(changes.getByRole("listitem")).toHaveText([
    "Alias ajoutés · télé télésahel 43",
    "Attributs ajoutés · Wi-Fi : Oui",
  ]);
  await expect(changes).toContainText("Marque, modèle décrit et attributs distinctifs inchangés.");
  await expect(page.getByRole("region", { name: "Utilisation" })).toContainText("televiseurs|telesahel|43ts|1");
  await expect(page.getByRole("button", { name: "Vérifier avant publication" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enregistrer le brouillon" })).toHaveCount(0);
  // F25's actions, in their own card with the way back to the catalog.
  const actions = page.locator(".card.decision");
  await expect(actions.getByRole("button")).toHaveText(["Vérifier avant publication", "Abandonner le brouillon"]);
  await expect(actions.getByRole("link", { name: "Revenir au catalogue" })).toHaveAttribute(
    "href",
    "/catalogue/produits",
  );
  await accessible(page);
  await shoot(page, "S02-variante");
});

test("a family opens in its editor as F17 draws it, with its variants read by family (FQ53)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=family", listStudioCatalog: "example=web-tv43-variants" });
  await page.goto("/catalogue/produits/prd_smart_tv_43");
  await expect(title(page)).toHaveText("Éditer la famille");
  await expect(
    page.getByText("Smart TV 43 pouces · prd_smart_tv_43 · version 2 publiée", { exact: true }),
  ).toBeVisible();
  const fields = page.getByRole("region", { name: "Champs de la version 2" });
  await expect(fields.getByRole("textbox", { name: "Nom générique" })).toHaveValue("Smart TV 43 pouces");
  await expect(fixed(page, "Catégorie")).toHaveText("Téléviseurs");
  const values = fields.getByRole("group", { name: "Attributs requis de la famille" });
  await expect(fixed(page, "Écran")).toHaveText(/^43\spouces$/u);
  await expect(values.getByRole("combobox", { name: "Wi-Fi" })).toHaveValue("");
  const required = fields.getByRole("group", { name: "Attributs exigés dans une demande" });
  await expect(required.getByRole("checkbox", { name: "Écran" })).toBeChecked();
  await expect(required.getByRole("checkbox", { name: "Écran" })).toBeDisabled();
  await expect(required.getByRole("checkbox", { name: "Wi-Fi" })).toBeDisabled();
  await expect(required).toContainText("Fixés par la version publiée.");
  await expect(fields.getByRole("textbox", { name: "Alias" })).toHaveValue("télé 43 · tv 43");
  await expect(fields.getByRole("link", { name: "Créer une autre entrée" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-famille?categorie=cat_televiseurs",
  );
  await expect(page.getByRole("group", { name: "Choisir l’image principale" }).locator(".imagekind")).toHaveText(
    "représentative",
  );
  const variants = page.getByRole("region", { name: "Variantes de cette famille" });
  await expect(variants.getByRole("listitem").getByRole("link")).toHaveText([
    "Télésahel 43TS · 43 pouces",
    "Écranor 43EX1 · 43 pouces",
  ]);
  await expect(variants.getByRole("link", { name: "Ajouter une variante" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
  );
  await expect(page.getByText("Aucun brouillon en cours : modifiez un champ pour en préparer un.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Vérifier avant publication" })).toHaveCount(0);
  const queries = (await sent("/v1/studio/catalog-entries")).map((r) => r.path);
  expect(queries).toEqual(["/v1/studio/catalog-entries?kind=variant&family_id=prd_smart_tv_43"]);
  await accessible(page);
  await shoot(page, "S02-famille");
});

test("a draft is checked, previewed as buyers and shops will read it, and published once (F20, F21; T54)", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-telesahel-published" });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await expect(title(page)).toHaveText("Aperçu mobile avant publication");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("var_telesahel_43ts · version 2 · contrôles résolus")).toBeVisible();
  const buyer = page.getByRole("figure", { name: "Aperçu : Résultat catalogue · acheteur" });
  await expect(buyer).toContainText("Télésahel 43TS · 43 pouces");
  await expect(buyer).toContainText("Écran : 43 pouces · Wi-Fi : Oui");
  await expect(buyer).toContainText("Télésahel · 43TS · À l’unité");
  await expect(buyer).toContainText("Choisir ce modèle");
  await expect(buyer.getByRole("button")).toHaveCount(0);
  const shop = page.getByRole("figure", { name: "Aperçu : Mes produits · aperçu boutique" });
  await expect(shop).toContainText("Actif");
  await expect(shop).toContainText("Neuf ou occasion");
  await expect(shop).toContainText("Inconnue");
  // Who publishes, under the reason and its button's row, as F20 draws it.
  const line = page.getByText("Ben · Administration · prise d’effet à la confirmation", { exact: true });
  await expect(line).toHaveCount(1);
  const button = await box(page.getByRole("button", { name: /^Publier/u }));
  expect((await box(line)).y).toBeGreaterThanOrEqual(button.y + button.height);
  await accessible(page);
  await shoot(page, "S02-apercu-mobile");

  await page.getByRole("textbox", { name: "Motif" }).fill(" Wi-Fi vérifié sur la fiche du fabricant. ");
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(title(page)).toHaveText("Version publiée");
  await expect(page.getByText("var_telesahel_43ts · version 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "La version 2 est publiée" })).toContainText(
    "Les boutiques peuvent sélectionner et enregistrer cette entrée dès maintenant.",
  );
  const change = page.getByRole("region", { name: "Changement publié" });
  await expect(change.getByRole("listitem")).toHaveText([
    "Alias ajoutés · télé télésahel 43",
    "Attributs ajoutés · Wi-Fi : Oui",
  ]);
  await expect(change).toContainText("Marque, modèle décrit et attributs distinctifs inchangés.");
  await expect(change).toContainText("v1 conservée");
  const audit = page.getByRole("region", { name: "Action enregistrée" });
  await expect(audit).toContainText("Ben · Administration · 2 décembre à 08:40");
  await expect(audit).toContainText("Wi-Fi vérifié sur la fiche du fabricant.");
  await expect(page.getByText("Aucun engagement existant n’est réécrit.")).toBeVisible();
  const [publication] = await sent(PUBLICATIONS);
  expect(publication?.method).toBe("POST");
  expect(publication?.idempotencyKey).toMatch(UUID);
  expect(publication?.ifMatch).toBe('"3"');
  expect(publication?.fields).toEqual({ draft_number: "2", reason: "Wi-Fi vérifié sur la fiche du fabricant." });
  await accessible(page);
  await shoot(page, "S02-publication-enregistree");

  await page.getByRole("button", { name: "Ouvrir l’entrée publiée" }).click();
  await expect(title(page)).toHaveText("Éditer la variante exacte");
  await expect(title(page)).toBeFocused();
});

test("a failed check stops the publication and says what to do (F19)", async ({ page, context }) => {
  // The contract's preview of Télésahel 32TS, never published, with no image and a probable duplicate.
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-32",
    previewCatalogPublish: "example=duplicate",
  });
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(title(page)).toHaveText("Éditer la variante exacte");
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await expect(title(page)).toHaveText("Vérifier avant de publier");
  await expect(page.getByText("Variante exacte · Télésahel 32TS · 32 pouces · brouillon version 1")).toBeVisible();
  const duplicate = page.getByRole("region", { name: "Smart TV 32 pouces" });
  // F28: its kind in a pill over its title, and the way to it the card's width.
  await expect(duplicate.locator(".badge")).toHaveText("Doublon probable");
  const open = duplicate.getByRole("link", { name: "Ouvrir la référence (nouvelle fenêtre)" });
  await expect(open).toHaveAttribute("href", "/catalogue/produits/var_smart_tv_32_generique");
  await expect(open).toHaveClass(/secondary-button/u);
  await expect(duplicate).toContainText("La fusion est une décision explicite ; aucune fusion automatique.");
  const checks = page.getByRole("region", { name: "Contrôles" }).getByRole("listitem");
  await expect(checks).toHaveCount(6);
  await expect(checks.filter({ hasText: "Image approuvée et autorisée sur cette entrée" })).toContainText("À corriger");
  await expect(checks.filter({ hasText: "Schéma de la catégorie publié et suivi" }).locator(".badge")).toHaveText(
    "Validé",
  );
  await expect(page.getByRole("region", { name: "Image principale non approuvée" })).toContainText(
    "Ajoutez une image approuvée ou obtenez une approbation représentative valide.",
  );
  const unavailable = page.getByRole("region", { name: "Publication indisponible" });
  await expect(unavailable.getByRole("button", { name: "Publier" })).toBeDisabled();
  await accessible(page);
  await shoot(page, "S02-verifications");
  // Checking again reads the entry first, then its checks, for the version it has now.
  await resetSeen();
  await unavailable.getByRole("button", { name: "Vérifier à nouveau" }).click();
  await expect.poll(async () => (await sent("/v1/studio/catalog-entries/var_telesahel_32ts")).length).toBe(2);
  expect(await sent("/v1/studio/catalog-entries/var_telesahel_32ts/publish-preview")).toHaveLength(1);
  await expect(title(page)).toHaveText("Vérifier avant de publier");
  await page
    .getByRole("region", { name: "Publication indisponible" })
    .getByRole("button", { name: "Revenir à l’entrée" })
    .click();
  await expect(title(page)).toHaveText("Éditer la variante exacte");
  expect(await sent("/v1/studio/catalog-entries/var_telesahel_32ts/publications")).toHaveLength(0);
});

test("each probable duplicate is named a different product before publishing", async ({ page, context }) => {
  await openEntry(page, context, {
    previewCatalogPublish: "example=web-preview-duplicate-only",
    publishCatalogEntry: "example=web-telesahel-published",
  });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await expect(page.getByText("var_telesahel_43ts · version 2 · un doublon probable à examiner")).toBeVisible();
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  const missing = page.getByRole("alert").filter({ hasText: "Publication non enregistrée" });
  await expect(missing).toContainText("Indiquez pour chaque doublon probable");
  await expect(missing.getByRole("heading")).toBeFocused();
  expect(await sent(PUBLICATIONS)).toHaveLength(0);
  await shoot(page, "S02-doublon-a-examiner", ["1280", "390"]);
  await page.getByRole("checkbox", { name: "Vérifié : ce n’est pas le même produit" }).check();
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(title(page)).toHaveText("Version publiée");
  const [publication] = await sent(PUBLICATIONS);
  expect(publication?.fields).toEqual({ draft_number: "2", not_duplicate_ids: "var_smart_tv_43_generique" });
});

test("the API's checks again at publication: nothing is published, and the failed check is named", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-publish-checks-failed" });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  const problem = page.getByRole("alert").filter({ hasText: "Publication non enregistrée" });
  await expect(problem).toContainText("Rien n’a été publié.");
  await expect(problem).toContainText("En échec : Image approuvée et autorisée sur cette entrée");
  await expect(problem.getByRole("heading")).toBeFocused();
  // The API's checks outrank the preview's: the checks' view, with the image marked, to check again.
  await expect(title(page)).toHaveText("Vérifier avant de publier");
  const checks = page.getByRole("region", { name: "Contrôles" }).getByRole("listitem");
  await expect(checks.filter({ hasText: "Image approuvée et autorisée sur cette entrée" })).toContainText("À corriger");
  const unavailable = page.getByRole("region", { name: "Publication indisponible" });
  await expect(unavailable.getByRole("button", { name: "Publier" })).toBeDisabled();
  await expect(unavailable.getByRole("button", { name: "Vérifier à nouveau" })).toBeEnabled();
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
});

test("an entry the catalog already holds stops the publication: naming it resolves nothing (FQ78)", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { previewCatalogPublish: "example=web-preview-held" });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await expect(title(page)).toHaveText("Vérifier avant de publier");
  const held = page.getByRole("region", { name: "Télésahel 43T · 43 pouces" });
  await expect(held).toContainText("Déjà au catalogue");
  await expect(held).toContainText("Indiquer que ce n’est pas le même produit ne suffit pas");
  await expect(held.getByRole("link", { name: "Ouvrir la référence (nouvelle fenêtre)" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_43t",
  );
  const probable = page.getByRole("region", { name: "Smart TV 43 pouces Wi-Fi" });
  await expect(probable).toContainText("Doublon probable");
  // F28: the entry the catalog holds first, then the probable duplicate.
  expect((await box(held)).y).toBeLessThan((await box(probable)).y);
  await expect(page.getByRole("region", { name: "Nom ou identité déjà au catalogue" })).toContainText(
    "Revenez à l’entrée pour modifier le brouillon",
  );
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  const unavailable = page.getByRole("region", { name: "Publication indisponible" });
  await expect(unavailable.getByRole("button", { name: "Publier" })).toBeDisabled();
  await accessible(page);
  await shoot(page, "S02-publication-deja-au-catalogue");
  expect(await sent(PUBLICATIONS)).toHaveLength(0);
});

test("a duplicates check failed with no entry listed stops the publication, and says why", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { previewCatalogPublish: "example=web-preview-unlisted" });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await expect(title(page)).toHaveText("Vérifier avant de publier");
  await expect(page.getByRole("region", { name: "Nom ou identité refusés" })).toContainText(
    "un nom déjà pris par un produit hors du catalogue",
  );
  const checks = page.getByRole("region", { name: "Contrôles" }).getByRole("listitem");
  await expect(checks.filter({ hasText: "Aucun doublon probable à examiner" })).toContainText("À corriger");
  await expect(
    page.getByRole("region", { name: "Publication indisponible" }).getByRole("button", { name: "Publier" }),
  ).toBeDisabled();
  await accessible(page);
  await shoot(page, "S02-publication-nom-refuse", ["1280", "390"]);
});

test("a named duplicate the API no longer lists: nothing published, the checks read again as they are now", async ({
  page,
  context,
}) => {
  await openEntry(page, context, {
    previewCatalogPublish: "example=web-preview-then-held",
    publishCatalogEntry: "example=web-publish-stale-duplicate",
  });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await expect(page.getByText("var_telesahel_43ts · version 2 · un doublon probable à examiner")).toBeVisible();
  await page.getByRole("checkbox", { name: "Vérifié : ce n’est pas le même produit" }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Fiches comparées.");
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  const problem = page.getByRole("alert").filter({ hasText: "Publication non enregistrée" });
  await expect(problem).toContainText("Les vérifications ont changé depuis l’aperçu");
  await expect(problem).toContainText("rien n’a été publié");
  await expect(problem.getByRole("heading")).toBeFocused();
  // Read again, the duplicate named is held now: F19, its tick gone, nothing to publish.
  await expect(title(page)).toHaveText("Vérifier avant de publier");
  await expect(page.getByRole("region", { name: "Smart TV 43 pouces Wi-Fi" })).toContainText("Déjà au catalogue");
  await expect(page.getByRole("heading", { name: "Déjà au catalogue : Smart TV 43 pouces Wi-Fi" })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Publication indisponible" }).getByRole("button", { name: "Publier" }),
  ).toBeDisabled();
  // F30: the note typed for the publication is kept.
  await expect(
    page.getByRole("region", { name: "Publication indisponible" }).getByRole("textbox", { name: "Motif" }),
  ).toHaveValue("Fiches comparées.");
  const [publication] = await sent(PUBLICATIONS);
  expect(publication?.fields).toEqual({
    draft_number: "2",
    not_duplicate_ids: "var_smart_tv_43_generique",
    reason: "Fiches comparées.",
  });
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
  expect(await sent("/v1/studio/catalog-entries/var_telesahel_43ts/publish-preview")).toHaveLength(2);
  await accessible(page);
  await shoot(page, "S02-verifications-changees", ["1280", "390"]);
});

test("duplicates refused though each was named, with none new: the checks say a name is held", async ({
  page,
  context,
}) => {
  await openEntry(page, context, {
    previewCatalogPublish: "example=web-preview-duplicate-only",
    publishCatalogEntry: "example=web-publish-duplicates-refused",
  });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await page.getByRole("checkbox", { name: "Vérifié : ce n’est pas le même produit" }).check();
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  const problem = page.getByRole("alert").filter({ hasText: "Publication non enregistrée" });
  await expect(problem).toContainText("En échec : Aucun doublon probable à examiner");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(title(page)).toHaveText("Vérifier avant de publier");
  await expect(page.getByRole("region", { name: "Nom ou identité refusés" })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  const unavailable = page.getByRole("region", { name: "Publication indisponible" });
  await expect(unavailable.getByRole("button", { name: "Publier" })).toBeDisabled();
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
  // The checks were read again to tell why: the same duplicate, nothing new.
  const previews = "/v1/studio/catalog-entries/var_telesahel_43ts/publish-preview";
  expect(await sent(previews)).toHaveLength(2);
  // Checking again with nothing listed changed keeps the publication unavailable, and the note typed.
  await unavailable.getByRole("textbox", { name: "Motif" }).fill("Fiches comparées.");
  await unavailable.getByRole("button", { name: "Vérifier à nouveau" }).click();
  await expect.poll(async () => (await sent(previews)).length).toBe(3);
  await expect(title(page)).toHaveText("Vérifier avant de publier");
  await expect(
    page.getByRole("region", { name: "Publication indisponible" }).getByRole("textbox", { name: "Motif" }),
  ).toHaveValue("Fiches comparées.");
  await expect(page.getByRole("region", { name: "Nom ou identité refusés" })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Publication indisponible" }).getByRole("button", { name: "Publier" }),
  ).toBeDisabled();
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
});

test("a draft no longer there shows the entry read again, and nothing is sent again", async ({ page, context }) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-publish-no-draft" });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(title(page)).toHaveText("Éditer la variante exacte");
  const notice = page.getByRole("status").filter({ hasText: "Plus de brouillon à traiter" });
  await expect(notice).toContainText("l’entrée a été rechargée");
  await expect(notice.getByRole("heading")).toBeFocused();
  expect(await sent(PUBLICATIONS)).toHaveLength(1);
});

test("a draft changed since the page read it shows the entry read again, and nothing is sent again", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { publishCatalogEntry: "example=web-publish-changed" });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  await page.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(title(page)).toHaveText("Éditer la variante exacte");
  const notice = page.getByRole("status").filter({ hasText: "Entrée modifiée entre-temps" });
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
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  const publish = page.getByRole("button", { name: "Publier la version 2" });
  await publish.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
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

test("a draft is discarded after a confirmation that says what stays", async ({ page, context }) => {
  await openEntry(page, context, { discardCatalogDraft: "example=web-telesahel-discarded" });
  await page.getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(title(page)).toHaveText("Abandonner le brouillon");
  const confirm = page.getByRole("region", { name: "Brouillon version 2 · Télésahel 43TS · 43 pouces" });
  await expect(confirm).toContainText("La version publiée 1 reste inchangée");
  await accessible(page);
  await shoot(page, "S02-abandon-du-brouillon", ["1280", "390"]);
  await confirm.getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(title(page)).toHaveText("Brouillon abandonné");
  await expect(
    page.getByText("La version publiée 1 reste celle que lisent les boutiques et les acheteurs."),
  ).toBeVisible();
  const [discard] = await sent(DISCARDS);
  expect(discard?.method).toBe("POST");
  expect(discard?.idempotencyKey).toMatch(UUID);
  expect(discard?.ifMatch).toBe('"3"');
  await accessible(page);
});

test("a discard that got no answer may have gone through: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { discardCatalogDraft: "code=502" });
  await page.getByRole("button", { name: "Abandonner le brouillon" }).click();
  const confirm = page.getByRole("region", { name: "Brouillon version 2 · Télésahel 43TS · 43 pouces" });
  await confirm.getByRole("button", { name: "Abandonner le brouillon" }).click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText("le brouillon a peut-être été abandonné");
  await expect(problem.getByRole("heading")).toBeFocused();
  await confirm.getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect.poll(async () => (await sent(DISCARDS)).length).toBe(2);
  const [first, second] = await sent(DISCARDS);
  expect(first?.idempotencyKey).toMatch(UUID);
  expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
  expect(second?.ifMatch).toBe('"3"');
});

test("a discard refused to this account shows the refused state, without signing out", async ({ page, context }) => {
  await openEntry(page, context, { discardCatalogDraft: "example=web-discard-forbidden" });
  await page.getByRole("button", { name: "Abandonner le brouillon" }).click();
  await page
    .getByRole("region", { name: "Brouillon version 2 · Télésahel 43TS · 43 pouces" })
    .getByRole("button", { name: "Abandonner le brouillon" })
    .click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Référence req_web_discard_forbidden")).toBeVisible();
  await page.getByRole("button", { name: "Revenir à l’entrée" }).click();
  await expect(title(page)).toHaveText("Éditer la variante exacte");
});

test("a draft never published is archived as such when discarded; nothing is deleted", async ({ page, context }) => {
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-32",
    discardCatalogDraft: "example=never_published",
  });
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(title(page)).toHaveText("Éditer la variante exacte");
  await expect(page.locator(".page-head .badge")).toHaveText([
    "Environnement dev",
    "Accès Administration",
    "Brouillon",
  ]);
  await expect(page.getByText(/^Jamais publiée/u)).toBeVisible();
  await expect(page.getByRole("group", { name: "Choisir l’image principale" })).toContainText("Aucune photo approuvée");
  await expect(page.getByRole("region", { name: "Changements du brouillon" })).toHaveCount(0);
  await shoot(page, "S02-variante-jamais-publiee", ["1280", "390"]);
  await page.getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(page.getByText(/elle sera archivée comme jamais publiée/u)).toBeVisible();
  await page.getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(title(page)).toHaveText("Brouillon abandonné");
  await expect(page.getByText("Entrée archivée comme jamais publiée, visible dans Studio seulement.")).toBeVisible();
});

test("an entry the API doesn't show, or an id Studio wouldn't send, is missing either way (T7)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-missing" });
  await page.goto("/catalogue/produits/var_inconnue");
  await expect(title(page)).toHaveText("Entrée introuvable");
  await expect(page.getByRole("link", { name: "Revenir au catalogue" })).toHaveAttribute("href", "/catalogue/produits");
  await accessible(page);
  await resetSeen();
  await page.goto("/catalogue/produits/var%20inconnue");
  await expect(title(page)).toHaveText("Entrée introuvable");
  expect(await sent("/v1/studio/catalog-entries/var inconnue")).toHaveLength(0);
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-entries/"))).toHaveLength(0);
});

test("a publication refused after one that got no answer says the first may have gone through, never that nothing changed", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { publishCatalogEntry: "code=502" });
  await page.getByRole("button", { name: "Vérifier avant publication" }).click();
  const publish = page.getByRole("button", { name: "Publier la version 2" });
  await publish.click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  // With a note, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel",
    publishCatalogEntry: "code=422, example=INVALID_REQUEST",
  });
  await page.getByRole("textbox", { name: "Motif" }).fill("Wi-Fi vérifié.");
  await publish.click();
  const problem = page.getByRole("alert").filter({ hasText: "Publication non enregistrée" });
  await expect(problem.getByRole("heading")).toBeFocused();
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const keys = (await sent(PUBLICATIONS)).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});

test("a discard refused after one that got no answer says the first may have gone through, never that nothing changed", async ({
  page,
  context,
}) => {
  await openEntry(page, context, { discardCatalogDraft: "code=502" });
  await page.getByRole("button", { name: "Abandonner le brouillon" }).click();
  const confirm = page.getByRole("region", { name: "Brouillon version 2 · Télésahel 43TS · 43 pouces" });
  await confirm.getByRole("button", { name: "Abandonner le brouillon" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  // The same key, refused without settling it: the first stays in doubt.
  await mock(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel",
    discardCatalogDraft: "code=409, example=IDEMPOTENCY_MISMATCH",
  });
  await confirm.getByRole("button", { name: "Abandonner le brouillon" }).click();
  const problem = page.getByRole("alert").filter({ hasText: "Abandon non enregistré" });
  await expect(problem.getByRole("heading")).toBeFocused();
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const [first, second] = await sent(DISCARDS);
  expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
});
