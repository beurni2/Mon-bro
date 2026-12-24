// S04 / Avis signalés against the contract's mock (studio §8.4; spec §19, §20; FQ44; T6, T7, T9,
// T54): the queue on "À examiner", "Décidés", "Tous" and one branch's reports, paged by the API's
// cursor, with its two empty states; one report, its review ("Achat vérifié" with the month, the five
// ratings, the text, the branch's response) and the branch's report; and an admin's decision, kept
// or hidden with a reason, with what Studio's server sent the API: one key per body kept across a
// retry, no If-Match, the body the contract names. Support reads that the decision is an admin's.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  fact,
  mock,
  plant,
  refusedInDoubt,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TOKEN = "mock-access-token-studio";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const queryOf = (path: string) => Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? ""));
const queue = (page: Page, name = "Avis signalés") => page.getByRole("table", { name, exact: true });
const result = (page: Page) => page.locator("#result-title");
const decisionPart = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });
const byState = (page: Page) => page.getByRole("combobox", { name: "État" });
const byBranch = (page: Page) => page.getByRole("combobox", { name: "Boutique" });
const pages = (page: Page) => page.getByRole("navigation", { name: "Pages de la liste" });
const show = (page: Page) => page.getByRole("button", { name: "Afficher" }).click();

/** Presses a button of the decision and waits for Studio's server to answer it. */
async function pressAndWait(page: Page, name: string): Promise<void> {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/assistance/signalements/avis/"),
  );
  await page.getByRole("button", { name }).click();
  await answered;
}

/** Chooses an outcome, says why, and asks to check it: nothing is sent yet. */
async function check(page: Page, outcome: RegExp, reason: string): Promise<void> {
  await page.getByRole("radio", { name: outcome }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill(reason);
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
}

/** Nothing of the answer the page doesn't show reaches its HTML or its server components' payload
 * (T9): the merchants' ids, the zones' ids and the operators' user ids of the fixtures. */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await page.content();
  for (const id of [
    "mer_maison_awa",
    "mer_wend_electronique",
    "zone_gounghin",
    "zone_pissy",
    "usr_founder",
    "usr_support_1",
  ]) {
    expect(html).not.toContain(id);
  }
}

const REPORTS = "/v1/studio/review-reports";
const AWA = "/v1/studio/review-reports/rpt_rev_awa_b";
const KEPT_REASON = "L’avis décrit une expérience d’achat sans contenu interdit.";

