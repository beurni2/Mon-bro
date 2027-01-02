// S02 / Archivage against the contract's mock (studio §6.3, §14.1; cat §2.3, §11.1; T1, T54, T59,
// T72): "Archiver" on a published product's page; the preview of what archiving touches, in counts (a
// family's variants too), beside its actions; the archive sent with the preview's id, the trimmed
// reason and a key; a reason missing; a preview the API no longer takes, or whose time ran out in the
// page; an archive that got no answer, sent again with the same key; a product archived or never published;
// and the refused and missing states. Each test shows what Studio's server sent the API.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  confirmedBy,
  fact,
  mock,
  notTaken,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  studioSession,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const ENTRY = "/catalogue/produits/var_telesahel_43ts";
const ARCHIVE = `${ENTRY}/archiver`;
const PREVIEWS = "/v1/studio/catalog-archive-previews";
const ARCHIVES = "/v1/studio/catalog-archives";
const REASON = "Modèle retiré de la vente par le fabricant.";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif" });
const confirm = (page: Page) => page.getByRole("button", { name: "Archiver le produit" });
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const TELESAHEL = {
  getStudioCatalogEntry: "example=web-entry-telesahel",
  previewCatalogArchive: "example=web-archive-telesahel",
} as const;

async function openArchive(page: Page, context: BrowserContext, choices: Readonly<Record<string, string>> = {}) {
  await signIn(context, { ...TELESAHEL, ...choices });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Archiver le produit");
}

