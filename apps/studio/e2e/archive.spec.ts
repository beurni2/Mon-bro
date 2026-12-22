// S02 / Archivage against the contract's mock (handoff 3's F22; cat §2.3, §11.1; T1, T54, T59,
// T72): "Archiver l'entrée" on a published entry's page; the preview of what archiving touches, in
// counts (a family's variants too); the archive sent with the preview's id, the trimmed reason and a
// key; a reason missing; a preview the API no longer takes, or whose time ran out in the page; an
// archive that got no answer, sent again with the same key; an entry archived or never published;
// and the refused and missing states. Each test shows what Studio's server sent the API.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, box, confirmedBy, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const ENTRY = "/catalogue/produits/var_telesahel_43ts";
const ARCHIVE = `${ENTRY}/archiver`;
const PREVIEWS = "/v1/studio/catalog-archive-previews";
const ARCHIVES = "/v1/studio/catalog-archives";
const REASON = "Modèle retiré de la vente par le fabricant.";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif" });
const confirm = (page: Page) => page.getByRole("button", { name: "Archiver l’entrée" });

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
  await expect(title(page)).toHaveText("Archiver une entrée");
}

test("“Archiver l’entrée” previews what archiving touches, and the archive goes with the preview’s id, the reason and a key (F22; T54, T72)", async ({
  page,
  context,
}) => {
  await signIn(context, { ...TELESAHEL, archiveCatalogEntry: "example=web-telesahel-archived" });
  await page.goto(ENTRY);
  await page.getByRole("link", { name: "Archiver l’entrée" }).click();
  await expect(title(page)).toHaveText("Archiver une entrée");
  await expect(page).toHaveURL(ARCHIVE);
  // The page's own preview, which changes nothing.
  expect((await sent(PREVIEWS)).map((r) => r.body)).toEqual([{ entry_id: "var_telesahel_43ts" }]);
  await expect(page.getByText("var_telesahel_43ts · Télésahel 43TS · 43 pouces")).toBeVisible();
  const card = page.getByRole("region", { name: "Télésahel 43TS · 43 pouces" });
  for (const [label, figure] of [
    ["Enregistrements actifs des boutiques", "2"],
    ["Demandes ouvertes qui la nomment", "1"],
    ["Offres ouvertes qui la nomment", "1"],
  ] as const) {
    await expect(card.locator(".row", { hasText: label })).toContainText(figure);
  }
  await expect(card).not.toContainText("Variantes publiées de la famille");
  await expect(card).toContainText("Nouvelles inscriptions, nouvelles demandes et découverte de cette entrée.");
  await expect(card).toContainText("Les enregistrements actifs des boutiques ne donnent plus accès aux demandes.");
  await expect(card).toContainText("Références, offres et plans convenus, réservations et dossiers de litige.");
  await expect(
    page.getByText(
      "Les références, versions convenues et dossiers de litige sont conservés. Aucun engagement existant n’est réécrit.",
    ),
  ).toBeVisible();
  await expect(page.getByText("À la confirmation", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Aperçu valable encore 9\s+min/u)).toBeVisible();
  // A duplicate is merged, not archived.
  await expect(page.getByText("Pour rattacher un doublon, utiliser le parcours Fusion.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Fusionner deux références" })).toHaveAttribute(
    "href",
    "/catalogue/fusion",
  );
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", ENTRY);
  await reason(page).fill(REASON);
  await confirmedBy(page, page.getByRole("button", { name: "Archiver l’entrée", exact: true }));
  await accessible(page);
  await shoot(page, "S02-archivage");

  await reason(page).fill(`  ${REASON} `);
  await confirm(page).click();
  await expect(title(page)).toHaveText("Entrée archivée");
  await expect(title(page)).toBeFocused();
  // F32: the outcome's card with who and when, then the entry's with its reason, then what stays.
  const done = page.getByRole("region", { name: "Entrée archivée" });
  await expect(done).toContainText("L’entrée ne reçoit plus de nouvel enregistrement ni de nouvelle demande.");
  await expect(done.getByText(/^2\s+décembre à 08:41 · Ben$/u)).toBeVisible();
  const archived = page.getByRole("region", { name: "Télésahel 43TS · 43 pouces" });
  await expect(archived).toHaveText(`Télésahel 43TS · 43 poucesMotif · ${REASON}`);
  expect(await box(done).then((b) => b.y)).toBeLessThan(await box(archived).then((b) => b.y));
  await expect(page.getByRole("link", { name: "Revenir à l’entrée" })).toHaveAttribute("href", ENTRY);
  const archives = await sent(ARCHIVES);
  expect(archives).toHaveLength(1);
  expect(archives[0]?.method).toBe("POST");
  expect(archives[0]?.body).toEqual({ preview_id: "prv_archive_telesahel_43ts_web", reason: REASON });
  expect(archives[0]?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S02-entree-archivee");
});

