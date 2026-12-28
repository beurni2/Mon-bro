// S09, Finances' payments, against the contract's mock (spec §13, §15 to §17, §19, §24, §27; ux §19; studio §9;
// T1, T6, T7, T9, T13, T34, T35, T38, T41 to T44, T56): the payments to check, what's wrong with each, who acts
// next and both sums when they differ; a search by one whole reference, sent in the form alone; one payment,
// with the partner's words apart from Mon Bro's, its sale, its refunds and its history; « Vérifier le statut »,
// which asks the partner and claims nothing more than it said; and who reads them.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  fact,
  menu,
  mock,
  plant,
  resetSeen,
  seenByApi,
  sentHtml,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const TOKEN = "mock-access-token-studio";
const LIST = "/finances/paiements";
const RIZ = `${LIST}/pay_debby_riz`;
const TO_CHECK = "/v1/studio/payments-to-check";
const SEARCHES = "/v1/studio/payment-searches";
const CHECKS = "/v1/studio/payments/pay_debby_riz/checks";
const SIMULATION = "Simulation — aucun argent réel";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const rows = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const reference = (page: Page) => page.getByRole("searchbox", { name: "Référence" });
const panel = (page: Page) => page.locator("#result-title");
const badge = (page: Page) => page.locator(".page-head .badge").first();

async function find(page: Page, typed: string): Promise<void> {
  await reference(page).fill(typed);
  await reference(page).press("Enter");
}

/** What was found is shown and said, and whoever types keeps the field (T51). */
async function saidInField(page: Page, found: string): Promise<void> {
  await expect(page.getByRole("heading", { name: found, exact: true })).toBeVisible();
  await expect(page.getByRole("search").getByRole("status")).toHaveText(found);
  await expect(reference(page)).toBeFocused();
}

/** The ids the pages don't need never reach their HTML or their payload (T9, T13). */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await sentHtml(page);
  for (const id of ["br_", "zone_", "ord_", "usr_", "var_"]) expect(html, id).not.toContain(`"${id}`);
  expect(html).not.toMatch(/\+226|Debby/u);
}