test("“Archiver” previews what archiving touches, and the archive goes with the preview’s id, the reason and a key (T54, T72)", async ({
  page,
  context,
}) => {
  await signIn(context, { ...TELESAHEL, archiveCatalogEntry: "example=web-telesahel-archived" });
  await page.goto(ENTRY);
  await actions(page).getByRole("link", { name: "Archiver" }).click();
  await expect(title(page)).toHaveText("Archiver le produit");
  await expect(page).toHaveURL(ARCHIVE);
  // The page's own preview, which changes nothing.
  expect((await sent(PREVIEWS)).map((r) => r.body)).toEqual([{ entry_id: "var_telesahel_43ts" }]);
  await expect(page.locator(".page-head")).toHaveText("Archiver le produitTélésahel 43TS · 43 pouces");
  const touches = page.getByRole("region", { name: "Ce que l’archivage touche" });
  await expect(touches.locator("dt")).toHaveText([
    "Mises en vente par les boutiques",
    "Demandes ouvertes",
    "Offres ouvertes",
    "Réservations en cours",
    "Unités en stock dans les boutiques",
    "Plans d’offre en cours",
  ]);
  await expect(touches.locator("dd")).toHaveText(["2", "1", "1", "1", "4", "1"]);
  await expect(page.getByRole("region", { name: "Ce qui s’arrête" }).getByRole("listitem")).toHaveText([
    "Les boutiques ne peuvent plus l’ajouter. Les acheteurs ne le trouvent plus dans leurs recherches et ne peuvent plus le choisir pour une nouvelle demande ni pour un nouveau Plan d’achat.",
    "Les boutiques qui le vendent ne reçoivent plus de demandes pour lui.",
    "Les demandes ouvertes pour lui restent ouvertes, mais aucune boutique ne peut plus y répondre.",
    /^Ces offres ouvertes prennent fin\s: plus personne ne peut les réserver\.$/u,
    "Les unités que personne n’a réservées et qu’aucun Plan d’offre ne garde restent comptées, mais ne peuvent plus être vendues.",
  ]);
  await expect(page.getByRole("region", { name: "Ce qui reste" }).locator("p")).toHaveText([
    "Les réservations, les ventes et les dossiers de litige, chacun avec sa version.",
    "Une réservation en cours continue jusqu’au retrait, à l’annulation ou à son échéance.",
    "Un Plan d’offre en cours continue jusqu’à sa fin, aux mêmes conditions.",
  ]);
  // Said before it's confirmed: nothing undoes an archive (FQ78).
  await expect(actions(page)).toContainText(
    /C’est définitif\s: ce produit ne pourra être ni publié à nouveau, ni recréé\./u,
  );
  await expect(actions(page).getByText(/^Aperçu valable encore 9\s+min/u)).toBeVisible();
  // A duplicate is merged, not archived.
  await expect(actions(page)).toContainText("Si c’est un doublon, fusionnez-le plutôt.");
  await expect(actions(page).getByRole("link", { name: "Fusionner avec un autre produit" })).toHaveAttribute(
    "href",
    "/catalogue/fusion?doublon=var_telesahel_43ts",
  );
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", ENTRY);
  await reason(page).fill(REASON);
  await confirmedBy(page, confirm(page), "Ben · Administration · prise d’effet à la confirmation");
  await accessible(page);
  await shoot(page, "S02-archivage");

  await reason(page).fill(`  ${REASON} `);
  await confirm(page).click();
  await expect(title(page)).toHaveText("Produit archivé");
  await expect(title(page)).toBeFocused();
  await expect(
    page.getByText("Les boutiques ne peuvent plus l’ajouter, et il ne reçoit plus de demande."),
  ).toBeVisible();
  await expect(fact(page, "Archivé")).toHaveText(/^2\s+décembre à 08:41$/u);
  await expect(fact(page, "Par")).toHaveText("Ben");
  await expect(fact(page, "Motif")).toHaveText(REASON);
  await expect(page.getByRole("link", { name: "Revenir au produit" })).toHaveAttribute("href", ENTRY);
  const archives = await sent(ARCHIVES);
  expect(archives).toHaveLength(1);
  expect(archives[0]?.method).toBe("POST");
  expect(archives[0]?.body).toEqual({ preview_id: "prv_archive_telesahel_43ts_web", reason: REASON });
  expect(archives[0]?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S02-entree-archivee");
});

test("a family’s archive counts its published variants, which stay published out of its browse, and never speaks of a shop that sells it", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entries-by-id",
    previewCatalogArchive: "example=web-archive-tv43",
    archiveCatalogEntry: "example=web-tv43-archived",
  });
  await page.goto("/catalogue/produits/prd_smart_tv_43/archiver");
  await expect(title(page)).toHaveText("Archiver le produit");
  // Nothing here speaks of a shop that sells it: a shop never sells a general product.
  const touches = page.getByRole("region", { name: "Ce que l’archivage touche" });
  await expect(touches.locator("dt")).toHaveText(["Produits exacts publiés", "Demandes ouvertes", "Offres ouvertes"]);
  await expect(fact(touches, "Produits exacts publiés")).toHaveText("2");
  await expect(page.getByRole("region", { name: "Ce qui s’arrête" }).getByRole("listitem")).toHaveText([
    "Les acheteurs ne le trouvent plus dans leurs recherches et ne peuvent plus le choisir pour une nouvelle demande ni pour un nouveau Plan d’achat. Il ne reçoit plus de produit exact.",
    "Les demandes ouvertes pour lui n’arrivent plus à aucune boutique.",
    /^Ces offres ouvertes prennent fin\s: plus personne ne peut les réserver\.$/u,
    "Ses produits exacts restent publiés, mais ne sont plus proposés sous ce produit général.",
  ]);
  // The merge is for a duplicate variant: a family isn't pointed there.
  await expect(page.getByRole("link", { name: /^Fusionner/u })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-archivage-famille");

  // Once archived, what it says is true of a general product too.
  await reason(page).fill(REASON);
  await confirm(page).click();
  await expect(title(page)).toHaveText("Produit archivé");
  await expect(page.getByText("Il ne reçoit plus de demande ni de nouveau produit exact.")).toBeVisible();
  await expect(page.getByText("Les boutiques ne peuvent plus l’ajouter")).toHaveCount(0);
});

