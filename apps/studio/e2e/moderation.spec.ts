// S05 / Demandes signalées against the contract's mock (spec §19; studio §8.4, §12 FS-05, §13; T1, T6, T7,
// T8, T9, T13, T14, T51, T54): the reported requests' queue under Signalements, on "À examiner", then the
// decided ones and one zone's, paged by the API's cursor (one it no longer takes, or a page with nothing
// left, reads the first), with its two empty states; one request, never a budget, the buyer by a masked
// reference, the reference photos as links signed for the operator; an admin removes it after reading what
// the removal changes, counted down on the API's clock and out of date past it, or dismisses its open
// reports; each with what Studio's server sent the API: one key per body kept across a retry, the body the
// contract names; the decision recorded as the API answered it, then in the request's history. Support
// reads that an administrator decides.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  fact,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TOKEN = "mock-access-token-studio";
const REPORTS = "/v1/studio/intent-reports";
const INTENT = "/v1/studio/intents/int_tv43_r";
const PREVIEWS = "/v1/studio/intent-removal-previews";
const REMOVALS = "/v1/studio/intent-removals";
const DISMISSALS = "/v1/studio/intents/int_tv43_r/report-dismissals";
const REASON = "Signalement reçu. La description promet un produit absent du catalogue.";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const queryOf = (path: string) => Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? ""));
const queue = (page: Page, name = "Demandes signalées") => page.getByRole("table", { name, exact: true });
const byState = (page: Page) => page.getByRole("combobox", { name: "État" });
const byZone = (page: Page) => page.getByRole("combobox", { name: "Zone" });
const pages = (page: Page) => page.getByRole("navigation", { name: "Pages de la liste" });
/** The only part of the page that changes from step to step. */
const decision = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });
const step = (page: Page) => decision(page).locator("#step-title");
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Motif" });

/** Presses a button of the page's decision, waits for Studio's server to answer it, and gives that
 * answer as Studio's server sent it. It's read through the route, since the browser may not keep a
 * streamed answer's body once the page has moved on, as "Relire la demande" does (decisions.spec.ts
 * `actionAnswer`). */
