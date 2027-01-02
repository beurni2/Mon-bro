// S01's geography against the contract's mock (spec §2, §19; studio §10.1, §14.1, §15; T1, T54): the
// list, a locality's and a zone's change, previewed then made, a preview out of date, a change already in
// place, the history and the refused state, with what Studio's server sent the API: the change's fields,
// its Idempotency-Key kept across a retry of the same body and changed with the body, and the session's
// token.
import { ApiError, messageOf, OPERATIONS, standardErrors, statusOf, type ErrorCodeName } from "@monbro/contracts";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import Schema from "typebox/schema";

import { WEB_FIXTURES } from "./fixtures.ts";
import {
  accessible,
  fact,
  mock,
  plant,
  notTaken,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

async function openGeography(
  page: Page,
  context: BrowserContext,
  choices: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
  await page.goto("/reglages/localites");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Motif de la décision" });
const what = (page: Page) => page.getByRole("region", { name: "Ce qui change" });
/** The list's pages, under it. */
const PAGES = "Pages de la liste";
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

test("every web fixture is an answer its operation's contract allows", () => {
  for (const [name, fixture] of Object.entries(WEB_FIXTURES)) {
    const operation = OPERATIONS.find((op) => op.id === fixture.operation);
    expect(operation, `${name}: ${fixture.operation} is in the contract`).toBeDefined();
    if (operation === undefined) continue;
    expect([fixture.method, fixture.path], name).toEqual([operation.method.toUpperCase(), operation.path]);
    if (fixture.status !== operation.ok.status) {
      // An error answer: a code the operation answers, with that code's status and message, in
      // the contract's Error body.
      const error = Schema.Compile(ApiError);
      expect(error.Check(fixture.body), `${name}: ${JSON.stringify(error.Errors(fixture.body))}`).toBe(true);
      // The Error body is an open object: only its own fields, and one body for every id.
      expect(Object.keys(ApiError.properties), name).toEqual(
        expect.arrayContaining(Object.keys(fixture.body as object)),
      );
      expect(fixture.bodies, `${name}: an error answers with one body`).toBeUndefined();
      expect(fixture.inTurn, `${name}: an error answers with one body`).toBeUndefined();
      const code = (fixture.body as { code: ErrorCodeName }).code;
      expect([...standardErrors(operation), ...(operation.errors ?? [])], name).toContain(code);
      expect(fixture.status, name).toBe(statusOf(code));
      expect((fixture.body as { message: string }).message, name).toBe(messageOf(code));
      continue;
    }
    expect("json" in operation.ok, `${name}: ${fixture.operation} answers JSON`).toBe(true);
    if (!("json" in operation.ok)) continue;
    const check = Schema.Compile(operation.ok.json);
    const turns = [...(fixture.inTurn ?? []), ...Object.values(fixture.inTurnById ?? {}).flat()];
    const inTurn = turns.map((body, turn) => [`turn ${String(turn + 1)}`, body] as const);
    for (const [id, body] of [["body", fixture.body], ...Object.entries(fixture.bodies ?? {}), ...inTurn] as const) {
      expect(check.Check(body), `${name} (${id}): ${JSON.stringify(check.Errors(body))}`).toBe(true);
    }
  }
});

test("the list shows each locality and its zones, with their state, shops and changes", async ({ page, context }) => {
  await openGeography(page, context);
  await expect(title(page)).toHaveText("Localités et zones");
  // The API's answer's time: "à 21 h" on the hour, "à 21:02" otherwise (T48).
  await expect(page.getByText(/^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u)).toBeVisible();
  const ouaga = page.getByRole("region", { name: "Ouagadougou" });
  await expect(ouaga.getByText("4 zones · 7 boutiques")).toBeVisible();
  await expect(ouaga.locator(".badge")).toHaveText("Active");
  const zones = ouaga.getByRole("table", { name: "Zones de Ouagadougou" });
  await expect(zones.getByRole("row")).toHaveCount(5);
  await expect(zones.getByRole("row").nth(4)).toContainText(/Pissy\s*Active\s*3\s*Désactiver Pissy/u);
  await expect(ouaga.getByRole("button", { name: "Désactiver Ouagadougou", exact: true })).toBeVisible();
  // A locality with no zone says so by its count alone; French counts 0 in the singular.
  const bobo = page.getByRole("region", { name: "Bobo-Dioulasso" });
  await expect(bobo.getByText("0 zone · 0 boutique")).toBeVisible();
  await expect(bobo.locator(".badge")).toHaveText("Inactive");
  await expect(bobo.getByRole("table")).toHaveCount(0);
  await expect(bobo.getByRole("button", { name: "Activer Bobo-Dioulasso" })).toBeVisible();
  await standsIn(page, "Réglages", { tab: "Localités et zones" });
  await expect(page.getByRole("link", { name: "Historique des changements" })).toHaveAttribute(
    "href",
    "/reglages/localites/historique",
  );
  await accessible(page);
  await shoot(page, "S01-localites-et-zones");
});

test("closing a zone says who it touches, waits for a reason, then is made once", async ({ page, context }) => {
  await openGeography(page, context);
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await expect(title(page)).toHaveText("Désactiver Pissy");
  await expect(title(page)).toBeFocused();
  await expect(what(page)).toContainText(/État\s*Active → Inactive\s*Prise d’effet\s*À la confirmation/u);
  await expect(what(page)).toContainText(/Boutiques concernées\s*3\s*Alimentation Wend/u);
  await expect(what(page)).toContainText(/Acheteurs concernés\s*2/u);
  await expect(what(page)).toContainText(/Demandes ouvertes concernées\s*0/u);
  // What ends at once is said before it's confirmed (studio §14.1).
  await expect(what(page)).toContainText(
    "Ses boutiques ne pourront plus répondre aux demandes ouvertes, leurs offres en cours ne pourront plus être réservées, et leurs prix ne seront plus montrés aux acheteurs.",
  );
  await expect(what(page)).toContainText("Les retraits déjà acceptés et les dossiers en cours restent accessibles.");
  await expect(what(page)).toContainText("Les acheteurs concernés se verront proposer d’autres zones.");
  await expect(page.getByText(/^Aperçu valable encore \d+\smin/u)).toBeVisible();
  expect((await sent("/v1/studio/geography-previews")).map((r) => [r.bearer, r.fields])).toEqual([
    ["mock-access-token-studio", { action: "archive_zone", target_id: "zone_pissy" }],
  ]);
  await accessible(page);
  await shoot(page, "S01-desactiver");

  // Sent without a reason, nothing goes: the field says so and takes the focus.
  const confirm = page.getByRole("button", { name: "Désactiver la zone" });
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "false");
  await confirm.click();
  await expect(reasonField(page)).toBeFocused();
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("alert").filter({ hasText: "Indiquez le motif de la décision" })).toBeVisible();
  expect(await sent("/v1/studio/geography-changes")).toEqual([]);

  await reasonField(page).fill("  Fermeture de démonstration  ");
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "false");
  // A double press: whatever reaches the API carries one key, so the change is made once (T54).
  await confirm.dblclick();
  await expect(title(page)).toHaveText("Changement enregistré");
  await expect(page.getByRole("region", { name: "Zone désactivée" })).toContainText(
    "Pissy est inactive\u00a0: les nouvelles activités y sont arrêtées.",
  );
  // The API's record, not what the page sent: its reason, and "Opérateur" when it gives no name.
  await expect(fact(page.locator("main"), "Motif")).toHaveText("Démonstration du retrait d’une zone");
  await expect(fact(page.locator("main"), "Enregistré")).toHaveText(/^Opérateur · 2\sdécembre à /u);
  const changes = await sent("/v1/studio/geography-changes");
  expect(changes.length).toBeGreaterThan(0);
  for (const change of changes) {
    expect(change.fields).toEqual({ preview_id: "gpv_archive_pissy", reason: "Fermeture de démonstration" });
    expect(change.idempotencyKey).toMatch(UUID);
  }
  expect(new Set(changes.map((r) => r.idempotencyKey)).size).toBe(1);
  await page.getByRole("button", { name: "Revenir aux localités" }).click();
  await expect(title(page)).toHaveText("Localités et zones");
});