test("archiving a product followed in Le Prix du Jour counts what ends there too (cat §9.3)", async ({
  page,
  context,
}) => {
  await openArchive(page, context, { previewCatalogArchive: "example=web-archive-telesahel-followed" });
  const touches = page.getByRole("region", { name: "Ce que l’archivage touche" });
  await expect(touches.locator("dt")).toHaveText([
    "Mises en vente par les boutiques",
    "Demandes ouvertes",
    "Offres ouvertes",
    "Réservations en cours",
    "Unités en stock dans les boutiques",
    "Prix confirmés en cours",
    "Demandes de prix ouvertes",
    "Alertes de prix actives",
  ]);
  await expect(touches.locator("dd")).toHaveText(["2", "1", "1", "1", "4", "2", "1", "3"]);
  const stops = page.getByRole("region", { name: "Ce qui s’arrête" }).getByRole("listitem");
  await expect(stops).toHaveCount(8);
  await expect(stops.nth(4)).toHaveText(
    "Les unités que personne n’a réservées restent comptées, mais ne peuvent plus être vendues ni corrigées.",
  );
  await expect(stops.nth(5)).toHaveText(/^Il quitte Le Prix du Jour\s: ses prix ne s’affichent plus\.$/u);
  await expect(stops.nth(6)).toHaveText("Les demandes de prix ouvertes se terminent.");
  await expect(stops.nth(7)).toHaveText("Les alertes de prix ne préviennent plus.");
  await accessible(page);
  await shoot(page, "S02-archiver-suivi");
});

test("archiving a product some Plans d'achat ask for says who stops and what goes on (FQ78)", async ({
  page,
  context,
}) => {
  await openArchive(page, context, { previewCatalogArchive: "example=wanted" });
  const touches = page.getByRole("region", { name: "Ce que l’archivage touche" });
  await expect(touches.locator("dt").last()).toHaveText("Plans d’achat en cours");
  await expect(touches.locator("dd").last()).toHaveText("1");
  await expect(page.getByRole("region", { name: "Ce qui s’arrête" })).toContainText(
    "Personne ne peut plus rejoindre un Plan d’achat en cours pour lui, et aucune boutique ne peut plus y répondre.",
  );
  const stays = page.getByRole("region", { name: "Ce qui reste" }).locator("p");
  await expect(stays.last()).toHaveText("Un Plan d’achat en cours reste visible.");
  await accessible(page);
  await shoot(page, "S02-archivage-plans-achat", ["1280", "390"]);

  // A general product: a shop answers with one of its exact products, which isn't counted here.
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entries-by-id",
    previewCatalogArchive: "example=web-archive-tv43-wanted",
  });
  await page.goto("/catalogue/produits/prd_smart_tv_43/archiver");
  await expect(touches.locator("dd").last()).toHaveText("2");
  await expect(stays.last()).toHaveText(
    "Un Plan d’achat en cours reste visible, et les Plans d’offre qui y répondent déjà continuent.",
  );
});

