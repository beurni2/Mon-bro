// S02's submissions v2 against the contract's mock (slice 4a; cat §6.1 to §6.3; FQ54, FQ55, FQ79;
// T13, T14, T71): the queue of shops' proposals and buyers' suggestions (handoff 3's F29, its rows as
// handoff 4's part 7 R01 and R02 draw them since slice 6.3b) with its two
// filters, its two empty states and its pages; a shop's proposal as Studio reads it now (F30): the
// product as the shop's answer corrected it and as sent, a reference photo as private evidence, the
// consent, the exchanges, the duplicate group, waiting for the shop, withdrawn, and decided with the
// registration as the API answered it; a buyer's suggestion, named by its id alone. Slice 4b's
// decisions are e2e/decisions.spec.ts's, and 4d's on a suggestion e2e/suggestion-decisions.spec.ts's.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, menu, mock, plant, resetSeen, seenByApi, shoot, standsIn, studioSession } from "./helpers.ts";
import { PLANTED_BUYER } from "./submission-fixtures.ts";

/** "Dernière actualisation · 9 décembre à 01:25": the mock's Date header is the real clock. */
const REFRESHED = /^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u;
const QUEUE = "/v1/studio/catalog-submissions";

const title = (page: Page) => page.getByRole("heading", { level: 1 });

/** Nothing of a buyer reaches a page, in its HTML or its server components' payload (T9, T13): the
 * fixtures plant Debby's name and number in fields the contract doesn't name. */
async function noBuyer(page: Page): Promise<void> {
  const html = await page.content();
  for (const planted of [PLANTED_BUYER.display_name, PLANTED_BUYER.phone, PLANTED_BUYER.phone.slice(1)]) {
    expect(html).not.toContain(planted);
  }
}
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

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
  await signIn(context, {
    getStudioCatalogProposal: `example=${example}`,
    listCategories: "example=web-categories-tv",
  });
  await page.goto(path);
  await expect(title(page)).toHaveText("Examiner la proposition");
}

async function openSuggestion(
  page: Page,
  context: BrowserContext,
  example?: string,
  path = "/catalogue/suggestions/csg_telesahel_43ts",
) {
  await signIn(context, {
    ...(example === undefined ? {} : { getStudioCatalogSuggestion: `example=${example}` }),
    listCategories: "example=web-categories-tv",
  });
  await page.goto(path);
  await expect(title(page)).toHaveText("Examiner la suggestion");
}

