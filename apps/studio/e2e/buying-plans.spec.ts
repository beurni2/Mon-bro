// S05 / Plans d'achat against the contract's mock (ADR-116, FQ186; spec §7, §19; studio §8.4, §8.5; T6, T7, T9, T12, T13,
// T54): what buyers want together, in two lists and one plan's page; the plans somebody reported, one of them, and an
// admin's decision, kept or removed for good with a reason, checked before it's sent, on what the page read. Never who
// reported, nobody who joined, nor where anyone collects: counts alone.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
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
const MARKET = "/assistance/marche/plans-achat";
const QUEUE = "/assistance/signalements/plans-achat";
const GENERATOR = `${QUEUE}/pa_2Kd9Hs6Vx3`;
const TELEVISION = `${MARKET}/pa_7Qm4Tz2Wc8`;
const PLANS = "/v1/studio/buying-plans";
const REPORTS = "/v1/studio/buying-plan-reports";
const DECISIONS = `${PLANS}/pa_2Kd9Hs6Vx3/decisions`;
const REASON = "Le plan demande un produit qui n’est pas celui de la fiche.";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const queryOf = (path: string) => Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? ""));
const rows = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const filters = (page: Page) => page.getByRole("form", { name: "Filtrer la liste" });
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const result = (page: Page) => page.locator("#result-title");
const next = (page: Page) =>
  page.getByRole("navigation", { name: "Pages de la liste" }).getByRole("link", { name: "Page suivante" });
const fact = (page: Page, label: string) =>
  part(page, "Le plan")
    .locator(".facts > div")
    .filter({ has: page.locator("dt").getByText(label, { exact: true }) })
    .locator("dd");

/** Nothing of the answers the page doesn't show reaches its HTML or its server components' payload (T9): an account's or an
 * operator's id, the product's photographs, a zone's id. */
async function nothingUnshown(page: Page, more: readonly string[] = []): Promise<void> {
  const html = await page.content();
  for (const hidden of [
    "usr_",
    "mer_",
    "zone_",
    "prd_",
    "entry_id",
    "small_url",
    "desired_xof",
    "reported_by",
    ...more,
  ]) {
    expect(html, hidden).not.toContain(hidden);
  }
}

async function choose(page: Page, choice: RegExp): Promise<void> {
  await page.getByRole("radio", { name: choice }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill(REASON);
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
}

test("S05 / Plans d'achat: what buyers want together, the newest first, then those that ended", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioBuyingPlans: "example=web-wanted" });
  await page.goto(MARKET);
  await expect(title(page)).toHaveText("Plans d’achat");
  await expect(page).toHaveTitle(/Plans d’achat/u);
  await standsIn(page, "Assistance", { tab: "Activité du marché" });
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 10\s+h$/u)).toBeVisible();
  const [listed] = await sent(PLANS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ view: "open" });
  const open = rows(page, "Plans en cours");
  await expect(open).toHaveText([
    /^Smart TV 43 pouces\s*Neuf · Plan lancé par Ben\s*110\s000\sF\sCFA\s*47\s*3\s*.*Ouvrir le plan Smart TV 43 pouces, lancé par Ben$/su,
    /^Groupe électrogène 2 kVA\s*Neuf · Plan lancé par Karim\s*Signalé\s*160\s000\sF\sCFA\s*21\s*1\s*/su,
    /^Congélateur 100 L\s*Neuf ou d’occasion · Plan lancé par Debby\s*95\s000\sF\sCFA\s*12\s*0\s*/su,
  ]);
  await expect(page.getByRole("link", { name: "Ouvrir le plan Smart TV 43 pouces, lancé par Ben" })).toHaveAttribute(
    "href",
    TELEVISION,
  );
  await expect(next(page)).toHaveAttribute("href", `${MARKET}?curseur=suite`);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S05-plans-d-achat");

  await mock(context, { listStudioBuyingPlans: "example=web-wanted-ended" });
  await filters(page).getByRole("combobox", { name: "Plans" }).selectOption({ label: "Terminés" });
  await expect(page).toHaveURL(`${BASE}${MARKET}?etat=termines`);
  expect(queryOf((await sent(PLANS)).at(-1)?.path ?? "")).toEqual({ view: "ended" });
  const ended = rows(page, "Plans terminés");
  await expect(ended.locator('[data-label="Fin"]')).toHaveText([
    /^3\s+décembre à 08:15\s*Plan fermé$/u,
    /^3\s+décembre à 10:20\s*Plan retiré$/u,
  ]);
  // A brand its title leaves out is said under the product; once removed, no first name.
  await expect(ended.nth(0).getByRole("rowheader")).toContainText("Marque du Marché");
  await expect(ended.nth(1).getByRole("rowheader")).toContainText("Plan lancé par un acheteur");
  await expect(page.getByRole("link", { name: /^Ouvrir le plan Riz/u })).toHaveAttribute(
    "href",
    `${MARKET}/pa_9Lc5Yp7Md4?etat=termines`,
  );
  await page.reload();
  await nothingUnshown(page, ["Karim"]);
  await accessible(page);
  await shoot(page, "S05-plans-achat-termines", ["390", "1280"]);
});