test("archiving a product nobody uses says nothing of what isn't there", async ({ page, context }) => {
  await openArchive(page, context, { previewCatalogArchive: "example=web-archive-telesahel-unused" });
  const touches = page.getByRole("region", { name: "Ce que l’archivage touche" });
  await expect(touches.locator("dd")).toHaveText(["0", "0", "0", "0", "0"]);
  await expect(page.getByRole("region", { name: "Ce qui s’arrête" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Ce qui reste" }).locator("p")).toHaveCount(1);
});

test("the archive isn’t sent without a reason, and the field says so", async ({ page, context }) => {
  await openArchive(page, context);
  await confirm(page).click();
  await expect(reason(page)).toBeFocused();
  await expect(reason(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Indiquez le motif de l’archivage, en 500 caractères au plus.")).toBeVisible();
  expect(await sent(ARCHIVES)).toEqual([]);
  await shoot(page, "S02-archivage-motif-manquant", ["1280", "390"]);
});

test("a preview the API no longer takes is out of date, nothing archived, and a new one keeps the reason", async ({
  page,
  context,
}) => {
  await openArchive(page, context, { archiveCatalogEntry: "code=409, example=PREVIEW_STALE" });
  await reason(page).fill(REASON);
  await confirm(page).click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  await expect(actions(page)).toContainText("Rien n’a été archivé.");
  await expect(actions(page)).toContainText(/Dernier aperçu · 2\s+décembre à 08:40/u);
  // One way on: a new preview, the reason kept.
  await expect(confirm(page)).toHaveCount(0);
  await expect(actions(page).getByRole("button")).toHaveText(["Prévisualiser à nouveau"]);
  await expect(reason(page)).toHaveValue(REASON);
  await accessible(page);
  await shoot(page, "S02-archivage-perime");
  await actions(page).getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(title(page)).toHaveText("Archiver le produit");
  await expect(reason(page)).toHaveValue(REASON);
  expect(await sent(PREVIEWS)).toHaveLength(2);
});

test("a preview’s time runs on the API’s clock, and the page shows it out of date when it runs out (T1)", async ({
  page,
  context,
}) => {
  await openArchive(page, context, { previewCatalogArchive: "example=web-archive-telesahel-soon" });
  await expect(page.getByText(/^Aperçu valable encore [123]\s+s$/u)).toBeVisible();
  await reason(page).fill(REASON);
  await expect(title(page)).toHaveText("Aperçu périmé", { timeout: 6000 });
  await expect(title(page)).toBeFocused();
  await expect(actions(page)).toContainText("Rien n’a été archivé.");
  // The new preview is asked from the page's own out-of-date step, with the reason typed. While it
  // runs (held here for a moment), the page stays "Aperçu périmé": it never says an archive is on
  // its way.
  await mock(context, TELESAHEL);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === ARCHIVE,
    async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    },
  );
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toBeDisabled();
  await expect(title(page)).toHaveText("Aperçu périmé");
  await expect(page.getByText("Archivage en cours…")).toHaveCount(0);
  release();
  await expect(title(page)).toHaveText("Archiver le produit");
  await expect(title(page)).toBeFocused();
  await expect(reason(page)).toHaveValue(REASON);
  await expect(page.getByText(/^Aperçu valable encore \d+\s+min/u)).toBeVisible();
  expect(await sent(PREVIEWS)).toHaveLength(2);
  expect(await sent(ARCHIVES)).toEqual([]);
});

test("an archive that got no answer may have been made: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await openArchive(page, context, { archiveCatalogEntry: "code=502" });
  await reason(page).fill(REASON);
  await confirm(page).click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText("le produit a peut-être été archivé");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(reason(page)).toHaveValue(REASON);
  await confirm(page).click();
  await expect.poll(async () => (await sent(ARCHIVES)).length).toBe(2);
  const keys = (await sent(ARCHIVES)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  // The attempts ran no new preview: the page's first one is still the one shown.
  expect(await sent(PREVIEWS)).toHaveLength(1);
  await shoot(page, "S02-archivage-sans-reponse", ["1280", "390"]);
  // A refusal of an edited reason says nothing about the first attempt: it may still have been made.
  await mock(context, { ...TELESAHEL, archiveCatalogEntry: "code=422, example=INVALID_REQUEST" });
  await reason(page).fill("Retiré.");
  await confirm(page).click();
  await notTaken(
    page,
    "Un envoi précédent est resté sans réponse\u00a0: le produit a peut-être été archivé. Vérifiez sa fiche avant de recommencer.",
  );
  // Sent without a reason: nothing goes out, and the doubt is still said.
  await reason(page).fill("");
  await confirm(page).click();
  await expect(reason(page)).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "le produit a peut-être été archivé" })).toBeVisible();
  expect(await sent(ARCHIVES)).toHaveLength(3);
  // The reason edited, a new key: an out-of-date answer to it can't say the first went nowhere.
  await mock(context, { ...TELESAHEL, archiveCatalogEntry: "code=409, example=PREVIEW_STALE" });
  await reason(page).fill("Modèle retiré par le fabricant.");
  await confirm(page).click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  await expect(actions(page)).toContainText(
    "le produit a peut-être été archivé. Vérifiez sa fiche avant de recommencer.",
  );
  await expect(actions(page)).not.toContainText("Rien n’a été archivé.");
  // It may be archived: nothing is left to cancel.
  await expect(actions(page).getByRole("link", { name: "Annuler" })).toHaveCount(0);
  await expect(actions(page).getByRole("link", { name: "Revenir au produit" })).toHaveAttribute("href", ENTRY);
  const later = (await sent(ARCHIVES)).map((r) => r.idempotencyKey);
  expect(later).toHaveLength(4);
  expect(later[3]).not.toBe(keys[0]);
});