test("S09 / À vérifier: what's wrong with each payment, who acts next, both sums when they differ, and since when", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPaymentsToCheck: "example=web-payments-first-page" });
  await page.goto("/finances");
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(title(page)).toHaveText("Paiements");
  await standsIn(page, "Finances", { tab: "Paiements" });
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  await expect(page.getByText(/^Dernière actualisation · 5\s+décembre à 10\s+h$/u)).toBeVisible();
  expect(await sent(TO_CHECK)).toMatchObject([{ path: TO_CHECK, bearer: TOKEN }]);
  await expect(rows(page, "Paiements à vérifier")).toHaveText([
    /^Débit que Mon Bro n’a pas demandé\s*À vérifier par Mon Bro\s*X2HG-9LVP\s*Aucune\s*Reçu\s:\s4\s+000\s+F\s+CFA\s*5\s+décembre à 6\s+h\s*Ouvrir/u,
    /^Repris par le partenaire\s*À vérifier par Mon Bro\s*.{9}\s*\S.*1\s+000\s+F\s+CFA\s*5\s+décembre à 8\s+h\s*Ouvrir/su,
    /^Montant différent de la demande\s*À vérifier par Mon Bro\s*Z6TB-4QCN\s*Alimentation Wend\s*Pissy\s*Demandé\s:\s3\s+000\s+F\s+CFA\s*Reçu\s:\s2\s+500\s+F\s+CFA\s*5\s+décembre à 09:31\s*Ouvrir/u,
    /^Résultat toujours attendu\s*Le partenaire doit répondre\s*P7QM-4TXD\s*Alimentation Wend\s*Pissy\s*Demandé\s:\s3\s+000\s+F\s+CFA\s*5\s+décembre à 10\s+h\s*Dernière réponse\s:\sen attente, 5\s+décembre à 09:50\s*Ouvrir/u,
  ]);
  await expect(page.getByRole("link", { name: "Ouvrir le paiement P7QM-4TXD" })).toHaveAttribute("href", RIZ);
  await expect(
    page.getByRole("navigation", { name: "Pages de la liste" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  // No total of money anywhere (studio §9.1).
  await expect(page.getByText(/[Tt]otal/u)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S09-paiements-a-verifier");
});

test("S09 / À vérifier / none, an old page, one refused and no answer: each says its own thing, and the search stays", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPaymentsToCheck: "example=none" });
  await page.goto(LIST);
  await expect(section(page, "Aucun paiement à vérifier")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(reference(page)).toBeVisible();
  await accessible(page);
  await shoot(page, "S09-paiements-aucun", ["390", "1280"]);

  await mock(context, { listStudioPaymentsToCheck: "example=web-payments-page-emptied" });
  await resetSeen();
  await page.goto(`${LIST}?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(rows(page, "Paiements à vérifier")).toHaveCount(4);
  expect((await sent(TO_CHECK)).map((r) => r.path)).toEqual([`${TO_CHECK}?cursor=page-2`, TO_CHECK]);

  await mock(context, { listStudioPaymentsToCheck: "example=web-payments-bad-cursor" });
  await page.goto(`${LIST}?curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(page.getByRole("alert", { name: "Paiements indisponibles" })).toContainText(
    /Référence\sreq_web_payments_cursor/u,
  );

  await mock(context, { listStudioPaymentsToCheck: "code=502" });
  await page.goto(`${LIST}?curseur=page-2`);
  const alert = page.getByRole("alert", { name: "Paiements indisponibles" });
  await expect(alert.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  await accessible(page);
  await shoot(page, "S09-paiements-indisponibles", ["390", "1280"]);
  // The search doesn't need the list.
  await mock(context, { listStudioPaymentsToCheck: "code=502", searchStudioPayments: "example=one" });
  await find(page, "P7QM-4TXD");
  await saidInField(page, "1 paiement trouvé");
  // Simulated money says so, whatever else couldn't be read (T44).
  await expect(section(page, "1 paiement trouvé").getByText(SIMULATION, { exact: true })).toBeVisible();
  await expect(page.getByText(/Simulation/u)).toHaveCount(1);
});

test("S09 / Recherche: one whole reference, sent in the form alone; the payments it names; then back to those to check", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioPaymentsToCheck: "example=some",
    searchStudioPayments: "example=web-payment-search-more",
  });
  await page.goto(LIST);
  await expect(page.getByText(/^Retrouvez un paiement avec une référence/u)).toBeVisible();
  // Nothing typed, or only a part: said at the field, and nothing is sent.
  await reference(page).press("Enter");
  await expect(page.getByText("Saisissez une référence.")).toBeVisible();
  await expect(reference(page)).toBeFocused();
  await expect(reference(page)).toHaveAttribute("aria-invalid", "true");
  await find(page, "A8H");
  await expect(page.getByText("Copiez la référence en entier.")).toBeVisible();
  await expect(reference(page)).toHaveValue("A8H");
  await shoot(page, "S09-recherche-incomplete", ["390"]);
  expect(await sent(SEARCHES, "POST")).toEqual([]);

  // As someone reads it out: it goes as it's written.
  await find(page, " a8hv 2nze ");
  await saidInField(page, "4 paiements trouvés");
  expect(await sent(SEARCHES, "POST")).toMatchObject([
    { path: SEARCHES, bearer: TOKEN, body: { reference: "A8HV-2NZE" }, idempotencyKey: null },
  ]);
  // Never in the address (T13).
  expect(page.url()).toBe(`${BASE}${LIST}`);
  await expect(rows(page, "4 paiements trouvés")).toHaveText([
    /^P7QM-4TXD\s*Acompte\s*Riz parfumé.*Alimentation Wend · Pissy\s*Demandé\s:\s3\s+000\s+F\s+CFA\s*À vérifier\s*5\s+décembre à 09:50\s*Ouvrir/su,
    /^.{9}\s*Paiement complet.*15\s+000\s+F\s+CFA\s*Confirmé\s*Remboursement\s:\sEn cours.*Ouvrir/su,
    /^.{9}\s*Acompte\s*Polo en coton.*1\s+000\s+F\s+CFA\s*Confirmé\s*2\s+décembre à 16:20\s*Ouvrir/su,
    /^.{9}\s*Paiement complet.*6\s+000\s+F\s+CFA\s*Confirmé\s*Remboursement\s:\sÀ vérifier.*Ouvrir/su,
  ]);
  await expect(page.getByText("D’autres paiements plus anciens correspondent, sans être affichés ici.")).toBeVisible();
  await expect(rows(page, "4 paiements trouvés").first().getByRole("link")).toHaveAttribute("href", RIZ);
  await expect(page.getByText("Remboursé", { exact: true })).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S09-recherche");

  await page.getByRole("button", { name: "Revenir aux paiements à vérifier" }).click();
  await expect(rows(page, "Paiements à vérifier")).toHaveCount(4);
  // The field and the page say the same: no reference typed, the payments to check.
  await expect(reference(page)).toBeFocused();
  await expect(reference(page)).toHaveValue("");

  // A sum taken that isn't the one asked is named beside it, confirmed or not (T34).
  await mock(context, { searchStudioPayments: "example=web-payment-search-differ" });
  await find(page, "A8HV-2NZE");
  await expect(rows(page, "3 paiements trouvés")).toHaveText([
    /Demandé\s:\s3\s+000\s+F\s+CFA\s*Reçu, frais compris\s:\s2\s+500\s+F\s+CFA\s*À vérifier/u,
    /Demandé\s:\s3\s+000\s+F\s+CFA\s*Reçu, frais compris\s:\s2\s+500\s+F\s+CFA\s*Confirmé/u,
    /Demandé\s:\s3\s+000\s+F\s+CFA\s*Reçu, frais compris\s:\s3\s+050\s+F\s+CFA\s*Confirmé/u,
  ]);
});

