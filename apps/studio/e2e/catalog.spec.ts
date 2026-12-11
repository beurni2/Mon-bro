// S02's catalogue against the contract's mock (spec §6, §19, §24, §26; ux §19, §27; T1, T22, T54,
// T59; FQ33): the queue and its filters (handoff 2's F37), a proposal (F33), its three decisions
// (accept, match with the catalog's search, reject: F34), the decision recorded, a proposal decided
// meanwhile, the merge of a duplicate variant (F32, handoff 1's F51), blocked (F35), out of date and
// made (F36), and the refused state (F47), with what Studio's server sent the API: each decision's
// and merge's body, and its Idempotency-Key kept across a retry.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DECISIONS = "/v1/studio/catalog-proposals/cpr_riz_5kg/decisions";
const MERGES = "/v1/studio/variant-merges";
const PREVIEWS = "/v1/studio/variant-merge-previews";
const BOTH = "/catalogue/fusion?doublon=var_smart_tv_43_doublon&cible=var_smart_tv_43";
/** "Dernière actualisation · 9 décembre à 01:25": the mock's Date header is the real clock. */
const REFRESHED = /^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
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
  await expect(title(page)).toHaveText("Choisir la référence à conserver");
}

test("an empty queue says there's nothing to handle, and the rail's Catalogue marks the page (F37)", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalogProposals: "example=empty" });
  await page.goto("/catalogue");
  await expect(title(page)).toHaveText("Propositions de catalogue");
  await expect(page.getByText("Founder Studio · Catalogue")).toBeVisible();
  await expect(page.getByText("Environnement dev", { exact: true })).toBeVisible();
  const empty = page.getByRole("region", { name: "Aucun dossier à traiter" });
  await expect(empty).toContainText("Les nouvelles propositions apparaîtront ici.");
  await expect(empty.getByText(REFRESHED)).toBeVisible();
  await expect(empty.getByRole("link", { name: "Actualiser" })).toHaveAttribute("href", "/catalogue");
  await expect(page.getByRole("link", { name: "Catalogue", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("list", { name: "Pas encore disponibles" }).getByRole("listitem")).toHaveText([
    "Demandes et offres",
    "Finances",
    "Litiges",
  ]);
  await expect(page.getByRole("region", { name: "Références en doublon" }).getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue/fusion",
  );
  await accessible(page);
  await shoot(page, "S02-file-vide");
});

test("the queue lists each proposal with its shop's branch, status and when it was received", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto("/catalogue");
  const filters = page.getByRole("navigation", { name: "Filtrer par statut" });
  await expect(filters.getByRole("link")).toHaveText([
    "Tous les dossiers",
    "En revue",
    "Ajoutée au catalogue",
    "Rattachée à une référence existante",
    "Refusée",
  ]);
  await expect(filters.getByRole("link", { name: "Tous les dossiers" })).toHaveAttribute("aria-current", "page");
  const table = page.getByRole("table", { name: "Propositions de catalogue" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByRole("row").nth(1)).toContainText(
    /Riz parfumé\s*Marque du Marché\s+· sac de 5\s+kg\s*Alimentation Wend · Pissy\s*En revue\s*1er\s+décembre à 16:05/u,
  );
  await expect(table.getByRole("link", { name: /Riz parfumé/u })).toHaveAttribute("href", "/catalogue/cpr_riz_5kg");
  await expect(page.getByText(REFRESHED)).toBeVisible();
  const asked = await sent("/v1/studio/catalog-proposals");
  expect(asked.at(-1)?.path).toBe("/v1/studio/catalog-proposals");
  expect(asked.at(-1)?.bearer).toBe("mock-access-token-studio");
  await accessible(page);
  await shoot(page, "S02-file");
});

