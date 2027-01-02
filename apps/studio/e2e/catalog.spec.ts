// S02's catalogue against the contract's mock (spec §6, §19, §24, §26; ux §19, §27; T1, T22, T54,
// T59; FQ33): a Stage 1 proposal (F33) as the API answered it before slice 2d, without its version,
// which Studio can't decide (the queue, submissions v2's reads and slice 4b's decisions are
// e2e/submissions.spec.ts's and e2e/decisions.spec.ts's), the merge of a duplicate variant (studio
// §6.3, §14.1), blocked, out of date and made, and the refused state, with what Studio's server sent
// the API: each merge's body, and its Idempotency-Key kept across a retry.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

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
  studioSession,
  wayBack,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MERGES = "/v1/studio/variant-merges";
const PREVIEWS = "/v1/studio/variant-merge-previews";
const BOTH = "/catalogue/fusion?doublon=var_smart_tv_43_doublon&cible=var_smart_tv_43";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

async function openProposal(
  page: Page,
  context: BrowserContext,
  choices: Readonly<Record<string, string>> = {},
  path = "/catalogue/cpr_riz_5kg",
): Promise<void> {
  await signIn(context, choices);
  await page.goto(path);
  await expect(title(page)).toHaveText("Proposition de produit");
}

async function openMerge(page: Page, context: BrowserContext, choices: Readonly<Record<string, string>> = {}) {
  await signIn(context, { getVariant: "example=web-tv-pair", ...choices });
  await page.goto(BOTH);
  await expect(title(page)).toHaveText("Fusionner deux produits");
}

test("a proposal without its version shows the product, the missing photo and the close products, and offers no decision (F33)", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await expect(page.locator(".page-head")).toHaveText(
    /^Proposition de produit\s*À examiner\s*Alimentation Wend · Pissy/u,
  );
  await expect(page.getByRole("region", { name: "Riz parfumé" }).locator(".facts > div")).toHaveText([
    /^Catégorie\s*Alimentation$/u,
    /^Marque\s*Marque du Marché$/u,
    /^Conditionnement\s*Sac de 5\s+kg$/u,
    /^Reçue\s*1er\s+décembre à 16:05$/u,
    /^Ajout à ses produits demandé\s*Non\s: la boutique choisira dans Produits, dans Espace Pro\.$/u,
    /^Identifiant\s*cpr_riz_5kg$/u,
  ]);
  await expect(page.getByRole("region", { name: "Photo fournie par la boutique · référence seulement" })).toContainText(
    "La boutique n’a pas joint de photo.",
  );
  await expect(page.getByRole("region", { name: "Produits proches du catalogue" }).getByRole("link")).toHaveText([
    "Riz parfumé · Marque du Marché · sac de 25 kg",
  ]);
  // The contract's Stage 1 example predates slice 2d's version, which a decision sends back in
  // If-Match: nothing to decide from this read.
  await expect(page.getByRole("region", { name: "Décision", exact: true })).toContainText(
    "Cette proposition n’a pas pu être lue en entier. Rechargez la page avant de décider.",
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Catalogue", exact: true })).toHaveAttribute("aria-current", "true");
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue");
  await accessible(page);
  await shoot(page, "S02-proposition-sans-version", ["1280", "390"]);
});

test("a proposal's note and photos: links to the public derivatives, opened in a new window", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { getStudioCatalogProposal: "example=web-proposal-tv" }, "/catalogue/cpr_tv_43");
  await expect(page.locator(".facts > div").filter({ hasText: "Note de la boutique" })).toContainText(
    "Même modèle que la Smart TV, carton neuf.",
  );
  await expect(page.locator(".facts > div").filter({ hasText: "Écran" })).toHaveText(/^Écran\s*43 pouces$/u);
  const links = page
    .getByRole("region", { name: "Photo fournie par la boutique · référence seulement" })
    .getByRole("link");
  await expect(links).toHaveText(["Ouvrir la photo 1 (nouvelle fenêtre)", "Ouvrir la photo 2 (nouvelle fenêtre)"]);
  await expect(links.first()).toHaveAttribute(
    "href",
    "https://storage.example.invalid/object/public/photos/pho_tv_43_face.jpg",
  );
  await expect(links.first()).toHaveAttribute("target", "_blank");
  await expect(links.first()).toHaveAttribute("rel", "noopener noreferrer");
  // Studio loads no image from another origin (src/headers.ts): the photos stay links.
  await expect(page.locator('img[src*="storage.example.invalid"]')).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-proposition-photos", ["1280", "390"]);
});

