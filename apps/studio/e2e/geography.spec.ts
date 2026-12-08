// S01's geography against the contract's mock (spec §2, §19; ux §19, §27; T1, T54): the list
// (handoff 2's F26), a locality's and a zone's change, previewed then applied (F27, F28; handoff 1's
// F48, F49), "Aperçu périmé" (F29), "Changement appliqué" (F30), the history (F31) and the refused
// state (F47), with what Studio's server sent the API: the change's fields, its Idempotency-Key kept
// across a retry of the same body and changed with the body, and the session's token.
import { OPERATIONS } from "@monbro/contracts";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import Schema from "typebox/schema";

import { WEB_FIXTURES } from "./fixtures.ts";
import { accessible, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

async function openGeography(
  page: Page,
  context: BrowserContext,
  choices: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
  await page.goto("/geographie");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Motif de la décision" });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

test("every web fixture is an answer its operation's contract allows", () => {
  for (const [name, fixture] of Object.entries(WEB_FIXTURES)) {
    const operation = OPERATIONS.find((op) => op.id === fixture.operation);
    expect(operation, `${name}: ${fixture.operation} is in the contract`).toBeDefined();
    if (operation === undefined) continue;
    expect([fixture.method, fixture.path, fixture.status], name).toEqual([
      operation.method.toUpperCase(),
      operation.path,
      operation.ok.status,
    ]);
    expect("json" in operation.ok, `${name}: ${fixture.operation} answers JSON`).toBe(true);
    if (!("json" in operation.ok)) continue;
    const check = Schema.Compile(operation.ok.json);
    expect(check.Check(fixture.body), `${name}: ${JSON.stringify(check.Errors(fixture.body))}`).toBe(true);
  }
});

test("the list shows each locality and its zones, with their state, branches and changes", async ({
  page,
  context,
}) => {
  await openGeography(page, context);
  await expect(title(page)).toHaveText("Localités et zones");
  await expect(page.getByText("Founder Studio · Marchés")).toBeVisible();
  await expect(page.getByText(/^Dernière actualisation · .+ à \d\d:\d\d$/u)).toBeVisible();
  const ouaga = page.getByRole("region", { name: "Ouagadougou" });
  await expect(ouaga.getByText("4 zones · 7 boutiques")).toBeVisible();
  await expect(ouaga.locator(".place-state")).toHaveText("Active");
  const zones = ouaga.getByRole("table", { name: "Zones de Ouagadougou" });
  await expect(zones.getByRole("row")).toHaveCount(5);
  await expect(zones.getByRole("row").nth(4)).toContainText(/Pissy\s*Active\s*3\s*Désactiver Pissy/u);
  await expect(ouaga.getByRole("button", { name: "Gérer la localité" })).toHaveAccessibleDescription("Ouagadougou");
  // A locality with no zone says so; French counts 0 in the singular.
  const bobo = page.getByRole("region", { name: "Bobo-Dioulasso" });
  await expect(bobo.getByText("0 zone · 0 boutique")).toBeVisible();
  await expect(bobo.locator(".place-state")).toHaveText("Inactive");
  await expect(bobo.getByText("Aucune zone dans cette localité.")).toBeVisible();
  // The rail marks the page under Marchés.
  await expect(page.getByRole("link", { name: "Géographie" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Marchés" })).toHaveAttribute("data-section", "true");
  await expect(page.getByRole("link", { name: "Consulter l’historique" })).toHaveAttribute(
    "href",
    "/geographie/historique",
  );
  await accessible(page);
  await shoot(page, "S01-localites-et-zones");
});

test("closing a zone previews who it affects, waits for a reason, then applies once (F49)", async ({
  page,
  context,
}) => {
  await openGeography(page, context);
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await expect(title(page)).toHaveText("Désactiver Pissy");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Ouagadougou · prévisualisation avant confirmation")).toBeVisible();
  const scope = page.getByRole("region", { name: "Aperçu du périmètre" });
  await expect(scope).toContainText(/Boutiques concernées\s*3/u);
  await expect(scope).toContainText(/Acheteurs concernés\s*2/u);
  await expect(scope).toContainText(/Demandes ouvertes concernées\s*0/u);
  await expect(scope).toContainText(/Boutique\s*Alimentation Wend · Pissy/u);
  const warning = page.getByRole("region", { name: "Nouvelles activités arrêtées dans cette zone" });
  await expect(warning).toContainText("Les acheteurs concernés se verront proposer d’autres zones.");
  await expect(page.getByRole("region", { name: "Revoir le changement" })).toContainText(
    /État de la zone\s*Active → Inactive/u,
  );
  await expect(page.getByText(/^Aperçu valable encore \d+\smin/u)).toBeVisible();
  // F49: no reason yet, so the change can't be confirmed.
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "true");
  const confirm = page.getByRole("button", { name: "Désactiver la zone" });
  await expect(confirm).toBeDisabled();
  expect((await sent("/v1/studio/geography-previews")).map((r) => [r.bearer, r.fields])).toEqual([
    ["mock-access-token-studio", { action: "archive_zone", target_id: "zone_pissy" }],
  ]);
  await accessible(page);
  await shoot(page, "S01-desactiver");

  await reasonField(page).fill("  Fermeture de démonstration  ");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(title(page)).toHaveText("Changement appliqué");
  await expect(page.getByRole("region", { name: "Zone désactivée" })).toContainText(
    "Pissy est inactive : les nouvelles activités y sont arrêtées.",
  );
  // The API's record, not what the page sent: its reason, and no author line without a name.
  await expect(page.getByText("Motif · Démonstration du retrait d’une zone")).toBeVisible();
  await expect(page.getByText(/^Auteur/u)).toHaveCount(0);
  const changes = await sent("/v1/studio/geography-changes");
  expect(changes.map((r) => r.fields)).toEqual([
    { preview_id: "gpv_archive_pissy", reason: "Fermeture de démonstration" },
  ]);
  expect(changes[0]?.idempotencyKey).toMatch(UUID);
  await page.getByRole("button", { name: "Revenir aux localités" }).click();
  await expect(title(page)).toHaveText("Localités et zones");
});

test("opening a zone shows its effect and the branch waiting in it (F48)", async ({ page, context }) => {
  await openGeography(page, context, {
    listStudioLocalities: "example=web-ouaga2000-closed",
    previewGeographyChange: "example=web-open-ouaga2000",
    applyGeographyChange: "example=web-opened-ouaga2000",
  });
  await page.getByRole("button", { name: "Activer Ouaga 2000" }).click();
  await expect(title(page)).toHaveText("Activer Ouaga 2000");
  await expect(page.getByRole("region", { name: "Aperçu du périmètre" })).toContainText(
    /Boutique\s*Boutique Issa · Ouaga 2000/u,
  );
  await expect(page.getByRole("region", { name: "Effet de l’activation" })).toContainText(
    "La zone sera proposée pour les nouvelles recherches et la découverte.",
  );
  await expect(page.getByRole("region", { name: "Revoir le changement" })).toContainText(
    /État de la zone\s*Inactive → Active/u,
  );
  await reasonField(page).fill("Ouverture de la zone de démonstration.");
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "false");
  await accessible(page);
  await shoot(page, "S01-activer-une-zone");
  await page.getByRole("button", { name: "Activer la zone" }).click();
  await expect(page.getByRole("region", { name: "Zone activée" })).toContainText("Auteur · Ben");
});

test("opening a locality counts its active zones and branches, then records the change (F27, F30)", async ({
  page,
  context,
}) => {
  await openGeography(page, context, {
    listStudioLocalities: "example=web-ouagadougou-closed",
    previewGeographyChange: "example=web-open-ouagadougou",
    applyGeographyChange: "example=web-opened-ouagadougou",
  });
  await expect(page.getByRole("region", { name: "Ouagadougou" }).getByText("4 zones · 6 boutiques")).toBeVisible();
  await page.getByRole("button", { name: "Gérer la localité" }).click();
  await expect(title(page)).toHaveText("Activer Ouagadougou");
  await expect(page.getByText("Prévisualisation avant confirmation")).toBeVisible();
  const scope = page.getByRole("region", { name: "Aperçu du périmètre" });
  await expect(scope).toContainText(/Zones actives concernées\s*4/u);
  await expect(scope).toContainText(/Boutiques concernées\s*6/u);
  // A locality's preview gives counts, never names (handoff 2's brief, item 27).
  await expect(scope).not.toContainText("Boutique A");
  await expect(page.getByRole("region", { name: "Revoir le changement" })).toContainText(
    /État de la localité\s*Inactive → Active\s*Prise d’effet\s*À la confirmation/u,
  );
  await reasonField(page).fill("Ouverture du périmètre de démonstration.");
  await accessible(page);
  await shoot(page, "S01-activer-une-localite");

  await page.getByRole("button", { name: "Activer la localité" }).click();
  await expect(title(page)).toHaveText("Changement appliqué");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText(/^Ouagadougou · 2\sdécembre à 09:05$/u)).toBeVisible();
  const done = page.getByRole("region", { name: "Localité activée" });
  await expect(done).toContainText("Ouagadougou est active pour les nouvelles activités.");
  await expect(done).toContainText("Auteur · Ben");
  const recorded = page.getByRole("region", { name: "Décision enregistrée" });
  await expect(recorded).toContainText(/Avant\s*Inactive\s*Après\s*Active/u);
  await expect(recorded).toContainText("Motif · Ouverture du périmètre de démonstration.");
  await expect(recorded.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute(
    "href",
    "/geographie/historique",
  );
  await accessible(page);
  await shoot(page, "S01-changement-applique");
});

test("closing a locality warns that new activity stops and existing records stay (F28)", async ({ page, context }) => {
  await openGeography(page, context, { previewGeographyChange: "example=web-close-ouagadougou" });
  await page.getByRole("region", { name: "Ouagadougou" }).getByRole("button", { name: "Gérer la localité" }).click();
  await expect(title(page)).toHaveText("Désactiver Ouagadougou");
  await expect(page.getByRole("region", { name: "Nouvelles activités arrêtées dans cette localité" })).toContainText(
    "Les transactions existantes conservent leurs enregistrements et leur accès de service.",
  );
  expect((await sent("/v1/studio/geography-previews")).map((r) => r.fields)).toEqual([
    { action: "deactivate_locality", target_id: "loc_ouagadougou" },
  ]);
  await reasonField(page).fill("Vérification du périmètre de démonstration.");
  await accessible(page);
  await shoot(page, "S01-desactiver-une-localite");
});

test("a preview the API no longer takes asks for a new one, with the reason kept (F29)", async ({ page, context }) => {
  await openGeography(page, context, { applyGeographyChange: "code=409, example=STATE_CONFLICT" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await reasonField(page).fill("Fermeture de démonstration");
  await page.getByRole("button", { name: "Désactiver la zone" }).click();
  await expect(title(page)).toHaveText("Revoir le changement de zone");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText(/^Pissy · Ouagadougou$/u)).toBeVisible();
  const stale = page.getByRole("region", { name: "Aperçu périmé" });
  await expect(stale).toContainText("Le délai de l’aperçu est dépassé ou les données ont changé.");
  await expect(stale).toContainText("Dernier aperçu · 2 décembre à 08:40");
  const actions = page.getByRole("region", { name: "Action disponible" });
  await expect(actions.getByRole("button", { name: "Appliquer le changement" })).toBeDisabled();
  await accessible(page);
  await shoot(page, "S01-apercu-perime");

  await actions.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(title(page)).toHaveText("Désactiver Pissy");
  await expect(reasonField(page)).toHaveValue("Fermeture de démonstration");
  expect((await sent("/v1/studio/geography-previews")).length).toBe(2);
});

test("a preview whose time runs out on the page's own count goes stale without asking the API (T1)", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { previewGeographyChange: "example=web-close-pissy-soon" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await expect(page.getByRole("region", { name: "Aperçu du périmètre" })).toContainText("Et 2 autres boutiques");
  await reasonField(page).fill("Fermeture de démonstration");
  await expect(page.getByRole("region", { name: "Aperçu périmé" })).toBeVisible({ timeout: 5000 });
  await expect(title(page)).toBeFocused();
  expect(await sent("/v1/studio/geography-changes")).toEqual([]);
  // The new preview is the mock's own, with half an hour left.
  await mock(context, {});
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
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

test("when the API doesn't answer a change, the page says nothing changed and keeps the reason", async ({
  page,
  context,
}) => {
  await openGeography(page, context, { applyGeographyChange: "code=502" });
  await page.getByRole("button", { name: "Désactiver Pissy" }).click();
  await reasonField(page).fill("Fermeture de démonstration");
  await page.getByRole("button", { name: "Désactiver la zone" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Changement non enregistré" })).toContainText(
    "Le service ne répond pas. Rien n’a été modifié.",
  );
  await expect(reasonField(page)).toHaveValue("Fermeture de démonstration");
});

for (const [answer, words] of [
  ["code=502", "Le service ne répond pas. Rien n’a été modifié."],
  ["code=404, example=NOT_FOUND", "Ce lieu n’est plus dans la géographie : la liste a été actualisée."],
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
    page.getByText("Consultation seule : activer ou désactiver demande le rôle Administration."),
  ).toBeVisible();
  await expect(page.getByRole("button")).toHaveCount(1); // the narrow bar's "Menu", hidden at 1280
  await expect(page.getByRole("columnheader", { name: "Changement" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Géographie" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-localites-et-zones-consultation", ["1280", "390"]);
});

test("a role the page lacks shows the refusal and keeps the session (F47)", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/");
  // Finance doesn't see the geography: no rail link, no "Gérer les zones".
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Géographie" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Gérer les zones" })).toHaveCount(0);
  await mock(context, {
    getStudioOverview: "example=web-finance",
    listStudioLocalities: "code=403, example=FORBIDDEN",
  });
  await resetSeen();
  await page.goto("/geographie");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Support." }),
  ).toContainText(/Votre rôle Finances ne permet pas d’ouvrir cet écran\.\s*Rôle actif · Finances/u);
  const how = page.getByRole("region", { name: "Pour obtenir cet accès" });
  await expect(how).toContainText("Un administrateur peut attribuer les droits nécessaires.");
  await expect(how.getByRole("link", { name: "Revenir à la vue d’ensemble" })).toHaveAttribute("href", "/");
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
    /Votre rôle Support ne permet pas de faire ce changement\.\s*Rôle actif · Support/u,
  );
  await accessible(page);
  await shoot(page, "S14-reserve-aux-administrateurs");
  await page.getByRole("button", { name: "Revenir aux localités" }).click();
  await expect(title(page)).toHaveText("Localités et zones");
});

test("the list's other states: loading, the API not answering, no locality yet", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listStudioLocalities: "wait=5" });
  await page.goto("/geographie", { waitUntil: "commit" });
  await expect(page.getByRole("status").filter({ hasText: "Chargement des localités et zones…" })).toBeAttached();
  await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
  await shoot(page, "S01-localites-et-zones-chargement", ["1280", "390"]);
  await expect(title(page)).toHaveText("Localités et zones", { timeout: 10_000 });

  await mock(context, { listStudioLocalities: "code=502" });
  await page.goto("/geographie");
  await expect(page.getByRole("alert").filter({ hasText: "Localités et zones indisponibles" })).toContainText(
    "Le service ne répond pas. Aucune donnée n’est affichée.",
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/geographie");
  await accessible(page);
  await shoot(page, "S01-localites-et-zones-indisponible", ["1280", "390"]);

  await mock(context, { listStudioLocalities: "example=web-no-locality" });
  await page.goto("/geographie");
  await expect(page.getByText("Aucune localité n’est encore enregistrée.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-localites-et-zones-vide", ["1280", "390"]);
});

test("the history lists who changed what, when and why, and leads to the way back (F31)", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listGeographyChanges: "example=web-history" });
  await resetSeen();
  await page.goto("/geographie/historique");
  await expect(title(page)).toHaveText("Historique des changements géographiques");
  const rows = page.getByRole("table", { name: "Changements, du plus récent au plus ancien" }).getByRole("row");
  await expect(rows.nth(1)).toContainText(
    /Ben · 2\sdécembre à 09:05\s*Ouagadougou · Inactive → Active\s*Ouverture du périmètre de démonstration\./u,
  );
  await expect(rows.nth(2)).toContainText(/Opérateur · 1er\sdécembre à 17\sh\s*Pissy · Active → Inactive/u);
  const back = page.getByRole("region", { name: "Consulter ou revenir sur ce changement" });
  await expect(back).toContainText(
    "Une action inverse passe par un nouvel aperçu des éléments actuellement concernés.",
  );
  await expect(back.getByRole("link", { name: "Prévisualiser la désactivation" })).toHaveAttribute(
    "href",
    "/geographie?apercu=deactivate_locality:loc_ouagadougou",
  );
  await expect(page.getByRole("link", { name: "Géographie" })).toHaveAttribute("aria-current", "true");
  await accessible(page);
  await shoot(page, "S01-historique");

  await page.getByRole("link", { name: "Changements plus anciens" }).click();
  await expect(page.getByRole("link", { name: "Revenir aux plus récents" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Consulter ou revenir sur ce changement" })).toHaveCount(0);
  expect((await sent("/v1/studio/geography-changes")).map((r) => r.path)).toEqual([
    "/v1/studio/geography-changes",
    "/v1/studio/geography-changes?cursor=page-2",
  ]);
});

test("the history's way back opens the opposite change's preview", async ({ page, context }) => {
  await openGeography(page, context, { previewGeographyChange: "example=web-close-ouagadougou" });
  await page.goto("/geographie?apercu=deactivate_locality:loc_ouagadougou");
  await expect(title(page)).toHaveText("Désactiver Ouagadougou");
  // A reload shows the list, not another preview.
  await expect.poll(() => new URL(page.url()).search).toBe("");
});

test("an empty history says so", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listGeographyChanges: "example=empty" });
  await page.goto("/geographie/historique");
  await expect(page.getByText("Aucun changement enregistré pour l’instant.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Pages de l’historique" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S01-historique-vide", ["1280", "390"]);
});

test("the overview leads to the zones, and the narrow menu folds on the way", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/");
  await page.getByRole("link", { name: "Gérer les zones" }).click();
  await expect(title(page)).toHaveText("Localités et zones");
  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await page.getByRole("link", { name: "Marchés" }).click();
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});
