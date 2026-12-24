// S02's proposals against the contract's mock (studio §6.2, §12 FS-02; cat §6.1 to §6.3; FQ54, FQ55,
// FQ79; T7, T9, T13, T14, T71): the list of shops' proposals and buyers' suggestions, which opens on
// what waits for Studio, a row each, filtered by state and by who sent it and paged by the API's
// cursor, with its two empty states, and the way back to it as it was left; a shop's proposal as
// Studio reads it: the product as the shop's answer corrected it and as sent, its photo a link to
// private evidence, the registration it asked for, the exchanges and the other submissions of the
// same product, waiting for the shop, withdrawn, and decided with the registration as the API answered
// it; a buyer's suggestion, whose buyer is never named. The decisions are e2e/decisions.spec.ts's and
// e2e/suggestion-decisions.spec.ts's.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  menu,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";
import { PLANTED_BUYER } from "./submission-fixtures.ts";

/** "Dernière actualisation · 9 décembre à 01:25": the mock's Date header is the real clock. */
const REFRESHED = /^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u;
const QUEUE = "/v1/studio/catalog-submissions";
const TV = { listCategories: "example=web-categories-tv" } as const;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const rows = (page: Page, name = "Propositions à examiner") =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const filters = (page: Page) => page.getByRole("form", { name: "Filtrer la liste" });
/** What the page says of the product: its facts, a label and its value each. */
const facts = (page: Page, product: string) => page.getByRole("region", { name: product }).locator(".facts > div");
const badge = (page: Page) => page.locator(".page-head .badge");
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const decision = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });

/** Nothing of a buyer reaches a page, in its HTML or its server components' payload (T9, T13): the
 * fixtures plant Debby's name and number in fields the contract doesn't name. */
async function noBuyer(page: Page): Promise<void> {
  const html = await page.content();
  for (const planted of [PLANTED_BUYER.display_name, PLANTED_BUYER.phone, PLANTED_BUYER.phone.slice(1)]) {
    expect(html).not.toContain(planted);
  }
}
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const asked = async () =>
  (await sent(QUEUE)).map((r) => Object.fromEntries(new URLSearchParams(r.path.split("?")[1] ?? "")));

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

async function openProposal(
  page: Page,
  context: BrowserContext,
  example: string,
  path = "/catalogue/cpr_telesahel_43ts",
) {
  await signIn(context, { getStudioCatalogProposal: `example=${example}`, ...TV });
  await page.goto(path);
  await expect(title(page)).toHaveText("Proposition de produit");
}

async function openSuggestion(
  page: Page,
  context: BrowserContext,
  example?: string,
  path = "/catalogue/suggestions/csg_telesahel_43ts",
) {
  await signIn(context, {
    ...(example === undefined ? {} : { getStudioCatalogSuggestion: `example=${example}` }),
    ...TV,
  });
  await page.goto(path);
  await expect(title(page)).toHaveText("Suggestion de produit");
}

test("S02 / Propositions opens on what waits for Studio: a row each, the buyer never named", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto("/catalogue");
  await expect(title(page)).toHaveText("Propositions");
  await standsIn(page, "Catalogue", { tab: "Propositions" });
  await expect(page.getByText(REFRESHED)).toBeVisible();
  expect(await asked()).toEqual([{ status: "submitted" }]);
  expect((await sent(QUEUE)).at(-1)?.bearer).toBe("mock-access-token-studio");
  // A row says the product, who sent it, its state and when (studio §6.2), then one way in.
  await expect(rows(page)).toHaveText([
    /^Smart TV 43 pouces\s*2 envois du même produit\s*Maison Awa · Gounghin\s*À examiner\s*1er\s+décembre à 15\s+h\s*Examiner la proposition cpr_telesahel_43ts, Smart TV 43 pouces$/u,
    /^Télévision Télésahel 43 pouces\s*2 envois du même produit\s*Un acheteur\s*À examiner\s*1er\s+décembre à 19\s+h\s*Examiner la proposition csg_telesahel_43ts, Télévision Télésahel 43 pouces$/u,
  ]);
  await expect(rows(page).nth(0).getByRole("link")).toHaveAttribute("href", "/catalogue/cpr_telesahel_43ts");
  await expect(rows(page).nth(1).getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue/suggestions/csg_telesahel_43ts",
  );
  await expect(filters(page).getByRole("combobox", { name: "État" }).getByRole("option")).toHaveText([
    "À examiner",
    "Informations demandées",
    "Ajoutée au catalogue",
    "Déjà au catalogue",
    "Résolue",
    "Refusée",
    "Retirée",
    "Tous les états",
  ]);
  await expect(filters(page).getByRole("combobox", { name: "Origine" }).getByRole("option")).toHaveText([
    "Toutes les origines",
    "Boutiques",
    "Acheteurs",
  ]);
  // Nothing chosen: nothing to clear.
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-file");
});