test("the queue lists a shop's proposal and a buyer's suggestion, the buyer never named (F29)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto("/catalogue");
  await expect(title(page)).toHaveText("Propositions et suggestions");
  await expect(page.getByText("Doublons regroupés pour la revue interne")).toBeVisible();
  const states = page.getByRole("navigation", { name: "Filtrer par état" });
  await expect(states.getByRole("link")).toHaveText([
    "Tous les états",
    "En revue",
    "Informations demandées",
    "Ajoutée au catalogue",
    "Rattachée à une référence existante",
    "Résolue",
    "Refusée",
    "Retirée",
  ]);
  await expect(states.getByRole("link", { name: "Tous les états" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Filtrer par source" }).getByRole("link")).toHaveText([
    "Toutes les sources",
    "Propositions de boutiques",
    "Suggestions d’acheteurs",
  ]);
  const table = page.getByRole("table", { name: "Propositions et suggestions" });
  await expect(table.getByRole("columnheader")).toHaveText([
    "Produit et groupe",
    "Source autorisée",
    "État et réception",
  ]);
  const rows = table.getByRole("row");
  await expect(rows).toHaveCount(3);
  // Part 7's R01: the product, its reference and its group; the source and the state as badges; the
  // button that opens the row, named by its row's product.
  await expect(rows.nth(1)).toContainText(
    /Smart TV 43 pouces\s*cpr_telesahel_43ts\s*2 dossiers regroupés\s*Boutique\s*Maison Awa · Gounghin\s*Neuf\s+· Inscription consentie\s*En revue\s*1er\s+décembre à 15\s+h\s*Examiner la proposition$/u,
  );
  await expect(rows.nth(2)).toContainText(
    /Télévision Télésahel 43 pouces\s*csg_telesahel_43ts\s*2 dossiers regroupés\s*Acheteur\s*Suggestion acheteur\s*En revue\s*1er\s+décembre à 19\s+h\s*Examiner la suggestion$/u,
  );
  await expect(rows.nth(1).locator(".badge")).toHaveText(["Boutique", "En revue"]);
  await expect(rows.nth(2).locator(".badge")).toHaveText(["Acheteur", "En revue"]);
  await expect(
    table.getByRole("link", { name: "Examiner la proposition Smart TV 43 pouces cpr_telesahel_43ts", exact: true }),
  ).toHaveAttribute("href", "/catalogue/cpr_telesahel_43ts");
  await expect(
    table.getByRole("link", {
      name: "Examiner la suggestion Télévision Télésahel 43 pouces csg_telesahel_43ts",
      exact: true,
    }),
  ).toHaveAttribute("href", "/catalogue/suggestions/csg_telesahel_43ts");
  await expect(table.getByRole("link")).toHaveCount(2);
  await expect(
    page
      .locator(".panel.status.neutral.with-icon")
      .getByText(
        "Les propositions restent privées. Le regroupement ne révèle à aucun déposant les informations d’un autre commerce.",
      ),
  ).toBeVisible();
  await expect(page.getByText(REFRESHED)).toBeVisible();
  const asked = await sent(QUEUE);
  expect(asked.at(-1)?.path).toBe(QUEUE);
  expect(asked.at(-1)?.bearer).toBe("mock-access-token-studio");
  await expect(page.getByRole("region", { name: "Références en doublon" }).getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue/fusion",
  );
  await accessible(page);
  await shoot(page, "S02-file");
});

test("the two filters ask the API together, each keeps the other, the rows carry them, and pages follow the cursor", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalogSubmissions: "example=web-submissions-queue" });
  await page.goto("/catalogue");
  await page.getByRole("link", { name: "Propositions de boutiques" }).click();
  await expect(page).toHaveURL(/\/catalogue\?source=shop$/u);
  await page.getByRole("link", { name: "Informations demandées" }).click();
  await expect(page).toHaveURL(/\/catalogue\?statut=needs_information&source=shop$/u);
  expect((await sent(QUEUE)).at(-1)?.path).toBe(`${QUEUE}?status=needs_information&source=shop`);
  const table = page.getByRole("table", {
    name: "Propositions et suggestions · Informations demandées, Propositions de boutiques",
  });
  // The fixture answers whatever the filters: the page shows what the API sent.
  const rows = table.getByRole("row");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(1)).toContainText(
    /Ventilateur sur pied 16 pouces\s*cpr_ventilateur_16\s*Boutique\s*Wend Électronique · Pissy\s*D’occasion\s+· Sans consentement\s*Informations demandées/u,
  );
  await expect(rows.nth(2)).toContainText("2 dossiers regroupés");
  // The buyer's row carries Debby's planted details: none reaches the page.
  await noBuyer(page);
  await expect(rows.nth(4)).toContainText(
    /Lampe solaire rechargeable\s*csg_lampe_solaire\s*Acheteur\s*Suggestion acheteur\s*Résolue/u,
  );
  await expect(
    table.getByRole("link", {
      name: "Examiner la proposition Ventilateur sur pied 16 pouces cpr_ventilateur_16",
      exact: true,
    }),
  ).toHaveAttribute("href", "/catalogue/cpr_ventilateur_16?file=needs_information&source=shop");
  await expect(
    table.getByRole("link", {
      name: "Examiner la suggestion Lampe solaire rechargeable csg_lampe_solaire",
      exact: true,
    }),
  ).toHaveAttribute("href", "/catalogue/suggestions/csg_lampe_solaire?file=needs_information&source=shop");
  await expect(
    page.getByRole("navigation", { name: "Filtrer par état" }).getByRole("link", { name: "Tous les états" }),
  ).toHaveAttribute("href", "/catalogue?source=shop");
  await expect(
    page.getByRole("navigation", { name: "Filtrer par source" }).getByRole("link", { name: "Toutes les sources" }),
  ).toHaveAttribute("href", "/catalogue?statut=needs_information");
  await shoot(page, "S02-file-informations-demandees", ["1280", "390", "320"]);
  await page.getByRole("link", { name: "Dossiers suivants" }).click();
  await expect(page.getByRole("link", { name: "Revenir au début de la file" })).toHaveAttribute(
    "href",
    "/catalogue?statut=needs_information&source=shop",
  );
  expect((await sent(QUEUE)).at(-1)?.path).toBe(`${QUEUE}?status=needs_information&source=shop&cursor=page-2`);
  await accessible(page);
});

