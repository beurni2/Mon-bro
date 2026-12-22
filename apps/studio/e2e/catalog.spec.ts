// S02's catalogue against the contract's mock (spec §6, §19, §24, §26; ux §19, §27; T1, T22, T54,
// T59; FQ33): a Stage 1 proposal (F33) as the API answered it before slice 2d, without its version,
// which Studio can't decide (the queue, submissions v2's reads and slice 4b's decisions are
// e2e/submissions.spec.ts's and e2e/decisions.spec.ts's), the merge of a duplicate variant (F32,
// handoff 1's F51), blocked (F35), out of date and made (F36), and the refused state (F47), with what
// Studio's server sent the API: each merge's body, and its Idempotency-Key kept across a retry.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  confirmedBy,
  mock,
  plant,
  refusedInDoubt,
  resetSeen,
  seenByApi,
  shoot,
  studioSession,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MERGES = "/v1/studio/variant-merges";
const PREVIEWS = "/v1/studio/variant-merge-previews";
const BOTH = "/catalogue/fusion?doublon=var_smart_tv_43_doublon&cible=var_smart_tv_43";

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
  await expect(title(page)).toHaveText("Examiner la proposition");
}

async function openMerge(page: Page, context: BrowserContext, choices: Readonly<Record<string, string>> = {}) {
  await signIn(context, { getVariant: "example=web-tv-pair", ...choices });
  await page.goto(BOTH);
  await expect(title(page)).toHaveText("Choisir la référence à conserver");
}

test("a proposal without its version shows the product, the missing photo and the close references, and offers no decision (F33)", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await expect(page.getByText("cpr_riz_5kg · Alimentation Wend · Pissy", { exact: true })).toBeVisible();
  // Part 7's F06: its status alone as a badge, with no version to show.
  await expect(page.locator(".page-head .badges .badge")).toHaveText(["En revue"]);
  const product = page.getByRole("region", { name: "Description de la boutique" });
  await expect(product).toContainText(/^Description de la boutique\s*Marque du Marché\s+· Riz parfumé\s*Catégorie/u);
  await expect(product).toContainText(/Référence fabricant\s*Non renseignée/u);
  await expect(product).toContainText(/Catégorie\s*Alimentation/u);
  await expect(product).toContainText(/Conditionnement\s*Sac de 5\s+kg/u);
  await expect(product).toContainText(/Reçue\s*1er\s+décembre à 16:05/u);
  const photos = page.getByRole("region", { name: "Photo de référence · preuve privée" });
  await expect(photos).toContainText("Photo du produit");
  await expect(photos).toContainText("La boutique n’a pas joint de photo.");
  await expect(page.getByRole("region", { name: "Références proches" })).toContainText(
    "Riz parfumé · Marque du Marché · sac de 25 kg",
  );
  // The contract's Stage 1 example predates slice 2d's version, which a decision sends back in
  // If-Match: nothing to decide from this read.
  const decide = page.getByRole("region", { name: "Poursuivre la revue" });
  await expect(decide).toContainText("Cette proposition ne donne pas sa version : rechargez la page avant de décider.");
  await expect(decide.getByRole("button")).toHaveCount(0);
  // F06's way to read it again: the same proposal, its whole page made again.
  const refresh = decide.getByRole("link", { name: "Actualiser" });
  await expect(refresh).toHaveAttribute("href", "/catalogue/cpr_riz_5kg");
  await expect(refresh).toHaveClass(/secondary-button/u);
  await expect(decide).toContainText("La décision et son motif restent dans le dossier.");
  await expect(page.getByRole("link", { name: "Catalogue", exact: true })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute("href", "/catalogue");
  await accessible(page);
  await shoot(page, "S02-proposition-sans-version", ["1280", "390"]);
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
  await expect(page.getByRole("region", { name: "Description de la boutique" })).toContainText(/Écran\s*43 pouces/u);
  const links = page.getByRole("region", { name: "Photo de référence · preuve privée" }).getByRole("link");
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
  // Part 7's F05: the result as the decision's badge; when and why in "Action enregistrée".
  await expect(page.getByRole("region", { name: "Refusée" })).toBeVisible();
  const action = page.getByRole("region", { name: "Action enregistrée" });
  await expect(action).toContainText(/2\s+décembre à 08:40/u);
  await expect(action).toContainText(/Motif transmis à la boutique\s+· Le format n’est pas précisé sur l’emballage\./u);
  // No decision left to take: no card offers one.
  await expect(page.getByRole("region", { name: "Poursuivre la revue" })).toHaveCount(0);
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
  await expect(title(page)).toHaveText("Proposition indisponible");
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/catalogue/cpr_riz_5kg");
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
  await confirmedBy(page, page.getByRole("button", { name: "Fusionner les références", exact: true }));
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
  await expect(title(page)).toHaveText("Aperçu de fusion périmé");
  await expect(page.getByText(/^Doublon\s\S.*\s→\sréférence\s\S/u)).toBeVisible();
  await expect(page.getByRole("region", { name: "L’aperçu n’est plus valable" })).toContainText(
    "Rien n’a été fusionné.",
  );
  await expect(page.getByRole("region", { name: "Fusion prévue" })).toContainText(
    /Aperçu\sinitial\s*\d.*Doublon\s*\S.*Référence\sconservée\s*\S.*Les\sréférences\shistoriques\set\sles\sengagements\srestent\sconservés\./u,
  );
  await expect(page.getByRole("region", { name: "Motif conservé" })).toContainText("Même téléviseur.");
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
  await expect(title(page)).toHaveText("Aperçu de fusion périmé", { timeout: 6000 });
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "L’aperçu n’est plus valable" })).toContainText(
    "Rien n’a été fusionné.",
  );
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
  await expect(title(page)).toHaveText("Aperçu de fusion périmé");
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
  await expect(title(page)).toHaveText("Aperçu de fusion périmé");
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

test("a merge refused after one that got no answer says the first may have been made, never that nothing changed", async ({
  page,
  context,
}) => {
  await openMerge(page, context, { mergeVariants: "code=502" });
  await page.getByRole("button", { name: "Prévisualiser la fusion" }).click();
  for (const check of ["Même marque", "Même variante", "Même conditionnement"]) {
    await page.getByRole("checkbox", { name: check }).check();
  }
  const reason = page.getByRole("textbox", { name: "Motif de la décision" });
  await reason.fill("Même téléviseur.");
  const merge = page.getByRole("button", { name: "Fusionner les références" });
  await merge.click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, { getVariant: "example=web-tv-pair", mergeVariants: "code=422, example=INVALID_REQUEST" });
  await reason.fill("Même téléviseur, même boîte.");
  await merge.click();
  const problem = page.getByRole("alert").filter({ hasText: "Fusion non faite" });
  await expect(problem.getByRole("heading")).toBeFocused();
  await refusedInDoubt(
    page,
    "Un envoi précédent est resté sans réponse\u00a0: la fusion a peut-être été faite. Vérifiez le doublon avant de recommencer.",
  );
  const keys = (await sent(MERGES)).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});