test("the two filters go to the API together, a row carries them, pages follow the cursor, and the way back returns to the list as it was", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalogSubmissions: "example=web-submissions-queue", ...TV });
  await page.goto("/catalogue");
  await filters(page).getByRole("combobox", { name: "État" }).selectOption({ label: "Informations demandées" });
  await filters(page).getByRole("combobox", { name: "Origine" }).selectOption({ label: "Boutiques" });
  // A choice changes nothing until "Afficher".
  await expect(page).toHaveURL(`${BASE}/catalogue`);
  await filters(page).getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue?statut=needs_information&source=shop`);
  expect((await asked()).at(-1)).toEqual({ status: "needs_information", source: "shop" });
  // The fixture answers whatever the filters: the page shows what the API sent. What doesn't wait
  // for Studio is read, not examined.
  const listed = rows(page, "Propositions filtrées");
  await expect(listed).toHaveText([
    /^Ventilateur sur pied 16 pouces\s*Wend Électronique · Pissy\s*Informations demandées\s*1er\s+décembre à 09:30\s*Voir la proposition/u,
    /^Smart TV 43 pouces\s*2 envois du même produit\s*Maison Awa · Gounghin\s*À examiner\s*1er\s+décembre à 15\s+h\s*Examiner/u,
    /^Télévision Télésahel 43 pouces\s*2 envois du même produit\s*Un acheteur\s*À examiner\s*1er\s+décembre à 19\s+h\s*Examiner/u,
    /^Lampe solaire rechargeable\s*Un acheteur\s*Résolue\s*1er\s+décembre à 20\s+h\s*Voir la proposition/u,
  ]);
  // The buyer's row carries Debby's planted details: none reaches the page.
  await noBuyer(page);
  await expect(listed.nth(3).getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue/suggestions/csg_lampe_solaire?statut=needs_information&source=shop",
  );
  await accessible(page);
  await shoot(page, "S02-file-informations-demandees", ["1280", "390", "320"]);

  await page.getByRole("link", { name: "Page suivante" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue?statut=needs_information&source=shop&curseur=page-2`);
  expect((await asked()).at(-1)).toEqual({ status: "needs_information", source: "shop", cursor: "page-2" });
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute(
    "href",
    "/catalogue?statut=needs_information&source=shop",
  );
  await listed.nth(0).getByRole("link").click();
  await expect(title(page)).toHaveText("Proposition de produit");
  await wayBack(page).click();
  await expect(title(page)).toHaveText("Propositions");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    statut: "needs_information",
    source: "shop",
    curseur: "page-2",
  });
  // Every state is a filter like another; clearing goes back to what waits for Studio.
  await filters(page).getByRole("combobox", { name: "État" }).selectOption({ label: "Tous les états" });
  await filters(page).getByRole("combobox", { name: "Origine" }).selectOption({ label: "Toutes les origines" });
  await filters(page).getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue?statut=tous&source=`);
  expect((await asked()).at(-1)).toEqual({});
  await filters(page).getByRole("link", { name: "Effacer les filtres" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue`);
  expect((await asked()).at(-1)).toEqual({ status: "submitted" });
});

