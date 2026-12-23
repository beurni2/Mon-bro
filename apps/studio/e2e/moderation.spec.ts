// S05 against the contract's mock (handoff 3's F09 and F11, handoff 4's part 8; spec §19; ux §19; T1, T6, T7, T8, T9, T13,
// T14, T54): the reported requests' queue under Signalements, on "À examiner",
// "Décidées" and "Toutes" and one zone's, paged by the API's cursor (one it no longer takes reads the
// first page), with its two empty states; one request, never a budget, the buyer by a masked
// reference, the reference photos as links signed for the operator; an admin removes it after the
// review before deciding (who's affected, the outcome, the effective time, the reason, each offer,
// thread and reservation), counted down on the API's clock and out of date past it, or dismisses its
// open reports; each with what Studio's server sent the API: one key per body kept across a retry,
// the body the contract names; the decision recorded as the API answered it. Support reads that the
// Administration decides.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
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
const byState = (page: Page) => page.getByRole("navigation", { name: "Filtrer par état" });
const review = (page: Page) => page.getByRole("region", { name: "Décision proposée" });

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
  await expect(byState(page).getByRole("link", { name: "À examiner" })).toHaveAttribute("aria-current", "page");
  const [listed] = await sent(REPORTS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "open" });
  const rows = queue(page).getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText(
    /int_tv43_r · Smart TV 43 pouces.*A8HV-2NZE · Neuf · quantité 1.*Autre motif.*2\s+décembre à 09:05.*Examiner/su,
  );
  await expect(rows.nth(2)).toContainText(
    /int_frigo_k · Réfrigérateur 200 litres.*K3PD-7QWX · Neuf ou d’occasion · quantité 2.*Coordonnées personnelles · Publicité ou spam · 3 signalements/su,
  );
  await expect(page.getByRole("link", { name: "Examiner la demande int_tv43_r" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes/int_tv43_r",
  );
  await expect(
    page.getByRole("navigation", { name: "Pages de la file" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", "/assistance/signalements/demandes?curseur=page-2");
  await nothingUnshown(page, []);
  await accessible(page);
  await shoot(page, "S05-demandes");

  // One zone's: chosen from the geography, every zone listed, sent as the page's address.
  const zone = page.getByRole("combobox", { name: "Zone" });
  await expect(zone.locator("option")).toHaveText([
    "Toutes les zones",
    "Gounghin",
    "Ouaga 2000",
    "Patte d’Oie",
    "Pissy",
  ]);
  await zone.selectOption({ label: "Pissy" });
  await page.getByRole("button", { name: "Filtrer" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/demandes?zone=zone_pissy`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "open", zone_id: "zone_pissy" });
  await expect(page.getByRole("combobox", { name: "Zone" })).toHaveValue("zone_pissy");
  // The state's chips keep the zone; a request's link carries both.
  await expect(byState(page).getByRole("link", { name: "Décidées" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes?etat=decided&zone=zone_pissy",
  );
  await expect(page.getByRole("link", { name: "Examiner la demande int_tv43_r" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes/int_tv43_r?zone=zone_pissy",
  );

  // Decided: each with its decision.
  await mock(context, { listStudioIntentReports: "example=web-intents-decided" });
  await byState(page).getByRole("link", { name: "Décidées" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/demandes?etat=decided&zone=zone_pissy`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "decided", zone_id: "zone_pissy" });
  const decided = queue(page, "Demandes signalées filtrées").getByRole("row");
  await expect(decided).toHaveCount(2);
  await expect(decided.nth(1)).toContainText(/Demande retirée.*Voir la décision/su);
  await expect(decided.nth(1).getByRole("link")).toHaveAccessibleName("Voir la décision de la demande int_tv43_r");

  // Every request: no state in the API's query.
  await byState(page).getByRole("link", { name: "Toutes" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/demandes?etat=tous&zone=zone_pissy`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ zone_id: "zone_pissy" });
  await expect(page.getByText(/Une zone filtre cette file/u)).toHaveCount(0);

  // A zone the list of zones can't name, here since that list isn't answered, still filters: said,
  // with the way to clear it.
  await mock(context, { listStudioIntentReports: "example=web-intents-queue", listStudioLocalities: "code=502" });
  await page.goto("/assistance/signalements/demandes?zone=zone_pissy");
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "open", zone_id: "zone_pissy" });
  await expect(page.getByRole("combobox", { name: "Zone" })).toHaveCount(0);
  await expect(page.getByText("Une zone filtre cette file, mais la liste des zones ne la nomme pas.")).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Aucun dossier à traiter" })).toBeVisible();
  await expect(page.getByText("Les nouveaux dossiers apparaîtront ici.")).toBeVisible();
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
  await expect(title(page)).toHaveText("Revoir la modération de la demande", { timeout: 10_000 });
});

test("S05 / Demande: the request without its budget, the buyer masked, its reports, offers and photos, then the removal's review and its decision", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent-then-removed",
    previewStudioIntentRemoval: "example=web-intent-preview",
    removeStudioIntent: "example=web-intent-removed-now",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r?zone=zone_pissy");
  await expect(title(page)).toHaveText("Revoir la modération de la demande");
  await expect(page).toHaveTitle(/Demande signalée/u);
  await expect(page.getByText("int_tv43_r · En cours", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Dernière actualisation · 2\s+décembre à /u)).toBeVisible();
  const card = page.getByRole("region", { name: "Demande int_tv43_r" });
  await expect(card.getByRole("heading")).toHaveText([
    "Demande int_tv43_r",
    "Smart TV 43 pouces",
    "Description de l’acheteur",
  ]);
  // Where it stands, last in its card (F34).
  await expect(card.locator(".badge")).toHaveText("En cours");
  await expect(card).toContainText(
    /Smart TV 43 pouces.*Toutes marques · Neuf · quantité 1.*Photo du catalogue.*représentative.*Acheteur · A8HV-2NZE.*Exigences obligatoires\s:\s43 pouces · Wi-Fi.*Gounghin · Pissy · Patte d’Oie · Fin le 9\s+décembre à 10\s+h/su,
  );
  await expect(card).toContainText(
    /Résolution · préférence\s*Full HD.*Garantie minimale\s*Obligatoire.*Alternatives\s*Uniquement ce produit/su,
  );
  await expect(card).toContainText(/Description de l’acheteur.*Le modèle 43 pouces de la marque Écranor/su);
  const follow = page.getByRole("region", { name: "Offres et suivi" });
  await expect(follow).toContainText(
    /Offre Maison Awa · Gounghin\s*Offre envoyée\s*135\s000\sF\sCFA.*Conversations liées\s*1.*Réservations déjà faites\s*0/su,
  );
  await expect(follow.locator(".badge")).toHaveText("Offre envoyée");
  // Its total on one line, its unit whole, on a phone at 200 % text too (T51).
  const size = page.viewportSize();
  for (const [width, text] of [
    [390, "200%"],
    [320, "200%"],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate((value) => {
      document.documentElement.style.fontSize = value;
    }, text);
    const lines = await follow.locator(".amount").evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    });
    expect(lines, `the total at ${String(width)} points and ${text} text`).toBe(1);
  }
  await page.evaluate(() => {
    document.documentElement.style.removeProperty("font-size");
  });
  if (size !== null) await page.setViewportSize(size);
  await expect(page.getByRole("region", { name: "Signalements" })).toContainText(
    /Coordonnées personnelles · Boutique Awa · Pissy.*Reçu le 2\s+décembre à 09:30 · À examiner.*Autre motif · Wend Électronique · Pissy.*La description promet un modèle qui n’existe pas au catalogue\./su,
  );
  // The reference photo: a link signed for this operator, opened apart with no referrer (T14).
  const photo = page.getByRole("link", { name: "Photo 1, s’ouvre dans un nouvel onglet" });
  await expect(photo).toHaveAttribute("rel", "noopener noreferrer");
  await expect(photo).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("main").locator("img")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes?zone=zone_pissy",
  );
  await nothingUnshown(page, OTHER_ZONES);
  await accessible(page);
  await shoot(page, "S05-demande-dossier");

  // R04: the removal's review, from its preview.
  const previewAnswer = await press(page, "Préparer le retrait");
  await expect(page.getByText("int_tv43_r · aperçu avant confirmation", { exact: true })).toBeVisible();
  const [previewed] = await sent(PREVIEWS, "POST");
  expect(previewed).toMatchObject({ bearer: TOKEN, body: { intent_id: "int_tv43_r" } });
  const effect = page.getByRole("region", { name: "Conséquences par élément" }).getByRole("listitem");
  await expect(effect).toHaveText([
    /Offre Maison Awa · Gounghin · 135\s000\sF\sCFA\s*Suspendre les nouveaux engagements/u,
    /Conversations liées · 1\s*Passer en lecture seule, en gardant l’historique et le suivi existant/u,
    /Réservations déjà faites · 0\s*Toute réservation existante reste conservée/u,
  ]);
  await expect(review(page)).toContainText(
    /Personnes concernées\s*Acheteur A8HV-2NZE\s*Maison Awa · Gounghin.*Résultat · Retirer la demande.*Prise d’effet\s*À la confirmation.*Administration · à la confirmation/su,
  );
  // The review shows what the removal reaches (R04): not the reports, the photos or the start's counts.
  for (const name of ["Offres et suivi", "Signalements", "Photos de référence de l’acheteur", "Accès à la décision"]) {
    await expect(page.getByRole("region", { name, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText(/^Aperçu valable encore \d+\s+min/u)).toBeVisible();
  await nothingUnshown(page, OTHER_ZONES, [previewAnswer]);
  await confirmedBy(page, page.getByRole("button", { name: /^Confirmer le retrait/u }));
  await accessible(page);
  await shoot(page, "S05-demande");

  // No reason: said, the field focused each time, and nothing sent.
  await press(page, "Confirmer le retrait");
  await expect(page.getByText("Indiquez le motif de la décision, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Motif" })).toBeFocused();
  await page.getByRole("button", { name: "Confirmer le retrait" }).focus();
  await press(page, "Confirmer le retrait");
  await expect(page.getByRole("textbox", { name: "Motif" })).toBeFocused();
  expect(await sent(REMOVALS, "POST")).toHaveLength(0);

  await page.getByRole("textbox", { name: "Motif" }).fill(REASON);
  const removalAnswer = await press(page, "Confirmer le retrait");
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(title(page)).toBeFocused();
  const [removed] = await sent(REMOVALS, "POST");
  expect(removed).toMatchObject({ bearer: TOKEN, body: { preview_id: "prv_int_tv43_r", reason: REASON } });
  expect(removed?.idempotencyKey).toMatch(UUID);
  await expect(page.getByRole("region", { name: "Demande retirée" })).toContainText(
    /La demande ne reçoit plus de nouvelles offres ni de nouvelles réservations\./u,
  );
  await expect(page.getByRole("main")).toContainText(/Signalements décidés\s*2/u);
  await expect(page.getByRole("table", { name: "Changements enregistrés, par élément" }).getByRole("row")).toHaveText([
    /Élément\s*Changement enregistré/u,
    /Offre Maison Awa · Gounghin\s*Historique conservé\s;\snouveaux engagements suspendus/u,
    /Conversations liées · 1\s*Lecture seule\s;\shistorique et suivi des obligations existantes conservés/u,
    /Réservations déjà faites · 0\s*Aucune dans ce dossier\s;\srègle de conservation inchangée/u,
  ]);
  await expect(page.getByRole("region", { name: "Action enregistrée" })).toContainText(
    /Ben · 2\s+décembre à 10:15.*Motif · Signalement reçu\. La description promet un produit absent du catalogue\./su,
  );
  await nothingUnshown(page, OTHER_ZONES, [removalAnswer]);
  await accessible(page);
  await shoot(page, "S05-decision-enregistree");

  // "Voir le dossier de modération" reads the request again: removed, its decision recorded.
  const rereadAnswer = await press(page, "Voir le dossier de modération");
  await expect(page.getByText("int_tv43_r · Retirée par Mon Bro", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Demande retirée" })).toContainText("La demande est déjà retirée.");
  await expect(page.getByRole("region", { name: "Décisions" })).toContainText(
    /Demande retirée · Ben · 2\s+décembre à 10:15.*Signalement reçu\..*Signalements décidés · 2/su,
  );
  await expect(page.getByRole("region", { name: "Offres et suivi" })).toContainText(/Offre terminée/u);
  await expect(page.getByRole("button", { name: "Préparer le retrait" })).toHaveCount(0);
  expect(await sent(INTENT)).toHaveLength(2);
  await nothingUnshown(page, OTHER_ZONES, [rereadAnswer]);
  await accessible(page);
  await shoot(page, "S05-demande-retiree", ["390", "1280"]);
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
  await page.getByRole("textbox", { name: "Motif" }).fill(REASON);
  await press(page, "Confirmer le retrait");
  await expect(page.locator("#problem-title")).toHaveText("Réponse non reçue");
  await expect(page.locator("#problem-title")).toBeFocused();
  await expect(
    review(page).getByText(/la demande a peut-être été retirée\. Confirmez à nouveau sans rien modifier/u),
  ).toBeVisible();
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
  await page.getByRole("textbox", { name: "Motif" }).fill(REASON);
  // Five seconds on the API's clock, counted with the browser's own.
  // The operator is still in the field: what they typed, and their place in it, stay.
  const reason = page.getByRole("textbox", { name: "Motif" });
  await reason.evaluate((field: HTMLTextAreaElement) => {
    field.setSelectionRange(10, 10);
  });
  const outcome = page.getByRole("alert", { name: "Aperçu périmé" });
  await expect(outcome).toContainText("Rien n’a été retiré.", { timeout: 15_000 });
  await expect(reason).toBeFocused();
  expect(await reason.evaluate((field: HTMLTextAreaElement) => field.selectionStart)).toBe(10);
  await expect(title(page)).toHaveText("Revoir la modération de la demande");
  // The review stays as it was, with its reason, and only a new preview to ask for (F39).
  await expect(review(page).getByRole("heading", { name: "L’aperçu n’est plus valable" })).toBeVisible();
  await expect(reason).toHaveValue(REASON);
  await expect(page.getByRole("button", { name: "Confirmer le retrait" })).toHaveCount(0);
  expect(await sent(REMOVALS, "POST")).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S05-demande-apercu-perime", ["390", "1280"]);

  // A new preview keeps the reason, as typed since too.
  await page.getByRole("textbox", { name: "Motif" }).fill(`${REASON} Relu.`);
  await mock(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "example=web-intent-preview",
    removeStudioIntent: "example=web-intent-removal-stale",
  });
  await press(page, "Prévisualiser à nouveau");
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue(`${REASON} Relu.`);
  // The API's PREVIEW_STALE: out of date too, nothing removed.
  await press(page, "Confirmer le retrait");
  await expect(page.getByRole("heading", { name: "L’aperçu n’est plus valable" })).toBeVisible();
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
  await page.getByRole("textbox", { name: "Motif" }).fill(REASON);
  await press(page, "Confirmer le retrait");
  await expect(page.locator("#problem-title")).toHaveText("Réponse non reçue");
  await mock(context, {
    getStudioIntent: "example=web-intent",
    previewStudioIntentRemoval: "code=502",
    removeStudioIntent: "example=web-intent-removal-stale",
  });
  await page.getByRole("textbox", { name: "Motif" }).fill(`${REASON} Relu.`);
  await press(page, "Confirmer le retrait");
  await expect(outcome).toContainText(/la demande a peut-être été retirée/u);
  await press(page, "Prévisualiser à nouveau");
  await expect(page.locator("#problem-title")).toHaveText("Aperçu indisponible");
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
  await expect(review(page)).toContainText(
    /Personnes concernées\s*Acheteur A8HV-2NZE\s*Boutique Awa · Pissy\s*Wend Électronique · Pissy.*Résultat · Classer les signalements\s*La demande reste telle quelle\..*Signalements classés\s*2.*Administration · à la confirmation/su,
  );
  await expect(page.getByText("int_tv43_r · aperçu avant confirmation", { exact: true })).toBeVisible();
  // The reports it decides stay beside it (F36), not the offers it leaves as they are.
  await expect(page.getByRole("region", { name: "Signalements", exact: true })).toBeVisible();
  for (const name of ["Offres et suivi", "Photos de référence de l’acheteur"]) {
    await expect(page.getByRole("region", { name, exact: true })).toHaveCount(0);
  }
  expect(await sent(DISMISSALS, "POST")).toHaveLength(0);
  await confirmedBy(page, page.getByRole("button", { name: "Confirmer le classement", exact: true }));
  await accessible(page);
  await shoot(page, "S05-demande-classement", ["390", "1280"]);

  await page.getByRole("textbox", { name: "Motif" }).fill("La demande décrit bien un produit du catalogue.");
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
  await expect(page.getByRole("main")).toContainText(/Signalements décidés\s*2/u);
  await expect(page.getByRole("region", { name: "Action enregistrée" })).toContainText(
    /Ben · 2\s+décembre à 10:15.*Motif · /su,
  );
  await expect(page.getByRole("table")).toHaveCount(0);
  await nothingUnshown(page, OTHER_ZONES.concat("zone_pissy"), [dismissalAnswer]);
  await accessible(page);
  await shoot(page, "S05-decision-enregistree-classement", ["390", "1280"]);

  await press(page, "Voir le dossier de modération");
  await expect(page.getByText("int_tv43_r · En cours", { exact: true })).toBeVisible();
  // Its reports decided, the request can still be removed.
  await expect(page.getByRole("button", { name: "Préparer le retrait" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Classer les signalements" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Décisions" })).toContainText(/Signalements classés · Ben/u);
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
  await page.getByRole("textbox", { name: "Motif" }).fill("Non fondé.");
  await press(page, "Confirmer le classement");
  const changed = page.getByRole("alert", { name: "La demande a changé" });
  await expect(changed).toContainText(
    /Un signalement est arrivé ou a été décidé entre-temps\s:\srien n’a été classé\./u,
  );
  await expect(changed.getByRole("heading")).toBeFocused();
  // The reason typed stays on the page, said not recorded (F40).
  const typed = page.getByRole("region", { name: "Votre motif, non enregistré" });
  await expect(typed).toContainText("Non fondé.");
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
  await page.getByRole("textbox", { name: "Motif" }).fill("Non fondé.");
  await press(page, "Confirmer le classement");
  await expect(page.locator("#problem-title")).toHaveText("Réponse non reçue");
  await mock(context, {
    getStudioIntent: "example=web-intent",
    dismissStudioIntentReports: "example=web-intent-dismissal-conflict",
  });
  await page.getByRole("textbox", { name: "Motif" }).fill("Non fondé, relu.");
  await press(page, "Confirmer le classement");
  await expect(changed).toContainText(/Un signalement est arrivé ou a été décidé entre-temps\. Relisez/u);
  await expect(changed).toContainText(/la décision enregistrée est peut-être la vôtre/u);
  // Nor that the reason wasn't recorded: that dismissal may have carried the same words.
  await expect(typed).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Motif", exact: true })).toContainText("Non fondé, relu.");
  await expect(page.getByText(/rien n’a été/u)).toHaveCount(0);
});

test("S05 / Demande: a role the API refuses ends the step; support reads that the Administration decides", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioIntent: "example=web-intent",
    dismissStudioIntentReports: "example=web-intent-dismissal-forbidden",
  });
  await page.goto("/assistance/signalements/demandes/int_tv43_r?etat=tous");
  await press(page, "Classer les signalements");
  await page.getByRole("textbox", { name: "Motif" }).fill("Non fondé.");
  await press(page, "Confirmer le classement");
  await expect(page.getByText("Référence req_web_intent_forbidden")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmer le classement" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes?etat=tous",
  );

  await mock(context, { getStudioOverview: "example=web-support", getStudioIntent: "example=web-intent" });
  await page.reload();
  await expect(page.getByRole("region", { name: "Décision réservée à l’Administration" })).toContainText(
    /Le Support lit le dossier\s;\sseule l’Administration retire une demande ou classe ses signalements\./u,
  );
  await expect(page.getByRole("button", { name: "Préparer le retrait" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Classer les signalements" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-demande-support", ["390", "1280"]);
});

test("S05 / Demande / introuvable and rien à décider: a request no one reported, an id Studio wouldn't send, one closed", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioIntent: "example=web-intent-missing" });
  await page.goto("/assistance/signalements/demandes/int_inconnue?etat=decided");
  await expect(title(page)).toHaveText("Demande introuvable");
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/assistance/signalements/demandes?etat=decided",
  );
  await accessible(page);
  await resetSeen();
  await page.goto("/assistance/signalements/demandes/..%2Fx");
  await expect(title(page)).toHaveText("Demande introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/intents"))).toHaveLength(0);

  await mock(context, { getStudioIntent: "example=web-intent-closed" });
  await page.goto("/assistance/signalements/demandes/int_tv43_r");
  await expect(page.getByText("int_tv43_r · Fermée par l’acheteur", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Rien à décider" })).toContainText(
    "Aucun signalement n’est à examiner, et la demande ne peut plus être retirée.",
  );
  // A decision whose operator has no name says when, and names no one.
  await expect(page.getByRole("region", { name: "Décisions" })).toContainText(
    /Signalements classés · 2\s+décembre à 10:15/u,
  );
  await accessible(page);
  await shoot(page, "S05-demande-rien-a-decider", ["390", "1280"]);
});