test("a filter asks the API for its status, keeps itself in each proposal's link, and pages follow the cursor", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalogProposals: "example=web-catalog-queue" });
  await page.goto("/catalogue");
  await page.getByRole("link", { name: "En revue" }).click();
  await expect(page).toHaveURL(/\/catalogue\?statut=submitted$/u);
  const table = page.getByRole("table", { name: "Propositions de catalogue · En revue" });
  await expect(table.getByRole("row")).toHaveCount(5);
  await expect(table.getByRole("row").nth(3)).toContainText(/Rattachée à une référence existante/u);
  await expect(table.getByRole("link", { name: "TV 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/cpr_tv_43?file=submitted",
  );
  expect((await sent("/v1/studio/catalog-proposals")).at(-1)?.path).toBe(
    "/v1/studio/catalog-proposals?status=submitted",
  );
  await page.getByRole("link", { name: "Propositions suivantes" }).click();
  await expect(page.getByRole("link", { name: "Revenir au début de la file" })).toHaveAttribute(
    "href",
    "/catalogue?statut=submitted",
  );
  expect((await sent("/v1/studio/catalog-proposals")).at(-1)?.path).toBe(
    "/v1/studio/catalog-proposals?status=submitted&cursor=page-2",
  );
  await shoot(page, "S02-file-en-revue", ["1280", "390", "320"]);
  await mock(context, { listStudioCatalogProposals: "example=empty" });
  await page.goto("/catalogue?statut=rejected");
  const filtered = page.getByRole("region", { name: "Aucun résultat pour ces filtres" });
  await expect(filtered).toContainText("Modifiez les critères pour retrouver une proposition.");
  await expect(filtered.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/catalogue");
  await accessible(page);
  await shoot(page, "S02-file-filtree", ["1280", "390"]);
});

test("finance and support see no Catalogue; a queue the API refuses or doesn't answer says so", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioOverview: "example=web-finance",
    listStudioCatalogProposals: "code=403, example=FORBIDDEN",
  });
  await page.goto("/catalogue");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Cet écran est réservé aux administrateurs.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Catalogue", exact: true })).toHaveCount(0);
  await mock(context, { getStudioOverview: "example=web-support" });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Boutiques" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Catalogue", exact: true })).toHaveCount(0);
  await mock(context, { listStudioCatalogProposals: "code=502" });
  await page.goto("/catalogue?statut=submitted");
  const panel = page.getByRole("alert").filter({ hasText: "Propositions indisponibles" });
  await expect(panel).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(panel.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/catalogue?statut=submitted");
});

test("a proposal shows the product as described, the missing photo, the catalog's close references and the decisions (F33)", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await expect(page.getByText("Alimentation Wend · Pissy · En revue")).toBeVisible();
  const product = page.getByRole("region", { name: "Riz parfumé" });
  await expect(product).toContainText(/Marque du Marché\s+· sac de 5\s+kg/u);
  await expect(product).toContainText(/Catégorie\s*Alimentation/u);
  await expect(product).toContainText(/Conditionnement\s*Sac de 5\s+kg/u);
  await expect(product).toContainText(/État\s*En revue/u);
  await expect(product).toContainText(/Reçue\s*1er\s+décembre à 16:05/u);
  const photos = page.getByRole("region", { name: "Photos de la boutique" });
  await expect(photos).toContainText("Photo du produit");
  await expect(photos).toContainText("La boutique n’a pas joint de photo.");
  await expect(page.getByRole("region", { name: "Comparer au catalogue" })).toContainText(
    "Riz parfumé · Marque du Marché · sac de 25 kg",
  );
  const decide = page.getByRole("region", { name: "Décider de la proposition" });
  await expect(decide.getByRole("button")).toHaveText([
    "Ajouter au catalogue",
    "Rattacher à une référence existante",
    "Refuser avec un motif",
  ]);
  await expect(page.getByRole("link", { name: "Catalogue", exact: true })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute("href", "/catalogue");
  await accessible(page);
  await shoot(page, "S02-proposition");
});