test("a page whose proposals were all decided since, or whose cursor the API no longer takes, leads to the first one", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalogSubmissions: "example=web-submissions-page-emptied" });
  await page.goto("/catalogue?source=shop&curseur=page-2");
  await expect(page).toHaveURL(`${BASE}/catalogue?source=shop`);
  await expect(rows(page, "Propositions filtrées")).toHaveCount(1);
  expect(await asked()).toEqual([
    { status: "submitted", source: "shop", cursor: "page-2" },
    { status: "submitted", source: "shop" },
  ]);
});

test("nothing to examine and nothing for these filters are told apart (F37, spec §22)", async ({ page, context }) => {
  await signIn(context, { listStudioCatalogSubmissions: "example=empty" });
  await page.goto("/catalogue");
  const empty = page.getByRole("region", { name: "Aucune proposition à examiner" });
  await expect(empty).toContainText("Les propositions des boutiques et les suggestions des acheteurs arrivent ici.");
  await expect(page.getByText(REFRESHED)).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-file-vide");
  await page.goto("/catalogue?statut=withdrawn&source=buyer");
  const none = page.getByRole("region", { name: "Aucun résultat pour ces filtres" });
  await expect(none).toContainText("Modifiez ou effacez les filtres.");
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(1);
  await expect(none.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/catalogue");
  await accessible(page);
  await shoot(page, "S02-file-filtree", ["1280", "390"]);
  // A filter Studio doesn't know is no filter, and never reaches the API.
  await page.goto("/catalogue?statut=archive&source=%3Cscript%3E");
  await expect(empty).toBeVisible();
  expect((await asked()).at(-1)).toEqual({ status: "submitted" });
});

test("finance and support see no proposal; a list the API refuses or doesn't answer says so", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioOverview: "example=web-finance",
    listStudioCatalogSubmissions: "code=403, example=FORBIDDEN",
  });
  await page.goto("/catalogue");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Cet écran est réservé aux administrateurs.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Propositions" })).toHaveCount(0);
  await mock(context, { getStudioOverview: "example=web-support" });
  await page.goto("/a-traiter");
  // Of the catalog, support reads the searches that found nothing, and no proposal.
  await expect(menu(page).getByRole("link", { name: "Catalogue" })).toHaveAttribute(
    "href",
    "/catalogue/recherches-sans-resultat",
  );
  await expect(page.getByRole("link", { name: "Propositions" })).toHaveCount(0);
  await mock(context, { listStudioCatalogSubmissions: "code=502" });
  await page.goto("/catalogue?statut=withdrawn&source=buyer");
  const down = page.getByRole("alert").filter({ hasText: "Propositions indisponibles" });
  await expect(down).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(down.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/catalogue?statut=withdrawn&source=buyer",
  );
});