test("S09 / Recherche / none, past the limit, no answer: nothing found is apart from a failure", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPaymentsToCheck: "example=some", searchStudioPayments: "example=none" });
  await page.goto(LIST);
  await find(page, "ZZZZ-ZZZZ");
  await saidInField(page, "Aucun paiement trouvé");
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S09-recherche-aucun", ["390", "1280"]);

  await mock(context, { searchStudioPayments: "example=web-payment-search-throttled" });
  await find(page, "P7QM-4TXD");
  const problem = page.getByRole("alert", { name: "Recherche non aboutie" });
  await expect(problem).toContainText(/Trop de recherches en peu de temps\. Réessayez dans 2\smin 05\ss\./u);
  // Heard as an alert, and whoever types keeps the field (T51).
  await expect(reference(page)).toBeFocused();
  // The payments to check stand again under it.
  await expect(rows(page, "Paiements à vérifier")).toHaveCount(4);
  await mock(context, { searchStudioPayments: "code=502" });
  await find(page, "P7QM-4TXD");
  await expect(problem).toContainText(/ne répond pas|n’a pas répondu/u);
  await expect(reference(page)).toHaveValue("P7QM-4TXD");
  await expect(page.getByText("Aucun paiement trouvé")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S09-recherche-non-aboutie", ["390"]);
});

test("S09 / Paiement: no answer yet, what it means for the buyer, then the partner asked once and its confirmation", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPayment: "example=web-payment-then-confirmed",
    checkStudioPayment: "example=confirmed",
  });
  await page.goto(`${RIZ}?curseur=page-2`);
  await expect(title(page)).toHaveText("Paiement P7QM-4TXD");
  await expect(page).toHaveTitle(/^Paiement /u);
  await standsIn(page, "Finances", { back: "Paiements" });
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  await expect(section(page, "Résultat toujours attendu")).toHaveText(
    /Il ne doit pas payer une deuxième fois\.\s*Le partenaire doit répondre\s*Mon Bro continue de lui demander\.\s*Depuis le 5\s+décembre à 10\s+h$/su,
  );
  const money = section(page, "Montants");
  await expect(fact(money, "Demandé pour le produit")).toHaveText(/^3\s+000\s+F\s+CFA$/u);
  await expect(fact(money, "Reçu par le partenaire")).toHaveText("Pas de confirmation");
  await expect(fact(money, "Dernière réponse du partenaire")).toHaveText(/^en attente · 5\s+décembre à 09:50$/u);
  await expect(fact(section(page, "Achat"), "Argent de la boutique")).toHaveText("Pas encore fixé");
  await expect(section(page, "Ce qui s’est passé").getByRole("listitem")).toHaveText([
    /^Paiement créé/u,
    /^Demande envoyée au partenaire.*3\s+000\s+F\s+CFA$/su,
    /^Réponse du partenaire\s:\sen attente/u,
    /^Question posée au partenaire/u,
    /^Pas de réponse du partenaire/u,
  ]);
  await expect(fact(section(page, "Références"), "Chez le partenaire")).toContainText("SIM-PAY-000388");
  await expect(fact(section(page, "Références"), "Compte de l’acheteur")).toContainText("A8HV-2NZE");
  // Nothing here says it's paid (T34).
  await expect(page.locator("main").getByText(/Confirmé|Remboursé/u)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S09-paiement-sans-reponse");

  await page.getByRole("button", { name: "Vérifier le statut" }).click();
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sconfirmé$/u);
  await expect(panel(page)).toBeFocused();
  expect(await sent(CHECKS, "POST")).toMatchObject([{ bearer: TOKEN, body: null, idempotencyKey: null }]);
  // The payment read again: its own state, its sum, and the question with its answer in the history.
  await expect(badge(page)).toHaveText("Confirmé");
  await expect(section(page, "Résultat toujours attendu")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Vérifier le statut" })).toHaveCount(0);
  await expect(fact(money, "Reçu par le partenaire")).toHaveText(/^3\s+000\s+F\s+CFA$/u);
  await expect(page.locator(".status.confirmed")).toHaveCount(1);
  await expect(section(page, "Ce qui s’est passé").getByRole("listitem").nth(6)).toHaveText(
    /^Réponse du partenaire\s:\sconfirmé.*3\s+000\s+F\s+CFA\s*Selon le partenaire\s:\s5\s+décembre à 09:51$/su,
  );
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S09-paiement-verifie");
});