test("a proposal's note and photos: links to the public derivatives, opened in a new window", async ({
  page,
  context,
}) => {
  await openProposal(
    page,
    context,
    { getStudioCatalogProposal: "example=web-proposal-tv" },
    "/catalogue/cpr_tv_43?file=submitted",
  );
  await expect(page.getByRole("region", { name: "Note de la boutique" })).toContainText(
    "Même modèle que la Smart TV, carton neuf.",
  );
  await expect(page.getByRole("region", { name: "TV 43 pouces" })).toContainText(/Écran\s*43 pouces/u);
  const links = page.getByRole("region", { name: "Photos de la boutique" }).getByRole("link");
  await expect(links).toHaveText(["Ouvrir la photo 1 (nouvelle fenêtre)", "Ouvrir la photo 2 (nouvelle fenêtre)"]);
  await expect(links.first()).toHaveAttribute(
    "href",
    "https://storage.example.invalid/object/public/photos/pho_tv_43_face.jpg",
  );
  await expect(links.first()).toHaveAttribute("target", "_blank");
  await expect(links.first()).toHaveAttribute("rel", "noopener noreferrer");
  // Studio loads no image from another origin (src/headers.ts): the photos stay links.
  await expect(page.locator('img[src*="storage.example.invalid"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/catalogue?statut=submitted",
  );
  await accessible(page);
  await shoot(page, "S02-proposition-photos", ["1280", "390"]);
});

test("a decided proposal shows its decision and the reason the shop reads, with no decision left to take", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { getStudioCatalogProposal: "example=rejected" });
  const decision = page.getByRole("region", { name: "Refusée" });
  await expect(decision).toContainText(/Décidée\s*2\s+décembre à 08:40/u);
  await expect(decision.getByRole("heading", { name: "Motif transmis à la boutique" })).toBeVisible();
  await expect(decision).toContainText("Le format n’est pas précisé sur l’emballage.");
  await expect(
    page.getByText("Cette proposition est déjà décidée : aucune autre décision n’est possible."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Ajouter au catalogue" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chercher une référence existante" })).toHaveCount(0);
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
  await expect(title(page)).toHaveText("Proposition indisponible");
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/catalogue/cpr_riz_5kg");
});

test("an acceptance asks a note for the record, then is recorded with the variant made", async ({ page, context }) => {
  await openProposal(page, context, { decideCatalogProposal: "example=web-decided-accepted" });
  await page.getByRole("button", { name: "Ajouter au catalogue" }).click();
  await expect(title(page)).toHaveText("Ajouter au catalogue");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Effet de la décision" })).toContainText(
    "Une nouvelle référence est créée telle que la boutique l’a décrite.",
  );
  const note = page.getByRole("textbox", { name: "Note pour le dossier" });
  const confirm = page.getByRole("button", { name: "Confirmer l’ajout" });
  await expect(confirm).toBeDisabled();
  await note.focus();
  await note.blur();
  await expect(page.getByText("Indiquez une note pour le dossier, en 500 caractères au plus.")).toBeVisible();
  await expect(note).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/État après confirmation\s*Ajoutée au catalogue/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-ajout-note-manquante", ["1280", "390"]);
  await note.fill("  Nouveau format, vérifié avec la boutique. ");
  await confirm.click();
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(page.getByRole("region", { name: "Suivi de la décision" })).toContainText(
    /La proposition est ajoutée au catalogue\.\s*La note reste dans le dossier\./u,
  );
  const decision = page.getByRole("region", { name: "Ajoutée au catalogue" });
  await expect(decision).toContainText(/Référence\s*Riz parfumé · Marque du Marché · sac de 5 kg/u);
  await expect(decision).toContainText(/Par\s*Ben/u);
  await expect(decision.getByRole("heading", { name: "Note pour le dossier" })).toBeVisible();
  const [request] = await sent(DECISIONS);
  expect(request?.fields).toEqual({ outcome: "accept", reason: "Nouveau format, vérifié avec la boutique." });
  expect(request?.idempotencyKey).toMatch(UUID);
  expect(request?.bearer).toBe("mock-access-token-studio");
  await accessible(page);
  await shoot(page, "S02-decision-enregistree");
});