test("a proposal reads as the shop's answer corrected it: its facts, its photo as private evidence, its exchanges, and what can be done", async ({
  page,
  context,
}) => {
  await openProposal(page, context, "web-proposal-v2", "/catalogue/cpr_telesahel_43ts?source=shop&curseur=page-2");
  await standsIn(page, "Catalogue", { back: "Propositions" });
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue?curseur=page-2&source=shop");
  await expect(page.locator(".page-head")).toHaveText(
    /^Proposition de produit\s*À examiner\s*Maison Awa · Gounghin\s*Dernière actualisation · /u,
  );
  // Each thing said of the product, once.
  await expect(facts(page, "Smart TV 43 pouces")).toHaveText([
    /^Catégorie\s*Téléviseurs$/u,
    /^Marque\s*Télésahel$/u,
    /^Référence fabricant\s*43TS$/u,
    /^Écran\s*43 pouces$/u,
    /^Wi-Fi\s*Oui$/u,
    /^Conditionnement\s*À l’unité$/u,
    /^État vendu\s*Neuf$/u,
    /^Reçue\s*1er\s+décembre à 15\s+h$/u,
    /^Ajout à ses produits demandé\s*Oui, si le produit est approuvé tel que décrit\s+· 1er\s+décembre à 15\s+h$/u,
    /^Note de la boutique\s*Modèle reçu cette semaine, carton neuf\.$/u,
    /^Telle qu’envoyée\s*Télésahel 43TS\s+· Smart TV 43 pouces\s+· Écran 43 pouces\s+· À l’unité$/u,
    // Its reference comes last, and nowhere at the top (ADR-073).
    /^Identifiant\s*cpr_telesahel_43ts$/u,
  ]);
  // A reference photo stays a link: never loaded, never an image of the catalog (T71).
  const photos = page.getByRole("region", { name: "Photo fournie par la boutique · référence seulement" });
  const photo = photos.getByRole("link", { name: "Ouvrir la photo 1 (nouvelle fenêtre)" });
  await expect(photo).toHaveAttribute("target", "_blank");
  await expect(photo).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.locator('img[src*="storage.monbro.test"]')).toHaveCount(0);
  const others = page.getByRole("region", { name: "Autres envois du même produit" });
  await expect(others.getByRole("link", { name: "Suggestion d’acheteur · csg_telesahel_43ts" })).toHaveAttribute(
    "href",
    "/catalogue/suggestions/csg_telesahel_43ts?source=shop&curseur=page-2",
  );
  await expect(others).toContainText("Aucun déposant ne voit les envois des autres.");
  // Oldest first; Studio's own note set apart in words.
  await expect(page.getByRole("region", { name: "Échanges avec la boutique" }).getByRole("listitem")).toHaveText([
    /^Question à la boutique\s*Ben\s+· 1er\s+décembre à 17\s+h\s*Le Wi-Fi est-il intégré.+Note interne · jamais lue par la boutique\s*Vérifier la fiche du fabricant\.$/u,
    /^Réponse de la boutique\s*1er\s+décembre à 18:30\s*.+Description corrigée\s+· Télésahel 43TS\s+· Smart TV 43 pouces\s+· Écran 43 pouces\s+· Wi-Fi Oui\s+· À l’unité$/u,
  ]);
  // The actions closed until one is chosen (studio §4.4).
  await expect(actions(page).locator("summary")).toHaveText([
    "Chercher un produit existant",
    "Préparer un produit",
    "Demander des informations",
    "Refuser la proposition",
  ]);
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  // The answer plants Debby's details at its top and in its group (T9).
  await noBuyer(page);
  await accessible(page);
  await shoot(page, "S02-proposition-v2");
});