test("S05 / Plans d'achat / vide, an old page, refusé, indisponible: each says so, and how to go on", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioBuyingPlans: "example=none" });
  await page.goto(MARKET);
  await expect(page.getByRole("heading", { name: "Aucun plan en cours" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-plans-achat-vide", ["390", "1280"]);
  await page.goto(`${MARKET}?etat=termines`);
  await expect(page.getByRole("heading", { name: "Aucun plan terminé" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", MARKET);

  // A page past the first whose plans all ended since, and a page the API no longer takes: the first one.
  await mock(context, { listStudioBuyingPlans: "example=web-wanted-emptied" });
  await resetSeen();
  await page.goto(`${MARKET}?curseur=suite`);
  await expect(page).toHaveURL(`${BASE}${MARKET}`);
  await expect(rows(page, "Plans en cours")).toHaveCount(3);
  await mock(context, { listStudioBuyingPlans: "example=web-wanted-bad-cursor" });
  await resetSeen();
  await page.goto(`${MARKET}?etat=termines&curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${MARKET}?etat=termines`);
  const asked = (await sent(PLANS)).map((r) => queryOf(r.path));
  expect(asked[0]).toEqual({ view: "ended", cursor: "old-page" });
  expect(asked.at(-1)).toEqual({ view: "ended" });

  await mock(context, { listStudioBuyingPlans: "example=web-wanted-forbidden" });
  await page.goto(MARKET);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Référence req_web_wanted_forbidden")).toBeVisible();
  await mock(context, { listStudioBuyingPlans: "code=502" });
  await page.goto(`${MARKET}?etat=termines`);
  await expect(page.getByRole("heading", { name: "Plans d’achat indisponibles" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${MARKET}?etat=termines`);
  expect((await context.cookies()).map((cookie) => cookie.name)).toContain("__Host-mb_session");
});

test("S05 / Un plan: what everyone sees of it, the account by its reference, and the offers that answer it", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioBuyingPlan: "example=answered" });
  await page.goto(`${TELEVISION}?etat=termines&curseur=suite`);
  await expect(title(page)).toHaveText("Smart TV 43 pouces");
  await standsIn(page, "Assistance", { back: "Plans d’achat" });
  await expect(wayBack(page)).toHaveAttribute("href", `${MARKET}?curseur=suite&etat=termines`);
  await expect(page.locator(".page-head .badge")).toHaveText("En cours");
  await expect(part(page, "Le plan").getByText("Plan lancé par Ben", { exact: true })).toBeVisible();
  await expect(part(page, "Le plan").locator("dt")).toHaveText([
    "État",
    "Écran",
    "Wi-Fi",
    "Prix souhaité",
    "Acheteurs intéressés",
    "Zones de retrait",
    "Publié",
    "Fin prévue",
    "Compte de l’acheteur",
  ]);
  await expect(fact(page, "Prix souhaité")).toHaveText(/^110\s000\sF\sCFA$/u);
  await expect(fact(page, "Acheteurs intéressés")).toHaveText("47");
  await expect(fact(page, "Zones de retrait")).toHaveText("Gounghin · Pissy · Patte d’Oie · Ouaga 2000");
  await expect(fact(page, "Fin prévue")).toHaveText(/^31\s+décembre à 09:20$/u);
  const open = part(page, "Le plan").getByRole("link", { name: /^Voir la page publique/u });
  await expect(open).toHaveAttribute("href", /\/plan-achat\/pa_7Qm4Tz2Wc8$/u);
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  // Each offer opens its own page (S06); nothing waits, so nothing leads to a decision.
  const offers = rows(page, "Offres des boutiques");
  await expect(offers).toHaveCount(3);
  await expect(offers.nth(0)).toContainText("Boutique Issa");
  await expect(offers.nth(0).getByRole("link")).toHaveAttribute(
    "href",
    "/assistance/marche/plans-offre/pl_televiseur_boutique_issa",
  );
  await expect(page.getByRole("list", { name: "À savoir" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Examiner" })).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S05-plan-achat");

  // Open, and nobody may join for now: said, never why.
  await mock(context, { getStudioBuyingPlan: "example=web-wanted-nobody-joins" });
  await page.goto(TELEVISION);
  await expect(page.getByText("Personne ne peut le rejoindre pour le moment.")).toBeVisible();
  await expect(page.getByText("Aucune boutique n’a répondu.")).toBeVisible();
  await shoot(page, "S05-plan-achat-personne", ["390", "1280"]);
});

test("S05 / Un plan signalé, in the market: one line leads to its decision; once removed, to why, and no public page", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioBuyingPlan: "example=reported" });
  await page.goto(`${MARKET}/pa_2Kd9Hs6Vx3`);
  await expect(page.getByText("1 signalement attend une décision.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Examiner" })).toHaveAttribute("href", GENERATOR);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-plan-achat-signale-marche", ["390", "1280"]);

  await mock(context, { getStudioBuyingPlan: "example=removed" });
  await page.goto(`${MARKET}/pa_2Kd9Hs6Vx3`);
  await expect(page.locator(".page-head .badge")).toHaveText("Plan retiré");
  await expect(page.getByText("Mon Bro a retiré ce plan.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir la décision" })).toHaveAttribute(
    "href",
    `${GENERATOR}?etat=decided`,
  );
  await expect(page.getByRole("link", { name: /page publique/u })).toHaveCount(0);
  await expect(part(page, "Le plan").getByText("Plan lancé par un acheteur", { exact: true })).toBeVisible();
  await expect(fact(page, "Retiré")).toHaveText(/^3\s+décembre à 10:20$/u);
  await nothingUnshown(page, ["Karim"]);
  await accessible(page);
});

test("S05 / Plans d'achat signalés: one line each, why and since when, never who reported", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioBuyingPlanReports: "example=open" });
  await page.goto(QUEUE);
  await expect(title(page)).toHaveText("Plans d’achat signalés");
  await standsIn(page, "Assistance", { tab: "Signalements" });
  const [listed] = await sent(REPORTS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "open" });
  await expect(rows(page, "Plans d’achat signalés")).toHaveText([
    /^Groupe électrogène 2 kVA\s*Neuf · Plan lancé par Karim\s*\S.*3\s+décembre à 09:05\s*À examiner\s*Examiner le plan Groupe électrogène 2 kVA, signalé le 3\s+décembre à 09:05$/su,
  ]);
  await expect(page.getByRole("link", { name: /^Examiner le plan/u })).toHaveAttribute("href", GENERATOR);
  await nothingUnshown(page, ["bpx_"]);
  await accessible(page);
  await shoot(page, "S05-plans-achat-signales");

  // Every one: a closed plan waits like an open one, and its reports are counted.
  await mock(context, { listStudioBuyingPlanReports: "example=web-wanted-queue-all" });
  await filters(page).getByRole("combobox", { name: "État" }).selectOption({ label: "Tous" });
  await expect(page).toHaveURL(`${BASE}${QUEUE}?etat=tous`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({});
  const every = rows(page, "Plans d’achat signalés filtrés");
  await expect(every.locator('[data-label="État"]')).toHaveText(["À examiner", "Plan gardé"]);
  await expect(every.nth(0).getByRole("rowheader")).toContainText("Plan fermé");
  await expect(every.nth(0)).toContainText("3 signalements");
  await expect(every.nth(1)).not.toContainText("signalements");
  await expect(page.getByRole("link", { name: /^Voir le plan Groupe/u })).toHaveAttribute(
    "href",
    `${GENERATOR}?etat=tous`,
  );
  await expect(next(page)).toHaveAttribute("href", `${QUEUE}?etat=tous&curseur=suite`);
  await accessible(page);
  await shoot(page, "S05-plans-achat-signales-tous", ["390", "1280"]);

  await mock(context, { listStudioBuyingPlanReports: "example=none" });
  await page.goto(QUEUE);
  await expect(page.getByRole("heading", { name: "Aucun plan à examiner" })).toBeVisible();
  await shoot(page, "S05-plans-achat-signales-vide", ["390", "1280"]);
  await page.goto(`${QUEUE}?etat=decided`);
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", QUEUE);
  await mock(context, { listStudioBuyingPlanReports: "example=web-wanted-queue-forbidden" });
  await page.goto(QUEUE);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Référence req_web_wanted_queue_forbidden")).toBeVisible();
});

test("S05 / Examiner un plan signalé: an admin removes it for good, checked first, on what the page read, once", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioBuyingPlan: "example=web-wanted-then-removed",
    decideStudioBuyingPlan: "example=removed",
  });
  await page.goto(GENERATOR);
  await expect(title(page)).toHaveText("Examiner un plan signalé");
  await standsIn(page, "Assistance", { back: "Plans d’achat" });
  await expect(wayBack(page)).toHaveAttribute("href", QUEUE);
  await expect(part(page, "Signalements").getByRole("listitem")).toHaveText(/\S.*Reçu le 3\s+décembre à 09:05/su);
  await expect(rows(page, "Offres des boutiques")).toHaveCount(1);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S05-plan-achat-signale");

  await choose(page, /^Retirer le plan/u);
  const facts = part(page, "Décision").locator(".facts");
  await expect(facts.locator("dt")).toHaveText(["Décision", "Plan d’achat", "Motif"]);
  await expect(facts.locator("dd").nth(0)).toHaveText(
    /^Retirer le plan\s*C’est définitif\. Personne ne peut plus le trouver ni le rejoindre.*Les offres des boutiques ne changent pas/su,
  );
  await expect(facts.locator("dd").nth(1)).toHaveText(/^Groupe électrogène 2 kVA\s*Plan lancé par Karim$/u);
  await expect(page.getByText("Cette décision vaut pour tous les signalements de ce plan.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S05-plan-achat-signale-verification", ["390", "1280"]);
  expect(await sent(DECISIONS, "POST")).toHaveLength(0);
  await page.getByRole("button", { name: "Confirmer et retirer le plan" }).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  const posts = await sent(DECISIONS, "POST");
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    bearer: TOKEN,
    ifMatch: '"2"',
    body: { outcome: "removed", report_ids: ["bpx_mock_1"], reason: REASON },
  });
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(title(page)).toHaveText("Plan d’achat signalé");
  await expect(page.locator(".page-head .badge")).toHaveText("Plan retiré");
  await expect(part(page, "Décision")).toContainText(/Plan retiré.*Ben · 3\s+décembre à 10:20/su);
  await expect(page.getByRole("link", { name: /page publique/u })).toHaveCount(0);
  await shoot(page, "S05-plan-achat-retire", ["390", "1280"]);
  await page.reload();
  await nothingUnshown(page, ["Karim"]);
  await accessible(page);
});

test("S05 / Examiner / gardé: nothing changes for anyone, and it settles the reports this page showed", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioBuyingPlan: "example=web-wanted-then-kept",
    decideStudioBuyingPlan: "example=kept",
  });
  await page.goto(GENERATOR);
  await choose(page, /^Garder le plan/u);
  await expect(page.getByText("Cette décision vaut pour les signalements lus sur cette page.")).toBeVisible();
  await page.getByRole("button", { name: "Confirmer et garder le plan" }).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  const [post] = await sent(DECISIONS, "POST");
  expect(post).toMatchObject({ ifMatch: '"2"', body: { outcome: "kept", report_ids: ["bpx_mock_1"], reason: REASON } });
  await expect(part(page, "Décision")).toContainText("Plan gardé");
  await expect(page.locator(".page-head .badge")).toHaveText("En cours");
  await expect(part(page, "Signalements")).toContainText(/Reçu le 3\s+décembre à 09:05 · décidé/u);
});

test("S05 / Examiner / le plan a changé: a report came since, the page is read again and the words are kept (T54)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioBuyingPlan: "example=web-wanted-then-reported",
    decideStudioBuyingPlan: "example=web-wanted-moved",
  });
  await page.goto(GENERATOR);
  await choose(page, /^Retirer le plan/u);
  await page.getByRole("button", { name: "Confirmer et retirer le plan" }).click();
  await expect(result(page)).toHaveText("Le plan a changé");
  await expect(result(page)).toBeFocused();
  await expect(part(page, "Signalements").getByRole("listitem")).toHaveCount(2);
  // Still to decide, with what was chosen and typed: the next decision names both reports.
  await expect(page.getByRole("radio", { name: /^Retirer le plan/u })).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue(REASON);
  await accessible(page);
  await shoot(page, "S05-plan-achat-change", ["390", "1280"]);
  await mock(context, { getStudioBuyingPlan: "example=removed", decideStudioBuyingPlan: "example=removed" });
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await page.getByRole("button", { name: "Confirmer et retirer le plan" }).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  const posts = await sent(DECISIONS, "POST");
  expect(posts.map(({ ifMatch }) => ifMatch)).toEqual(['"2"', '"3"']);
  expect(posts[1]?.body).toMatchObject({ report_ids: ["bpx_mock_1", "bpx_web_2"] });
  expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);
});

test("S05 / Examiner / sans réponse, puis changé: a decision in doubt is said to be perhaps among the plan's own (T54)", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioBuyingPlan: "example=reported", decideStudioBuyingPlan: "code=502" });
  await page.goto(GENERATOR);
  await choose(page, /^Retirer le plan/u);
  await page.getByRole("button", { name: "Confirmer et retirer le plan" }).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await accessible(page);
  await shoot(page, "S05-plan-achat-sans-reponse", ["390", "1280"]);
  // Edited, it's another command, which meets the plan changed meanwhile.
  await page.getByRole("button", { name: "Modifier" }).click();
  await page.getByRole("textbox", { name: "Motif" }).fill("Ce produit n’est pas celui de la fiche.");
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await mock(context, {
    getStudioBuyingPlan: "example=web-wanted-kept-then-reported",
    decideStudioBuyingPlan: "example=web-wanted-moved",
  });
  await page.getByRole("button", { name: "Confirmer et retirer le plan" }).click();
  await expect(result(page)).toHaveText("Le plan a changé");
  await expect(page.getByText(/est peut-être passée\s: vérifiez les décisions de ce plan\.$/u)).toBeVisible();
  const posts = await sent(DECISIONS, "POST");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);
});

test("S05 / Examiner / beaucoup de signalements, déjà gardé: the oldest it may name, and what was decided before", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioBuyingPlan: "example=web-wanted-many-reports",
    decideStudioBuyingPlan: "example=web-wanted-two-left",
  });
  await page.goto(GENERATOR);
  await choose(page, /^Garder le plan/u);
  await expect(
    page.getByText("Cette décision vaut pour les 50 signalements les plus anciens. Les autres restent à examiner."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirmer et garder le plan" }).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  const [post] = await sent(DECISIONS, "POST");
  expect(post?.body).toMatchObject({
    report_ids: Array.from({ length: 50 }, (_, n) => `bpx_web_many_${String(n)}`),
  });
  // Two are left to decide, from an empty form.
  await expect(title(page)).toHaveText("Examiner un plan signalé");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("");
  await choose(page, /^Garder le plan/u);
  await expect(page.getByText("Cette décision vaut pour les signalements lus sur cette page.")).toBeVisible();

  // Many shops answered: five beside the decision, the one that still takes buyers first, and the way to the others.
  await mock(context, { getStudioBuyingPlan: "example=web-wanted-busy" });
  await page.goto(GENERATOR);
  await expect(rows(page, "Offres des boutiques")).toHaveCount(5);
  await expect(rows(page, "Offres des boutiques").locator('[data-label="État"]')).toHaveText([
    /^En cours/u,
    ...Array.from({ length: 4 }, () => /^Annulé/u),
  ]);
  await expect(page.getByRole("link", { name: "Voir les 7 offres" })).toHaveAttribute(
    "href",
    `${MARKET}/pa_2Kd9Hs6Vx3`,
  );

  // Closed by its creator, its page is still public; kept once, it may be reported again.
  await mock(context, { getStudioBuyingPlan: "example=web-wanted-kept-then-reported" });
  await page.goto(GENERATOR);
  await expect(page.locator(".page-head .badge")).toHaveText("Plan fermé");
  await expect(page.getByRole("link", { name: /^Voir la page publique/u })).toBeVisible();
  await expect(fact(page, "Fermé")).toHaveText(/^3\s+décembre à 8\s+h$/u);
  await expect(part(page, "Décisions précédentes")).toContainText(/Plan gardé.*Ben · 2\s+décembre à 11\s+h/su);
  await expect(page.getByRole("radio")).toHaveCount(2);
  await accessible(page);
  await shoot(page, "S05-plan-achat-signale-encore", ["390", "1280"]);
});

test("S05 / Examiner / support, and a plan nobody reported: the decision is an admin's, and there is none to take", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    getStudioBuyingPlan: "example=reported",
  });
  await page.goto(GENERATOR);
  await expect(part(page, "Décision")).toHaveText(
    /^Décision\s*Seul un administrateur peut décider de ce signalement\.$/u,
  );
  await accessible(page);
  await shoot(page, "S05-plan-achat-support", ["390", "1280"]);
  await mock(context, { getStudioBuyingPlan: "example=answered" });
  await page.goto(`${QUEUE}/pa_7Qm4Tz2Wc8`);
  await expect(page).toHaveURL(`${BASE}${TELEVISION}`);
  await expect(title(page)).toHaveText("Smart TV 43 pouces");
});

test("S05: a plan that isn't there, an id Studio wouldn't send, a role refused and a cut are each said, and a session that ended signs out", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioBuyingPlan: "example=web-wanted-missing" });
  for (const list of [MARKET, QUEUE]) {
    await page.goto(`${list}/pa_gone`);
    await expect(title(page)).toHaveText("Plan introuvable");
    await resetSeen();
    await page.goto(`${list}/..%2Fx`);
    await expect(title(page)).toHaveText("Plan introuvable");
    expect((await seenByApi()).filter((r) => r.path.startsWith(`${PLANS}/`))).toHaveLength(0);
  }
  // Another plan's answer is no answer.
  await mock(context, { getStudioBuyingPlan: "example=reported" });
  await page.goto(TELEVISION);
  await expect(page.getByRole("heading", { name: "Plan indisponible" })).toBeVisible();
  await shoot(page, "S05-plan-achat-indisponible", ["390", "1280"]);
  await expect(page.getByText("Groupe électrogène")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", TELEVISION);
  await mock(context, { getStudioBuyingPlan: "example=web-wanted-refused" });
  await page.goto(GENERATOR);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Référence req_web_wanted_refused")).toBeVisible();
  await mock(context, { getStudioBuyingPlan: "code=401, example=UNAUTHENTICATED" });
  await page.goto(GENERATOR);
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
});

test("S06 / Un plan d'offre that answers Plans d'achat names and opens each, but for finance (ADR-111)", async ({
  page,
  context,
}) => {
  const campaign = "/assistance/marche/plans-offre/pl_televiseur_boutique_a";
  const named = (label: string) => page.locator("dt").getByText(label, { exact: true });
  const links = page.getByRole("link", { name: "Smart TV 43 pouces", exact: true });
  await signedIn(context, { getStudioCampaign: "example=answering" });
  await page.goto(campaign);
  await expect(named("Répond au Plan d’achat")).toBeVisible();
  await expect(links).toHaveAttribute("href", TELEVISION);
  // Two: one a line.
  await mock(context, { getStudioCampaign: "example=web-plan-answers-two" });
  await page.goto(campaign);
  await expect(named("Répond aux Plans d’achat")).toBeVisible();
  await expect(links).toHaveCount(2);
  const [first, second] = await Promise.all([links.nth(0).boundingBox(), links.nth(1).boundingBox()]);
  expect(second?.y).toBeGreaterThanOrEqual((first?.y ?? 0) + (first?.height ?? 0));
  await accessible(page);
  await shoot(page, "S06-plan-repond", ["390", "1280"]);
  // Finance reads the shops' plans, never the buyers' (T6).
  await mock(context, { getStudioOverview: "example=web-finance", getStudioCampaign: "example=answering" });
  await page.goto(campaign);
  await expect(part(page, "Conditions du plan")).toBeVisible();
  const html = await page.content();
  for (const unsaid of ["Plan d’achat", "plans-achat", "pa_7Qm4Tz2Wc8"]) expect(html).not.toContain(unsaid);
});