test("a match chooses a close reference or one found with the catalog's search, with a note", async ({
  page,
  context,
}) => {
  await openProposal(
    page,
    context,
    { getStudioCatalogProposal: "example=web-proposal-tv", decideCatalogProposal: "example=web-decided-tv-matched" },
    "/catalogue/cpr_tv_43",
  );
  await page.getByRole("button", { name: "Chercher une référence existante" }).click();
  await expect(title(page)).toHaveText("Rattacher à une référence existante");
  const close = page.getByRole("group", { name: "Références proches" });
  await expect(close.getByRole("radio")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Chercher une référence" }).fill("kit");
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  const results = page.getByRole("group", { name: "Résultats pour « kit »" });
  await expect(page.locator("#results-title")).toBeFocused();
  // The contract's example search answers every product; the close reference isn't listed twice.
  await expect(results.getByRole("radio")).toHaveCount(5);
  await expect(results.getByText("Smart TV 43 pouces")).toHaveCount(0);
  await expect(results).toContainText(/Huile végétale · 5 L\s*bidon de 5\s+L/u);
  expect((await sent("/v1/catalog/variants")).at(-1)?.path).toBe("/v1/catalog/variants?q=kit");
  const note = page.getByRole("textbox", { name: "Note pour le dossier" });
  await note.fill("Même téléviseur, déjà au catalogue.");
  await note.blur();
  await expect(page.getByText("Choisissez la référence existante.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmer le rattachement" })).toBeDisabled();
  await accessible(page);
  await shoot(page, "S02-rattachement", ["1280", "390", "320"]);
  await close.getByRole("radio", { name: /Smart TV 43 pouces/u }).check();
  await expect(page.getByText("Choisissez la référence existante.")).toHaveCount(0);
  await page.getByRole("button", { name: "Confirmer le rattachement" }).click();
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(page.getByRole("region", { name: "Suivi de la décision" })).toContainText(
    "La proposition est rattachée à Smart TV 43 pouces.",
  );
  const [request] = await sent("/v1/studio/catalog-proposals/cpr_tv_43/decisions");
  expect(request?.fields).toEqual({
    outcome: "match",
    variant_id: "var_smart_tv_43",
    reason: "Même téléviseur, déjà au catalogue.",
  });
});