test("an empty queue and a filter with no result are told apart (F37, spec §22)", async ({ page, context }) => {
  await signIn(context, { listStudioCatalogSubmissions: "example=empty" });
  await page.goto("/catalogue");
  const empty = page.getByRole("region", { name: "Aucun dossier à traiter" });
  await expect(empty).toContainText("Les nouveaux dossiers apparaîtront ici.");
  await expect(empty.getByText(REFRESHED)).toBeVisible();
  await expect(empty.getByRole("link", { name: "Actualiser" })).toHaveAttribute("href", "/catalogue");
  await standsIn(page, "Catalogue", { tab: "Propositions" });
  await accessible(page);
  await shoot(page, "S02-file-vide");
  await page.goto("/catalogue?statut=withdrawn&source=buyer");
  const filtered = page.getByRole("region", { name: "Aucun résultat pour ces filtres" });
  await expect(filtered).toContainText("Modifiez ou effacez les filtres.");
  await expect(filtered.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/catalogue");
  await accessible(page);
  await shoot(page, "S02-file-filtree", ["1280", "390"]);
});

test("finance and support see no proposal; a queue the API refuses or doesn't answer says so", async ({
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
  await page.goto("/catalogue?statut=submitted&source=buyer");
  const panel = page.getByRole("alert").filter({ hasText: "Propositions et suggestions indisponibles" });
  await expect(panel).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(panel.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/catalogue?statut=submitted&source=buyer",
  );
  await expect(panel.getByRole("link", { name: "Revenir au début de la file" })).toHaveCount(0);
  // A page whose cursor the API refuses has the queue's start, filters kept, as its way out.
  await mock(context, { listStudioCatalogSubmissions: "code=422, example=INVALID_REQUEST" });
  await page.goto("/catalogue?source=buyer&curseur=page-9");
  const refused = page.getByRole("alert").filter({ hasText: "Propositions et suggestions indisponibles" });
  await expect(refused.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/catalogue?source=buyer&curseur=page-9",
  );
  await expect(refused.getByRole("link", { name: "Revenir au début de la file" })).toHaveAttribute(
    "href",
    "/catalogue?source=buyer",
  );
});

test("a proposal reads as the shop's answer corrected it, its photo private evidence, its consent, exchanges and group (F30)", async ({
  page,
  context,
}) => {
  await openProposal(page, context, "web-proposal-v2", "/catalogue/cpr_telesahel_43ts?file=submitted&source=shop");
  // Part 7's F01: the proposal and its shop, then its status and its version as badges.
  await expect(page.getByText("cpr_telesahel_43ts · Maison Awa · Gounghin", { exact: true })).toBeVisible();
  await expect(page.locator(".page-head .badges .badge")).toHaveText(["En revue", "Version 3"]);
  // When the API answered, under the title rather than at the page's foot.
  await expect(
    page.locator(".page-head").getByText(/^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u),
  ).toBeVisible();
  // Its identity and its attributes in two lines, then its rows; as sent in one line.
  const product = page.getByRole("region", { name: "Description de la boutique" });
  await expect(product).toContainText(
    /^Description de la boutique\s*Télésahel 43TS\s+· Smart TV 43 pouces\s*Écran 43 pouces\s+· Wi-Fi Oui\s*Catégorie/u,
  );
  await expect(product.locator(".row dt")).toHaveText([
    "Catégorie",
    "Marque",
    "Référence fabricant",
    "Conditionnement",
    "État vendu",
    "Reçue",
  ]);
  await expect(product).toContainText(/Catégorie\s*Téléviseurs/u);
  await expect(product).toContainText(/Référence fabricant\s*43TS/u);
  await expect(product).toContainText(/État vendu\s*Neuf/u);
  await expect(product.locator("p.secondary").last()).toHaveText(
    /^Telle qu’envoyée\s+· Télésahel 43TS\s+· Smart TV 43 pouces\s+· Écran 43 pouces\s+· À l’unité$/u,
  );
  // Each photo in its dashed box, with its link and "Accès limité au dossier".
  const photos = page.getByRole("region", { name: "Photo de référence · preuve privée" });
  const tile = photos.locator(".photo-tiles > li.photo-tile");
  await expect(tile).toHaveCount(1);
  await expect(tile).toContainText(/Ouvrir la photo 1.*Accès limité au dossier/su);
  const link = tile.getByRole("link", { name: "Ouvrir la photo 1 (nouvelle fenêtre)" });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(photos).toContainText("aucune ne devient une image du catalogue");
  // A reference photo stays a link: never loaded, never an image of the catalog (T71).
  await expect(page.locator('img[src*="storage.monbro.test"]')).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Consentement" })).toContainText(
    /Enregistrer dans cette boutique si le produit est approuvé tel que décrit\s*Consentement donné le 1er\s+décembre à 15\s+h/u,
  );
  const exchanges = page.getByRole("region", { name: "Échanges avec la boutique" });
  await expect(exchanges.getByRole("heading", { level: 3 })).toHaveText([
    /^Demande de Ben · 1er\s+décembre à 17\s+h$/u,
    /^Réponse de la boutique · 1er\s+décembre à 18:30$/u,
  ]);
  await expect(exchanges).toContainText("Le Wi-Fi est-il intégré au téléviseur ?");
  // Each request and answer a card that folds without changing their order; Studio's own note in
  // an inset of its own, with its padlock.
  const cards = exchanges.locator("details.card.exchange");
  await expect(cards).toHaveCount(2);
  await expect(cards.first().locator(".inset-note")).toHaveText(
    /^Note interne · jamais lue par la boutique\s*Vérifier la fiche du fabricant\.$/u,
  );
  await expect(cards.first().locator(".inset-note svg")).toHaveCount(1);
  await expect(cards.nth(1)).toContainText(
    /Description corrigée\s*Télésahel 43TS\s+· Smart TV 43 pouces\s+· Écran 43 pouces\s+· Wi-Fi Oui\s+· À l’unité/u,
  );
  await cards.first().locator("summary").click();
  await expect(cards.first()).not.toHaveAttribute("open");
  await expect(cards.first().getByText("Le Wi-Fi est-il intégré au téléviseur ?")).toBeHidden();
  await expect(exchanges.getByRole("heading", { level: 3 }).first()).toHaveText(/^Demande de Ben/u);
  await cards.first().locator("summary").click();
  await expect(cards.first()).toHaveAttribute("open");
  // The group first in the right column: each other submission by its source, then the way to
  // examine it, whose name says which, so a list of links tells them apart.
  const group = page.getByRole("region", { name: "Dossiers regroupés" });
  await expect(group.locator("li .strong")).toHaveText("Suggestion acheteur · csg_telesahel_43ts");
  const examine = group.getByRole("link", {
    name: "Examiner la suggestion Suggestion acheteur · csg_telesahel_43ts",
    exact: true,
  });
  await expect(examine).toHaveText("Examiner la suggestion");
  await expect(examine).toHaveAttribute("href", "/catalogue/suggestions/csg_telesahel_43ts?file=submitted&source=shop");
  await expect(page.locator(".recordgrid > .stack").nth(1).locator(":scope > section").first()).toHaveAttribute(
    "aria-labelledby",
    "group",
  );
  // F01's "Poursuivre la revue" (slice 4b): each decision outlined, the refusal a link's look.
  const decide = page.getByRole("region", { name: "Poursuivre la revue" });
  await expect(decide.getByRole("button")).toHaveText([
    "Préparer une nouvelle variante",
    "Rattacher à une entrée",
    "Demander des informations",
    "Refuser avec un motif",
  ]);
  await expect(decide.locator("button.secondary-button")).toHaveCount(3);
  await expect(decide.locator("button.primary")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/catalogue?statut=submitted&source=shop",
  );
  // The answer plants Debby's details at its top and in its group: the proposal's steps get none (T9).
  await noBuyer(page);
  await accessible(page);
  await shoot(page, "S02-proposition-v2");
});

test("a proposal waiting for the shop's answer, sent used without consent, offers no decision", async ({
  page,
  context,
}) => {
  await openProposal(page, context, "web-proposal-asked", "/catalogue/cpr_ventilateur_16");
  await expect(page.getByText("cpr_ventilateur_16 · Wend Électronique · Pissy", { exact: true })).toBeVisible();
  await expect(page.locator(".page-head .badges .badge").first()).toHaveText("Informations demandées");
  const product = page.getByRole("region", { name: "Description de la boutique" });
  await expect(product).toContainText(/Référence fabricant\s*Non renseignée/u);
  await expect(product).toContainText(/État vendu\s*D’occasion/u);
  const consent = page.getByRole("region", { name: "Consentement" });
  await expect(consent).toContainText("Aucun consentement : la boutique choisira dans Mes produits.");
  await expect(consent).not.toContainText("Enregistrer dans cette boutique");
  await expect(page.getByRole("region", { name: "Photo de référence · preuve privée" })).toContainText(
    "La boutique n’a pas joint de photo.",
  );
  await expect(page.getByRole("region", { name: "Informations demandées" })).toContainText(
    "En attente de la réponse de la boutique : aucune décision n’est possible d’ici là.",
  );
  await expect(page.getByRole("region", { name: "Poursuivre la revue" })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-proposition-en-attente-de-la-boutique", ["1280", "390"]);
  await mock(context, { getStudioCatalogProposal: "example=web-proposal-withdrawn" });
  await page.reload();
  await expect(page.getByRole("region", { name: "Retirée" })).toContainText(
    "Retirée par la boutique : aucune décision n’est possible.",
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-proposition-retiree", ["1280", "390"]);
});

test("a decided proposal shows whether Studio found it as described and the registration as the API answered it", async ({
  page,
  context,
}) => {
  await openProposal(page, context, "web-proposal-registered");
  // Part 7's F05: the result as the card's badge, the variant in its box by its name and stable id,
  // the registration beside its pictogram; then who recorded it, when, and the note.
  const decision = page.getByRole("region", { name: "Ajoutée au catalogue" });
  await expect(decision.getByRole("heading", { level: 2 })).toHaveClass(/\bbadge\b/u);
  await expect(decision.locator(".inset-card")).toHaveText(
    /^Télésahel 43TS · 43 pouces\s*Identifiant stable\s: var_telesahel_43ts$/u,
  );
  await expect(decision).toContainText(/Tel que décrit\s*Oui/u);
  await expect(decision.locator(".panel.with-icon.confirmed")).toContainText(
    /Inscription\s*Inscription créée à la boutique/u,
  );
  const action = page.getByRole("region", { name: "Action enregistrée" });
  await expect(action).toContainText(/^Action enregistrée\s*Ben · /u);
  await expect(action).toContainText(/Motif\s+· Identité et Wi-Fi vérifiés/u);
  // No decision left to offer, no photos to weigh: the way back under the decision, outlined.
  await expect(page.getByRole("region", { name: "Poursuivre la revue" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Photo de référence · preuve privée" })).toHaveCount(0);
  const back = page.getByRole("link", { name: "Revenir à la file" });
  await expect(back).toHaveClass(/secondary-button/u);
  await expect(
    page.locator(".recordgrid > .stack").nth(1).getByRole("link", { name: "Revenir à la file" }),
  ).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Dossiers regroupés" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-proposition-inscrite", ["1280", "390"]);
  await mock(context, { getStudioCatalogProposal: "example=web-proposal-not-registered" });
  await page.reload();
  const matched = page.getByRole("region", { name: "Rattachée à une référence existante" });
  await expect(matched).toContainText(/Tel que décrit\s*Non/u);
  await expect(matched.locator(".panel.with-icon.neutral")).toContainText(
    "Aucune inscription : Studio ne l’a pas trouvée telle que décrite. La boutique choisira dans Mes produits.",
  );
  await accessible(page);
  await shoot(page, "S02-proposition-non-inscrite", ["1280", "390"]);
});

test("a buyer's suggestion is read by its id alone, with its exchanges and its group (T13)", async ({
  page,
  context,
}) => {
  await openSuggestion(
    page,
    context,
    undefined,
    "/catalogue/suggestions/csg_telesahel_43ts?file=submitted&source=buyer",
  );
  // Part 7's F15: the reference under the title, the status as the head's badge, when the API answered.
  await expect(page.getByText("csg_telesahel_43ts · Suggestion acheteur", { exact: true })).toBeVisible();
  await expect(page.locator(".page-head .badges .badge")).toHaveText("En revue");
  await expect(page.locator(".page-head").getByText(REFRESHED)).toBeVisible();
  const product = page.getByRole("region", { name: "Description de l’acheteur" });
  await expect(product).toHaveText(
    /^Description de l’acheteur\s*Télévision Télésahel 43 pouces\s*Marque\s*Télésahel\s*Catégorie\s*Téléviseurs\s*Reçue\s*1er\s+décembre à 19\s+h\s*Précisions\s*Avec le Wi-Fi, vue chez un voisin\.$/u,
  );
  await expect(product.locator(".row dt")).toHaveText(["Marque", "Catégorie", "Reçue"]);
  await expect(page.getByRole("region", { name: "Suggestion acheteur" })).toHaveText(
    /^Suggestion acheteur\s*L’acheteur n’est jamais nommé\s+: Studio ne voit que la référence de sa suggestion\.$/u,
  );
  // The contract's request names its operator by id alone: Studio keeps no name, so it says Studio.
  const exchanges = page.getByRole("region", { name: "Échanges avec l’acheteur" });
  await expect(exchanges.getByRole("heading", { level: 3 })).toHaveText([
    /^Demande de Studio · 2\s+décembre à 0?7\s+h$/u,
    /^Réponse de l’acheteur · 2\s+décembre à 07:30$/u,
  ]);
  const group = page.getByRole("region", { name: "Dossiers regroupés" });
  await expect(group.locator("li .strong")).toHaveText("Boutique · Maison Awa · Gounghin");
  await expect(group.getByRole("link")).toHaveAccessibleName(
    "Examiner la proposition Boutique · Maison Awa · Gounghin",
  );
  await expect(group.getByRole("link")).toHaveText("Examiner la proposition");
  await expect(group.getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue/cpr_telesahel_43ts?file=submitted&source=buyer",
  );
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/catalogue?statut=submitted&source=buyer",
  );
  // Slice 4d's decisions, for an administrator, while it waits for Studio.
  const review = page.getByRole("region", { name: "Poursuivre la revue" });
  await expect(review.getByRole("button")).toHaveText([
    "Résoudre vers une entrée publiée",
    "Demander des informations",
    "Refuser avec un motif",
  ]);
  // F15: the resolution first and filled, the request outlined, the refusal in words alone; no notes.
  await expect(review.getByRole("button", { name: "Résoudre vers une entrée publiée" })).toHaveClass(/\bprimary\b/u);
  await expect(review.getByRole("button", { name: "Demander des informations" })).toHaveClass(/\bsecondary-button\b/u);
  await expect(review.getByRole("button", { name: "Refuser avec un motif" })).toHaveClass(/\btext-button\b/u);
  await expect(review.locator("p")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-suggestion");
});

test("a suggestion corrected by its buyer, waiting for an answer, resolved or rejected", async ({ page, context }) => {
  await openSuggestion(page, context, "web-suggestion-answered");
  const product = page.getByRole("region", { name: "Description de l’acheteur" });
  await expect(product).toContainText(/Précisions\s*Avec le Wi-Fi\. La référence au dos est 43TS\./u);
  // The original in one line under what the buyer wrote since.
  await expect(product.locator("p.secondary").last()).toHaveText(
    /^Telle qu’envoyée\s+·\s+Télévision Télésahel 43 pouces\s+· Télésahel\s+· Avec le Wi-Fi, vue chez un voisin\.$/u,
  );
  const exchanges = page.getByRole("region", { name: "Échanges avec l’acheteur" });
  await expect(exchanges.getByRole("heading", { level: 3 }).first()).toHaveText(
    /^Demande de Ben · 2\s+décembre à 0?7\s+h$/u,
  );
  await expect(exchanges.locator(".inset-note").first()).toHaveText(
    /^Note interne · jamais lue par l’acheteur\s*Deux modèles Télésahel de 43 pouces existent\.$/u,
  );
  await expect(exchanges).toContainText(/Description corrigée\s*Télévision Télésahel 43 pouces/u);
  // The answer plants Debby's details beside the suggestion: the page shows and sends none (T13).
  await noBuyer(page);
  await accessible(page);
  await shoot(page, "S02-suggestion-corrigee", ["1280", "390"]);

  await mock(context, {
    getStudioCatalogSuggestion: "example=web-suggestion-asked",
    listCategories: "example=web-categories-tv",
  });
  await page.reload();
  await expect(page.getByRole("region", { name: "Informations demandées" })).toContainText(
    "En attente de la réponse de l’acheteur.",
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);

  await mock(context, {
    getStudioCatalogSuggestion: "example=web-suggestion-resolved",
    listCategories: "example=web-categories-tv",
  });
  await page.reload();
  // Part 7's F16: the result beside its pictogram, the entry in a box of its own, who and when, the
  // way to the entry, and "Poursuivre la revue" closed beside its padlock.
  await expect(page.locator(".page-head .badges .badge")).toHaveText("Résolue");
  // Who and when in the result's card, read as the result's.
  await expect(page.getByRole("region", { name: "Résolue" })).toHaveText(
    /^Résolue\s*L’acheteur vérifie l’entrée avant de publier sa demande\. Rien n’est envoyé aux boutiques\.\s*Ben · \d{1,2}\s+décembre à (?:\d\d:\d\d|\d{1,2}\s+h)$/u,
  );
  await expect(page.locator(".entry-card")).toHaveText(
    /^Variante\s*Télésahel 43TS · 43 pouces\s*Identifiant stable\s+: var_telesahel_43ts$/u,
  );
  await expect(page.locator(".entry-card .badge")).toHaveText("Variante");
  const open = page.getByRole("link", { name: "Ouvrir l’entrée" });
  await expect(open).toHaveAttribute("href", "/catalogue/produits/var_telesahel_43ts");
  await expect(open).toHaveClass(/\bsecondary-button wide\b/u);
  await expect(page.getByRole("region", { name: "Poursuivre la revue" })).toHaveText(
    /^Poursuivre la revue\s*Cette suggestion est déjà décidée\s+: aucune autre décision n’est possible\.$/u,
  );
  await expect(page.getByRole("region", { name: "Dossiers regroupés" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-suggestion-resolue", ["1280", "390"]);

  await mock(context, {
    getStudioCatalogSuggestion: "example=web-suggestion-rejected",
    listCategories: "example=web-categories-tv",
  });
  await page.reload();
  await expect(page.getByRole("region", { name: "Refusée" })).toContainText(
    /Motif transmis à l’acheteur\s+·\s+Ce modèle n’est pas vendu au Burkina Faso/u,
  );
  await expect(page.locator(".entry-card")).toHaveCount(0);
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
  await page.goto("/catalogue/suggestions/csg_telesahel_43ts?file=submitted");
  await expect(title(page)).toHaveText("Suggestion indisponible");
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/catalogue/suggestions/csg_telesahel_43ts?file=submitted",
  );
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/catalogue?statut=submitted",
  );
});