test("a proposal waiting for the shop's answer, sent used and without asking to be registered, or withdrawn, offers no decision", async ({
  page,
  context,
}) => {
  await openProposal(page, context, "web-proposal-asked", "/catalogue/cpr_ventilateur_16");
  await expect(badge(page)).toHaveText("Informations demandées");
  const product = page.getByRole("region", { name: "Ventilateur sur pied 16 pouces" });
  await expect(product).toContainText(/État vendu\s*D’occasion/u);
  await expect(product).toContainText(
    /Ajout à ses produits demandé\s*Non\s: la boutique choisira dans Mes produits\./u,
  );
  // What the shop left out isn't a fact.
  await expect(product).not.toContainText("Référence fabricant");
  await expect(page.getByRole("region", { name: "Photo fournie par la boutique · référence seulement" })).toContainText(
    "La boutique n’a pas joint de photo.",
  );
  await expect(decision(page)).toContainText(
    "La boutique doit d’abord répondre. Aucune décision n’est possible d’ici là.",
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-proposition-en-attente-de-la-boutique", ["1280", "390"]);
  await mock(context, { getStudioCatalogProposal: "example=web-proposal-withdrawn", ...TV });
  await page.reload();
  await expect(badge(page)).toHaveText("Retirée");
  await expect(decision(page)).toContainText("La boutique a retiré sa proposition. Aucune décision n’est possible.");
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-proposition-retiree", ["1280", "390"]);
});

test("a decided proposal shows its decision, whether Studio found it as described and the registration as the API answered it", async ({
  page,
  context,
}) => {
  await openProposal(page, context, "web-proposal-registered");
  // Its photos were evidence for the decision alone: no link to them is made any more (T14).
  await expect(page.getByRole("link", { name: /^Ouvrir la photo/u })).toHaveCount(0);
  expect(await page.content()).not.toContain("/object/sign/");
  await expect(decision(page)).toHaveText(
    /^Décision\s*Ajoutée au catalogue\s*Produit choisi\s*Télésahel 43TS · 43 pouces\s*Même identité et même état\s*Oui\s*Ajout aux produits de la boutique\s*Fait\s*Décidée par\s*Ben\s*Décidée\s*2\s+décembre à 08:40\s*Note interne\s*Identité et Wi-Fi vérifiés ; variante publiée\.$/u,
  );
  await expect(decision(page).getByRole("link", { name: "Télésahel 43TS · 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_43ts",
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Autres envois du même produit" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-proposition-inscrite", ["1280", "390"]);
  await mock(context, { getStudioCatalogProposal: "example=web-proposal-not-registered", ...TV });
  await page.reload();
  await expect(decision(page)).toContainText(/Déjà au catalogue/u);
  await expect(decision(page)).toContainText(/Même identité et même état\s*Non/u);
  await expect(decision(page)).toContainText(
    /Non\s: le produit choisi n’est pas exactement celui décrit\. La boutique choisira dans Mes produits\./u,
  );
  await accessible(page);
  await shoot(page, "S02-proposition-non-inscrite", ["1280", "390"]);
});

test("a buyer's suggestion is read without its buyer: its facts, its exchanges and the other submissions (T13)", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, undefined, "/catalogue/suggestions/csg_telesahel_43ts?source=buyer");
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue?source=buyer");
  await expect(page.locator(".page-head")).toHaveText(
    /^Suggestion de produit\s*À examiner\s*Suggestion d’un acheteur, jamais nommé\s*Dernière actualisation · /u,
  );
  await expect(facts(page, "Télévision Télésahel 43 pouces")).toHaveText([
    /^Catégorie\s*Téléviseurs$/u,
    /^Marque\s*Télésahel$/u,
    /^Précisions\s*Avec le Wi-Fi, vue chez un voisin\.$/u,
    /^Reçue\s*1er\s+décembre à 19\s+h$/u,
    /^Identifiant\s*csg_telesahel_43ts$/u,
  ]);
  // The contract's request names its operator by id alone: Studio shows no id for a name.
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" }).getByRole("listitem")).toHaveText([
    /^Question à l’acheteur\s*2\s+décembre à 0?7\s+h/u,
    /^Réponse de l’acheteur\s*2\s+décembre à 07:30/u,
  ]);
  await expect(page.getByRole("region", { name: "Autres envois du même produit" }).getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue/cpr_telesahel_43ts?source=buyer",
  );
  await expect(actions(page).locator("summary")).toHaveText([
    "Chercher un produit existant",
    "Demander des informations",
    "Refuser la suggestion",
  ]);
  await accessible(page);
  await shoot(page, "S02-suggestion");
});

test("a suggestion made in Le Prix du Jour says so, and no other does (FQ68)", async ({ page, context }) => {
  const madeIn = facts(page, "Télévision Télésahel 43 pouces").filter({ hasText: "Suggérée dans" });
  await openSuggestion(page, context, "web-suggestion-daily");
  await expect(madeIn).toHaveText(/^Suggérée dans\s*Le Prix du Jour, pour en comparer le prix$/u);
  await accessible(page);
  await shoot(page, "S02-suggestion-prix-du-jour", ["1280", "390"]);
  await openSuggestion(page, context, "web-suggestion-answered");
  await expect(facts(page, "Télévision Télésahel 43 pouces").first()).toBeVisible();
  await expect(madeIn).toHaveCount(0);
});