test("a family’s preview counts its published variants, which stay published out of its browse", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entries-by-id",
    previewCatalogArchive: "example=web-archive-tv43",
  });
  await page.goto("/catalogue/produits/prd_smart_tv_43/archiver");
  await expect(title(page)).toHaveText("Archiver une entrée");
  const card = page.getByRole("region", { name: "Smart TV 43 pouces" });
  await expect(card).toContainText("Variantes publiées de la famille");
  await expect(card).toContainText(
    "Ses variantes publiées le restent, mais ne sont plus proposées sous cette famille.",
  );
  // The merge is for a duplicate variant: a family isn't pointed there.
  await expect(page.getByText("Pour rattacher un doublon, utiliser le parcours Fusion.")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-archivage-famille");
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
  const stale = page.getByRole("region", { name: "L’aperçu n’est plus valable" });
  await expect(stale).toContainText("Rien n’a été archivé.");
  await expect(stale).toContainText(/Dernier aperçu · 2\s+décembre à 08:40/u);
  await expect(confirm(page)).toBeDisabled();
  // F31: the reason stays in the actions' card, and the expired preview's card holds the way on.
  const actions = page.getByRole("region", { name: "Actions disponibles" });
  await expect(actions.getByRole("textbox", { name: "Motif" })).toHaveValue(REASON);
  await expect(actions.getByRole("region", { name: "L’aperçu n’est plus valable" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-archivage-perime");
  await stale.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(title(page)).toHaveText("Archiver une entrée");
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
  await expect(page.getByRole("region", { name: "L’aperçu n’est plus valable" })).toContainText(
    "Rien n’a été archivé.",
  );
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
  await expect(title(page)).toHaveText("Archiver une entrée");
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
  await expect(problem).toContainText("l’entrée a peut-être été archivée");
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
  const refused = page.getByRole("alert").filter({ hasText: "Archivage non fait" });
  await expect(refused).toContainText("l’entrée a peut-être été archivée");
  await expect(refused).not.toContainText("Rien n’a été modifié");
  // Sent without a reason: nothing goes out, and the doubt is still said.
  await reason(page).fill("");
  await confirm(page).click();
  await expect(reason(page)).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "l’entrée a peut-être été archivée" })).toBeVisible();
  expect(await sent(ARCHIVES)).toHaveLength(3);
  // The reason edited, a new key: an out-of-date answer to it can't say the first went nowhere.
  await mock(context, { ...TELESAHEL, archiveCatalogEntry: "code=409, example=PREVIEW_STALE" });
  await reason(page).fill("Modèle retiré par le fabricant.");
  await confirm(page).click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  const stale = page.getByRole("region", { name: "L’aperçu n’est plus valable" });
  await expect(stale).toContainText("l’entrée a peut-être été archivée. Vérifiez l’entrée avant de recommencer.");
  await expect(stale).not.toContainText("Rien n’a été archivé.");
  await expect(stale.getByRole("link", { name: "Revenir à l’entrée" })).toHaveAttribute("href", ENTRY);
  const later = (await sent(ARCHIVES)).map((r) => r.idempotencyKey);
  expect(later).toHaveLength(4);
  expect(later[3]).not.toBe(keys[0]);
});