test("S09 / Paiement: each trouble in plain words, with who acts next, and only what is known", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioPayment: "example=wrong_amount" });
  await page.goto(`${LIST}/pay_ben_riz`);
  await expect(section(page, "Montant différent de la demande")).toContainText(
    "L’acheteur a été débité d’un autre montant. Ce paiement ne valide pas l’achat, mais l’acheteur ne doit pas payer une deuxième fois.",
  );
  // Where that money may be given back: on its difference's page, linked under the head.
  await expect(section(page, "Montant différent de la demande")).toContainText(
    "S’il faut rendre cet argent, ouvrez la différence avec le partenaire.",
  );
  await expect(fact(section(page, "Montants"), "Demandé pour le produit")).toHaveText(/^3\s+000/u);
  await expect(fact(section(page, "Montants"), "Reçu par le partenaire")).toHaveText(/^2\s+500/u);
  await accessible(page);
  await shoot(page, "S09-paiement-montant-different");

  // The sum asked, taken for another shop: it can go back too.
  await mock(context, { getStudioPayment: "example=other_shop" });
  await page.goto(`${LIST}/pay_ben_riz_ailleurs`);
  const elsewhere = section(page, "Réponse qui ne correspond pas à la demande");
  await expect(elsewhere).toContainText(
    "Le partenaire a pris cet argent pour une autre boutique, ou sans dire laquelle.",
  );
  await expect(elsewhere).toContainText("S’il faut rendre cet argent, ouvrez la différence avec le partenaire.");
  await expect(fact(section(page, "Montants"), "Reçu par le partenaire")).toHaveText(/^3\s+000/u);
  await expect(fact(section(page, "Montants"), "Reçu pour")).toHaveText("Une autre boutique, ou aucune");
  await shoot(page, "S09-paiement-autre-boutique");

  // A debit nobody asked for: no sale, no buyer, no sum asked.
  await mock(context, { getStudioPayment: "example=not_asked" });
  await page.goto(`${LIST}/pay_unasked`);
  await expect(section(page, "Débit que Mon Bro n’a pas demandé")).toContainText(
    "Aucun achat ne correspond à ce débit.",
  );
  await expect(section(page, "Débit que Mon Bro n’a pas demandé")).toContainText(
    "S’il faut rendre cet argent, ouvrez la différence avec le partenaire.",
  );
  await expect(section(page, "Montants").locator("dt")).toHaveText([
    "Reçu par le partenaire",
    "Dernière réponse du partenaire",
    "Réseau",
  ]);
  await expect(section(page, "Achat")).toHaveCount(0);
  await expect(section(page, "Références").locator("dt")).toHaveText(["Paiement", "Chez le partenaire"]);
  await shoot(page, "S09-paiement-non-demande", ["390", "1280"]);

  await mock(context, { getStudioPayment: "example=taken_back" });
  await page.goto(`${LIST}/pay_debby_polo`);
  await expect(badge(page)).toHaveText("Repris par le partenaire");
  await expect(page.locator("main")).not.toContainText("rendre cet argent");
  await expect(fact(section(page, "Montants"), "Repris par le partenaire")).toHaveText(
    /^1\s+000\s+F\s+CFA · 5\s+décembre à 07:58$/u,
  );
  await expect(fact(section(page, "Achat"), "État de l’achat")).toHaveText("Minimum atteint");
  await expect(fact(section(page, "Achat"), "Argent de la boutique")).toHaveText(
    /^1\s+000\s+F\s+CFA · Bloqué\s*Le partenaire a repris un paiement de cet achat\.$/u,
  );
  // The case the server opened for that money, one press away; the buyer has none.
  await expect(page.getByRole("link", { name: /^Dossier/u })).toHaveText([
    /^Dossier «\sArgent à récupérer\s» en cours\s: E9TB-4LXN$/u,
  ]);
  await expect(page.getByRole("link", { name: /^Dossier/u })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_recovery_polo",
  );
  await accessible(page);
  await shoot(page, "S09-paiement-repris", ["390", "1280"]);

  await mock(context, { getStudioPayment: "example=web-payment-disagree" });
  await page.goto(RIZ);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(section(page, "Deux réponses différentes du partenaire")).toContainText("À vérifier par Mon Bro");
  // It did confirm once, without its sum: never « Pas de confirmation » beside its own « confirmé ».
  await expect(fact(section(page, "Montants"), "Reçu par le partenaire")).toHaveText("Montant non indiqué");
  await expect(section(page, "Ce qui s’est passé").getByRole("listitem").nth(3)).toHaveText(
    /^Question posée au partenaire\s*Par Ben · 5\s+décembre à 09:58\s*L’acheteuse a reçu un SMS de débit\.$/u,
  );
  // The buyer's case about it (S07), one press away.
  await expect(page.getByRole("link", { name: /^Dossier de l’acheteur en cours\s: C7JY-4RTP$/u })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_debby_riz",
  );
  await accessible(page);
  await shoot(page, "S09-paiement-dossier", ["390", "1280"]);
  // Finance opens it too (FQ71).
  await mock(context, { getStudioPayment: "example=web-payment-disagree", getStudioOverview: "example=web-finance" });
  await page.goto(RIZ);
  await expect(page.getByRole("link", { name: /^Dossier de l’acheteur en cours\s: C7JY-4RTP$/u })).toBeVisible();

  for (const [example, name, taken] of [
    ["web-payment-unknown-status", "Réponse du partenaire incomprise", "Pas de confirmation"],
    ["web-payment-mismatch", "Réponse qui ne correspond pas à la demande", "Montant non indiqué"],
  ] as const) {
    await mock(context, { getStudioPayment: `example=${example}` });
    await page.goto(RIZ);
    await expect(section(page, name)).toContainText("L’acheteur a peut-être été débité");
    await expect(section(page, name)).toContainText("ne doit pas payer une deuxième fois");
    await expect(fact(section(page, "Montants"), "Reçu par le partenaire")).toHaveText(taken);
    await accessible(page);
    await shoot(page, example === "web-payment-mismatch" ? "S09-paiement-discordant" : "S09-paiement-incompris", [
      "390",
    ]);
  }
});

