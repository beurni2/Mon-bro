// Boutiques against the contract's mock (studio §7.1, §7.3, §14.2, §14.3, §15; cat §5; spec §18, §21,
// §32; T6, T7, T9, T13): every shop in one list, searched by name or id and filtered by state and zone,
// each boutique under its own name with its zone, paged by the API's cursor, with its empty states told
// apart, and the way back to it as it was left; an approved shop's page, with what guests see of each
// branch, its products counted, the reviews reported about it and who may act there; and one branch's
// products, by state, without a price or a quantity. A shop's verification, on the same page, is
// verification.spec.ts's.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const SHOPS = "/v1/studio/shops";
const AWA = "/boutiques/mer_maison_awa";
const PRODUCTS = `${AWA}/produits/br_maison_awa_gounghin`;
const REFRESHED = /^Dernière actualisation · 2\s+décembre à 08:40$/u;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** What Studio asked the API of one path, as its query says it. */
const asked = async (path: string) =>
  (await seenByApi())
    .filter((r) => r.path.split("?")[0] === path)
    .map((r) => Object.fromEntries(new URLSearchParams(r.path.split("?")[1] ?? "")));
const rows = (page: Page, name = "Toutes les boutiques") =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const search = (page: Page) => page.getByRole("search", { name: "Chercher dans la liste" });
const facts = (within: Locator) => within.locator(".facts > div");

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listStudioLocalities: "example=web-ouaga2000-closed", ...choices });
  await resetSeen();
}

const APPROVED = { getStudioShop: "example=web-shop-awa-approved", getStudioVerification: "example=web-awa-approved" };

test("Boutiques lists every shop: its name, where each boutique is, its state and one way in (studio §7.1)", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioShops: "example=web-shops" });
  await page.goto("/boutiques");
  await expect(title(page)).toHaveText("Boutiques");
  await standsIn(page, "Boutiques", { tab: "Boutiques" });
  await expect(page.getByText(REFRESHED)).toBeVisible();
  expect(await asked(SHOPS)).toEqual([{}]);
  expect((await seenByApi()).find((r) => r.path === SHOPS)?.bearer).toBe("mock-access-token-studio");
  await expect(page.getByRole("columnheader")).toHaveText(["Boutique", "Adresse", "État", "Dossier reçu", "Action"]);
  await expect(rows(page)).toHaveText([
    // The one boutique bears the shop's name: its zone says where it is.
    /^Boutique Issa\s*Pissy\s*Informations demandées\s*30\s+novembre à 16\s+h\s*Voir la boutique Boutique Issa, mer_boutique_issa$/u,
    // Several: each with its own zone, then how many more.
    /^Faso Ménage\s*Faso Ménage 1\s· Gounghin\s*Faso Ménage 2\s· Pissy\s*Faso Ménage 3\s· Pissy\s*et 2 autres\s*Vérifiée/u,
    /^Maison Awa\s*Boutique Awa\s· Pissy\s*Maison Awa\s· Gounghin\s*À examiner\s*2\s+décembre à 08:05\s*Examiner la boutique/u,
    /^Savonnerie Yam\s*Aucune adresse\s*Dossier incomplet\s*Pas encore envoyé\s*Voir/u,
    // One under another name than the shop's.
    /^Wend Électronique\s*Wend Dassasgho\s· Dassasgho\s*Restreinte\s*22\s+novembre à 11:15\s*Voir/u,
  ]);
  await expect(rows(page).nth(2).getByRole("link")).toHaveAttribute("href", AWA);
  // Nothing chosen: nothing to clear.
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S03-file");
});