test("S04 / Avis signalés: the reports to examine, the oldest first, then decided ones and every one", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioReviewReports: "example=one" });
  await page.goto("/assistance/signalements/avis");
  await expect(title(page)).toHaveText("Avis signalés");
  await standsIn(page, "Assistance", { tab: "Signalements" });
  await expect(page.getByText(/^Dernière actualisation · 2\s+décembre à 10\s+h$/u)).toBeVisible();
  // It opens on "À examiner": the API is asked for open reports; no shop is chosen, so none to choose.
  await expect(byState(page)).toHaveValue("");
  await expect(byBranch(page)).toHaveCount(0);
  const [listed] = await sent(REPORTS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "open" });
  const rows = queue(page).getByRole("row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText(
    /Produit conforme, retrait bien organisé\..*Maison Awa · Gounghin.*Autre motif.*Contenu contesté par la boutique\..*2\s+décembre à 09:05.*À examiner.*Examiner/su,
  );
  await expect(page.getByRole("link", { name: "Examiner l’avis rev_awa_b" })).toHaveAttribute(
    "href",
    "/assistance/signalements/avis/rpt_rev_awa_b",
  );
  await expect(queue(page).getByText("Avis masqué")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-avis-signales");

  // Pages follow the API's cursor, opaque to Studio.
  await mock(context, { listStudioReviewReports: "example=web-reviews-queue" });
  await page.reload();
  await expect(queue(page).getByRole("row")).toHaveCount(3);
  await expect(queue(page).getByRole("row").nth(2)).toContainText(
    /Wend Électronique · Pissy.*Coordonnées personnelles/su,
  );
  await mock(context, { listStudioReviewReports: "example=web-reviews-last" });
  await pages(page).getByRole("link", { name: "Page suivante" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/avis?curseur=page-2`);
  // Ratings alone, no words to quote.
  await expect(queue(page).getByRole("row").nth(1)).toContainText(/Notes sans texte.*Publicité ou spam/su);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "open", cursor: "page-2" });
  await expect(pages(page).getByRole("link", { name: "Première page" })).toHaveAttribute(
    "href",
    "/assistance/signalements/avis",
  );
  // A report opened from there leads back to the same page.
  await expect(page.getByRole("link", { name: /^Examiner l’avis rev_wend_d/u })).toHaveAttribute(
    "href",
    "/assistance/signalements/avis/rpt_rev_wend_d?curseur=page-2",
  );
  // Everything on it decided since: the first page, never "nothing".
  await mock(context, { listStudioReviewReports: "example=empty" });
  await page.reload();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/avis`);

  // Decided: each with its decision, and a link that carries the filter back.
  await mock(context, { listStudioReviewReports: "example=web-reviews-decided" });
  await page.goto("/assistance/signalements/avis");
  await byState(page).selectOption({ label: "Décidés" });
  await show(page);
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/avis?etat=decided`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "decided" });
  const decided = queue(page, "Avis signalés filtrés").getByRole("row");
  await expect(decided).toHaveCount(3);
  await expect(decided.nth(1)).toContainText(/Propos abusifs.*Insultes envers le vendeur\..*Avis masqué/su);
  // Hidden by its decision: said once, by the outcome.
  await expect(decided.nth(1).getByText("Avis masqué")).toHaveCount(1);
  await expect(decided.nth(2)).toContainText(/Avis conservé.*Voir/su);
  await nothingUnshown(page);
  await expect(page.getByRole("link", { name: "Voir l’avis rev_awa_b" })).toHaveAttribute(
    "href",
    "/assistance/signalements/avis/rpt_rev_awa_b?etat=decided",
  );

  // Every report: no state in the API's query.
  await byState(page).selectOption({ label: "Tous" });
  await show(page);
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/avis?etat=tous`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({});
});