test("S09 / Paiement / Ce qui s’est passé: a sum and a time are said once, and a debit nobody asked for isn't « créé »", async ({
  page,
  context,
}) => {
  const steps = section(page, "Ce qui s’est passé").getByRole("listitem");
  await signedIn(context, { getStudioPayment: "example=web-payment-taken-back-as-kept" });
  await page.goto(`${LIST}/pay_debby_polo`);
  await expect(steps).toHaveText([
    /^Paiement créé\s*2\s+décembre à 16:20$/u,
    /^Demande envoyée au partenaire\s*2\s+décembre à 16:20$/u,
    /^Réponse du partenaire\s:\sen attente\s*2\s+décembre à 16:20\s*1\s+000\s+F\s+CFA$/u,
    // The partner's time reads as ours: it isn't said twice.
    /^Message du partenaire\s:\sconfirmé\s*2\s+décembre à 16:21\s*1\s+000\s+F\s+CFA$/u,
    /^Paiement confirmé\s*2\s+décembre à 16:21$/u,
    /^Message du partenaire\s:\srepris\s*5\s+décembre à 8\s+h\s*1\s+000\s+F\s+CFA\s*Selon le partenaire\s:\s5\s+décembre à 07:58$/u,
    /^Paiement repris par le partenaire\s*5\s+décembre à 8\s+h$/u,
  ]);
  // Its buyer's case, and the server's own for the money taken back.
  await expect(page.getByRole("link", { name: /^Dossier/u })).toHaveText([
    /^Dossier de l’acheteur résolu\s: C2MW-8HQV$/u,
    /^Dossier «\sArgent à récupérer\s» en cours\s: E9TB-4LXN$/u,
  ]);
  await accessible(page);
  await shoot(page, "S09-paiement-histoire", ["390", "1280"]);

  await mock(context, { getStudioPayment: "example=web-payment-unasked-as-kept" });
  await page.goto(`${LIST}/pay_unasked`);
  await expect(steps).toHaveText([
    /^Débit signalé par le partenaire\s*5\s+décembre à 6\s+h$/u,
    /^Message du partenaire\s:\sconfirmé\s*5\s+décembre à 6\s+h\s*4\s+000\s+F\s+CFA$/u,
  ]);
  await mock(context, { getStudioPayment: "example=web-payment-twice-as-kept" });
  await page.goto(`${LIST}/pay_debby_polo_2`);
  await expect(steps.first()).toHaveText(/^Débit signalé par le partenaire/u);

  // Each word of the partner's keeps its own sum, also beside another at the same instant; one without a sum has none.
  await mock(context, { getStudioPayment: "example=web-payment-two-at-once" });
  await page.goto(RIZ);
  await expect(steps).toHaveText([
    /^Paiement créé/u,
    /^Réponse du partenaire\s:\srefusé\s*5\s+décembre à 09:58\s*3\s+000\s+F\s+CFA$/u,
    /^Réponse du partenaire\s:\sconfirmé\s*5\s+décembre à 09:58\s*3\s+000\s+F\s+CFA$/u,
    /^Réponse du partenaire\s:\sconfirmé\s*5\s+décembre à 09:58$/u,
  ]);
});