test("words, a state and a zone go to the API, and the way back finds the list as it was left", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioShops: "example=web-shops", ...APPROVED });
  await page.goto("/boutiques");
  await search(page).getByRole("searchbox", { name: "Nom ou identifiant" }).fill("  awa ");
  const state = search(page).getByRole("combobox", { name: "État" });
  await expect(state.getByRole("option")).toHaveText([
    "Tous les états",
    "À examiner",
    "Informations demandées",
    "Vérifiée",
    "Restreinte",
    "Refusée",
    "Dossier incomplet",
  ]);
  await state.selectOption({ label: "Vérifiée" });
  const zone = search(page).getByRole("combobox", { name: "Zone" });
  await expect(zone.getByRole("option").first()).toHaveText("Toutes les zones");
  await zone.selectOption("zone_pissy");
  // A choice changes nothing until "Rechercher".
  await expect(page).toHaveURL(`${BASE}/boutiques`);
  await search(page).getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(/\/boutiques\?q=\+*awa\+*&statut=approved&zone=zone_pissy$/u);
  expect((await asked(SHOPS)).at(-1)).toEqual({ q: "awa", status: "approved", zone_id: "zone_pissy" });
  await expect(rows(page, "Boutiques trouvées")).toHaveCount(5);
  await accessible(page);
  await shoot(page, "S03-file-recherche", ["1280", "390", "320"]);

  await page.getByRole("link", { name: "Page suivante" }).click();
  await expect(page).toHaveURL(/&curseur=page-2$/u);
  expect((await asked(SHOPS)).at(-1)).toEqual({
    q: "awa",
    status: "approved",
    zone_id: "zone_pissy",
    cursor: "page-2",
  });
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute(
    "href",
    "/boutiques?q=awa&statut=approved&zone=zone_pissy",
  );
  await rows(page, "Boutiques trouvées").nth(2).getByRole("link").click();
  await expect(title(page)).toHaveText("Maison Awa");
  await standsIn(page, "Boutiques", { back: "Boutiques" });
  // A page of the shop's own leads back to the shop, which still knows where the list was.
  await page.getByRole("link", { name: /^Voir les produits de Maison Awa/u }).click();
  await expect(title(page)).toHaveText(/^Produits de Maison Awa\s· Gounghin$/u);
  await standsIn(page, "Boutiques", { back: "Boutique" });
  await wayBack(page).click();
  await expect(title(page)).toHaveText("Maison Awa");
  await wayBack(page).click();
  await expect(title(page)).toHaveText("Boutiques");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    q: "awa",
    statut: "approved",
    zone: "zone_pissy",
    curseur: "page-2",
  });
  await search(page).getByRole("link", { name: "Effacer les filtres" }).click();
  await expect(page).toHaveURL(`${BASE}/boutiques`);
  // A whole locality is a choice of its own.
  await zone.selectOption({ label: "Ouagadougou, toutes les zones" });
  await search(page).getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(/zone=localite\.loc_ouagadougou$/u);
  expect((await asked(SHOPS)).at(-1)).toEqual({ locality_id: "loc_ouagadougou" });
});

test("no shop yet, none waiting and none found are told apart (spec §22); a page emptied since leads to the first", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioShops: "example=empty" });
  await page.goto("/boutiques");
  await expect(page.getByRole("region", { name: "Aucune boutique", exact: true })).toContainText(
    "Une boutique apparaît ici dès son inscription.",
  );
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await shoot(page, "S03-file-vide", ["1280", "390"]);
  // The work list's own link, once everything is examined.
  await page.goto("/boutiques?statut=submitted");
  const none = page.getByRole("region", { name: "Aucune boutique à examiner" });
  await expect(none).toContainText("Un dossier apparaît ici dès qu’une boutique l’envoie.");
  await expect(none.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/boutiques");
  await accessible(page);
  await shoot(page, "S03-file-rien-a-examiner", ["1280", "390"]);
  await page.goto("/boutiques?q=zzz&statut=submitted");
  await expect(page.getByRole("region", { name: "Aucune boutique trouvée" })).toContainText(
    "Vérifiez les mots cherchés, ou modifiez les filtres.",
  );
  await accessible(page);
  await shoot(page, "S03-file-filtree");
  await resetSeen();
  await page.goto("/boutiques?statut=rejected&curseur=page-2");
  await expect(page).toHaveURL(`${BASE}/boutiques?statut=rejected`);
  expect(await asked(SHOPS)).toEqual([{ status: "rejected", cursor: "page-2" }, { status: "rejected" }]);
  // A cursor the API doesn't take, an old one or the other order's (the shops that wait have theirs):
  // the first page, with the same choices.
  await mock(context, { listStudioShops: "example=web-shops-bad-cursor" });
  await resetSeen();
  await page.goto("/boutiques?q=awa&statut=submitted&curseur=old-page");
  await expect(page).toHaveURL(`${BASE}/boutiques?q=awa&statut=submitted`);
  expect(await asked(SHOPS)).toEqual([
    { q: "awa", status: "submitted", cursor: "old-page" },
    { q: "awa", status: "submitted" },
  ]);
  // Refused without a cursor, the list is unavailable: never looked for again and again.
  await expect(page.getByRole("alert").filter({ hasText: "Boutiques indisponibles" })).toBeVisible();
});