test("opening a zone shows its effect and the shop waiting in it", async ({ page, context }) => {
  await openGeography(page, context, {
    listStudioLocalities: "example=web-ouaga2000-closed",
    previewGeographyChange: "example=web-open-ouaga2000",
    applyGeographyChange: "example=web-opened-ouaga2000",
  });
  await page.getByRole("button", { name: "Activer Ouaga 2000" }).click();
  await expect(title(page)).toHaveText("Activer Ouaga 2000");
  await expect(page.locator(".page-head")).toContainText("Ouagadougou");
  await expect(what(page)).toContainText(/État\s*Inactive → Active/u);
  await expect(what(page)).toContainText(/Boutiques concernées\s*1\s*Boutique Issa/u);
  await expect(what(page)).toContainText("La zone sera proposée pour les nouvelles recherches et la découverte.");
  await reasonField(page).fill("Ouverture de la zone de démonstration.");
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "false");
  await accessible(page);
  await shoot(page, "S01-activer-une-zone");
  await page.getByRole("button", { name: "Activer la zone" }).click();
  await expect(page.getByRole("region", { name: "Zone activée" })).toBeVisible();
  await expect(fact(page.locator("main"), "Enregistré")).toHaveText(/^Ben · 2\sdécembre à /u);
});

test("opening a locality counts its active zones and branches, then records the change", async ({ page, context }) => {
  await openGeography(page, context, {
    listStudioLocalities: "example=web-ouagadougou-closed",
    previewGeographyChange: "example=web-open-ouagadougou",
    applyGeographyChange: "example=web-opened-ouagadougou",
  });
  await expect(page.getByRole("region", { name: "Ouagadougou" }).getByText("4 zones · 6 boutiques")).toBeVisible();
  await page.getByRole("button", { name: "Activer Ouagadougou" }).click();
  await expect(title(page)).toHaveText("Activer Ouagadougou");
  await expect(what(page)).toContainText(/État\s*Inactive → Active\s*Prise d’effet\s*À la confirmation/u);
  await expect(what(page)).toContainText(/Zones actives concernées\s*4/u);
  await expect(what(page)).toContainText(/Boutiques concernées\s*6/u);
  // A locality's preview gives counts, never names.
  await expect(what(page)).not.toContainText("Boutique A");
  await reasonField(page).fill("Ouverture du périmètre de démonstration.");
  await accessible(page);
  await shoot(page, "S01-activer-une-localite");

  await page.getByRole("button", { name: "Activer la localité" }).click();
  await expect(title(page)).toHaveText("Changement enregistré");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Localité activée" })).toContainText(
    "Ouagadougou est active pour les nouvelles activités.",
  );
  await expect(fact(page.locator("main"), "Enregistré")).toHaveText(/^Ben · 2\sdécembre à 09:05$/u);
  await expect(fact(page.locator("main"), "Motif")).toHaveText("Ouverture du périmètre de démonstration.");
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute(
    "href",
    "/reglages/localites/historique",
  );
  await accessible(page);
  await shoot(page, "S01-changement-applique");
});