test("S09 / Paiement: the sale's final price, the shop's money and its refunds, each its own line (T38, T41)", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioPayment: "example=confirmed" });
  await page.goto(`${LIST}/pay_debby_ventilateur`);
  const [money, sale] = [section(page, "Montants"), section(page, "Achat")];
  await expect(fact(money, "Reste à rendre à l’acheteur")).toHaveText(/^5\s+000\s+F\s+CFA$/u);
  await expect(money.getByText("Remboursé à l’acheteur")).toHaveCount(0);
  await expect(fact(sale, "Prix maximum")).toHaveText(/^15\s+000/u);
  await expect(fact(sale, "Prix final")).toHaveText(/^10\s+000/u);
  await expect(sale.getByRole("link")).toHaveCount(0);
  await expect(fact(sale, "Argent de la boutique")).toHaveText(
    /^10\s+000\s+F\s+CFA · Bloqué\s*Un remboursement de cet achat n’est pas terminé\.$/u,
  );
  // Each opens on its own page (S10).
  await expect(rows(page, "Remboursements de ce paiement").getByRole("link")).toHaveAttribute(
    "href",
    "/finances/remboursements/ref_debby_ventilateur",
  );
  await expect(rows(page, "Remboursements de ce paiement")).toHaveText([
    /^Ouvrir le remboursement .{9}\s*Différence de prix\s*5\s+000\s+F\s+CFA\s*En cours\s*Mis à jour le 5\s+décembre à 08:30$/u,
  ]);
  // Nothing wrong, nothing to ask: nothing beside.
  await expect(page.locator(".record-actions")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S09-paiement-confirme");

  // Collected, its difference given back: when the shop's money leaves.
  await mock(context, { getStudioPayment: "example=web-payment-collected" });
  await page.goto(`${LIST}/pay_debby_ventilateur`);
  await expect(fact(money, "Remboursé à l’acheteur")).toHaveText(/^5\s+000\s+F\s+CFA$/u);
  await expect(money.getByText("Reste à rendre à l’acheteur")).toHaveCount(0);
  await expect(fact(sale, "Retrait en boutique")).toHaveText(/^5\s+décembre à 09:30$/u);
  // Made in a Plan d'offre: the way to it (S06).
  await expect(fact(sale, "Plan d’offre").getByRole("link", { name: "Voir le plan" })).toHaveAttribute(
    "href",
    "/assistance/marche/plans-offre/pl_ventilateur_boutique_a",
  );
  await expect(fact(sale, "Argent de la boutique")).toHaveText(
    /^10\s+000\s+F\s+CFA · En attente\s*À verser à partir du 7\s+décembre à 09:30, si rien ne bloque d’ici là$/u,
  );
  await expect(rows(page, "Remboursements de ce paiement")).toHaveText([/Remboursé\s*5\s+décembre à 08:40$/u]);
  await shoot(page, "S09-paiement-retire", ["390", "1280"]);

  // Too late or twice: confirmed, and it serves nothing (T35).
  await mock(context, { getStudioPayment: "example=web-payment-no-place" });
  await page.goto(`${LIST}/pay_debby_huile`);
  await expect(section(page, "Ce paiement ne valide pas l’achat")).toContainText(
    /Il est arrivé trop tard ou en double\.\s*Le remboursement est en cours\./u,
  );
  await accessible(page);
  await shoot(page, "S09-debit-sans-place", ["390", "1280"]);

  // Taken twice for one instruction: the second says so, and leads to the first.
  await mock(context, { getStudioPayment: "example=received_twice" });
  await page.goto(`${LIST}/pay_debby_polo_2`);
  const twice = section(page, "Débit en double");
  await expect(twice).toHaveText(
    /^Débit en double\s*Le partenaire a débité l’acheteur deux fois pour le même paiement\.\s*Le remboursement est en cours\.\s*Voir le premier paiement$/u,
  );
  await expect(twice.getByRole("link", { name: "Voir le premier paiement" })).toHaveAttribute(
    "href",
    `${LIST}/pay_debby_polo`,
  );
  await accessible(page);
  await shoot(page, "S09-paiement-en-double", ["390"]);
  // The partner then takes it back by itself: still a second debit, and the first is still one press away.
  await mock(context, { getStudioPayment: "example=web-payment-twice-taken-back" });
  await page.goto(`${LIST}/pay_debby_polo_2`);
  const back = section(page, "Repris par le partenaire");
  await expect(back).toContainText("Le partenaire a débité l’acheteur deux fois pour le même paiement.");
  await expect(back.getByRole("link", { name: "Voir le premier paiement" })).toBeVisible();

  // Another sum, or a debit nobody asked for: never said to have come too late.
  await mock(context, { getStudioPayment: "example=web-payment-mismatch-settled" });
  await page.goto(`${LIST}/pay_ben_riz`);
  await expect(section(page, "Ce paiement ne valide pas l’achat")).toHaveText(
    /^Ce paiement ne valide pas l’achat\s*Mon Bro doit rendre cet argent\.$/u,
  );
  await mock(context, { getStudioPayment: "example=web-payment-unasked-settled" });
  await page.goto(`${LIST}/pay_unasked`);
  await expect(section(page, "Ce débit ne correspond à aucun achat")).toContainText("Mon Bro doit rendre cet argent.");
  await expect(page.getByText(/trop tard|valide pas/u)).toHaveCount(0);
});