test("a role without shops is refused; a list the API doesn't answer says so; without the zones, the one chosen stays", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioOverview: "example=web-finance",
    listStudioShops: "code=403, example=FORBIDDEN",
  });
  await page.goto("/boutiques");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Cet écran demande le rôle Administration ou Support.")).toBeVisible();
  await expect(page.getByText("Votre rôle est Finances. Un administrateur peut vous donner cet accès.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Boutiques" })).toHaveCount(0);
  await mock(context, { listStudioShops: "code=502" });
  await page.goto("/boutiques?q=awa");
  const panel = page.getByRole("alert").filter({ hasText: "Boutiques indisponibles" });
  await expect(panel).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(panel.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/boutiques?q=awa");
  await mock(context, { listStudioShops: "example=web-shops-awa", listStudioLocalities: "code=502" });
  await page.goto("/boutiques?zone=zone_pissy");
  await expect(rows(page, "Boutiques trouvées")).toHaveCount(1);
  await expect(search(page).getByRole("combobox", { name: "Zone" })).toHaveValue("zone_pissy");
  await page.goto("/boutiques");
  await expect(rows(page)).toHaveCount(1);
  await expect(search(page).getByRole("combobox", { name: "Zone" })).toHaveCount(0);
});

test("support opens a shop from the list as a reader: nothing there says to examine it (spec §32)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioOverview: "example=web-support", listStudioShops: "example=web-shops-awa" });
  await page.goto("/boutiques?statut=submitted");
  await expect(rows(page, "Boutiques trouvées").getByRole("link")).toHaveText(/^Voir la boutique Maison Awa/u);
});