test("closing a locality says that new activity stops and existing records stay", async ({ page, context }) => {
  await openGeography(page, context, { previewGeographyChange: "example=web-close-ouagadougou" });
  await page.getByRole("button", { name: "Désactiver Ouagadougou" }).click();
  await expect(title(page)).toHaveText("Désactiver Ouagadougou");
  await expect(what(page)).toContainText("La découverte et les nouvelles activités seront arrêtées.");
  await expect(what(page)).toContainText("Personne ne pourra plus rejoindre leurs Plans d’offre.");
  // What ends at once is said before it's confirmed (studio §14.1).
  await expect(what(page)).toContainText(
    "Les boutiques de la localité ne pourront plus répondre aux demandes ouvertes, leurs offres en cours ne pourront plus être réservées, et leurs prix ne seront plus montrés aux acheteurs.",
  );
  await expect(what(page)).toContainText(
    "Les transactions existantes conservent leurs enregistrements et leur accès de service.",
  );
  expect((await sent("/v1/studio/geography-previews")).map((r) => r.fields)).toEqual([
    { action: "deactivate_locality", target_id: "loc_ouagadougou" },
  ]);
  await reasonField(page).fill("Vérification du périmètre de démonstration.");
  await accessible(page);
  await shoot(page, "S01-desactiver-une-localite");
});