test("S09 / Paiement: ended with no debit, then just started with real money: nothing wrong and no simulation", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioPayment: "example=web-payment-failed" });
  await page.goto(RIZ);
  await expect(badge(page)).toHaveText("Non abouti");
  await expect(fact(section(page, "Montants"), "Reçu par le partenaire")).toHaveText("Rien n’a été débité");
  await expect(section(page, "Ce qui s’est passé").getByRole("listitem").last()).toHaveText(/^Paiement non abouti/u);
  await expect(page.locator(".record-actions")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S09-paiement-non-abouti", ["390", "1280"]);

  // Never had by the partner: a debit may still come, so the page doesn't say that nothing was taken (T35).
  await mock(context, { getStudioPayment: "example=web-payment-never-had" });
  await page.goto(RIZ);
  await expect(fact(section(page, "Montants"), "Reçu par le partenaire")).toHaveText("Aucun débit connu");
  await expect(page.getByText(/[Rr]efusé|[Rr]ien n’a été débité/u)).toHaveCount(0);

  await mock(context, { getStudioPayment: "example=web-payment-pending" });
  await page.goto(RIZ);
  await expect(badge(page)).toHaveText("En attente");
  await expect(fact(section(page, "Montants"), "Reçu par le partenaire")).toHaveText("Pas de confirmation");
  await expect(page.getByRole("button", { name: "Vérifier le statut" })).toBeVisible();
  await expect(page.getByText(/Simulation/u)).toHaveCount(0);
});