test("an approved shop's page: each branch with its public page, products, reported reviews and team (studio §7.3)", async ({
  page,
  context,
}) => {
  await signIn(context, APPROVED);
  await page.goto(AWA);
  await expect(title(page)).toHaveText("Maison Awa");
  await expect(page.locator(".page-head .head-line")).toHaveText(/^Vérifiée\s*3 boutiques$/u);
  const activity = page.getByRole("region", { name: "Adresse, produits et équipe" });
  await expect(activity.getByRole("heading", { level: 3 })).toHaveText([
    /^Awa Dassasgho\s· Dassasgho$/u,
    /^Boutique Awa\s· Pissy$/u,
    /^Maison Awa\s· Gounghin$/u,
  ]);
  const place = (n: number) => activity.locator(".branch").nth(n);
  const [added, first, second] = [place(0), place(1), place(2)];
  // One added since the approval has no page yet: it has its own check, which waits (FQ146).
  await expect(facts(added).nth(3)).toHaveText(/^Page publique\s*Pas en ligne$/u);
  await expect(facts(added).nth(4)).toHaveText(/^Vérification de l’adresse\s*À examiner$/u);
  await expect(added.getByRole("link")).toHaveText([
    /^Voir les produits de Awa Dassasgho/u,
    /^Examiner l’adresse de Awa Dassasgho/u,
  ]);
  await expect(added.getByRole("link").last()).toHaveAttribute("href", "/boutiques/adresses/br_awa_dassasgho");
  // A branch closed to buyers still has its page; nothing sold and nobody else is said once it's in.
  await expect(facts(first)).toHaveText([
    /^Localité\s*Ouagadougou$/u,
    /^Adresse\s*Adresse fictive, Pissy$/u,
    /^Horaires\s*Aucun horaire indiqué$/u,
    /^Page publique\s*En ligne, mais affichée comme indisponible\s: zone fermée ou boutique suspendue$/u,
    /^Produits\s*Aucun$/u,
    /^Équipe\s*Le propriétaire seul$/u,
  ]);
  await expect(first.getByRole("link")).toHaveText([
    /^Voir la page publique de Boutique Awa\s· Pissy \(nouvelle fenêtre\)$/u,
    /^Voir les produits de Boutique Awa\s· Pissy$/u,
    /^Avis signalés de Boutique Awa\s· Pissy$/u,
  ]);
  await expect(facts(second).nth(4)).toHaveText(/^Page publique\s*En ligne$/u);
  await expect(facts(second).nth(5)).toHaveText(/^Produits\s*14 actifs, 2 en pause$/u);
  // The role, the number's last two digits, what the role lets them do, and what isn't for good.
  await expect(second.locator(".member")).toHaveText([
    /^Responsable\s· \+226\s••\s••\s••\s31\s*Répondre aux recherches, confirmer les Prix du Jour, publier des Plans d’offre, gérer le stock et gérer la boutique$/u,
    /^Caisse\s· \+226\s••\s••\s••\s52\s*Confirmer les retraits\s*Invitation en attente\s*Accès jusqu’au 31\s+janvier\s+2027 à 18\s+h$/u,
  ]);
  const open = second.getByRole("link", { name: /^Voir la page publique/u });
  await expect(open).toHaveAttribute("href", "https://site.monbro.test/boutique/pub_maison_awa");
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  await expect(second.getByRole("link", { name: /^Voir les produits/u })).toHaveAttribute("href", PRODUCTS);
  await expect(second.getByRole("link", { name: /^Avis signalés/u })).toHaveAttribute(
    "href",
    "/assistance/signalements/avis?etat=tous&boutique=br_maison_awa_gounghin",
  );
  // What was checked is closed once Studio has decided, and still there to read.
  const checked = page.locator("summary").filter({ hasText: "Photos et pièces" });
  await expect(page.getByRole("heading", { name: "Pièce d’identité" })).toBeHidden();
  await checked.click();
  await expect(page.getByRole("heading", { name: "Pièce d’identité" })).toBeVisible();
  await expect(page.locator("summary").filter({ hasText: "Consulter la pièce" })).toHaveCount(2);
  // What was checked with the file, without the address added since.
  await expect(page.locator(".checks > li").filter({ hasText: "Photo de la façade" })).toHaveText([
    /Boutique Awa\s· Pissy/u,
    /Maison Awa\s· Gounghin/u,
  ]);
  await checked.click();
  // No whole number, whoever it belongs to (T13).
  expect(await page.locator("body").innerText()).not.toMatch(/(?:\d[\s.\u00a0\u202f-]?){8,}/u);
  await accessible(page);
  await shoot(page, "S03-boutique-verifiee");
});