test("a change that touches Plans d'achat counts them, and says what becomes of them", async ({ page, context }) => {
  const plans = fact(what(page), "Plans d’achat concernés");
  await openGeography(page, context, { previewGeographyChange: "example=archive_patte_doie" });
  await page.getByRole("button", { name: /^Désactiver Patte d.Oie$/u }).click();
  await expect(title(page)).toHaveText(/^Désactiver Patte d.Oie$/u);
  await expect(plans).toHaveText("1");
  await expect(what(page)).toContainText(
    "La zone sera retirée des Plans d’achat qui la proposent, et ses boutiques ne pourront plus y répondre, jusqu’à sa réouverture. Un plan sans autre zone ouverte ne pourra plus être rejoint.",
  );
  await accessible(page);
  await shoot(page, "S01-zone-plans-achat", ["1280", "390"]);

  await openGeography(page, context, {
    listStudioLocalities: "example=web-ouaga2000-closed",
    previewGeographyChange: "example=web-open-ouaga2000-wanted",
  });
  await page.getByRole("button", { name: "Activer Ouaga 2000" }).click();
  await expect(plans).toHaveText("3");
  await expect(what(page)).toContainText("La zone reviendra dans les Plans d’achat qui la proposent.");

  await openGeography(page, context, { previewGeographyChange: "example=web-close-ouagadougou-wanted" });
  await page.getByRole("button", { name: "Désactiver Ouagadougou", exact: true }).click();
  await expect(plans).toHaveText("12");
  await expect(what(page)).toContainText(
    "Personne ne pourra plus rejoindre un Plan d’achat de la localité, ni y répondre, jusqu’à sa réouverture.",
  );

  await openGeography(page, context, {
    listStudioLocalities: "example=web-ouagadougou-closed",
    previewGeographyChange: "example=web-open-ouagadougou-wanted",
  });
  await page.getByRole("button", { name: "Activer Ouagadougou", exact: true }).click();
  await expect(plans).toHaveText("12");
  await expect(what(page)).toContainText(
    "Les zones ouvertes de la localité reviendront dans les Plans d’achat qui les proposent.",
  );

  // Nothing of them where nothing changes: a zone of a closed city, and a zone no Plan d'achat offers.
  await openGeography(page, context, {
    listStudioLocalities: "example=web-localities-closed-ouaga2000",
    previewGeographyChange: "example=web-open-ouaga2000-wanted",
  });
  await page.getByRole("button", { name: "Activer Ouaga 2000" }).click();
  await expect(title(page)).toHaveText("Activer Ouaga 2000");
  await expect(what(page)).toContainText("La zone sera proposée");
  await expect(what(page)).not.toContainText("Plans d’achat");
  await openGeography(page, context, { previewGeographyChange: "example=web-close-pissy-unwanted" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await expect(title(page)).toHaveText("Désactiver Pissy");
  await expect(what(page)).toContainText("La zone sera retirée");
  await expect(what(page)).not.toContainText("Plans d’achat");
});

test("a preview the API no longer takes asks for a new one, with the reason kept", async ({ page, context }) => {
  await openGeography(page, context, { applyGeographyChange: "code=409, example=PREVIEW_STALE" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await reasonField(page).fill("Fermeture de démonstration");
  await page.getByRole("button", { name: "Désactiver la zone" }).click();
  await expect(title(page)).toHaveText("Désactiver Pissy");
  const stale = page.getByRole("alert").filter({ hasText: "Aperçu périmé" });
  await expect(stale.getByRole("heading", { name: "Aperçu périmé" })).toBeFocused();
  await expect(stale).toContainText("Rien n’a été modifié.");
  await expect(stale).toContainText("Refaites l’aperçu avant de confirmer.");
  // What was counted isn't shown any more, and nothing can be confirmed on it.
  await expect(what(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Désactiver la zone" })).toHaveCount(0);
  await expect(reasonField(page)).toHaveValue("Fermeture de démonstration");
  await accessible(page);
  await shoot(page, "S01-apercu-perime");

  await page.getByRole("button", { name: "Refaire l’aperçu" }).click();
  await expect(what(page)).toBeVisible();
  await expect(title(page)).toBeFocused();
  await expect(reasonField(page)).toHaveValue("Fermeture de démonstration");
  expect((await sent("/v1/studio/geography-previews")).length).toBe(2);
});

test("a preview whose time runs out on the page's own count goes stale without asking the API (T1)", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { previewGeographyChange: "example=web-close-pissy-soon" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await expect(what(page)).toContainText("et 2 autres boutiques");
  await reasonField(page).fill("Fermeture de démonstration");
  const stale = page.getByRole("alert").filter({ hasText: "Aperçu périmé" });
  await expect(stale).toBeVisible({ timeout: 5000 });
  // The operator typing the reason keeps their place, and their words.
  await expect(reasonField(page)).toBeFocused();
  expect(await sent("/v1/studio/geography-changes")).toEqual([]);
  // The new preview is the mock's own, with half an hour left.
  await mock(context, {});
  await page.getByRole("button", { name: "Refaire l’aperçu" }).click();
  await expect(what(page)).toBeVisible();
  await expect(reasonField(page)).toHaveValue("Fermeture de démonstration");
});

test("a retry of the same change keeps its key; a changed reason gets a new one (T54)", async ({ page, context }) => {
  await openGeography(page, context, { applyGeographyChange: "code=429, example=RATE_LIMITED" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await reasonField(page).fill("Fermeture de démonstration");
  const confirm = page.getByRole("button", { name: "Désactiver la zone" });
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Changement non enregistré" });
  await expect(problem).toContainText("La demande n’a pas abouti. Rien n’a été modifié.");
  await expect(problem).toContainText(/Référence req_/u);
  // The pressed button was disabled while the change ran: focus goes to what went wrong.
  await expect(problem.getByRole("heading", { name: "Changement non enregistré" })).toBeFocused();
  await expect(title(page)).toHaveText("Désactiver Pissy");
  await shoot(page, "S01-changement-refuse", ["1280", "390"]);
  await confirm.click();
  await expect(confirm).toBeEnabled();
  await reasonField(page).fill("Fermeture de la zone de démonstration");
  await confirm.click();
  await expect(confirm).toBeEnabled();
  await expect.poll(async () => (await sent("/v1/studio/geography-changes")).length).toBe(3);
  const keys = (await sent("/v1/studio/geography-changes")).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
});

test("a change that got no answer may have been made: the page says so, and its retry sends the same key", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { applyGeographyChange: "code=502" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await reasonField(page).fill("Fermeture de démonstration");
  const confirm = page.getByRole("button", { name: "Désactiver la zone" });
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText(
    "Le service n’a pas répondu\u00a0: le changement a peut-être été enregistré. Confirmez à nouveau sans modifier le motif\u00a0: il ne sera enregistré qu’une fois.",
  );
  await expect(problem).not.toContainText("Rien n’a été modifié");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(reasonField(page)).toHaveValue("Fermeture de démonstration");
  // Nothing is left to cancel: the way back says where it goes.
  await expect(page.getByRole("button", { name: "Annuler" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Revenir aux localités" })).toBeVisible();
  await confirm.click();
  await expect.poll(async () => (await sent("/v1/studio/geography-changes")).length).toBe(2);
  const [first, second] = (await sent("/v1/studio/geography-changes")).map((r) => r.idempotencyKey);
  expect(second).toBe(first);
});

test("a refusal after a change that got no answer says it may have been made, never that nothing changed", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { applyGeographyChange: "code=502" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await reasonField(page).fill("Fermeture de démonstration");
  const confirm = page.getByRole("button", { name: "Désactiver la zone" });
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, { applyGeographyChange: "code=422, example=INVALID_REQUEST" });
  await reasonField(page).fill("Fermeture de la zone de démonstration");
  await confirm.click();
  // The title says no more than this attempt's end, and the history says what became of the first.
  const problem = page.getByRole("alert").filter({ hasText: "Cet envoi n’a pas abouti" });
  await expect(page.getByText("Changement non enregistré")).toHaveCount(0);
  await expect(problem.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute(
    "href",
    "/reglages/localites/historique",
  );
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const keys = (await sent("/v1/studio/geography-changes")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
  await shoot(page, "S01-changement-refuse-apres-doute", ["1280", "390"]);
});

test("a role lost after a change that got no answer says it may have been made, and where to see it (T54)", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { applyGeographyChange: "code=502" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await reasonField(page).fill("Fermeture de démonstration");
  await page.getByRole("button", { name: "Désactiver la zone" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  // Support may read the localities' history, but change nothing.
  await mock(context, {
    getStudioOverview: "example=web-support",
    applyGeographyChange: "code=403, example=FORBIDDEN",
  });
  await reasonField(page).fill("Fermeture de la zone de démonstration");
  await page.getByRole("button", { name: "Désactiver la zone" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute(
    "href",
    "/reglages/localites/historique",
  );
  await accessible(page);
});

test("a change already in place when its preview went stale says so, and never offers the opposite change", async ({
  page,
  context,
}) => {
  // Ouaga 2000 is closed when the page loads; by the time the change is sent, another operator (or a
  // first attempt whose answer was lost) has opened it.
  await openGeography(page, context, {
    listStudioLocalities: "example=web-ouaga2000-closed",
    previewGeographyChange: "example=web-open-ouaga2000",
  });
  await page.getByRole("button", { name: "Activer Ouaga 2000" }).click();
  await reasonField(page).fill("Ouverture de la zone de démonstration.");
  await mock(context, { applyGeographyChange: "code=409, example=PREVIEW_STALE" });
  await page.getByRole("button", { name: "Activer la zone" }).click();
  await expect(title(page)).toHaveText("Changement déjà en place");
  await expect(title(page)).toBeFocused();
  await expect(page.locator(".page-head")).toContainText(/Ouaga 2000\s· Ouagadougou/u);
  await expect(page.getByRole("region", { name: "Cette zone est déjà active." })).toContainText(
    "L’historique indique qui a fait ce changement, quand et pourquoi.",
  );
  await expect(page.getByRole("button", { name: "Refaire l’aperçu" })).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu périmé" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute(
    "href",
    "/reglages/localites/historique",
  );
  await accessible(page);
  await shoot(page, "S01-changement-deja-en-place", ["1280", "390"]);
  await page.getByRole("button", { name: "Revenir aux localités" }).click();
  await expect(title(page)).toHaveText("Localités et zones");
  expect((await sent("/v1/studio/geography-previews")).length).toBe(1);
});

// Ouaga 2000 is closed when the page loads; another operator opens it before this one asks for the
// preview, so the API refuses to open what's open (INVALID_REQUEST naming `action`). The list read
// again behind the answer still says closed here (a list that lags), so the page shows the change
// in place on the API's word.
const IN_PLACE = {
  listStudioLocalities: "example=web-ouaga2000-closed",
  previewGeographyChange: "example=web-geography-in-place",
};

async function expectInPlace(page: Page): Promise<void> {
  await expect(title(page)).toHaveText("Changement déjà en place");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Cette zone est déjà active." })).toBeVisible();
  await expect(page.getByText("Aperçu indisponible")).toHaveCount(0);
  await expect(page.getByText("Aperçu périmé")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Refaire l’aperçu" })).toHaveCount(0);
  await expect(reasonField(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toBeVisible();
}

test("a preview of a change already in place, made since the page loaded, says so instead of a refusal", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { listStudioLocalities: "example=web-ouaga2000-closed" });
  await mock(context, IN_PLACE);
  await page.getByRole("button", { name: "Activer Ouaga 2000" }).click();
  await expectInPlace(page);
  await expect(page.getByText("Référence", { exact: false })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S01-changement-deja-en-place-apercu", ["1280"]);
  expect((await sent("/v1/studio/geography-previews")).map((r) => r.fields)).toEqual([
    { action: "activate_zone", target_id: "zone_ouaga_2000" },
  ]);
  await page.getByRole("button", { name: "Revenir aux localités" }).click();
  await expect(title(page)).toHaveText("Localités et zones");
});

test('a preview asked again from "Aperçu périmé" for a change now in place says so, and keeps the focus', async ({
  page,
  context,
}) => {
  await openGeography(page, context, {
    listStudioLocalities: "example=web-ouaga2000-closed",
    previewGeographyChange: "example=web-open-ouaga2000",
  });
  await page.getByRole("button", { name: "Activer Ouaga 2000" }).click();
  await reasonField(page).fill("Ouverture de la zone de démonstration.");
  await mock(context, {
    listStudioLocalities: "example=web-ouaga2000-closed",
    applyGeographyChange: "code=409, example=PREVIEW_STALE",
  });
  await page.getByRole("button", { name: "Activer la zone" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu périmé" })).toBeVisible();
  await mock(context, IN_PLACE);
  await page.getByRole("button", { name: "Refaire l’aperçu" }).click();
  await expectInPlace(page);
});

test("the history's way back to a change already in place says so", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, IN_PLACE);
  await page.goto("/reglages/localites?apercu=activate_zone:zone_ouaga_2000");
  await expect(title(page)).toHaveText("Changement déjà en place");
  await expect(page.getByRole("region", { name: "Cette zone est déjà active." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refaire l’aperçu" })).toHaveCount(0);
});

for (const [answer, words] of [
  ["code=502", "Le service ne répond pas. Rien n’a été modifié."],
  ["code=404, example=NOT_FOUND", "Ce lieu n’existe plus\u00a0: la liste a été actualisée."],
  ["code=422, example=INVALID_REQUEST", "La demande n’a pas abouti. Rien n’a été modifié."],
] as const) {
  test(`a preview that fails (${answer}) leaves the list, saying why`, async ({ page, context }) => {
    await openGeography(page, context, { previewGeographyChange: answer });
    await page.getByRole("button", { name: "Désactiver Pissy" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Aperçu indisponible" })).toContainText(words);
    await expect(title(page)).toHaveText("Localités et zones");
  });
}

test("a session that ends during a change is forgotten, and the sign-in says so", async ({ page, context }) => {
  await openGeography(page, context, { applyGeographyChange: "code=401, example=UNAUTHENTICATED" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await reasonField(page).fill("Fermeture de démonstration");
  await page.getByRole("button", { name: "Désactiver la zone" }).click();
  await page.waitForURL((url) => url.pathname === "/connexion");
  await expect(page.getByRole("status").filter({ hasText: "La session a expiré. Reconnectez-vous." })).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
});

test("support reads the geography without its changes", async ({ page, context }) => {
  await openGeography(page, context, { getStudioOverview: "example=web-support" });
  await expect(
    page.getByText("Consultation seule\u00a0: les changements demandent le rôle Administration."),
  ).toBeVisible();
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("columnheader")).toHaveCount(3);
  await standsIn(page, "Réglages", null);
  await accessible(page);
  await shoot(page, "S01-localites-et-zones-consultation", ["1280", "390"]);
});

test("a role the page lacks shows the refusal and keeps the session (F47)", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/reglages");
  // Finance reads the AI's pages alone in Réglages: no geography among them.
  await expect(title(page)).toHaveText("Technique");
  await expect(page.getByRole("link", { name: "Localités et zones" })).toHaveCount(0);
  await mock(context, {
    getStudioOverview: "example=web-finance",
    listStudioLocalities: "code=403, example=FORBIDDEN",
  });
  await resetSeen();
  await page.goto("/reglages/localites");
  await expect(title(page)).toHaveText("Accès refusé");
  const refused = page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Support." });
  await expect(refused).toContainText("Votre rôle est Finances. Un administrateur peut vous donner cet accès.");
  await expect(refused.getByRole("link", { name: "Revenir à la page À traiter" })).toHaveAttribute(
    "href",
    "/a-traiter",
  );
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeDefined();
  expect(await sent("/v1/auth/sign-out")).toEqual([]);
  await accessible(page);
});

test("a change refused for want of the administrator's role says so, and leads back (F47)", async ({
  page,
  context,
}) => {
  await openGeography(page, context);
  // The role was withdrawn since the page loaded.
  await mock(context, {
    getStudioOverview: "example=web-support",
    previewGeographyChange: "code=403, example=FORBIDDEN",
  });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("region", { name: "Cette action est réservée aux administrateurs." })).toContainText(
    /Votre rôle est Support\. Un administrateur peut vous donner cet accès\.\s*Référence req_/u,
  );
  await accessible(page);
  await shoot(page, "S14-reserve-aux-administrateurs");
  await page.getByRole("button", { name: "Revenir aux localités" }).click();
  await expect(title(page)).toHaveText("Localités et zones");
});

test("a change refused to an administrator says the service refused it, with its reference, not a missing role", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { previewGeographyChange: "code=403, example=FORBIDDEN" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  const refused = page.getByRole("region", { name: "Le service a refusé cette action." });
  await expect(refused).toContainText(
    /Si le refus continue, donnez cette référence à un administrateur\.\s*Référence req_/u,
  );
  await expect(refused).not.toContainText("Votre rôle");
  await accessible(page);
});

test("the list's other states: loading, the API not answering, no locality yet", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listStudioLocalities: "wait=5" });
  await page.goto("/reglages/localites", { waitUntil: "commit" });
  await expect(page.getByRole("status").filter({ hasText: "Chargement des localités et zones…" })).toBeAttached();
  await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
  await shoot(page, "S01-localites-et-zones-chargement", ["1280", "390"]);
  await expect(title(page)).toHaveText("Localités et zones", { timeout: 10_000 });

  await mock(context, { listStudioLocalities: "code=502" });
  await page.goto("/reglages/localites");
  await expect(page.getByRole("alert").filter({ hasText: "Localités et zones indisponibles" })).toContainText(
    "Le service ne répond pas. Aucune donnée n’est affichée.",
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/reglages/localites");
  await accessible(page);
  await shoot(page, "S01-localites-et-zones-indisponible", ["1280", "390"]);

  await mock(context, { listStudioLocalities: "example=web-no-locality" });
  await page.goto("/reglages/localites");
  await expect(page.getByText("Aucune localité n’est encore enregistrée.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-localites-et-zones-vide", ["1280", "390"]);
});

test("the history lists who changed what, when and why, and leads to the way back", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listGeographyChanges: "example=web-history" });
  await resetSeen();
  await page.goto("/reglages/localites/historique");
  await expect(title(page)).toHaveText("Historique des localités et zones");
  const rows = page.getByRole("table", { name: "Historique des localités et zones" }).getByRole("row");
  await expect(rows.nth(1)).toContainText(
    /Ouagadougou\s·\sInactive → Active\s*Ouverture du périmètre de démonstration\.\s*Ben\s·\s2\sdécembre à 09:05/u,
  );
  await expect(rows.nth(2)).toContainText(/Pissy\s·\sActive → Inactive.*Opérateur\s·\s1er\sdécembre à 17\sh/u);
  // The newest change alone has its way back: a new preview of the opposite one.
  await expect(rows.nth(1).getByRole("link", { name: "Annuler ce changement" })).toHaveAttribute(
    "href",
    "/reglages/localites?apercu=deactivate_locality:loc_ouagadougou",
  );
  await expect(page.getByRole("link", { name: "Annuler ce changement" })).toHaveCount(1);
  await standsIn(page, "Réglages", { back: "Localités et zones" });
  await accessible(page);
  await shoot(page, "S01-historique");

  await page.getByRole("navigation", { name: PAGES }).getByRole("link").click();
  await page.waitForURL((url) => url.searchParams.get("curseur") === "page-2");
  await expect(page.getByRole("link", { name: "Annuler ce changement" })).toHaveCount(0);
  expect((await sent("/v1/studio/geography-changes")).map((r) => r.path)).toEqual([
    "/v1/studio/geography-changes",
    "/v1/studio/geography-changes?cursor=page-2",
  ]);
});

test("the history's way back opens the opposite change's preview", async ({ page, context }) => {
  await openGeography(page, context, { previewGeographyChange: "example=web-close-ouagadougou" });
  await resetSeen();
  await page.goto("/reglages/localites?apercu=deactivate_locality:loc_ouagadougou");
  await expect(title(page)).toHaveText("Désactiver Ouagadougou");
  // The page opens on a change, which the document's title doesn't say: the focus does (T51).
  await expect(title(page)).toBeFocused();
  expect((await sent("/v1/studio/geography-previews")).map((r) => r.fields)).toEqual([
    { action: "deactivate_locality", target_id: "loc_ouagadougou" },
  ]);
  // A reload shows the list, not another preview.
  await expect.poll(() => new URL(page.url()).search).toBe("");
});

test("the way back's link opens no preview for support", async ({ page, context }) => {
  await openGeography(page, context, { getStudioOverview: "example=web-support" });
  await resetSeen();
  await page.goto("/reglages/localites?apercu=deactivate_locality:loc_ouagadougou");
  await expect(title(page)).toHaveText("Localités et zones");
  expect(await sent("/v1/studio/geography-previews")).toEqual([]);
});

test("when the overview can't give the roles, the geography and its changes stay offered, and the API decides", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { getStudioOverview: "code=502" });
  await standsIn(page, "Réglages", { tab: "Localités et zones" });
  await expect(page.getByText(/^Consultation seule/u)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Désactiver Pissy" })).toBeVisible();
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await expect(title(page)).toHaveText("Désactiver Pissy");
});

test("a history whose places can't be read shows their ids and says why, never a missing place", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listGeographyChanges: "example=web-history", listStudioLocalities: "code=502" });
  await page.goto("/reglages/localites/historique");
  await expect(
    page.getByText("Les noms des lieux sont indisponibles\u00a0: chaque changement montre l’identifiant de son lieu."),
  ).toBeVisible();
  const rows = page.getByRole("table", { name: "Historique des localités et zones" }).getByRole("row");
  await expect(rows.nth(1)).toContainText("loc_ouagadougou · Inactive → Active");
  await expect(page.getByText("Lieu inconnu")).toHaveCount(0);
  // Without the place, there's no way back to offer.
  await expect(page.getByRole("link", { name: "Annuler ce changement" })).toHaveCount(0);
});

test("an empty history says so", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listGeographyChanges: "example=empty" });
  await page.goto("/reglages/localites/historique");
  await expect(page.getByRole("region", { name: "Aucun changement" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: PAGES })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S01-historique-vide", ["1280", "390"]);
});