test("a decided proposal shows its decision and the reason the shop reads, with no decision left to take", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { getStudioCatalogProposal: "example=rejected" });
  await expect(page.getByRole("region", { name: "Décision", exact: true })).toHaveText(
    /^Décision\s*Refusée\s*Décidée\s*2\s+décembre à 08:40\s*Motif lu par la boutique\s*Le format n’est pas précisé sur l’emballage\. Ajouter une photo de l’étiquette\.$/u,
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-proposition-refusee", ["1280", "390"]);
});

test("a proposal the API doesn't show, or an id Studio wouldn't send, is missing; an unanswered one says so", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogProposal: "code=404, example=NOT_FOUND" });
  await page.goto("/catalogue/cpr_autre_boutique");
  await expect(title(page)).toHaveText("Proposition introuvable");
  await expect(page.getByText("Cette proposition n’existe pas ou n’est plus accessible.")).toBeVisible();
  await resetSeen();
  await page.goto("/catalogue/..%2Fstudio");
  await expect(title(page)).toHaveText("Proposition introuvable");
  expect(await sent("/v1/studio/catalog-proposals/..%2Fstudio")).toEqual([]);
  await mock(context, { getStudioCatalogProposal: "code=502" });
  await page.goto("/catalogue/cpr_riz_5kg");
  await expect(page.getByRole("alert").filter({ hasText: "Proposition indisponible" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/catalogue/cpr_riz_5kg");
});

test("a merge starts by choosing the duplicate, then the product kept, with the catalog's search", async ({
  page,
  context,
}) => {
  await signIn(context, { getVariant: "example=web-tv-pair", listStudioCatalog: "example=web-tv-search" });
  await page.goto("/catalogue/fusion");
  await expect(title(page)).toHaveText("Choisir le doublon");
  await expect(page.getByText("Le doublon est archivé et renvoie vers le produit gardé.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Prévisualiser la fusion" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", "/catalogue/produits");
  await accessible(page);
  await shoot(page, "S02-fusion-doublon", ["1280", "390"]);
  await page.getByRole("searchbox", { name: "Chercher un produit" }).fill("tv 43");
  await expect(page).toHaveURL(/\/catalogue\/fusion\?q=tv\+43$/u);
  const results = page.getByRole("region", { name: "Résultats pour « tv 43 »" }).getByRole("listitem");
  await expect(results).toHaveCount(2);
  await expect(results.first()).toContainText(/À l’unité\s+· Écran\s+: 43 pouces/u);
  // Among Studio's published variants alone: a family, a draft or an archived one is never merged.
  expect(new URLSearchParams((await sent("/v1/studio/catalog-entries"))[0]?.path.split("?")[1]).toString()).toBe(
    "q=tv+43&kind=variant&state=published&limit=100",
  );
  await page.getByRole("link", { name: "Choisir comme doublon TV intelligente 43 pouces" }).click();
  await expect(page).toHaveURL(/doublon=var_smart_tv_43_doublon/u);
  await expect(title(page)).toHaveText("Choisir le produit à garder");
  await expect(fact(page, "Doublon")).toHaveText(
    /^TV intelligente 43 pouces\s*À l’unité\s+· Écran\s+: 43 pouces\s*Changer Doublon$/u,
  );
  await page.getByRole("searchbox", { name: "Chercher un produit" }).fill("tv 43");
  // The duplicate isn't offered as the product kept.
  await expect(page.getByRole("link", { name: /^Garder ce produit/u })).toHaveCount(1);
  await page.getByRole("link", { name: "Garder ce produit Smart TV 43 pouces" }).click();
  await expect(title(page)).toHaveText("Fusionner deux produits");
  await expect(fact(page, "Produit gardé")).toContainText("Smart TV 43 pouces");
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  // Either can be chosen again; a merge given up goes back to the duplicate's page.
  await expect(page.getByRole("link", { name: "Changer Doublon" })).toHaveAttribute("href", "/catalogue/fusion");
  await expect(page.getByRole("link", { name: "Changer Produit gardé" })).toHaveAttribute(
    "href",
    "/catalogue/fusion?doublon=var_smart_tv_43_doublon",
  );
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_smart_tv_43_doublon",
  );
  await expect(page.getByRole("button", { name: "Prévisualiser la fusion" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-fusion-choix");
});

test("a duplicate followed in Le Prix du Jour leaves it with the merge, and the preview counts what ends (cat §9.3)", async ({
  page,
  context,
}) => {
  await openMerge(page, context, { previewVariantMerge: "example=web-merge-followed" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  const daily = page.getByRole("region", { name: "Le Prix du Jour" });
  await expect(daily.locator("dt")).toHaveText([
    "Prix confirmés en cours",
    "Demandes de prix ouvertes",
    "Alertes de prix actives",
  ]);
  await expect(daily.locator("dd")).toHaveText(["2", "1", "3"]);
  await expect(daily).toContainText(
    "Le doublon n’est plus suivi, et ses prix ne s’affichent plus. Les boutiques donnent le leur sur le produit gardé, sauf si sa fiche est incomplète ou si Studio en a arrêté le suivi.",
  );
  await expect(daily).toContainText(
    "Ce que les acheteurs ont demandé passe au produit gardé s’il est suivi, et reste suspendu tant qu’il ne l’est pas.",
  );
  await accessible(page);
  await shoot(page, "S02-fusion-suivi");
  // Before the API counts any of them, no empty list, and nothing said of what doesn't exist.
  await openMerge(page, context, { previewVariantMerge: "example=web-merge-followed-uncounted" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(daily).toContainText("Le doublon n’est plus suivi, et ses prix ne s’affichent plus.");
  await expect(daily.locator("dl")).toHaveCount(0);
  await expect(daily).not.toContainText("acheteurs");
});

test("the merge's search says when more match, what it reads when nothing does, and when the API refuses it", async ({
  page,
  context,
}) => {
  await signIn(context, { getVariant: "example=web-tv-pair", listStudioCatalog: "example=web-tv-search-more" });
  await page.goto("/catalogue/fusion?q=tv");
  await expect(page.getByText("D’autres produits correspondent")).toBeVisible();
  await mock(context, { getVariant: "example=web-tv-pair", listStudioCatalog: "example=web-tv-search" });
  await page.goto("/catalogue/fusion?q=tv");
  await expect(page.getByRole("region", { name: "Résultats pour « tv »" })).toBeVisible();
  await expect(page.getByText("D’autres produits correspondent")).toHaveCount(0);
  // Nothing found: what the search reads, since a pack's size isn't in it yet; heard too.
  await mock(context, { listStudioCatalog: "example=nothing" });
  await page.getByRole("searchbox").fill("riz 25kg");
  await expect(page.getByRole("status").filter({ hasText: "Aucun produit actif" })).toHaveText(
    /^Aucun produit actif ne correspond à «\sriz 25kg\s»\. Cherchez par son nom, sa marque, sa référence ou son code-barres\.$/u,
  );
  await expect(page).toHaveURL(/\/catalogue\/fusion\?q=riz\+25kg$/u);
  await mock(context, { listStudioCatalog: "example=web-catalog-forbidden" });
  await page.goto("/catalogue/fusion?q=tv");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.locator("main")).toContainText("req_web_catalog_forbidden");
  // The session the API no longer takes ends there, instead of a search that never answers.
  await mock(context, { listStudioCatalog: "code=401, example=UNAUTHENTICATED" });
  await page.goto("/catalogue/fusion?q=tv");
  await expect(page).toHaveURL(/\/connexion/u);
});

test("a preview shows what the merge moves, and the merge goes out only with the three checks and a reason", async ({
  page,
  context,
}) => {
  await openMerge(page, context, { mergeVariants: "example=web-merged" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(title(page)).toHaveText("Vérifier la fusion");
  const [asked] = await sent(PREVIEWS);
  expect(asked?.fields).toEqual({ source_variant_id: "var_smart_tv_43_doublon", target_variant_id: "var_smart_tv_43" });
  // Two duplicates may bear one name: each with its id.
  await expect(fact(page, "Doublon")).toHaveText("TV intelligente 43 poucesvar_smart_tv_43_doublon");
  await expect(fact(page, "Produit gardé")).toHaveText("Smart TV 43 poucesvar_smart_tv_43");
  await expect(page.getByText("Une fusion ne peut pas être annulée.")).toBeVisible();
  const moved = page.getByRole("region", { name: "Ce que la fusion déplace" });
  await expect(moved).toContainText(/Boutiques qui stockent le doublon\s*1/u);
  await expect(moved).toContainText(/Unités en stock\s*2/u);
  await expect(moved).toContainText(/Mises en vente par les boutiques, y compris celles en pause\s*1/u);
  await expect(page.getByRole("region", { name: "Ce que la fusion retire" })).toHaveCount(0);
  const open = page.getByRole("region", { name: "Ce qui est encore ouvert" });
  await expect(open.locator("dd")).toHaveText(["1", "1"]);
  await expect(open.locator("p")).toHaveText([
    "Les demandes continuent avec le produit gardé.",
    "Une offre continue si sa mise en vente est déplacée et si le produit gardé répond à la demande. Sinon, elle prend fin.",
  ]);
  await expect(page.locator("fieldset .notice")).toHaveCount(0);
  await expect(page.getByText(/^Aperçu valable encore \d+\s+min/u)).toBeVisible();
  const merge = page.getByRole("button", { name: "Fusionner les produits" });
  await expect(merge).toBeDisabled();
  const reason = page.getByRole("textbox", { name: "Motif" });
  await reason.fill("Même téléviseur, même emballage.");
  await reason.blur();
  await expect(page.getByText("Cochez les trois contrôles avant de fusionner.")).toBeVisible();
  await page.getByRole("checkbox", { name: "Même marque" }).check();
  await confirmedBy(page, merge, "Ben · Administration · prise d’effet à la confirmation");
  await accessible(page);
  await shoot(page, "S02-fusion-apercu");
  await page.getByRole("checkbox", { name: "Même produit exact" }).check();
  await page.getByRole("checkbox", { name: "Même conditionnement" }).check();
  await merge.click();
  await expect(title(page)).toHaveText("Fusion faite");
  await expect(page.locator(".facts dt")).toHaveText([
    "Doublon",
    "Produit gardé",
    "Mouvements de stock enregistrés",
    "Fusionné",
    "Par",
    "Motif",
  ]);
  await expect(fact(page, "Mouvements de stock enregistrés")).toHaveText("2");
  await expect(fact(page, "Fusionné")).toHaveText(/^2\s+décembre à 08:41$/u);
  await expect(fact(page, "Par")).toHaveText("Ben");
  await expect(fact(page, "Motif")).toHaveText("Même téléviseur, même emballage.");
  await expect(page.getByRole("link", { name: "Ouvrir le produit gardé" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_smart_tv_43",
  );
  const [request] = await sent(MERGES);
  expect(request?.fields).toEqual({ preview_id: "vmp_tv_duplicate", reason: "Même téléviseur, même emballage." });
  expect(request?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S02-fusion-faite");
});

test("a merge counts the duplicate's Plans d'achat, which go on for the product kept", async ({ page, context }) => {
  await openMerge(page, context, { previewVariantMerge: "example=tv_wanted" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  const open = page.getByRole("region", { name: "Ce qui est encore ouvert" });
  await expect(open.locator("dt")).toHaveText(["Demandes ouvertes", "Offres ouvertes", "Plans d’achat en cours"]);
  await expect(open.locator("dd")).toHaveText(["1", "1", "1"]);
  await expect(open.locator("p").last()).toHaveText("Un Plan d’achat continue avec le produit gardé.");
  await accessible(page);
  await shoot(page, "S02-fusion-plans-achat", ["1280", "390"]);
});

test("a merge that removes registrations counts them apart from those it moves, and says why (T65)", async ({
  page,
  context,
}) => {
  await openMerge(page, context, { previewVariantMerge: "example=web-merge-removes" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(page.getByRole("region", { name: "Ce que la fusion déplace" })).toContainText(
    /Mises en vente par les boutiques, y compris celles en pause\s*2/u,
  );
  await expect(page.getByRole("region", { name: "Ce que la fusion retire" }).getByRole("listitem")).toHaveText([
    /^1 mise en vente\s: le produit gardé n’accepte pas son état \(neuf ou occasion\)\. La boutique ne le vendra plus dans cet état\.$/u,
    /^2 mises en vente\s: leurs boutiques ont déjà le produit gardé, qui reste en vente ou en pause comme avant\.$/u,
  ]);
  await expect(page.getByRole("region", { name: "Ce qui est encore ouvert" }).locator("dd")).toHaveText(["2", "3"]);
  await accessible(page);
  await shoot(page, "S02-fusion-retire");

  // The other counts' words; and with nothing removed, no such section.
  await openMerge(page, context, { previewVariantMerge: "example=web-merge-removes-one" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(page.getByRole("region", { name: "Ce que la fusion retire" }).getByRole("listitem")).toHaveText([
    /^2 mises en vente\s: le produit gardé n’accepte pas leur état \(neuf ou occasion\)\. Les boutiques ne le vendront plus dans cet état\.$/u,
    /^1 mise en vente\s: sa boutique a déjà le produit gardé, qui reste en vente ou en pause comme avant\.$/u,
  ]);
  await openMerge(page, context, { previewVariantMerge: "example=web-merge-followed" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(page.getByRole("region", { name: "Ce que la fusion déplace" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Ce que la fusion retire" })).toHaveCount(0);
});

test("two products that aren't the same say how they differ, beside the checks", async ({ page, context }) => {
  await openMerge(page, context, { getVariant: "example=web-merge-unlike-pair" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  const checks = page.getByRole("group", { name: "À vérifier" });
  await expect(checks).toHaveAccessibleDescription(/^Ces deux produits ne sont pas dans la même catégorie\./u);
  await expect(checks.locator(".notice")).toHaveText([
    "Ces deux produits ne sont pas dans la même catégorie.",
    /^Ces deux produits n’ont pas la même marque\s: «\sMarque du Marché\s» et «\sMarque Écran\s»\.$/u,
    /^Ces deux produits n’ont pas le même conditionnement\s: «\ssac de 25\s+kg\s» et «\sÀ l’unité\s»\.$/u,
  ]);
  await accessible(page);
  await shoot(page, "S02-fusion-differences");

  // Two sizes of one product: the size alone says it.
  await openMerge(page, context, { getVariant: "example=web-merge-two-sizes" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(checks.locator(".notice")).toHaveText([
    /^«\sÉcran\s» n’est pas pareil\s: «\s55 pouces\s» et «\s43 pouces\s»\.$/u,
  ]);
});

const UNFIT =
  "Le produit gardé n’accepte pas l’état de certaines unités (neuf ou occasion), ou une boutique en aurait trop. Ajoutez cet état à sa fiche, ou gardez un autre produit.";

test("units the product kept can't take stop the merge, and the page says why", async ({ page, context }) => {
  await openMerge(page, context, { previewVariantMerge: "example=web-merge-unfit" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  const problem = page.getByRole("alert", { name: "Aperçu indisponible" });
  await expect(problem.locator("p")).toHaveText([UNFIT, "Rien n’a été fusionné."]);
  await expect(problem.getByRole("heading")).toBeFocused();
  expect(await sent(MERGES)).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-fusion-unites-refusees", ["1280", "390"]);

  // Refused at the merge, then at the new preview: the out-of-date view says once that nothing was merged.
  await openMerge(page, context, { mergeVariants: "code=409, example=PREVIEW_STALE" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  for (const check of ["Même marque", "Même produit exact", "Même conditionnement"]) {
    await page.getByRole("checkbox", { name: check }).check();
  }
  await page.getByRole("textbox", { name: "Motif" }).fill("Même téléviseur.");
  await page.getByRole("button", { name: "Fusionner les produits" }).click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  await mock(context, { getVariant: "example=web-tv-pair", previewVariantMerge: "example=web-merge-unfit" });
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(problem.locator("p")).toHaveText([UNFIT]);
  await expect(page.getByText("Rien n’a été fusionné.")).toHaveCount(1);
});

test("a merge waits while units of the duplicate are reserved or pooled", async ({ page, context }) => {
  await openMerge(page, context, { previewVariantMerge: "code=409, example=UNITS_COMMITTED" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(title(page)).toHaveText("Fusion bloquée");
  await expect(
    page.getByText(
      "Des unités du doublon sont réservées ou allouées à un Plan d’offre. La fusion doit attendre leur résolution.",
    ),
  ).toBeVisible();
  await expect(page.getByText("Rien n’a été fusionné.")).toBeVisible();
  // One way on: the duplicate's page, where its units are resolved from.
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir au doublon" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_smart_tv_43_doublon",
  );
  expect(await sent(MERGES)).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-fusion-bloquee");
});

test("a preview the API no longer takes is out of date, nothing merged, and a new one keeps the reason", async ({
  page,
  context,
}) => {
  await openMerge(page, context, { mergeVariants: "code=409, example=PREVIEW_STALE" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  for (const check of ["Même marque", "Même produit exact", "Même conditionnement"]) {
    await page.getByRole("checkbox", { name: check }).check();
  }
  await page.getByRole("textbox", { name: "Motif" }).fill("Même téléviseur.");
  await page.getByRole("button", { name: "Fusionner les produits" }).click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  await expect(actions(page)).toContainText("Rien n’a été fusionné.");
  // What the merge moves is still told whole.
  await expect(page.getByRole("region", { name: "Ce que la fusion déplace" }).locator("dt")).toHaveCount(4);
  await expect(actions(page)).toContainText(/Dernier aperçu\s· 2\s+décembre à 08:\d\d/u);
  await expect(fact(actions(page), "Motif gardé")).toHaveText("Même téléviseur.");
  await expect(actions(page).getByRole("button")).toHaveText(["Prévisualiser à nouveau", "Revenir au choix"]);
  await accessible(page);
  await shoot(page, "S02-fusion-perimee");
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(title(page)).toHaveText("Vérifier la fusion");
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Même téléviseur.");
  await expect(page.getByRole("checkbox", { name: "Même marque" })).not.toBeChecked();
  expect(await sent(PREVIEWS)).toHaveLength(2);
});

test("a preview's time runs on the API's clock, and the page shows it out of date when it runs out (T1)", async ({
  page,
  context,
}) => {
  await openMerge(page, context, { previewVariantMerge: "example=web-merge-soon" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(page.getByText(/^Aperçu valable encore [123]\s+s$/u)).toBeVisible();
  await page.getByRole("textbox", { name: "Motif" }).fill("Même téléviseur.");
  await expect(title(page)).toHaveText("Aperçu périmé", { timeout: 6000 });
  await expect(title(page)).toBeFocused();
  await expect(actions(page)).toContainText("Rien n’a été fusionné.");
  // The new preview is asked from the page's own out-of-date step, with the reason typed. While it
  // runs (held here for a moment), the page stays out of date: it never says a merge is on its
  // way; the new preview takes the focus.
  await mock(context, { getVariant: "example=web-tv-pair" });
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/catalogue/fusion",
    async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    },
  );
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toBeDisabled();
  await expect(title(page)).toHaveText("Aperçu périmé");
  await expect(page.getByText("Fusion en cours…")).toHaveCount(0);
  release();
  await expect(title(page)).toHaveText("Vérifier la fusion");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Même téléviseur.");
  await expect(page.getByText(/^Aperçu valable encore \d+\s+min/u)).toBeVisible();
  expect(await sent(PREVIEWS)).toHaveLength(2);
  expect(await sent(MERGES)).toEqual([]);
});

test("a merge that got no answer may have been made: its retry sends the same key (T54)", async ({ page, context }) => {
  await openMerge(page, context, { mergeVariants: "code=502" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  for (const check of ["Même marque", "Même produit exact", "Même conditionnement"]) {
    await page.getByRole("checkbox", { name: check }).check();
  }
  await page.getByRole("textbox", { name: "Motif" }).fill("Même téléviseur.");
  const merge = page.getByRole("button", { name: "Fusionner les produits" });
  await merge.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText("la fusion a peut-être été faite");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(page.getByRole("checkbox", { name: "Même conditionnement" })).toBeChecked();
  await merge.click();
  await expect.poll(async () => (await sent(MERGES)).length).toBe(2);
  const keys = (await sent(MERGES)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  await shoot(page, "S02-fusion-sans-reponse", ["1280", "390"]);
  // The reason edited, a new key: an out-of-date answer to it can't say the first went nowhere.
  await mock(context, { getVariant: "example=web-tv-pair", mergeVariants: "code=409, example=PREVIEW_STALE" });
  await page.getByRole("textbox", { name: "Motif" }).fill("Même téléviseur, même boîte.");
  await merge.click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  await expect(actions(page)).toContainText(
    "la fusion a peut-être été faite. Vérifiez le doublon avant de recommencer.",
  );
  await expect(actions(page)).not.toContainText("Rien n’a été fusionné.");
});

test("support is refused the merge before choosing anything; a duplicate chosen twice is said to be the same", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioOverview: "example=web-support" });
  await page.goto("/catalogue/fusion");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Cet écran est réservé aux administrateurs.")).toBeVisible();
  await expect(page.getByText(/^Référence /u)).toHaveCount(0);
  await mock(context, { getVariant: "example=web-tv-pair" });
  await page.goto("/catalogue/fusion?doublon=var_smart_tv_43&cible=var_smart_tv_43");
  await expect(page.getByText("Choisissez deux produits différents.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Prévisualiser la fusion" })).toHaveCount(0);
});

test("a merge refused after one that got no answer says the first may have been made, never that nothing changed", async ({
  page,
  context,
}) => {
  await openMerge(page, context, { mergeVariants: "code=502" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  for (const check of ["Même marque", "Même produit exact", "Même conditionnement"]) {
    await page.getByRole("checkbox", { name: check }).check();
  }
  const reason = page.getByRole("textbox", { name: "Motif" });
  await reason.fill("Même téléviseur.");
  const merge = page.getByRole("button", { name: "Fusionner les produits" });
  await merge.click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, { getVariant: "example=web-tv-pair", mergeVariants: "code=422, example=INVALID_REQUEST" });
  await reason.fill("Même téléviseur, même boîte.");
  await merge.click();
  await notTaken(
    page,
    "Un envoi précédent est resté sans réponse\u00a0: la fusion a peut-être été faite. Vérifiez le doublon avant de recommencer.",
  );
  const keys = (await sent(MERGES)).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});