test("an entry archived meanwhile can’t be archived from here; an archived or never published entry has nothing to archive", async ({
  page,
  context,
}) => {
  // The page's preview finds it archived meanwhile.
  await signIn(context, { ...TELESAHEL, previewCatalogArchive: "code=409, example=STATE_CONFLICT" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Archivage impossible");
  await expect(page.getByRole("region", { name: "Cette entrée ne peut pas être archivée d’ici" })).toContainText(
    "Elle est déjà archivée, ou elle n’est pas publiée.",
  );
  await shoot(page, "S02-archivage-impossible", ["1280", "390"]);

  // Archived: its page says so, and offers no archive.
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel-archived" });
  await page.goto(ARCHIVE);
  // F35: "Archivage impossible", why in its card, and the way back beside it.
  await expect(title(page)).toHaveText("Archivage impossible");
  await expect(page.getByRole("region", { name: "Entrée déjà archivée" })).toContainText(
    "Cette entrée est déjà archivée : elle ne reçoit plus d’enregistrement ni de demande",
  );
  await expect(page.getByRole("link", { name: "Revenir à l’entrée" })).toHaveAttribute("href", ENTRY);
  await shoot(page, "S02-archivage-deja-archivee", ["1280", "390"]);
  await page.goto(ENTRY);
  await expect(page.getByText(/Cette entrée est archivée/u)).toBeVisible();
  await expect(page.getByRole("link", { name: "Archiver l’entrée" })).toHaveCount(0);

  // Never published: its draft is discarded instead.
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  await page.goto("/catalogue/produits/var_telesahel_32ts/archiver");
  // R13: the same title; the card says why, with the way back in it.
  await expect(title(page)).toHaveText("Archivage impossible");
  const unpublished = page.getByRole("region", { name: "Entrée jamais publiée" });
  await expect(unpublished).toContainText("Cette entrée n’a jamais été publiée : il n’y a rien à archiver.");
  await expect(unpublished.getByRole("link", { name: "Revenir à l’entrée" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_32ts",
  );
  await shoot(page, "S02-archivage-jamais-publiee", ["1280", "390"]);
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(page.getByRole("button", { name: "Abandonner le brouillon" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Archiver l’entrée" })).toHaveCount(0);
  expect(await sent(PREVIEWS)).toEqual([]);
});

test("a preview that couldn’t be made is asked again from the page; a missing entry is missing", async ({
  page,
  context,
}) => {
  await openArchive(page, context, { previewCatalogArchive: "code=502" });
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu indisponible" })).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
  // F34: the reason can be written meanwhile, and goes with the new preview.
  await reason(page).fill(REASON);
  await shoot(page, "S02-archivage-apercu-indisponible", ["1280", "390"]);
  await mock(context, TELESAHEL);
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(confirm(page)).toBeVisible();
  await expect(reason(page)).toHaveValue(REASON);
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu indisponible" })).toHaveCount(0);

  await signIn(context, { ...TELESAHEL, previewCatalogArchive: "code=404, example=NOT_FOUND" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Entrée introuvable");
  await expect(confirm(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toHaveCount(0);

  await signIn(context, { getStudioCatalogEntry: "example=web-entry-missing" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Entrée introuvable");
  await page.goto("/catalogue/produits/..%2Fx/archiver");
  await expect(title(page)).toHaveText("Entrée introuvable");
  expect(await sent(PREVIEWS)).toEqual([]);
});

test("support is refused the archive, and the entry’s page offers it only to an administrator", async ({
  page,
  context,
}) => {
  await signIn(context, { ...TELESAHEL, getStudioOverview: "example=web-support" });
  await page.goto(ARCHIVE);
  await expect(title(page)).toHaveText("Accès refusé");
  expect(await sent(PREVIEWS)).toEqual([]);
  await page.goto(ENTRY);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Archiver l’entrée" })).toHaveCount(0);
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
  await expect(page.getByRole("link", { name: "Revenir à l’entrée" })).toHaveAttribute("href", ENTRY);
});