test("S04 / Avis signalés / vide and aucun résultat: nothing to examine, apart from nothing for these filters", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioReviewReports: "example=empty" });
  await page.goto("/assistance/signalements/avis");
  await expect(page.getByRole("heading", { name: "Aucun avis à examiner" })).toBeVisible();
  await expect(page.getByText("Les avis signalés apparaîtront ici.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S04-avis-signales-vide", ["390", "1280"]);

  await page.goto("/assistance/signalements/avis?etat=decided");
  await expect(page.getByRole("heading", { name: "Aucun résultat pour ces filtres" })).toBeVisible();
  await expect(page.getByText("Modifiez ou effacez les filtres.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute(
    "href",
    "/assistance/signalements/avis",
  );
  await accessible(page);
  await shoot(page, "S04-avis-signales-aucun-resultat", ["390", "1280"]);

  // A page's cursor the API no longer takes: the first page asked, with the same filter, and only once
  // (this fixture refuses that too, so the page then says the queue is unavailable; no loop).
  await mock(context, { listStudioReviewReports: "example=web-reviews-bad-cursor" });
  await resetSeen();
  await page.goto("/assistance/signalements/avis?etat=decided&curseur=old-page");
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/avis?etat=decided`);
  await expect(page.getByRole("heading", { name: "Avis signalés indisponibles" })).toBeVisible();
  expect((await sent(REPORTS)).map((r) => queryOf(r.path))).toEqual([
    { state: "decided", cursor: "old-page" },
    { state: "decided" },
  ]);

  // The API not answering: said, with a retry that keeps the filter.
  await mock(context, { listStudioReviewReports: "code=502" });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Avis signalés indisponibles" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/assistance/signalements/avis?etat=decided",
  );
});

test("S04 / Avis signalé: the review and its report, and an admin keeps it with a reason, once", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioReviewReport: "example=web-review-open-then-kept",
    decideStudioReviewReport: "example=kept",
  });
  await page.goto("/assistance/signalements/avis/rpt_rev_awa_b");
  await expect(title(page)).toHaveText("Examiner un avis signalé");
  await expect(page).toHaveTitle(/Avis signalé/u);
  await expect(page.locator(".head-line")).toHaveText(/^Maison Awa · Gounghin\s*À examiner$/u);
  const review = page.getByRole("region", { name: "L’avis" });
  await expect(review.locator("blockquote")).toHaveText("Produit conforme, retrait bien organisé.");
  await expect(review.getByText("Achat vérifié · novembre 2026", { exact: true })).toBeVisible();
  for (const [rating, value] of [
    ["Respect du prix", "5 / 5"],
    ["Conformité du produit", "5 / 5"],
    ["Disponibilité", "4 / 5"],
    ["Service", "5 / 5"],
    ["Retrait", "4 / 5"],
  ] as const) {
    await expect(fact(review, rating)).toHaveText(value);
  }
  await expect(review).toContainText(/Réponse de la boutique.*Merci pour votre retour\./su);
  const report = page.getByRole("region", { name: "Signalement", exact: true });
  await expect(report).toContainText(
    /Autre motif.*Contenu contesté par la boutique\..*Signalé par la boutique · Reçu le 2\s+décembre à 09:05/su,
  );
  await expect(page.getByRole("link", { name: "Voir les avis signalés de cette boutique" })).toHaveAttribute(
    "href",
    "/assistance/signalements/avis?etat=tous&boutique=br_maison_awa_gounghin",
  );
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/signalements/avis");
  const keep = page.getByRole("radio", { name: /Conserver l’avis/u });
  const hide = page.getByRole("radio", { name: /Masquer l’avis/u });
  await expect(keep).not.toBeChecked();
  await expect(hide).not.toBeChecked();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-avis-signale");

  // Nothing chosen and no reason: said beside each, and nothing to check.
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByText("Choisissez de conserver ou de masquer l’avis.")).toBeVisible();
  await expect(page.getByText("Indiquez le motif de la décision.")).toBeVisible();
  // Focus on the first choice, which a sighted keyboard user sees, and whose group's name and error
  // a screen reader reads.
  await expect(keep).toBeFocused();
  expect(await sent(`${AWA}/decision`, "POST")).toHaveLength(0);

  // Checked before it's sent: what it does and why.
  await check(page, /Conserver l’avis/u, KEPT_REASON);
  const facts = decisionPart(page).locator(".facts");
  await expect(facts.locator("dt")).toHaveText(["Décision", "L’avis", "Motif"]);
  await expect(facts.locator("dd").nth(0)).toHaveText(/^Conserver l’avis\s*L’avis reste visible/u);
  await expect(facts.locator("dd").nth(1)).toHaveText("Produit conforme, retrait bien organisé.");
  await expect(facts.locator("dd").nth(2)).toHaveText(KEPT_REASON);
  expect(await sent(`${AWA}/decision`, "POST")).toHaveLength(0);
  await pressAndWait(page, "Confirmer et conserver l’avis");
  await expect(result(page)).toHaveText("Décision enregistrée");
  const [decided] = await sent(`${AWA}/decision`, "POST");
  expect(decided).toMatchObject({ bearer: TOKEN, ifMatch: null, body: { outcome: "kept", reason: KEPT_REASON } });
  expect(decided?.idempotencyKey).toMatch(UUID);
  // Read again: the decision in place of the form.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(decisionPart(page)).toContainText(
    /Avis conservé.*Ben · 2\s+décembre à 10:15.*L’avis décrit une expérience d’achat sans contenu interdit\./su,
  );
  expect(await sent(AWA)).toHaveLength(2);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-avis-signale-decide", ["390", "1280"]);
});

test("S04 / Avis signalé / décision peut-être enregistrée and déjà décidé: the same words keep their key, edited ones take a new one", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioReviewReport: "example=web-review-open-then-hidden",
    decideStudioReviewReport: "code=502",
  });
  await page.goto("/assistance/signalements/avis/rpt_rev_awa_b");
  await check(page, /Masquer l’avis/u, "L’avis contient un numéro de téléphone.");
  await pressAndWait(page, "Confirmer et masquer l’avis");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(
    page.getByText(
      "Le service n’a pas répondu : la décision a peut-être été enregistrée. Confirmez-la à nouveau sans rien modifier : elle ne le sera qu’une fois.",
    ),
  ).toBeVisible();
  // Above the check, which stays: the same words to confirm again.
  await expect(decisionPart(page)).toContainText(
    /Décision peut-être enregistrée.*Le service n’a pas répondu.*Vérifiez avant de confirmer.*Masquer l’avis.*L’avis contient un numéro de téléphone\./su,
  );
  await accessible(page);
  await shoot(page, "S04-avis-signale-decision-peut-etre-enregistree", ["390", "1280"]);
  // The same choice and words: the same key, so the API records it once (T54).
  await pressAndWait(page, "Confirmer et masquer l’avis");
  const tries = await sent(`${AWA}/decision`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries.map((r) => r.body)).toEqual([
    { outcome: "hidden", reason: "L’avis contient un numéro de téléphone." },
    { outcome: "hidden", reason: "L’avis contient un numéro de téléphone." },
  ]);

  // Edited, it's another body under a new key, which meets the report decided meanwhile.
  await mock(context, {
    getStudioReviewReport: "example=web-review-open-then-hidden",
    decideStudioReviewReport: "example=web-review-already-decided",
  });
  await page.getByRole("button", { name: "Modifier" }).click();
  await check(page, /Masquer l’avis/u, "L’avis contient un numéro de téléphone personnel.");
  await pressAndWait(page, "Confirmer et masquer l’avis");
  await expect(result(page)).toHaveText("Signalement déjà décidé");
  await expect(
    page.getByText(
      "Votre tentative précédente, restée sans réponse, est peut-être celle qui a été enregistrée : vérifiez la décision ci-dessous.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("alert").filter({ has: result(page) })).toContainText(
    /Votre motif\s*L’avis contient un numéro de téléphone personnel\./u,
  );
  // The earlier send may have carried these very words with the other choice: never said unrecorded.
  await expect(page.getByRole("alert").filter({ has: result(page) })).not.toContainText("non enregistré");
  const all = await sent(`${AWA}/decision`, "POST");
  expect(all).toHaveLength(3);
  expect(all[2]?.idempotencyKey).toMatch(UUID);
  expect(all[2]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
  // Read again: hidden, its decision shown, no form.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(decisionPart(page)).toContainText(/Avis masqué.*Ben.*L’avis contient un numéro de téléphone\./su);
  await expect(title(page)).toHaveText("Avis signalé");
  await expect(page.locator(".head-line")).toHaveText(/^Maison Awa · Gounghin\s*Avis masqué$/u);
  await accessible(page);
  await shoot(page, "S04-avis-signale-deja-decide", ["390", "1280"]);
});

test("S04 / Avis signalé: an admin hides a review, and the API refusing a role that changed is said", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioReviewReport: "example=web-review-open-then-hidden",
    decideStudioReviewReport: "example=web-review-decision-forbidden",
  });
  await page.goto("/assistance/signalements/avis/rpt_rev_awa_b");
  await check(page, /Masquer l’avis/u, "L’avis contient un numéro de téléphone.");
  // The operator's roles changed since the page's read: the API refuses, and says so (T6).
  await pressAndWait(page, "Confirmer et masquer l’avis");
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(page.getByText("Référence req_web_review_forbidden")).toBeVisible();
  await expect(result(page)).toBeFocused();
  // The step ends there: the form isn't offered again until the page is read again.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
  // The way back stays, once.
  await expect(wayBack(page)).toHaveCount(1);

  // Read again (the role given back), the decision goes through.
  await mock(context, {
    getStudioReviewReport: "example=web-review-open-then-hidden",
    decideStudioReviewReport: "example=web-review-decided-hidden",
  });
  await resetSeen();
  await page.reload();
  await check(page, /Masquer l’avis/u, "L’avis contient un numéro de téléphone.");
  await pressAndWait(page, "Confirmer et masquer l’avis");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(decisionPart(page)).toContainText(/Avis masqué/u);
  const posts = await sent(`${AWA}/decision`, "POST");
  expect(posts.map((r) => r.body)).toEqual([{ outcome: "hidden", reason: "L’avis contient un numéro de téléphone." }]);
});

test("S04 / Avis signalé / support: the review and the report, and that the decision is an admin's", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "example=web-support", getStudioReviewReport: "example=open" });
  await page.goto("/assistance/signalements/avis/rpt_rev_awa_b");
  await expect(title(page)).toHaveText("Examiner un avis signalé");
  await expect(decisionPart(page)).toHaveText(/^Décision\s*Seul un administrateur peut décider de ce signalement\.$/u);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S04-avis-signale-support", ["390", "1280"]);
});

test("S04 / Avis signalé: one branch's reports from a report, reports with less, and a report that isn't there", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioReviewReport: "example=web-review-hidden",
    listStudioReviewReports: "example=web-reviews-branch",
  });
  await page.goto("/assistance/signalements/avis/rpt_rev_awa_b?etat=decided");
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/signalements/avis?etat=decided");
  await page.getByRole("link", { name: "Voir les avis signalés de cette boutique" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/avis?etat=tous&boutique=br_maison_awa_gounghin`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ branch_id: "br_maison_awa_gounghin" });
  await expect(byState(page)).toHaveValue("tous");
  await expect(byBranch(page).locator("option:checked")).toHaveText("Maison Awa · Gounghin");
  await expect(queue(page, "Avis signalés filtrés").getByRole("row")).toHaveCount(3);
  await accessible(page);
  await shoot(page, "S04-avis-signales-boutique", ["390", "1280"]);
  await byBranch(page).selectOption({ label: "Toutes les boutiques" });
  await show(page);
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/avis?etat=tous&boutique=`);
  await expect(byBranch(page)).toHaveCount(0);

  // A review with no response, and a report with no note.
  await mock(context, { getStudioReviewReport: "example=web-review-wend" });
  await page.goto("/assistance/signalements/avis/rpt_rev_wend_c");
  await expect(page.locator(".head-line")).toContainText("Wend Électronique · Pissy");
  const reported = page.getByRole("region", { name: "Signalement", exact: true });
  await expect(reported).toContainText(/Coordonnées personnelles.*Reçu le 2\s+décembre à 09:30/su);
  await expect(reported.locator(".kept-text")).toHaveCount(0);
  await expect(page.getByText("Réponse de la boutique")).toHaveCount(0);

  // A review with ratings alone: no text, no response.
  await mock(context, { getStudioReviewReport: "example=web-review-wend-spam" });
  await page.goto("/assistance/signalements/avis/rpt_rev_wend_d");
  const review = page.getByRole("region", { name: "L’avis" });
  await expect(review).toContainText(/Des notes, sans texte\..*octobre 2026/su);
  await expect(fact(review, "Respect du prix")).toHaveText("1 / 5");
  await expect(review.locator(".kept-text")).toHaveCount(0);
  await expect(page.getByText("Réponse de la boutique")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Signalement", exact: true })).toContainText("Publicité ou spam");

  // Missing, and an id Studio wouldn't send: both "introuvable" (T7), the second without asking.
  await mock(context, { getStudioReviewReport: "example=web-review-missing" });
  await page.goto("/assistance/signalements/avis/rpt_rev_gone");
  await expect(title(page)).toHaveText("Avis signalé introuvable");
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/signalements/avis");
  await resetSeen();
  await page.goto("/assistance/signalements/avis/rpt%20rev");
  await expect(title(page)).toHaveText("Avis signalé introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith(REPORTS))).toHaveLength(0);
});

test("S04 / Avis signalé: a report gone when the decision is sent is said where the form was", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioReviewReport: "example=open",
    decideStudioReviewReport: "example=web-review-decision-missing",
  });
  await page.goto("/assistance/signalements/avis/rpt_rev_awa_b");
  await check(page, /Conserver l’avis/u, KEPT_REASON);
  await pressAndWait(page, "Confirmer et conserver l’avis");
  await expect(result(page)).toHaveText("Signalement introuvable");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Ce signalement n’est plus accessible.")).toBeVisible();
  // The review and its report go with it (T7), and the way back stays.
  await expect(title(page)).toHaveText("Avis signalé");
  await expect(page.getByText(/rev_awa_b|Maison Awa/u)).toHaveCount(0);
  await expect(page.getByText("Produit conforme, retrait bien organisé.")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Signalement", exact: true })).toHaveCount(0);
  await expect(wayBack(page)).toHaveCount(1);
  await accessible(page);
  // The step ends: no form, and the report isn't read again.
  await expect(page.getByRole("radio")).toHaveCount(0);
  expect(await sent(AWA)).toHaveLength(1);
});

test("S04 / Avis signalé: a refusal after a decision that got no answer says the decision may have been recorded, never that nothing changed", async ({
  page,
  context,
}) => {
  const answers = { getStudioReviewReport: "example=web-review-open-then-hidden" } as const;
  await signedIn(context, { ...answers, decideStudioReviewReport: "code=502" });
  await page.goto("/assistance/signalements/avis/rpt_rev_awa_b");
  await check(page, /Masquer l’avis/u, "L’avis contient un numéro de téléphone.");
  await pressAndWait(page, "Confirmer et masquer l’avis");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, { ...answers, decideStudioReviewReport: "code=422, example=INVALID_REQUEST" });
  await page.getByRole("button", { name: "Modifier" }).click();
  await check(page, /Masquer l’avis/u, "L’avis contient un numéro de téléphone personnel.");
  await pressAndWait(page, "Confirmer et masquer l’avis");
  await expect(result(page)).toBeFocused();
  const earlier = "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.";
  await refusedInDoubt(page, earlier);
  const tries = await sent(`${AWA}/decision`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);

  // Neither a role refused nor a report gone settles it, and reading the page again would forget it:
  // each says it.
  for (const [answer, ends, words] of [
    ["web-review-decision-forbidden", "Le service a refusé cette action.", "L’avis contient un numéro personnel."],
    // The same words, under the same key: the role is refused before anything held under it.
    ["web-review-decision-forbidden", "Le service a refusé cette action.", "L’avis contient un numéro de téléphone."],
    ["web-review-decision-missing", "Signalement introuvable", "L’avis contient un numéro personnel."],
  ] as const) {
    await mock(context, { ...answers, decideStudioReviewReport: "code=502" });
    await resetSeen();
    await page.goto("/assistance/signalements/avis/rpt_rev_awa_b");
    await check(page, /Masquer l’avis/u, "L’avis contient un numéro de téléphone.");
    await pressAndWait(page, "Confirmer et masquer l’avis");
    await expect(result(page)).toHaveText("Décision peut-être enregistrée");
    await mock(context, { ...answers, decideStudioReviewReport: `example=${answer}` });
    await page.getByRole("button", { name: "Modifier" }).click();
    await check(page, /Masquer l’avis/u, words);
    await pressAndWait(page, "Confirmer et masquer l’avis");
    await expect(result(page)).toHaveText(ends);
    await expect(page.getByText(earlier, { exact: true })).toBeVisible();
    await expect(wayBack(page)).toHaveCount(1);
  }
});