test("a product archived meanwhile can’t be archived from here; one archived or never published has nothing to archive", async ({
  page,
  context,
}) => {
  // The page's preview finds it archived meanwhile.
  await signIn(context, { ...TELESAHEL, previewCatalogArchive: "code=409, example=STATE_CONFLICT" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Archivage impossible");
  await expect(page.getByText(/^Il est déjà archivé, ou il n’est pas publié\./u)).toBeVisible();
  await shoot(page, "S02-archivage-impossible", ["1280", "390"]);

  // Archived: its page says so, and offers no archive.
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel-archived" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Archivage impossible");
  await expect(
    page.getByText(
      /^Ce produit est déjà archivé\s: les boutiques ne peuvent plus l’ajouter, et il ne reçoit plus de demande\./u,
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir au produit" })).toHaveAttribute("href", ENTRY);
  await shoot(page, "S02-archivage-deja-archivee", ["1280", "390"]);
  await page.goto(ENTRY);
  await expect(actions(page)).toContainText(/Ce produit est archivé\s:/u);
  await expect(actions(page).getByRole("link")).toHaveCount(0);

  // A general product archived says what ended for it: no shop ever added it.
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-tv43-archived" });
  await page.goto("/catalogue/produits/prd_smart_tv_43/archiver");
  await expect(
    page.getByText(
      /^Ce produit général est déjà archivé\s: il ne reçoit plus de demande ni de nouveau produit exact\./u,
    ),
  ).toBeVisible();
  await page.goto("/catalogue/produits/prd_smart_tv_43");
  await expect(actions(page)).toContainText(/Ce produit général est archivé\s:/u);

  // Never published: its draft is discarded instead.
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  await page.goto("/catalogue/produits/var_telesahel_32ts/archiver");
  await expect(title(page)).toHaveText("Archivage impossible");
  await expect(page.getByText(/^Ce produit n’a jamais été publié\s: il n’y a rien à archiver\./u)).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir au produit" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_32ts",
  );
  await shoot(page, "S02-archivage-jamais-publiee", ["1280", "390"]);
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(page.getByRole("button", { name: "Abandonner le brouillon" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Archiver" })).toHaveCount(0);
  expect(await sent(PREVIEWS)).toEqual([]);
});

test("a preview that couldn’t be made is asked again from the page; a missing product is missing", async ({
  page,
  context,
}) => {
  await openArchive(page, context, { previewCatalogArchive: "code=502" });
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu indisponible" })).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
  // The reason can be written meanwhile, and goes with the new preview.
  await reason(page).fill(REASON);
  await shoot(page, "S02-archivage-apercu-indisponible", ["1280", "390"]);
  await mock(context, TELESAHEL);
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(confirm(page)).toBeVisible();
  await expect(reason(page)).toHaveValue(REASON);
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu indisponible" })).toHaveCount(0);

  await signIn(context, { ...TELESAHEL, previewCatalogArchive: "code=404, example=NOT_FOUND" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Produit introuvable");
  await expect(confirm(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toHaveCount(0);

  await signIn(context, { getStudioCatalogEntry: "example=web-entry-missing" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Produit introuvable");
  await page.goto("/catalogue/produits/..%2Fx/archiver");
  await expect(title(page)).toHaveText("Produit introuvable");
  expect(await sent(PREVIEWS)).toEqual([]);
});

test("support is refused the archive, and the product’s page offers it only to an administrator", async ({
  page,
  context,
}) => {
  await signIn(context, { ...TELESAHEL, getStudioOverview: "example=web-support" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Accès refusé");
  expect(await sent(PREVIEWS)).toEqual([]);
  await page.goto(ENTRY);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Archiver" })).toHaveCount(0);
  // The page's own preview refused by the API: the page is refused, with its reference.
  await signIn(context, { ...TELESAHEL, previewCatalogArchive: "code=403, example=FORBIDDEN" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(confirm(page)).toHaveCount(0);
  // The archive refused by the API to this account: the refused state, without signing out.
  await signIn(context, { ...TELESAHEL, archiveCatalogEntry: "code=403, example=FORBIDDEN" });
  await page.goto(ARCHIVE);
  await reason(page).fill(REASON);
  await confirm(page).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("link", { name: "Revenir au produit" })).toHaveAttribute("href", ENTRY);
});