test("S09 / Vérifier le statut: each answer says what it is, and nothing more", async ({ page, context }) => {
  await signedIn(context, { getStudioPayment: "example=no_answer" });
  await page.goto(RIZ);
  const ask = page.getByRole("button", { name: "Vérifier le statut" });
  for (const [answer, heading, words] of [
    ["example=unreachable", "Le partenaire ne répond pas", "Rien n’a changé."],
    ["example=asked_recently", "Déjà demandé à l’instant", "Attendez 15 secondes, puis recommencez."],
    ["example=web-payment-check-settled", "Il n’y a rien à demander", "Le résultat de ce paiement est déjà connu"],
    ["code=502", "Vérification non aboutie", "On ne sait pas encore où en est ce paiement."],
    ["code=429, example=RATE_LIMITED", "Vérification non aboutie", "Référence"],
  ] as const) {
    await mock(context, { getStudioPayment: "example=no_answer", checkStudioPayment: answer });
    await ask.click();
    await expect(panel(page)).toHaveText(heading);
    await expect(panel(page)).toBeFocused();
    await expect(page.locator(".record-actions")).toContainText(words);
    await expect(badge(page)).toHaveText("À vérifier");
    await expect(ask).toBeEnabled();
  }
  await mock(context, { getStudioPayment: "example=no_answer", checkStudioPayment: "example=unreachable" });
  await ask.click();
  await expect(panel(page)).toHaveText("Le partenaire ne répond pas");
  await accessible(page);
  await shoot(page, "S09-paiement-partenaire-muet", ["390", "1280"]);

  // While it asks, one press is one question.
  await mock(context, { getStudioPayment: "example=no_answer", checkStudioPayment: "wait=2, example=unreachable" });
  await resetSeen();
  await ask.click();
  await expect(page.getByRole("button", { name: "Vérification en cours…" })).toBeDisabled();
  await expect(ask).toBeEnabled();
  expect(await sent(CHECKS, "POST")).toHaveLength(1);

  // The partner's word against its own earlier one settles nothing: it's quoted, never in green (T34).
  await mock(context, {
    getStudioPayment: "example=web-payment-disagree",
    checkStudioPayment: "example=web-payment-check-disagree",
  });
  await page.goto(RIZ);
  await ask.click();
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sconfirmé$/u);
  await expect(page.locator(".status.confirmed")).toHaveCount(0);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(page.getByText("Mon Bro continue de lui demander.")).toHaveCount(0);
  await mock(context, { getStudioPayment: "example=no_answer" });
  await page.goto(RIZ);

  // A role taken back since the page opened: nothing of the payment stays on the screen either (T6).
  await mock(context, {
    getStudioPayment: "example=no_answer",
    checkStudioPayment: "example=web-payment-check-forbidden",
  });
  await ask.click();
  await expect(panel(page)).toBeFocused();
  await expect(page.locator("main")).toContainText(/Référence\sreq_web_payment_forbidden/u);
  await expect(ask).toHaveCount(0);
  await expect(title(page)).toHaveText("Paiement");
  await expect(page.locator("main").getByText(/P7QM|SIM-|F\s+CFA/u)).toHaveCount(0);
  await accessible(page);

  // Gone: nothing of it stays (T7).
  await page.reload();
  await mock(context, { checkStudioPayment: "example=web-payment-check-gone" });
  await ask.click();
  await expect(panel(page)).toHaveText("Paiement introuvable");
  await expect(panel(page)).toBeFocused();
  await expect(title(page)).toHaveText("Paiement");
  await expect(page.locator("main").getByText(/P7QM|SIM-|F\s+CFA/u)).toHaveCount(0);
});

test("S09 / Paiement / introuvable et indisponible: a missing one, one that can't be read, and an id Studio wouldn't write", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioPayment: "example=web-payment-missing" });
  await page.goto(RIZ);
  await expect(title(page)).toHaveText("Paiement introuvable");
  await expect(page.getByText("Ce paiement n’existe pas ou n’est plus accessible.")).toBeVisible();
  await standsIn(page, "Finances", { back: "Paiements" });
  await accessible(page);
  await resetSeen();
  await page.goto(`${LIST}/pay.debby`);
  await expect(title(page)).toHaveText("Paiement introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/payments/"))).toEqual([]);
  await mock(context, { getStudioPayment: "code=502" });
  await page.goto(RIZ);
  await expect(page.getByRole("alert", { name: "Paiement indisponible" }).getByRole("link")).toHaveAttribute(
    "href",
    RIZ,
  );
  await accessible(page);
});

test("S09 is finance's and admin's: support sees no Finances, and is refused at its addresses (T6)", async ({
  page,
  context,
}) => {
  const refused = "code=403, example=FORBIDDEN";
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    listStudioPaymentsToCheck: refused,
    getStudioPayment: refused,
  });
  for (const address of [LIST, RIZ]) {
    await page.goto(address);
    await expect(title(page)).toHaveText("Accès refusé");
    await expect(section(page, "Cet écran demande le rôle Administration ou Finances.")).toBeVisible();
    await expect(menu(page).getByRole("link", { name: "Finances" })).toHaveCount(0);
    await expect(reference(page)).toHaveCount(0);
  }
  await accessible(page);
  await shoot(page, "S09-paiements-refuses", ["390", "1280"]);

  // The role taken back while the page was open: the search is refused, and the session kept.
  await mock(context, { getStudioOverview: "example=web-finance", searchStudioPayments: refused });
  await page.goto(LIST);
  await expect(menu(page).getByRole("link")).toHaveText(["À traiter", "Assistance", "Finances", "Réglages"]);
  await find(page, "P7QM-4TXD");
  await expect(page.locator("#refused-title")).toBeFocused();
  await expect(page).toHaveURL(`${BASE}${LIST}`);
});