test("an acceptance the catalog refuses says so, reads the proposal again, and leads to the match", async ({
  page,
  context,
}) => {
  const PROPOSAL = "/v1/studio/catalog-proposals/cpr_tv_43";
  await openProposal(
    page,
    context,
    { getStudioCatalogProposal: "example=web-proposal-tv", decideCatalogProposal: "example=web-accept-held" },
    "/catalogue/cpr_tv_43",
  );
  await page.getByRole("button", { name: "Ajouter au catalogue" }).click();
  await expect(title(page)).toHaveText("Ajouter au catalogue");
  const note = page.getByRole("textbox", { name: "Note pour le dossier" });
  await note.fill("Nouveau modèle.");
  const readBefore = (await sent(PROPOSAL)).length;
  await page.getByRole("button", { name: "Confirmer l’ajout" }).click();
  const problem = page.getByRole("alert", { name: "Décision non enregistrée" });
  await expect(problem.getByRole("heading", { name: "Décision non enregistrée" })).toBeFocused();
  await expect(problem).toHaveText(
    /^Décision non enregistréeLe catalogue n’accepte pas cette référence telle que la boutique l’a décrite\s: une référence porte déjà cette description ou ce libellé, ou ce libellé ne peut pas y être enregistré\. Rien n’a été ajouté\. Rattachez la proposition à la référence qui décrit ce produit, ou refusez-la avec un motif\.$/u,
  );
  // The proposal was read again behind the refusal.
  expect((await sent(PROPOSAL)).length).toBeGreaterThan(readBefore);
  // The match leads; the acceptance stays offered, its note kept.
  const decide = page.getByRole("region", { name: "Décider de la proposition" });
  await expect(decide.getByRole("button")).toHaveText([
    "Rattacher à une référence existante",
    "Confirmer l’ajout",
    "Refuser avec un motif",
    "Revenir à la proposition",
  ]);
  await expect(decide.getByRole("button", { name: "Rattacher à une référence existante" })).toHaveClass(/\bprimary\b/u);
  await expect(note).toHaveValue("Nouveau modèle.");
  await accessible(page);
  await shoot(page, "S02-ajout-deja-au-catalogue", ["1280", "390"]);
  // The same body again sends the same key (T54).
  await page.getByRole("button", { name: "Confirmer l’ajout" }).click();
  await expect(problem.getByRole("heading", { name: "Décision non enregistrée" })).toBeFocused();
  const accepts = await sent(`${PROPOSAL}/decisions`);
  expect(accepts.map((r) => r.fields)).toEqual([
    { outcome: "accept", reason: "Nouveau modèle." },
    { outcome: "accept", reason: "Nouveau modèle." },
  ]);
  expect(accepts[1]?.idempotencyKey).toBe(accepts[0]?.idempotencyKey);
  await page.getByRole("button", { name: "Rattacher à une référence existante" }).click();
  await expect(title(page)).toHaveText("Rattacher à une référence existante");
  await expect(title(page)).toBeFocused();
  await expect(
    page.getByRole("group", { name: "Références proches" }).getByRole("radio", { name: /^Smart TV 43 pouces/u }),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Note pour le dossier" })).toHaveValue("");
  expect(await sent(`${PROPOSAL}/decisions`)).toHaveLength(2);
});

test("a rejection's reason is what the shop reads, and says what's missing (F34; FQ33)", async ({ page, context }) => {
  await openProposal(page, context, { decideCatalogProposal: "example=web-decided-rejected" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await expect(title(page)).toHaveText("Refuser la proposition");
  await expect(page.getByRole("region", { name: "La boutique recevra ce motif" })).toBeVisible();
  const reason = page.getByRole("textbox", { name: "Motif du refus" });
  await expect(page.getByText(/Dites ce qui manque ou ce qui ne convient pas/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-refus");
  await reason.fill("Le format n’est pas précisé sur l’emballage. Ajouter une photo de l’étiquette.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(page.getByRole("region", { name: "Suivi de la décision" })).toContainText(
    "La proposition est refusée. La boutique pourra lire le motif dans le suivi de sa proposition.",
  );
  await expect(
    page.getByRole("region", { name: "Refusée" }).getByRole("heading", { name: "Motif transmis à la boutique" }),
  ).toBeVisible();
  const [request] = await sent(DECISIONS);
  expect(request?.fields).toEqual({
    outcome: "reject",
    reason: "Le format n’est pas précisé sur l’emballage. Ajouter une photo de l’étiquette.",
  });
  await shoot(page, "S02-refus-enregistre", ["1280", "390"]);
});

test("a decision that got no answer may have been recorded: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogProposal: "code=502" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Photo illisible.");
  const confirm = page.getByRole("button", { name: "Confirmer le refus" });
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText(
    "Le service n’a pas répondu\u00a0: la décision a peut-être été enregistrée. Confirmez à nouveau sans rien modifier\u00a0: elle ne sera enregistrée qu’une fois.",
  );
  await expect(problem.getByRole("heading")).toBeFocused();
  await confirm.click();
  await expect.poll(async () => (await sent(DECISIONS)).length).toBe(2);
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Photo de l’étiquette illisible.");
  await confirm.click();
  await expect.poll(async () => (await sent(DECISIONS)).length).toBe(3);
  const keys = (await sent(DECISIONS)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
  await shoot(page, "S02-decision-sans-reponse", ["1280", "390"]);
});

test("a proposal decided meanwhile reloads, and the text typed is shown, not sent again", async ({ page, context }) => {
  await openProposal(page, context, { decideCatalogProposal: "code=409, example=STATE_CONFLICT" });
  await page.getByRole("button", { name: "Ajouter au catalogue" }).click();
  await page.getByRole("textbox", { name: "Note pour le dossier" }).fill("Nouveau format.");
  await mock(context, {
    getStudioCatalogProposal: "example=rejected",
    decideCatalogProposal: "code=409, example=STATE_CONFLICT",
  });
  await page.getByRole("button", { name: "Confirmer l’ajout" }).click();
  await expect(title(page)).toHaveText("Proposition déjà décidée");
  const conflict = page.getByRole("region", { name: "Une autre décision a été enregistrée" });
  await expect(conflict).toContainText(
    "La proposition a été rechargée. Ce que vous avez saisi n’a pas été enregistré.",
  );
  await expect(conflict).toContainText("Proposition · Refusée");
  await expect(conflict).not.toContainText("peut-être");
  await expect(page.getByRole("region", { name: "Votre texte saisi" })).toContainText("Nouveau format.");
  await expect(page.getByRole("region", { name: "Refusée" })).toContainText("Le format n’est pas précisé");
  await accessible(page);
  await shoot(page, "S02-deja-decidee");
  await page.getByRole("button", { name: "Revenir à la proposition" }).click();
  await expect(title(page)).toHaveText("Proposition de produit");
  await expect(page.getByRole("button", { name: "Ajouter au catalogue" })).toHaveCount(0);
  expect(await sent(DECISIONS)).toHaveLength(1);
});

test("a conflict on a proposal still in review says it changed, not that another decision was recorded", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogProposal: "code=409, example=STATE_CONFLICT" });
  await page.getByRole("button", { name: "Ajouter au catalogue" }).click();
  await page.getByRole("textbox", { name: "Note pour le dossier" }).fill("Nouveau format.");
  await page.getByRole("button", { name: "Confirmer l’ajout" }).click();
  await expect(title(page)).toHaveText("Proposition modifiée");
  await expect(page.getByRole("region", { name: "La proposition a changé" })).toContainText("Proposition · En revue");
  await page.getByRole("button", { name: "Revenir à la proposition" }).click();
  await expect(page.getByRole("button", { name: "Ajouter au catalogue" })).toBeVisible();
});

test("after a decision that got no answer, a conflict says the decision recorded may be the operator's own", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogProposal: "code=502" });
  await page.getByRole("button", { name: "Ajouter au catalogue" }).click();
  const note = page.getByRole("textbox", { name: "Note pour le dossier" });
  await note.fill("Nouveau format.");
  await page.getByRole("button", { name: "Confirmer l’ajout" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  await mock(context, {
    getStudioCatalogProposal: "example=rejected",
    decideCatalogProposal: "code=409, example=STATE_CONFLICT",
  });
  await note.fill("Nouveau format confirmé.");
  await page.getByRole("button", { name: "Confirmer l’ajout" }).click();
  await expect(title(page)).toHaveText("Proposition déjà décidée");
  await expect(page.getByRole("region", { name: "Une décision a été enregistrée" })).toContainText(
    "Un envoi précédent est resté sans réponse\u00a0: la décision enregistrée est peut-être la vôtre. Vérifiez-la ci-dessous.",
  );
  const keys = (await sent(DECISIONS)).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});