test("a branch's products: each with its condition, its state, its stock as the shop says it and when, by state and page (cat §5)", async ({
  page,
  context,
}) => {
  await signIn(context, { ...APPROVED, listStudioBranchProducts: "example=web-branch-products" });
  const API = "/v1/studio/branches/br_maison_awa_gounghin/products";
  await page.goto(`${PRODUCTS}?statut=approved`);
  await expect(title(page)).toHaveText(/^Produits de Maison Awa\s· Gounghin$/u);
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 10:20$/u)).toBeVisible();
  expect(await asked(API)).toEqual([{}]);
  await expect(page.getByRole("columnheader")).toHaveText([
    "Produit",
    "Neuf ou d’occasion",
    "État",
    "Disponibilité",
    "Confirmé par la boutique",
    "Action",
  ]);
  const listed = rows(page, "Produits de la boutique");
  await expect(listed).toHaveText([
    /^Écranor 43EX1\s· 43 pouces\s*Neuf\s*Actif\s*Disponible\s*2\s+décembre à 07:30\s*Voir Écranor/u,
    /^Radio Tamani R2\s*Neuf\s*Retiré\s*Archivé au catalogue\s*Inconnue/u,
    /^Réfrigérateur FroidFaso F120\s· 120 litres\s*Neuf\s*En pause\s*Indisponible\s*30\s+novembre à 10\s+h/u,
    /^Télésahel 32TS2\s· 32 pouces\s*D’occasion\s*Actif\s*Inconnue/u,
  ]);
  await expect(listed.first().getByRole("link")).toHaveAttribute("href", "/catalogue/produits/var_ecranor_43");
  await accessible(page);
  await shoot(page, "S03-produits-boutique");

  // The state chosen goes to the API, and where the list of shops was stays in the address.
  const filters = page.getByRole("form", { name: "Filtrer la liste" });
  await filters.getByRole("combobox", { name: "État" }).selectOption({ label: "En pause" });
  await filters.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}${PRODUCTS}?statut=approved&etat=paused`);
  expect((await asked(API)).at(-1)).toEqual({ state: "paused" });
  await page.getByRole("link", { name: "Page suivante" }).click();
  await expect(page).toHaveURL(`${BASE}${PRODUCTS}?statut=approved&etat=paused&page=page-2`);
  expect((await asked(API)).at(-1)).toEqual({ state: "paused", cursor: "page-2" });
  await expect(wayBack(page)).toHaveAttribute("href", `${AWA}?statut=approved`);
  await filters.getByRole("link", { name: "Effacer les filtres" }).click();
  await expect(page).toHaveURL(`${BASE}${PRODUCTS}?statut=approved`);

  await mock(context, { ...APPROVED, listStudioBranchProducts: "example=empty" });
  await page.reload();
  await expect(page.getByRole("region", { name: "Aucun produit" })).toContainText(
    "Les produits que la boutique vend apparaissent ici dès qu’elle les ajoute.",
  );
  await shoot(page, "S03-produits-aucun", ["1280", "390"]);
  await page.goto(`${PRODUCTS}?etat=removed`);
  await expect(page.getByRole("region", { name: "Aucun produit trouvé" }).getByRole("link")).toHaveAttribute(
    "href",
    PRODUCTS,
  );
  await page.goto(`${PRODUCTS}?etat=removed&page=page-2`);
  await expect(page).toHaveURL(`${BASE}${PRODUCTS}?etat=removed`);
  // A page's cursor the API no longer takes: the first page, in the same state.
  await mock(context, { ...APPROVED, listStudioBranchProducts: "example=web-branch-products-bad-cursor" });
  await resetSeen();
  await page.goto(`${PRODUCTS}?statut=approved&etat=removed&page=old-page`);
  await expect(page).toHaveURL(`${BASE}${PRODUCTS}?statut=approved&etat=removed`);
  expect(await asked(API)).toEqual([{ state: "removed", cursor: "old-page" }, { state: "removed" }]);
});

test("support reads a branch's products without the way to the catalog; another shop's branch is missing (T7)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    ...APPROVED,
    getStudioOverview: "example=web-support",
    listStudioBranchProducts: "example=web-branch-products",
  });
  await page.goto(PRODUCTS);
  await expect(rows(page, "Produits de la boutique")).toHaveCount(4);
  await expect(page.getByRole("table").getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("columnheader")).toHaveCount(5);
  // The API would answer for any branch: the page shows only the shop's own.
  await page.goto(`${AWA}/produits/br_boutique_issa`);
  await expect(title(page)).toHaveText("Boutique introuvable");
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(wayBack(page)).toHaveAttribute("href", AWA);
  await mock(context, { ...APPROVED, listStudioBranchProducts: "code=502" });
  await page.goto(`${PRODUCTS}?etat=paused`);
  const panel = page.getByRole("alert").filter({ hasText: "Produits indisponibles" });
  await expect(panel).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(panel.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${PRODUCTS}?etat=paused`);
  await mock(context, {
    getStudioShop: "code=403, example=FORBIDDEN",
    listStudioBranchProducts: "code=403, example=FORBIDDEN",
  });
  await page.goto(PRODUCTS);
  await expect(title(page)).toHaveText("Accès refusé");
});