async function press(page: Page, name: string): Promise<string> {
  const path = (url: URL) => url.pathname.startsWith("/assistance/signalements/demandes/");
  let answer: string | undefined;
  await page.route(path, async (route) => {
    if (route.request().method() !== "POST" || answer !== undefined) {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    answer = await response.text();
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name, exact: true }).click();
  await expect.poll(() => answer).toBeDefined();
  await page.unroute(path);
  return answer ?? "";
}

/** The ids the API's answers carry that the page never shows: the merchants', the catalog entry's,
 * the operator's account, the branches', the offer's, the reference photo's upload and the decisions'. */
const UNSHOWN = [
  "mer_maison_awa",
  "mer_wend_electronique",
  "prd_smart_tv_43",
  "usr_founder",
  "br_maison_awa_gounghin",
  "br_boutique_awa_pissy",
  "br_wend_electronique_pissy",
  "off_tv43_r_awa",
  "upl_int_tv43_ref_1",
  "dec_int_tv43_r",
  "dec_int_tv43_d",
];

function noneOf(text: string, zones: readonly string[]): void {
  for (const id of [...UNSHOWN, ...zones]) expect(text).not.toContain(id);
  expect(text).not.toMatch(/budget/iu);
}

/** Nothing of the answer the page doesn't show reaches its HTML or its server components' payload,
 * nor the answers of the server action the page got since (T9), and no budget, ever (T8). The
 * queue's zone filter names zones by their ids, and a request's page keeps the filter the operator
 * chose in its way back to the queue; the request's own zones never go by their ids. */
async function nothingUnshown(page: Page, zones: readonly string[], answers: readonly string[] = []): Promise<void> {
  noneOf(await page.content(), zones);
  for (const answer of answers) noneOf(answer, zones);
}

/** The request's zones but the one the queue was filtered on (zone_pissy). */
const OTHER_ZONES = ["zone_gounghin", "zone_patte_doie"];

test("S05 / Demandes: the requests to examine, the oldest first, under Signalements, then decided ones and one zone's", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioIntentReports: "example=web-intents-queue" });
  await page.goto("/assistance/signalements/demandes");
  await expect(title(page)).toHaveText("Demandes signalées");
  await standsIn(page, "Assistance", { tab: "Signalements" });
  await expect(page.getByText(/^Dernière actualisation · 2\s+décembre à 10\s+h$/u)).toBeVisible();
  await expect(byState(page)).toHaveValue("");
  await expect(byState(page).locator("option")).toHaveText(["À examiner", "Décidées", "Toutes"]);
  const [listed] = await sent(REPORTS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "open" });
  const rows = queue(page).getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1).locator("th, td")).toHaveText([
    /^Smart TV 43 pouces\s*Neuf · quantité 1$/u,
    "Autre motif",
    /^2\s+décembre à 09:05$/u,
    "À examiner",
    "Examiner la demande int_tv43_r",
  ]);
  await expect(rows.nth(2).locator("th, td")).toHaveText([
    /^Réfrigérateur 200 litres\s*Neuf ou d’occasion · quantité 2$/u,
    /^Coordonnées personnelles\s*Publicité ou spam\s*3 signalements$/u,
    /décembre à/u,
    "À examiner",
    "Examiner la demande int_frigo_k",
  ]);
  // Who the buyer is belongs to no line of a list: the masked reference is on the request's own page.
  expect(await page.content()).not.toContain("A8HV-2NZE");
  await expect(page.getByRole("link", { name: "Examiner la demande int_tv43_r" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes/int_tv43_r",
  );
  await expect(pages(page).getByRole("link", { name: "Page suivante" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes?curseur=page-2",
  );
  await nothingUnshown(page, []);
  await accessible(page);
  await shoot(page, "S05-demandes");

  // One zone's: chosen from the geography, every zone listed, sent as the page's address.
  await expect(byZone(page).locator("option")).toHaveText([
    "Toutes les zones",
    "Gounghin",
    "Ouaga 2000",
    "Patte d’Oie",
    "Pissy",
  ]);
  await byZone(page).selectOption({ label: "Pissy" });
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/demandes?zone=zone_pissy`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "open", zone_id: "zone_pissy" });
  await expect(byZone(page)).toHaveValue("zone_pissy");
  // A request's link carries it, for its way back.
  await expect(page.getByRole("link", { name: "Examiner la demande int_tv43_r" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes/int_tv43_r?zone=zone_pissy",
  );

  // Decided: each with its decision. The zone stays.
  await mock(context, { listStudioIntentReports: "example=web-intents-decided" });
  await byState(page).selectOption({ label: "Décidées" });
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/demandes?etat=decided&zone=zone_pissy`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "decided", zone_id: "zone_pissy" });
  const decided = queue(page, "Demandes signalées filtrées").getByRole("row");
  await expect(decided).toHaveCount(3);
  await expect(decided.nth(1)).toContainText("Demande retirée");
  // Without its outcome, it's said decided, and no more.
  await expect(decided.nth(2).getByRole("cell", { name: "Décidée", exact: true })).toBeVisible();
  await expect(decided.nth(1).getByRole("link")).toHaveAccessibleName("Voir la demande int_tv43_r");

  // Every request: no state in the API's query.
  await byState(page).selectOption({ label: "Toutes" });
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/demandes?etat=tous&zone=zone_pissy`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ zone_id: "zone_pissy" });

  // A zone the list of zones can't name, here since that list isn't answered, still filters: shown,
  // with the way to clear it.
  await mock(context, { listStudioIntentReports: "example=web-intents-queue", listStudioLocalities: "code=502" });
  await page.goto("/assistance/signalements/demandes?zone=zone_pissy");
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "open", zone_id: "zone_pissy" });
  await expect(byZone(page)).toHaveValue("zone_pissy");
  await expect(byZone(page).locator("option")).toHaveText(["Toutes les zones", "Cette zone"]);
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes",
  );
  await accessible(page);
});

test("S05 / Demandes / vide, aucun résultat and an old page: nothing to examine, nothing for these filters, the first page", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioIntentReports: "example=empty" });
  await page.goto("/assistance/signalements/demandes");
  await expect(page.getByRole("heading", { name: "Aucune demande à examiner" })).toBeVisible();
  await expect(page.getByText("Les demandes signalées apparaîtront ici.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-demandes-vide", ["390", "1280"]);

  await page.goto("/assistance/signalements/demandes?zone=zone_pissy");
  await expect(page.getByRole("heading", { name: "Aucun résultat pour ces filtres" })).toBeVisible();
  await expect(page.getByText("Modifiez ou effacez les filtres.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes",
  );
  await accessible(page);
  await shoot(page, "S05-demandes-aucun-resultat", ["390", "1280"]);

  // A page's cursor the API no longer takes: the first page, with the same filters.
  await mock(context, { listStudioIntentReports: "example=web-intents-bad-cursor" });
  await resetSeen();
  await page.goto("/assistance/signalements/demandes?etat=decided&curseur=old-page");
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/demandes?etat=decided`);
  const asked = (await sent(REPORTS)).map((r) => queryOf(r.path));
  expect(asked[0]).toEqual({ state: "decided", cursor: "old-page" });
  expect(asked.at(-1)).toEqual({ state: "decided" });
  // Refused without a cursor, the queue is unavailable, with a retry that keeps the filter.
  await expect(page.getByRole("heading", { name: "Demandes signalées indisponibles" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes?etat=decided",
  );

  // A page past the first with nothing left on it goes on from the first, never saying there is nothing.
  await mock(context, { listStudioIntentReports: "example=empty" });
  await page.goto("/assistance/signalements/demandes?etat=tous&curseur=page-2");
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/demandes?etat=tous`);
});

test("S05 / Demandes and S05 / Demande while they load: a skeleton, with nothing to press", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioIntentReports: "wait=5", getStudioIntent: "wait=5" });
  await page.goto("/assistance/signalements/demandes", { waitUntil: "commit" });
  await expect(page.getByRole("status").filter({ hasText: "Chargement des demandes signalées…" })).toBeAttached();
  await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
  await expect(title(page)).toHaveText("Demandes signalées", { timeout: 10_000 });
  await page.goto("/assistance/signalements/demandes/int_tv43_r", { waitUntil: "commit" });
  await expect(page.getByRole("status").filter({ hasText: "Chargement de la demande…" })).toBeAttached();
  await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
  await expect(title(page)).toHaveText("Examiner une demande signalée", { timeout: 10_000 });
});

test("S05 / Demande: the request without its budget, the buyer masked, its reports, offers and photos, then its removal and the decision", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent-then-removed",
    previewStudioIntentRemoval: "example=web-intent-preview",
    removeStudioIntent: "example=web-intent-removed-now",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r?etat=tous&zone=zone_pissy&curseur=page-2");
  await expect(title(page)).toHaveText("Examiner une demande signalée");
  await expect(page).toHaveTitle(/Demande signalée/u);
  await standsIn(page, "Assistance", { back: "Demandes" });
  await expect(wayBack(page)).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes?curseur=page-2&etat=tous&zone=zone_pissy",
  );
  await expect(page.locator(".head-line")).toHaveText(/^Smart TV 43 pouces\s*En cours$/u);
  await expect(page.getByText(/^Dernière actualisation · 2\s+décembre à /u)).toBeVisible();
  const request = page.getByRole("region", { name: "La demande", exact: true });
  await expect(request.locator("blockquote")).toHaveText(/^Le modèle 43 pouces de la marque Écranor/u);
  const details = page.getByRole("region", { name: "Détails", exact: true });
  for (const [label, value] of [
    ["Marque et modèle", "Toutes marques"],
    ["État", "Neuf"],
    ["Quantité", "1"],
    ["Écran", "43 pouces"],
    ["Wi-Fi", "Oui"],
    ["Résolution, préférence", "Full HD"],
    ["Garantie", "Obligatoire"],
    ["Alternatives", "Uniquement ce produit"],
    ["Zones", "Gounghin · Pissy · Patte d’Oie"],
    ["Fin", /^9\s+décembre à 10\s+h$/u],
    ["Acheteur", "A8HV-2NZE"],
  ] as const) {
    await expect(fact(details, label)).toHaveText(value);
  }
  const follow = page.getByRole("region", { name: "Offres et suivi" });
  await expect(fact(follow, "Maison Awa · Gounghin")).toHaveText(/^135\s000\sF\sCFA · Offre envoyée$/u);
  await expect(fact(follow, "Conversations")).toHaveText("1");
  await expect(fact(follow, "Réservations")).toHaveText("0");
  await expect(page.getByRole("region", { name: "Signalements" }).getByRole("listitem")).toHaveText([
    /^Coordonnées personnelles\s*Boutique Awa · Pissy · 2\s+décembre à 09:30$/u,
    /^Autre motif\s*Wend Électronique · Pissy · .*La description promet un modèle qui n’existe pas au catalogue\. Non+$/su,
  ]);
  // The reference photo: a link signed for this operator, opened apart with no referrer (T14).
  const photo = request.getByRole("link", { name: "Photo 1, s’ouvre dans un nouvel onglet" });
  await expect(photo).toHaveAttribute("rel", "noopener noreferrer");
  await expect(photo).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("main").locator("img")).toHaveCount(0);
  // Nothing decided yet: no history.
  await expect(page.getByRole("region", { name: "Historique" })).toHaveCount(0);
  await nothingUnshown(page, OTHER_ZONES);
  await accessible(page);
  await shoot(page, "S05-demande-dossier");

  // The removal says what it changes, from its preview, beside the request, which stays.
  const previewAnswer = await press(page, "Préparer le retrait");
  await expect(step(page)).toHaveText("Retirer la demande");
  await expect(step(page)).toBeFocused();
  const [previewed] = await sent(PREVIEWS, "POST");
  expect(previewed).toMatchObject({ bearer: TOKEN, body: { intent_id: "int_tv43_r" } });
  await expect(decision(page)).toContainText("La demande quitte la file de chaque boutique. C’est définitif.");
  await expect(fact(decision(page), "Offres")).toHaveText(
    /^Maison Awa · Gounghin · 135\s000\sF\sCFA\s*Plus aucune nouvelle réservation\.$/u,
  );
  await expect(fact(decision(page), "Conversations")).toHaveText("1, en lecture seule");
  await expect(fact(decision(page), "Réservations")).toHaveText("Aucune");
  await expect(page.getByText(/^Aperçu valable encore \d+\s+min/u)).toBeVisible();
  await expect(request).toBeVisible();
  await expect(page.getByRole("button", { name: "Préparer le retrait" })).toHaveCount(0);
  await nothingUnshown(page, OTHER_ZONES, [previewAnswer]);
  await accessible(page);
  await shoot(page, "S05-demande");

  // No reason: said, the field focused each time, and nothing sent.
  await press(page, "Confirmer le retrait");
  await expect(page.getByText("Indiquez le motif de la décision, en 500 caractères au plus.")).toBeVisible();
  await expect(reasonField(page)).toBeFocused();
  await page.getByRole("button", { name: "Confirmer le retrait" }).focus();
  await press(page, "Confirmer le retrait");
  await expect(reasonField(page)).toBeFocused();
  expect(await sent(REMOVALS, "POST")).toHaveLength(0);

  await reasonField(page).fill(REASON);
  const removalAnswer = await press(page, "Confirmer le retrait");
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(title(page)).toBeFocused();
  const [removed] = await sent(REMOVALS, "POST");
  expect(removed).toMatchObject({ bearer: TOKEN, body: { preview_id: "prv_int_tv43_r", reason: REASON } });
  expect(removed?.idempotencyKey).toMatch(UUID);
  await expect(page.getByRole("region", { name: "Demande retirée" })).toContainText(
    /La demande ne reçoit plus de nouvelles offres ni de nouvelles réservations\./u,
  );
  const main = page.getByRole("main");
  for (const [label, value] of [
    ["Signalements décidés", "2"],
    ["Offres suspendues", "Maison Awa · Gounghin"],
    ["Conversations", "1, en lecture seule"],
    ["Réservations", "Aucune"],
    ["Enregistré", /^Ben · 2\s+décembre à 10:15$/u],
    ["Motif", REASON],
  ] as const) {
    await expect(fact(main, label)).toHaveText(value);
  }
  await nothingUnshown(page, OTHER_ZONES, [removalAnswer]);
  await accessible(page);
  await shoot(page, "S05-decision-enregistree");

  // "Voir la demande" reads the request again: removed, its decision in its history.
  const rereadAnswer = await press(page, "Voir la demande");
  await expect(title(page)).toHaveText("Demande signalée");
  await expect(title(page)).toBeFocused();
  await expect(page.locator(".head-line .badge")).toHaveText("Retirée par Mon Bro");
  await expect(decision(page)).toContainText(/Rien à décider\s: la demande est déjà retirée\./u);
  await expect(page.getByRole("region", { name: "Historique" }).getByRole("listitem")).toHaveText([
    /^Demande retirée\s*Ben · 2\s+décembre à 10:15\s*Signalement reçu\..*2 signalements décidés$/su,
  ]);
  await expect(follow).toContainText("Offre terminée");
  await expect(page.getByRole("button", { name: "Préparer le retrait" })).toHaveCount(0);
  expect(await sent(INTENT)).toHaveLength(2);
  await nothingUnshown(page, OTHER_ZONES, [rereadAnswer]);
  await accessible(page);
  await shoot(page, "S05-demande-retiree", ["390", "1280"]);
});

test("S05 / Demande / annuler: a decision left before its confirmation sends nothing, and the request is as it was", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "example=web-intent-preview",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  for (const name of ["Préparer le retrait", "Classer les signalements"]) {
    await press(page, name);
    await expect(step(page)).toBeFocused();
    await reasonField(page).fill(REASON);
    await press(page, "Annuler");
    await expect(page.getByRole("button", { name: "Préparer le retrait" })).toBeVisible();
    await expect(decision(page).getByRole("heading", { level: 2 })).toBeFocused();
    await expect(step(page)).toHaveCount(0);
  }
  expect(await sent(REMOVALS, "POST")).toHaveLength(0);
  expect(await sent(DISMISSALS, "POST")).toHaveLength(0);
});

test("S05 / Demande / retrait peut-être fait: the same words keep their key until the API answers", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "example=web-intent-preview",
    removeStudioIntent: "code=502",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await press(page, "Préparer le retrait");
  await reasonField(page).fill(REASON);
  await press(page, "Confirmer le retrait");
  await expect(page.locator("#result-title")).toHaveText("Réponse non reçue");
  await expect(page.locator("#result-title")).toBeFocused();
  await expect(
    decision(page).getByText(/la demande a peut-être été retirée\. Confirmez à nouveau sans rien modifier/u),
  ).toBeVisible();
  // It may be done: there is nothing left to cancel, only the request to read again.
  await expect(page.getByRole("button", { name: "Annuler" })).toHaveCount(0);
  await expect(decision(page).getByRole("button", { name: "Relire la demande" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S05-demande-retrait-sans-reponse", ["390", "1280"]);

  await mock(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "example=web-intent-preview",
    removeStudioIntent: "example=web-intent-removed-now",
  });
  await press(page, "Confirmer le retrait");
  await expect(title(page)).toHaveText("Décision enregistrée");
  const tries = await sent(REMOVALS, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
});

test("S05 / Demande / aperçu périmé: the preview's time runs out in the page, and the API's refusal says the same", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "example=web-intent-preview-short",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await press(page, "Préparer le retrait");
  await reasonField(page).fill(REASON);
  // Five seconds on the API's clock, counted with the browser's own.
  // The operator is still in the field: what they typed, and their place in it, stay.
  const reason = reasonField(page);
  await reason.evaluate((field: HTMLTextAreaElement) => {
    field.setSelectionRange(10, 10);
  });
  const outcome = page.getByRole("alert", { name: "Aperçu périmé" });
  await expect(outcome).toContainText("Rien n’a été retiré.", { timeout: 15_000 });
  await expect(reason).toBeFocused();
  expect(await reason.evaluate((field: HTMLTextAreaElement) => field.selectionStart)).toBe(10);
  await expect(title(page)).toHaveText("Examiner une demande signalée");
  // The reason stays, what the old preview said goes, and there is only a new one to ask for.
  await expect(step(page)).toHaveText("Retirer la demande");
  await expect(fact(decision(page), "Offres")).toHaveCount(0);
  await expect(reason).toHaveValue(REASON);
  await expect(page.getByRole("button", { name: "Confirmer le retrait" })).toHaveCount(0);
  expect(await sent(REMOVALS, "POST")).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S05-demande-apercu-perime", ["390", "1280"]);

  // A new preview keeps the reason, as typed since too.
  await reasonField(page).fill(`${REASON} Relu.`);
  await mock(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "example=web-intent-preview",
    removeStudioIntent: "example=web-intent-removal-stale",
  });
  await press(page, "Refaire l’aperçu");
  await expect(reasonField(page)).toHaveValue(`${REASON} Relu.`);
  // The API's PREVIEW_STALE: out of date too, nothing removed.
  await press(page, "Confirmer le retrait");
  await expect(outcome).toContainText("Rien n’a été retiré.");
  await expect(outcome.getByRole("heading")).toBeFocused();
  expect(await sent(REMOVALS, "POST")).toHaveLength(1);

  // A removal got no answer, then other words found the preview stale: the request may have been
  // removed, and a new preview that fails says so too, never that nothing changed (T54).
  await mock(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "example=web-intent-preview",
    removeStudioIntent: "code=502",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await press(page, "Préparer le retrait");
  await reasonField(page).fill(REASON);
  await press(page, "Confirmer le retrait");
  await expect(page.locator("#result-title")).toHaveText("Réponse non reçue");
  await mock(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "code=502",
    removeStudioIntent: "example=web-intent-removal-stale",
  });
  await reasonField(page).fill(`${REASON} Relu.`);
  await press(page, "Confirmer le retrait");
  await expect(outcome).toContainText(/la demande a peut-être été retirée/u);
  await press(page, "Refaire l’aperçu");
  await expect(page.locator("#result-title")).toHaveText("Aperçu indisponible");
  await expect(decision(page).getByRole("button", { name: "Relire la demande" })).toBeVisible();
  await expect(page.getByRole("alert", { name: "Aperçu indisponible" })).toContainText(
    /la demande a peut-être été retirée/u,
  );
  await expect(page.getByText(/Rien n’a été (?:modifié|retiré)/u)).toHaveCount(0);
});

test("S05 / Demande / classement: an admin dismisses the open reports the page read, and the request stays", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent-then-dismissed",
    dismissStudioIntentReports: "example=web-intent-dismissed-now",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await press(page, "Classer les signalements");
  await expect(step(page)).toHaveText("Classer les signalements");
  await expect(step(page)).toBeFocused();
  await expect(decision(page)).toContainText(/Les 2 signalements seront classés\s; la demande restera telle quelle\./u);
  // The reports it decides stay beside it.
  await expect(page.getByRole("region", { name: "Signalements", exact: true })).toBeVisible();
  expect(await sent(DISMISSALS, "POST")).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S05-demande-classement", ["390", "1280"]);

  await reasonField(page).fill("La demande décrit bien un produit du catalogue.");
  const dismissalAnswer = await press(page, "Confirmer le classement");
  await expect(title(page)).toHaveText("Décision enregistrée");
  const [dismissed] = await sent(DISMISSALS, "POST");
  // The oldest first (the contract's order past 50).
  expect(dismissed).toMatchObject({
    bearer: TOKEN,
    body: {
      report_ids: ["rpt_int_tv43_r", "rpt_int_tv43_s"],
      reason: "La demande décrit bien un produit du catalogue.",
    },
  });
  expect(dismissed?.idempotencyKey).toMatch(UUID);
  await expect(page.getByRole("region", { name: "Signalements classés" })).toContainText(
    "La demande reste telle quelle.",
  );
  await expect(fact(page.getByRole("main"), "Signalements décidés")).toHaveText("2");
  await expect(fact(page.getByRole("main"), "Enregistré")).toHaveText(/^Ben · 2\s+décembre à 10:15$/u);
  // A dismissal touches no offer, no conversation and no reservation: none is said to.
  await expect(fact(page.getByRole("main"), "Offres suspendues")).toHaveCount(0);
  await expect(fact(page.getByRole("main"), "Conversations")).toHaveCount(0);
  await nothingUnshown(page, OTHER_ZONES.concat("zone_pissy"), [dismissalAnswer]);
  await accessible(page);
  await shoot(page, "S05-decision-enregistree-classement", ["390", "1280"]);

  await press(page, "Voir la demande");
  await expect(title(page)).toHaveText("Demande signalée");
  await expect(page.locator(".head-line .badge")).toHaveText("En cours");
  // Its reports decided, the request can still be removed.
  await expect(page.getByRole("button", { name: "Préparer le retrait" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Classer les signalements" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Historique" })).toContainText(/Signalements classés\s*Ben/u);
});

test("S05 / Demande / changée: a report came meanwhile, or the request closed: nothing done, read it again", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent",
    dismissStudioIntentReports: "example=web-intent-dismissal-conflict",
    previewStudioIntentRemoval: "example=web-intent-preview-conflict",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await press(page, "Classer les signalements");
  await reasonField(page).fill("Non fondé.");
  await press(page, "Confirmer le classement");
  const changed = page.getByRole("alert", { name: "La demande a changé" });
  await expect(changed).toContainText(
    /Un signalement est arrivé ou a été décidé entre-temps\s:\srien n’a été classé\./u,
  );
  await expect(changed.locator("#result-title")).toBeFocused();
  // The reason typed stays on the page, said not recorded.
  const typed = changed.getByRole("heading", { name: "Votre motif, non enregistré" });
  await expect(typed).toBeVisible();
  await expect(changed).toContainText("Non fondé.");
  await accessible(page);
  await shoot(page, "S05-demande-changee", ["390", "1280"]);
  await press(page, "Relire la demande");
  await expect(page.getByRole("button", { name: "Classer les signalements" })).toBeVisible();

  await press(page, "Préparer le retrait");
  await expect(changed).toContainText(/fermée par l’acheteur ou terminée entre-temps\s:\srien n’a été retiré\./u);
  // No reason was typed before the preview: nothing to say wasn't recorded.
  await expect(typed).toHaveCount(0);

  // An earlier dismissal got no answer, then other words found the request changed: that change may
  // be the earlier dismissal's own, so the page never says nothing was dismissed (T54).
  await mock(context, { getStudioIntent: "example=web-intent", dismissStudioIntentReports: "code=502" });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await press(page, "Classer les signalements");
  await reasonField(page).fill("Non fondé.");
  await press(page, "Confirmer le classement");
  await expect(page.locator("#result-title")).toHaveText("Réponse non reçue");
  await mock(context, {
    getStudioIntent: "example=web-intent",
    dismissStudioIntentReports: "example=web-intent-dismissal-conflict",
  });
  await reasonField(page).fill("Non fondé, relu.");
  await press(page, "Confirmer le classement");
  await expect(changed).toContainText(/Un signalement est arrivé ou a été décidé entre-temps\. Relisez/u);
  await expect(changed).toContainText(/la décision enregistrée est peut-être la vôtre/u);
  // Nor that the reason wasn't recorded: that dismissal may have carried the same words.
  await expect(typed).toHaveCount(0);
  await expect(changed.getByRole("heading", { name: "Votre motif", exact: true })).toBeVisible();
  await expect(changed).toContainText("Non fondé, relu.");
  await expect(page.getByText(/rien n’a été/u)).toHaveCount(0);
});

test("S05 / Demande: a role the API refuses ends the step; support reads that an administrator decides", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent",
    dismissStudioIntentReports: "example=web-intent-dismissal-forbidden",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r?etat=tous");
  await press(page, "Classer les signalements");
  await reasonField(page).fill("Non fondé.");
  await press(page, "Confirmer le classement");
  await expect(page.getByText("Référence req_web_intent_forbidden")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmer le classement" })).toHaveCount(0);
  // Said in the decision's place, the request still beside it.
  await expect(decision(page).locator("#result-title")).toBeFocused();
  await expect(page.getByRole("region", { name: "La demande", exact: true })).toBeVisible();
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/signalements/demandes?etat=tous");

  await mock(context, { getStudioOverview: "example=web-support", getStudioIntent: "example=web-intent" });
  await page.reload();
  await expect(decision(page)).toContainText("Seul un administrateur peut décider de cette demande.");
  await expect(page.getByRole("button", { name: "Préparer le retrait" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Classer les signalements" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-demande-support", ["390", "1280"]);
});

test("S05 / Demande: after a send with no answer, a role refused or a request gone says that send may have been recorded", async ({
  page,
  context,
}) => {
  const answers = { getStudioIntent: "example=web-intent", previewStudioIntentRemoval: "example=web-intent-preview" };
  const earlier = "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.";
  await signedIn(context, answers);
  for (const [open, confirm, operation, answer, ends] of [
    ["Préparer le retrait", "Confirmer le retrait", "removeStudioIntent", "web-intent-removal-forbidden", "refused"],
    [
      "Classer les signalements",
      "Confirmer le classement",
      "dismissStudioIntentReports",
      "web-intent-dismissal-forbidden",
      "refused",
    ],
    [
      "Classer les signalements",
      "Confirmer le classement",
      "dismissStudioIntentReports",
      "web-intent-dismissal-missing",
      "gone",
    ],
  ] as const) {
    await mock(context, { ...answers, [operation]: "code=502" });
    await page.goto("/assistance/signalements/demandes/int_tv43_r");
    await press(page, open);
    await reasonField(page).fill(REASON);
    await press(page, confirm);
    await expect(page.locator("#result-title")).toHaveText("Réponse non reçue");
    await mock(context, { ...answers, [operation]: `example=${answer}` });
    // Refused for the role, the same words sent again settle nothing: the API answers it before
    // anything it holds under their key. Gone, other words, since the same ones would settle it.
    if (ends === "gone") await reasonField(page).fill("Non fondé, relu.");
    await press(page, confirm);
    if (ends === "gone") {
      await expect(title(page)).toHaveText("Demande introuvable");
      await expect(title(page)).toBeFocused();
    } else {
      await expect(page.locator("#result-title")).toHaveText("Le service a refusé cette action.");
      await expect(page.locator("#result-title")).toBeFocused();
    }
    await expect(page.getByText(earlier, { exact: true })).toBeVisible();
    await expect(page.getByText(/rien n’a été/iu)).toHaveCount(0);
    await expect(wayBack(page)).toHaveCount(1);
  }
});

test("S05 / Demande: a product the catalog doesn't know opens in the buyer's own words, and can be decided", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioIntent: "example=web-intent-in-words" });
  await page.goto("/assistance/signalements/demandes/int_support_tele");
  await expect(title(page)).toHaveText("Examiner une demande signalée");
  await expect(page.locator(".head-line")).toHaveText(/^Support mural pour télé 43 pouces\s*En cours$/u);
  const details = page.getByRole("region", { name: "Détails", exact: true });
  await expect(fact(details, "Produit")).toHaveText("Absent du catalogue, dans les mots de l’acheteur");
  await expect(fact(details, "Marque et modèle")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Préparer le retrait" })).toBeVisible();
  await accessible(page);
});

test("S05 / Demande / retirer: one reservation kept is said in the singular", async ({ page, context }) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "example=web-intent-preview-reserved",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await press(page, "Préparer le retrait");
  await expect(fact(decision(page), "Réservations")).toHaveText("1, conservée telle quelle");
});

test("S05 / Demande / introuvable and rien à décider: a request no one reported, an id Studio wouldn't send, one closed", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioIntent: "example=web-intent-missing" });
  await page.goto("/assistance/signalements/demandes/int_inconnue?etat=decided");
  await expect(title(page)).toHaveText("Demande introuvable");
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/signalements/demandes?etat=decided");
  await accessible(page);
  await resetSeen();
  await page.goto("/assistance/signalements/demandes/..%2Fx");
  await expect(title(page)).toHaveText("Demande introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/intents"))).toHaveLength(0);

  await mock(context, { getStudioIntent: "example=web-intent-closed" });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await expect(title(page)).toHaveText("Demande signalée");
  await expect(page.locator(".head-line .badge")).toHaveText("Fermée par l’acheteur");
  await expect(decision(page)).toContainText(
    /Rien à décider\s: aucun signalement n’attend, et la demande ne peut plus être retirée\./u,
  );
  // A decision whose operator has no name says when, and names no one.
  await expect(page.getByRole("region", { name: "Historique" })).toContainText(
    /Signalements classés\s*2\s+décembre à 10:15/u,
  );
  await accessible(page);
  await shoot(page, "S05-demande-rien-a-decider", ["390", "1280"]);
});