test("a decision the API refuses shows the refused state without signing out; an ended session signs in again", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogProposal: "code=403, example=FORBIDDEN" });
  await page.getByRole("button", { name: "Ajouter au catalogue" }).click();
  await page.getByRole("textbox", { name: "Note pour le dossier" }).fill("Nouveau format.");
  await page.getByRole("button", { name: "Confirmer l’ajout" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText(/^Référence /u)).toBeVisible();
  await page.getByRole("button", { name: "Revenir à la proposition" }).click();
  await expect(title(page)).toHaveText("Proposition de produit");
  await mock(context, { decideCatalogProposal: "code=401, example=UNAUTHENTICATED" });
  await page.getByRole("button", { name: "Ajouter au catalogue" }).click();
  await page.getByRole("textbox", { name: "Note pour le dossier" }).fill("Nouveau format.");
  await page.getByRole("button", { name: "Confirmer l’ajout" }).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
});

test("a merge starts by choosing the duplicate, then the variant kept, with the catalog's search (F32)", async ({
  page,
  context,
}) => {
  await signIn(context, { getVariant: "example=web-tv-pair", searchVariants: "example=web-tv-search" });
  await page.goto("/catalogue/fusion");
  await expect(title(page)).toHaveText("Choisir le doublon");
  await expect(page.getByText("Choisissez d’abord le doublon, puis la référence à conserver.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Prévisualiser la fusion" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-fusion-doublon", ["1280", "390"]);
  await page.getByRole("searchbox", { name: "Chercher une référence" }).fill("tv 43");
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  await expect(page).toHaveURL(/\/catalogue\/fusion\?q=tv\+43$/u);
  await page.getByRole("link", { name: "Choisir comme doublon TV intelligente 43 pouces" }).click();
  await expect(page).toHaveURL(/doublon=var_smart_tv_43_doublon/u);
  await expect(title(page)).toHaveText("Choisir la référence à conserver");
  await expect(page.getByRole("region", { name: "Doublon à rattacher" })).toContainText(
    /TV intelligente 43 pouces\s*À l’unité\s+· Écran\s+: 43 pouces/u,
  );
  await page.getByRole("searchbox", { name: "Chercher une référence" }).fill("tv 43");
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  // The duplicate isn't offered as the variant kept.
  await expect(page.getByRole("link", { name: /^Conserver cette référence/u })).toHaveCount(1);
  await page.getByRole("link", { name: "Conserver cette référence Smart TV 43 pouces" }).click();
  await expect(page.getByRole("region", { name: "Référence à conserver" })).toContainText(
    "Conserver cette référence principale",
  );
  await expect(page.getByRole("button", { name: "Prévisualiser la fusion" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-fusion-choix");
});

test("a preview shows what the merge moves, and the merge goes out only with the three checks and a reason (F51, F36)", async ({
  page,
  context,
}) => {
  await openMerge(page, context, { mergeVariants: "example=web-merged" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(title(page)).toHaveText("Fusionner deux références");
  const [asked] = await sent(PREVIEWS);
  expect(asked?.fields).toEqual({ source_variant_id: "var_smart_tv_43_doublon", target_variant_id: "var_smart_tv_43" });
  const moved = page.getByRole("region", { name: "Ce que la fusion déplace" });
  await expect(moved).toContainText(/Boutiques qui stockent le doublon\s*1/u);
  await expect(moved).toContainText(/Unités en stock\s*2/u);
  await expect(page.getByText(/^Aperçu valable encore \d+\s+min/u)).toBeVisible();
  const merge = page.getByRole("button", { name: "Fusionner les références" });
  await expect(merge).toBeDisabled();
  const reason = page.getByRole("textbox", { name: "Motif de la décision" });
  await reason.fill("Même téléviseur, même emballage.");
  await reason.blur();
  await expect(page.getByText("Cochez les trois contrôles avant de fusionner.")).toBeVisible();
  await page.getByRole("checkbox", { name: "Même marque" }).check();
  await accessible(page);
  await shoot(page, "S02-fusion-apercu");
  await page.getByRole("checkbox", { name: "Même variante" }).check();
  await page.getByRole("checkbox", { name: "Même conditionnement" }).check();
  await merge.click();
  await expect(title(page)).toHaveText("Fusion faite");
  await expect(page.getByText(/^2\s+décembre à 08:41 · Ben$/u)).toBeVisible();
  const done = page.getByRole("region", { name: "Références fusionnées" });
  await expect(done).toContainText(/Mouvements de stock enregistrés\s*2/u);
  await expect(done).toContainText("Motif · Même téléviseur, même emballage.");
  await expect(page.getByRole("region", { name: "Référence conservée" })).toContainText("Smart TV 43 pouces");
  const [request] = await sent(MERGES);
  expect(request?.fields).toEqual({ preview_id: "vmp_tv_duplicate", reason: "Même téléviseur, même emballage." });
  expect(request?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S02-fusion-faite");
});

test("a merge waits while units of the duplicate are reserved or pooled (F35)", async ({ page, context }) => {
  await openMerge(page, context, { previewVariantMerge: "code=409, example=UNITS_COMMITTED" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  await expect(title(page)).toHaveText("Fusion bloquée");
  const lock = page.getByRole("region", { name: "Des unités sont engagées" });
  await expect(lock).toContainText(
    "Des unités du doublon sont réservées ou allouées à un Plan d’offre. La fusion doit attendre leur résolution.",
  );
  await expect(lock).toContainText("Rien n’a été fusionné.");
  await expect(page.getByRole("button", { name: "Fusionner les références" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Revenir au catalogue" })).toHaveAttribute("href", "/catalogue");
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
  for (const check of ["Même marque", "Même variante", "Même conditionnement"]) {
    await page.getByRole("checkbox", { name: check }).check();
  }
  await page.getByRole("textbox", { name: "Motif de la décision" }).fill("Même téléviseur.");
  await page.getByRole("button", { name: "Fusionner les références" }).click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  await expect(page.getByRole("region", { name: "L’aperçu n’est plus valable" })).toContainText(
    "Rien n’a été fusionné.",
  );
  await accessible(page);
  await shoot(page, "S02-fusion-perimee");
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(title(page)).toHaveText("Fusionner deux références");
  await expect(page.getByRole("textbox", { name: "Motif de la décision" })).toHaveValue("Même téléviseur.");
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
  await page.getByRole("textbox", { name: "Motif de la décision" }).fill("Même téléviseur.");
  await expect(title(page)).toHaveText("Aperçu périmé", { timeout: 6000 });
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "L’aperçu n’est plus valable" })).toContainText(
    "Rien n’a été fusionné.",
  );
  // The new preview is asked from the page's own out-of-date step, with the reason typed. While it
  // runs (held here for a moment), the page stays "Aperçu périmé": it never says a merge is on its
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
  await expect(title(page)).toHaveText("Fusionner deux références");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Motif de la décision" })).toHaveValue("Même téléviseur.");
  await expect(page.getByText(/^Aperçu valable encore \d+\s+min/u)).toBeVisible();
  expect(await sent(PREVIEWS)).toHaveLength(2);
  expect(await sent(MERGES)).toEqual([]);
});

test("a merge that got no answer may have been made: its retry sends the same key (T54)", async ({ page, context }) => {
  await openMerge(page, context, { mergeVariants: "code=502" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  for (const check of ["Même marque", "Même variante", "Même conditionnement"]) {
    await page.getByRole("checkbox", { name: check }).check();
  }
  await page.getByRole("textbox", { name: "Motif de la décision" }).fill("Même téléviseur.");
  const merge = page.getByRole("button", { name: "Fusionner les références" });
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
  await page.getByRole("textbox", { name: "Motif de la décision" }).fill("Même téléviseur, même boîte.");
  await merge.click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  const stale = page.getByRole("region", { name: "L’aperçu n’est plus valable" });
  await expect(stale).toContainText("la fusion a peut-être été faite. Vérifiez le doublon avant de recommencer.");
  await expect(stale).not.toContainText("Rien n’a été fusionné.");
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
  await expect(
    page.getByText("Le doublon et la référence conservée doivent être deux références différentes."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Prévisualiser la fusion" })).toHaveCount(0);
});