test("a suggestion corrected by its buyer, waiting for an answer, resolved or refused", async ({ page, context }) => {
  await openSuggestion(page, context, "web-suggestion-answered");
  const product = facts(page, "Télévision Télésahel 43 pouces");
  await expect(product.filter({ hasText: "Précisions" })).toHaveText(
    /^Précisions\s*Avec le Wi-Fi\. La référence au dos est 43TS\.$/u,
  );
  await expect(product.filter({ hasText: "Telle qu’envoyée" })).toHaveText(
    /^Telle qu’envoyée\s*Télévision Télésahel 43 pouces\s+· Télésahel\s+· Avec le Wi-Fi, vue chez un voisin\.$/u,
  );
  const exchanges = page.getByRole("region", { name: "Échanges avec l’acheteur" }).getByRole("listitem");
  await expect(exchanges.first()).toHaveText(
    /^Question à l’acheteur\s*Ben\s+· 2\s+décembre à 0?7\s+h.+Note interne · jamais lue par l’acheteur\s*Deux modèles Télésahel de 43 pouces existent\.$/u,
  );
  await expect(exchanges.last()).toContainText(/Description corrigée\s+· Télévision Télésahel 43 pouces/u);
  // The answer plants Debby's details beside the suggestion: the page shows and sends none (T13).
  await noBuyer(page);
  await accessible(page);
  await shoot(page, "S02-suggestion-corrigee", ["1280", "390"]);

  await mock(context, { getStudioCatalogSuggestion: "example=web-suggestion-asked", ...TV });
  await page.reload();
  await expect(badge(page)).toHaveText("Informations demandées");
  await expect(decision(page)).toContainText(
    "L’acheteur doit d’abord répondre. Aucune décision n’est possible d’ici là.",
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);

  await mock(context, { getStudioCatalogSuggestion: "example=web-suggestion-resolved", ...TV });
  await page.reload();
  await expect(badge(page)).toHaveText("Résolue");
  await expect(decision(page)).toHaveText(
    /^Décision\s*Résolue\s*Produit choisi\s*Télésahel 43TS · 43 pouces\s*Décidée par\s*Ben\s*Décidée\s*\d{1,2}\s+décembre à (?:\d\d:\d\d|\d{1,2}\s+h)$/u,
  );
  await expect(decision(page).getByRole("link")).toHaveAttribute("href", "/catalogue/produits/var_telesahel_43ts");
  await accessible(page);
  await shoot(page, "S02-suggestion-resolue", ["1280", "390"]);

  await mock(context, { getStudioCatalogSuggestion: "example=web-suggestion-rejected", ...TV });
  await page.reload();
  await expect(decision(page)).toContainText(/Motif lu par l’acheteur\s*Ce modèle n’est pas vendu au Burkina Faso/u);
  await expect(decision(page).getByRole("link")).toHaveCount(0);
  await noBuyer(page);
  await accessible(page);
  await shoot(page, "S02-suggestion-refusee", ["1280", "390"]);
});

test("a suggestion the API doesn't show, or an id Studio wouldn't send, is missing; an unanswered one says so", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogSuggestion: "code=404, example=NOT_FOUND" });
  await page.goto("/catalogue/suggestions/csg_autre");
  await expect(title(page)).toHaveText("Suggestion introuvable");
  await expect(page.getByText("Cette suggestion n’existe pas ou n’est plus accessible.")).toBeVisible();
  await resetSeen();
  await page.goto("/catalogue/suggestions/..%2Fstudio");
  await expect(title(page)).toHaveText("Suggestion introuvable");
  expect(await sent("/v1/studio/catalog-suggestions/..%2Fstudio")).toEqual([]);
  await mock(context, { getStudioCatalogSuggestion: "code=502" });
  await page.goto("/catalogue/suggestions/csg_telesahel_43ts?statut=tous");
  const down = page.getByRole("alert").filter({ hasText: "Suggestion indisponible" });
  await expect(down.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/catalogue/suggestions/csg_telesahel_43ts?statut=tous",
  );
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue?statut=tous");
});
