// S10, Finances' refunds, against the contract's mock (spec §17, §19, §22, §24, §30; ux §20; studio §9; UX10; F12,
// F16; T1, T6, T7, T9, T13, T34, T38 to T41, T44, T54): the refunds to check, those going their way and those
// finished; one refund, with its sums, what happened and the one next step allowed; « Vérifier le statut », which
// asks the partner and claims nothing more than it said; « Relancer le remboursement », checked before it's sent
// and never made twice; « Suivi »; and who reads them.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  cut,
  dropAnswers,
  fact,
  menu,
  mock,
  plant,
  resetSeen,
  scripted,
  seenByApi,
  sentHtml,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const TOKEN = "mock-access-token-studio";
const LIST = "/finances/remboursements";
const HUILE = `${LIST}/ref_debby_huile`;
const KIT = `${LIST}/ref_ben_kit`;
const API = "/v1/studio/refunds";
const SIMULATION = "Simulation — aucun argent réel";
const REASON = "La cliente demande où en est son argent.";
const KEY = /^[0-9a-f-]{36}$/u;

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
const panel = (page: Page) => page.locator("#result-title");
const badge = (page: Page) => page.locator(".page-head .badge").first();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });
const follow = (page: Page) => page.getByRole("region", { name: "Suivi", exact: true });

/** What the pages don't need never reaches their HTML or their payload (T9, T13). */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await sentHtml(page);
  for (const id of ["br_", "zone_", "ord_", "usr_", "var_"]) expect(html, id).not.toContain(`"${id}`);
  expect(html).not.toMatch(/\+226|Debby|still_refundable/u);
}

test("S10 / À vérifier: what's wrong with each refund, the shop, the sum, since when and who follows it", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioRefunds: "example=web-refunds-first-page" });
  await page.goto(LIST);
  await expect(title(page)).toHaveText("Remboursements");
  await standsIn(page, "Finances", { tab: "Remboursements" });
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  await expect(page.getByText(/^Dernière actualisation · 5\s+décembre à 10\s+h$/u)).toBeVisible();
  expect(await sent(API)).toMatchObject([{ path: `${API}?to_check=true`, bearer: TOKEN }]);
  await expect(rows(page, "Remboursements à vérifier")).toHaveText([
    /^Pas de confirmation après 24 heures\s*K6RM-2XBT\s*Huile végétale.*6\s+000\s+F\s+CFA\s*3\s+décembre à 18\s+h\s*L’équipe Mon Bro\s*À revoir\s:\s5\s+décembre à 16\s+h\s*Ouvrir/su,
    /^Refusé par le partenaire\s*V3PC-7HYD\s*Kit solaire.*5\s+000\s+F\s+CFA\s*5\s+décembre à 7\s+h\s*Personne\s*Ouvrir/su,
  ]);
  await expect(page.getByRole("link", { name: "Ouvrir le remboursement K6RM-2XBT" })).toHaveAttribute("href", HUILE);
  await expect(
    page.getByRole("navigation", { name: "Pages de la liste" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  // No total of money anywhere (studio §9.1), and nothing said to be given back (T34).
  await expect(page.locator("main").getByText(/[Tt]otal|Remboursé/u)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S10-remboursements-a-verifier");
});

test("S10 / En cours et Terminés: every other refund is in one of the two, and each keeps its list on the way back", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioRefunds: "example=web-refunds-open", getStudioRefund: "example=in_progress" });
  await page.goto(LIST);
  const filter = page.locator(".filters-wide");
  await filter.getByRole("combobox", { name: "État" }).selectOption({ label: "En cours" });
  await filter.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=en-cours`);
  expect((await sent(API)).at(-1)?.path).toBe(`${API}?state=due&state=in_progress&state=to_verify`);
  await expect(rows(page, "Remboursements en cours")).toHaveText([
    /^Pas de confirmation après 24 heures.*Ben\s*À revoir\s:\s5\s+décembre à 16\s+h\s*Ouvrir/su,
    /^En cours\s*T4HL-9NPC\s*Ventilateur sur pied.*5\s+000\s+F\s+CFA.*Personne\s*Ouvrir/su,
    /^Attend que la boutique rende l’argent\s*N5GD-1VKY.*10\s+000\s+F\s+CFA.*Personne\s*Ouvrir/su,
  ]);
  await accessible(page);
  await shoot(page, "S10-remboursements-en-cours", ["390", "1280"]);
  await page.getByRole("link", { name: "Ouvrir le remboursement T4HL-9NPC" }).click();
  await expect(title(page)).toHaveText("Remboursement T4HL-9NPC");
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?etat=en-cours`);

  await mock(context, { listStudioRefunds: "example=web-refunds-over" });
  await page.goto(`${LIST}?etat=termines`);
  expect((await sent(API)).at(-1)?.path).toBe(`${API}?state=confirmed&state=cancelled`);
  const over = page.getByRole("table", { name: "Remboursements terminés" });
  await expect(over.getByRole("columnheader")).toHaveText([
    "État",
    "Remboursement",
    "Boutique",
    "Montant",
    "Terminé",
    "Action",
  ]);
  await expect(rows(page, "Remboursements terminés")).toHaveText([
    /^Remboursé\s*K6RM-2XBT.*6\s+000\s+F\s+CFA\s*5\s+décembre à 09:58\s*Ouvrir/su,
    /^Fermé, rien n’a été rendu\s*V3PC-7HYD.*5\s+000\s+F\s+CFA\s*5\s+décembre à 09:55\s*Ouvrir/su,
  ]);
  await accessible(page);
  await shoot(page, "S10-remboursements-termines", ["390", "1280"]);
});

test("S10 / none, an old page, one refused and no answer: each says its own thing", async ({ page, context }) => {
  await signedIn(context, { listStudioRefunds: "example=none" });
  for (const [etat, name, clears] of [
    ["", "Aucun remboursement à vérifier", 0],
    ["?etat=en-cours", "Aucun remboursement en cours", 1],
    ["?etat=termines", "Aucun remboursement terminé", 1],
  ] as const) {
    await page.goto(`${LIST}${etat}`);
    await expect(section(page, name)).toBeVisible();
    await expect(section(page, name).getByRole("link")).toHaveCount(clears);
    await expect(page.getByRole("table")).toHaveCount(0);
    await accessible(page);
  }
  await page.goto(LIST);
  await shoot(page, "S10-remboursements-aucun", ["390", "1280"]);

  await mock(context, { listStudioRefunds: "example=web-refunds-page-emptied" });
  await page.goto(`${LIST}?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(rows(page, "Remboursements à vérifier")).toHaveCount(2);

  await mock(context, { listStudioRefunds: "example=web-refunds-bad-cursor" });
  await page.goto(`${LIST}?etat=en-cours&curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=en-cours`);
  await mock(context, { listStudioRefunds: "code=502" });
  await page.goto(`${LIST}?etat=en-cours&curseur=page-2`);
  const alert = page.getByRole("alert", { name: "Remboursements indisponibles" });
  await expect(alert.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    `${LIST}?etat=en-cours&curseur=page-2`,
  );
  await accessible(page);
  await shoot(page, "S10-remboursements-indisponibles", ["390", "1280"]);
});

test("S10 / Remboursement: no confirmation after 24 hours, then the partner asked with a reason, and « Remboursé » on its word (UX10, F16)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioRefund: "example=web-refund-then-confirmed",
    reconcileStudioRefund: "example=confirmed",
  });
  await page.goto(HUILE);
  await expect(title(page)).toHaveText("Remboursement K6RM-2XBT");
  await expect(page).toHaveTitle(/^Remboursement /u);
  await standsIn(page, "Finances", { back: "Remboursements" });
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  await expect(section(page, "Pas de confirmation après 24 heures")).toHaveText(
    /L’acheteur a peut-être déjà reçu son argent\.$/su,
  );
  const its = section(page, "Ce remboursement");
  await expect(fact(its, "Montant")).toHaveText(/^6\s+000\s+F\s+CFA$/u);
  await expect(fact(its, "Dernière réponse du partenaire")).toHaveText(/^en attente · 4\s+décembre à 18\s+h$/u);
  await expect(its.getByText("Reçu par l’acheteur")).toHaveCount(0);
  const payment = section(page, "Le paiement d’origine");
  await expect(fact(payment, "Payé par l’acheteur, frais compris")).toHaveText(/^6\s+000\s+F\s+CFA$/u);
  await expect(fact(payment, "Reste à rendre")).toHaveText(/^6\s+000\s+F\s+CFA$/u);
  await expect(payment.getByRole("link", { name: "Ouvrir le paiement" })).toHaveAttribute(
    "href",
    "/finances/paiements/pay_debby_huile",
  );
  await expect(section(page, "Ce qui s’est passé").getByRole("listitem")).toHaveText([
    /^Remboursement créé/u,
    /^Demande envoyée au partenaire.*6\s+000\s+F\s+CFA$/su,
    /^Réponse du partenaire\s:\sen attente/u,
    /^Question posée au partenaire/u,
    /^Réponse du partenaire\s:\sen attente/u,
    /^Suivi par Mon Bro\s*Par l’équipe Mon Bro.*Le partenaire répond « en cours » depuis deux jours\.$/su,
  ]);
  await expect(fact(section(page, "Références"), "Chez le partenaire")).toContainText("SIM-REF-000214");
  // Another can't be made while this one's end isn't known (T41), and nothing says it's given back (T34).
  await expect(page.getByText("Relancer le remboursement")).toHaveCount(0);
  await expect(page.locator("main").getByText(/Remboursé|Confirmé/u)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S10-remboursement-en-retard");

  // Without a reason nothing leaves.
  await button(page, "Vérifier le statut").click();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(reason(page)).toBeFocused();
  expect(await sent(`${API}/ref_debby_huile/reconcile`, "POST")).toEqual([]);
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sconfirmé$/u);
  await expect(panel(page)).toBeFocused();
  expect(await sent(`${API}/ref_debby_huile/reconcile`, "POST")).toMatchObject([
    { bearer: TOKEN, body: { reason: REASON }, idempotencyKey: null },
  ]);
  await expect(badge(page)).toHaveText("Remboursé");
  await expect(fact(its, "Reçu par l’acheteur")).toHaveText(/^5\s+décembre à 09:58$/u);
  await expect(its.getByText("À rendre depuis")).toHaveCount(0);
  await expect(fact(payment, "Déjà remboursé")).toHaveText(/^6\s+000\s+F\s+CFA$/u);
  // Finished: nothing more to ask, to send or to follow.
  await expect(page.locator(".record-actions form")).toHaveCount(0);
  await expect(page.locator(".status.confirmed")).toHaveCount(1);
  await accessible(page);
  await shoot(page, "S10-remboursement-verifie");
});

test("S10 / Vérifier le statut: each answer says what it is, and nothing more", async ({ page, context }) => {
  const ask = async (choice: string) => {
    await mock(context, { getStudioRefund: "example=late", reconcileStudioRefund: choice });
    await reason(page).fill(REASON);
    await button(page, "Vérifier le statut").click();
    await expect(panel(page)).toBeFocused();
  };
  await signedIn(context, { getStudioRefund: "example=late" });
  await page.goto(HUILE);
  await ask("example=still_waiting");
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sen attente$/u);
  await expect(reason(page)).toHaveValue("");
  const saysNothingMoved = page.locator(".record-actions .status").last();
  await ask("example=web-refund-check-nothing-to-ask");
  await expect(saysNothingMoved).toContainText("Le résultat de ce remboursement est déjà connu");
  await expect(page.locator(".status.confirmed")).toHaveCount(0);
  await ask("example=web-refund-check-asked-recently");
  // Not asked: the reason is still there for the next press.
  await expect(reason(page)).toHaveValue(REASON);
  await ask("example=unreachable");
  await expect(panel(page)).toHaveText("Le partenaire ne répond pas");
  await expect(page.locator(".status.confirmed")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-prestataire-injoignable", ["390", "1280"]);
  await ask("code=502");
  await expect(panel(page)).toHaveText("Vérification non aboutie");
  await expect(page.getByText("On ne sait pas encore où en est ce remboursement.")).toBeVisible();
  await expect(reason(page)).toHaveValue(REASON);

  // Never had by the partner: the same one leaves once more, said once, and never that the buyer may have it (T41).
  const ONCE_MORE =
    "S’il ne l’a toujours pas, Mon Bro lui renvoie la même demande une dernière fois, au plus tôt une heure après l’envoi.";
  await mock(context, {
    getStudioRefund: "example=web-refund-then-not-received",
    reconcileStudioRefund: "example=web-refund-check-not-received",
  });
  await page.goto(HUILE);
  await expect(page.getByText("L’acheteur a peut-être déjà reçu son argent.")).toBeVisible();
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sdemande jamais reçue$/u);
  await expect(section(page, "Pas de confirmation après 24 heures")).toContainText(
    `Le partenaire dit n’avoir jamais reçu la demande.${ONCE_MORE}`,
  );
  await expect(page.getByText(ONCE_MORE)).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText("peut-être");
  await accessible(page);
  await shoot(page, "S10-remboursement-demande-jamais-recue", ["390"]);
  // Before a day has passed, nothing is wrong yet, and the page says what comes next all the same.
  await mock(context, {
    getStudioRefund: "example=web-refund-going-then-not-received",
    reconcileStudioRefund: "example=web-refund-check-going-not-received",
  });
  await page.goto(`${LIST}/ref_debby_ventilateur`);
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sdemande jamais reçue$/u);
  await expect(section(page, "Aucune trace chez le partenaire")).toHaveText(
    `Aucune trace chez le partenaire${ONCE_MORE}`,
  );
  await expect(badge(page)).toHaveText("En cours");
  await accessible(page);
  await shoot(page, "S10-remboursement-jamais-recu-repart", ["390", "1280"]);
  // It waits for its shop's money again: its page says so, as before it first left, and the answer says nothing more.
  await mock(context, {
    getStudioRefund: "example=web-refund-awaits-again",
    reconcileStudioRefund: "example=web-refund-check-awaits-again",
  });
  await page.goto(`${LIST}/ref_debby_ventilateur_2`);
  await expect(badge(page)).toHaveText("Attend que la boutique rende l’argent");
  await expect(section(page, "Pas encore parti")).toContainText(
    "Le remboursement part dès que le partenaire a tout récupéré.",
  );
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sdemande jamais reçue$/u);
  await expect(page.locator("main")).not.toContainText("Mon Bro ne lui renvoie rien");
  await expect(page.locator("main")).not.toContainText("deux jours");

  // The refund gone, or the role: nothing of it stays (T6, T7).
  await mock(context, { getStudioRefund: "example=late" });
  await page.goto(HUILE);
  await ask("example=web-refund-check-gone");
  await expect(panel(page)).toHaveText("Remboursement introuvable");
  await expect(title(page)).toHaveText("Remboursement");
  await expect(page.locator("main").getByText("K6RM-2XBT")).toHaveCount(0);
  await mock(context, { getStudioRefund: "example=late" });
  await page.goto(HUILE);
  await ask("example=web-refund-check-forbidden");
  await expect(page.locator("main").getByText("K6RM-2XBT")).toHaveCount(0);
  await expect(page.locator("main")).toContainText(/Référence\sreq_web_refund_forbidden/u);
  await accessible(page);
});

test("S10 / Remboursement: one the partner never had: what keeps it here, and where that shows; sent twice; then closed, never said to be refused, and made again by a person (T41)", async ({
  page,
  context,
}) => {
  const main = page.locator("main");
  const never = "Pas de confirmation après 24 heuresLe partenaire dit n’avoir jamais reçu la demande.";
  const noTrace = "Si les réponses et les relevés du partenaire n’en montrent aucune trace pendant deux jours";
  const closes = `${noTrace}, et si rien d’autre ne le retient, ce remboursement pourra être relancé ici.`;
  const closesOnceSettled = `${noTrace}, ce remboursement pourra être relancé ici, une fois ce point réglé.`;
  const late = section(page, "Pas de confirmation après 24 heures");
  await signedIn(context, { getStudioRefund: "example=web-refund-kept-not-received" });
  await page.goto(HUILE);
  await expect(late).toHaveText(
    `${never}Mon Bro ne lui renvoie rien pour le moment\u00a0: une autre réponse du partenaire reste à vérifier.Ouvrir le paiement${closesOnceSettled}`,
  );
  await expect(late.getByRole("link", { name: "Ouvrir le paiement" })).toHaveAttribute(
    "href",
    /^\/finances\/paiements\/pay_\w+$/u,
  );
  await expect(main).not.toContainText(/peut-être|refusé/iu);
  await accessible(page);
  await shoot(page, "S10-remboursement-jamais-recu-retenu", ["390", "1280"]);
  // The partner took the payment back since: no other will be made here.
  await mock(context, { getStudioRefund: "example=web-refund-kept-taken-back" });
  await page.goto(HUILE);
  await expect(late).toHaveText(`${never}Mon Bro ne lui renvoie rien\u00a0: il a déjà repris ce paiement.`);
  // Sent again and not asked since, it may have arrived: what the partner said before doesn't count.
  await mock(context, { getStudioRefund: "example=web-refund-sent-again" });
  await page.goto(HUILE);
  await expect(late).toHaveText("Pas de confirmation après 24 heuresL’acheteur a peut-être déjà reçu son argent.");
  await mock(context, { getStudioRefund: "example=web-refund-twice-not-received" });
  await page.goto(HUILE);
  await expect(late).toHaveText(
    `${never}La même demande est déjà partie deux fois\u00a0: Mon Bro ne la renvoie plus.${closes}`,
  );
  await expect(button(page, "Vérifier le statut")).toBeVisible();
  await expect(page.getByText("Relancer le remboursement")).toHaveCount(0);
  await expect(main).not.toContainText(/peut-être|refusé/iu);
  await accessible(page);
  await shoot(page, "S10-remboursement-jamais-recu-deux-fois", ["390", "1280"]);

  // The partner had told us of it: it left once, and may have reached the buyer.
  const lost = section(page, "Aucune trace chez le partenaire");
  const told = `Aucune trace chez le partenaireLe partenaire avait parlé de ce remboursement\u00a0: l’acheteur a peut-être reçu son argent.`;
  await mock(context, { getStudioRefund: "example=web-refund-told-of" });
  await page.goto(HUILE);
  await expect(lost).toHaveText(`${told}${closes}`);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(page.getByText("Relancer le remboursement")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-trace-perdue", ["390", "1280"]);
  // A line of the partner's statement may be it: it isn't closed before that's settled, and the page says so.
  await mock(context, { getStudioRefund: "example=web-refund-told-of-differs" });
  await page.goto(HUILE);
  await expect(lost).toHaveText(`${told}Une différence avec le partenaire reste aussi à régler.${closesOnceSettled}`);
  // The partner took the payment back since: nobody has anything to look into with it.
  await mock(context, { getStudioRefund: "example=web-refund-told-of-taken-back" });
  await page.goto(HUILE);
  await expect(lost).toHaveText(
    "Aucune trace chez le partenaireMon Bro ne lui renvoie rien\u00a0: il a déjà repris ce paiement.",
  );

  await mock(context, { getStudioRefund: "example=web-refund-never-had" });
  await page.goto(HUILE);
  await expect(section(page, "Aucune trace chez le partenaire")).toContainText(
    "L’acheteur n’a rien reçu de ce remboursement.",
  );
  await expect(page.getByText("Toujours aucune trace chez le partenaire après deux jours")).toBeVisible();
  await expect(button(page, "Vérifier le statut")).toHaveCount(0);
  await expect(main).not.toContainText(/peut-être|refusé/iu);
  await reason(page).fill("Aucune trace chez le partenaire.");
  await button(page, "Vérifier la décision").click();
  const form = page.getByRole("form", { name: "Relancer le remboursement" });
  await expect(fact(form, "Ce qui va se passer")).toHaveText(
    /^Un nouveau remboursement part vers le même acheteur\.\s*L’ancien remboursement est fermé\s:\sil n’a rien rendu\.$/u,
  );
  await expect(main).not.toContainText(/refusé/iu);
  await accessible(page);
  await shoot(page, "S10-remboursement-jamais-recu-ferme", ["390", "1280"]);
});

test("S10 / Remboursement: an answer nobody can read, or for another sum: the buyer may have it, and no other is offered", async ({
  page,
  context,
}) => {
  await signedIn(context);
  for (const [example, name, state] of [
    ["web-refund-unknown-status", "Réponse du partenaire incomprise", "S10-remboursement-incompris"],
    ["web-refund-mismatch", "Réponse qui ne correspond pas à la demande", "S10-remboursement-discordant"],
  ] as const) {
    await mock(context, { getStudioRefund: `example=${example}` });
    await page.goto(HUILE);
    await expect(section(page, name)).toContainText("L’acheteur a peut-être reçu son argent.");
    await expect(badge(page)).toHaveText("À vérifier");
    await expect(page.getByText("Relancer le remboursement")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(/a déjà confirmé|avait d’abord dit/u);
    await accessible(page);
    await shoot(page, state, ["390"]);
  }
  // Confirmed, then denied: how it had ended is said first, since « Remboursé » still stands above (F13).
  await mock(context, { getStudioRefund: "example=web-refund-denied" });
  await page.goto(HUILE);
  await expect(section(page, "Réponse qui ne correspond pas à la demande")).toHaveText(
    /Le partenaire a déjà confirmé ce remboursement\.\s*L’acheteur a peut-être reçu son argent\./u,
  );
  await expect(page.getByText("Relancer le remboursement")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-contredit", ["390", "1280"]);
});

test("S10 / Relancer: refused by the partner, another shown for a check, then made once though its answer was lost (F16, T41, T54)", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioRefund: "example=refused", relaunchStudioRefund: "wait=2, code=502" });
  await page.goto(KIT);
  await expect(section(page, "Refusé par le partenaire")).toContainText(
    "L’acheteur n’a rien reçu de ce remboursement.",
  );
  await expect(page.locator("main")).not.toContainText(/a déjà confirmé|avait d’abord dit/u);
  await expect(button(page, "Vérifier le statut")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-refuse");

  await button(page, "Vérifier la décision").click();
  await expect(reason(page)).toBeFocused();
  await reason(page).fill("Refusé, rien n’a été rendu.");
  await button(page, "Vérifier la décision").click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
  const form = page.getByRole("form", { name: "Relancer le remboursement" });
  await expect(fact(form, "Montant")).toHaveText(/^5\s+000\s+F\s+CFA$/u);
  await expect(fact(form, "Ce qui va se passer")).toHaveText(
    /^Un nouveau remboursement part vers le même acheteur\.\s*L’ancien remboursement est fermé\s:\sil n’a rien rendu\.$/u,
  );
  await expect(fact(form, "Motif")).toHaveText("Refusé, rien n’a été rendu.");
  await accessible(page);
  await shoot(page, "S10-remboursement-relance");
  // Back to its words, and to the check again.
  await button(page, "Modifier").click();
  await expect(reason(page)).toBeFocused();
  await expect(reason(page)).toHaveValue("Refusé, rien n’a été rendu.");
  await button(page, "Vérifier la décision").click();
  expect(await sent(`${API}/ref_ben_kit/relaunches`, "POST")).toEqual([]);

  // No answer: it may exist, and the same press can't make a second.
  await button(page, "Relancer le remboursement").click();
  await expect(button(page, "Envoi…")).toBeDisabled();
  await expect(panel(page)).toHaveText("Remboursement peut-être relancé");
  await expect(panel(page)).toBeFocused();
  await expect(page.getByText(/Rien n’a été (?:envoyé|modifié|enregistré)/u)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-relance-incertaine", ["390", "1280"]);
  await mock(context, { getStudioRefund: "example=web-refund-replaced", relaunchStudioRefund: "example=made" });
  await button(page, "Relancer le remboursement").click();
  await expect(panel(page)).toHaveText("Nouveau remboursement créé");
  const calls = await sent(`${API}/ref_ben_kit/relaunches`, "POST");
  expect(calls).toHaveLength(2);
  expect(calls[0]).toMatchObject({ body: { reason: "Refusé, rien n’a été rendu." }, ifMatch: '"2"' });
  expect(calls[0]?.idempotencyKey).toMatch(KEY);
  expect(calls[1]?.idempotencyKey).toBe(calls[0]?.idempotencyKey);
  await expect(
    page.locator(".record-actions").getByRole("link", { name: "Ouvrir le nouveau remboursement" }),
  ).toHaveCount(1);
  await expect(badge(page)).toHaveText("Fermé, rien n’a été rendu");
  await expect(button(page, "Vérifier la décision")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-relance-faite", ["390", "1280"]);

  // The new one leads back to the one it replaces.
  await mock(context, { getStudioRefund: "example=web-refund-again" });
  await page.getByRole("link", { name: "Ouvrir le nouveau remboursement" }).click();
  await expect(title(page)).toHaveText("Remboursement E9LK-5RWB");
  await expect(badge(page)).toHaveText("Pas encore envoyé");
  await expect(page.getByRole("link", { name: "Ouvrir le remboursement qu’il remplace" })).toHaveAttribute("href", KIT);
  await expect(panel(page)).toHaveCount(0);
  await shoot(page, "S10-remboursement-nouveau", ["390"]);
});

test("S10 / Relancer / cut on its way, then changed meanwhile: sent again under one key, and nothing claimed", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioRefund: "example=refused", relaunchStudioRefund: "example=made" });
  await page.goto(KIT);
  await scripted(page, "main form");
  await reason(page).fill("Refusé.");
  await button(page, "Vérifier la décision").click();
  await dropAnswers(page, { arrived: true });
  await button(page, "Relancer le remboursement").click();
  await expect(cut(page)).toBeVisible();
  await mock(context, {
    getStudioRefund: "example=web-refund-replaced",
    relaunchStudioRefund: "example=web-refund-relaunch-changed",
  });
  await cut(page).getByRole("button", { name: "Renvoyer" }).click();
  await expect(panel(page)).toHaveText("Ce remboursement a changé");
  await expect(page.locator(".record-actions")).toContainText("Cet envoi n’a rien changé.");
  // Refused under the same key, the first made none either (src/command.ts): nothing is left in doubt.
  await expect(page.locator(".record-actions")).not.toContainText("peut-être");
  const calls = await sent(`${API}/ref_ben_kit/relaunches`, "POST");
  expect(calls).toHaveLength(2);
  expect(calls[1]?.idempotencyKey).toBe(calls[0]?.idempotencyKey);
  // The refund read again says what took its place.
  await expect(section(page, "Remplacé par un autre remboursement")).toBeVisible();
  await accessible(page);
});

test("S10 / Remboursement: refused, but its payment is to be looked at first; waiting for the shop's money; closed", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioRefund: "example=web-refund-refused-stuck" });
  await page.goto(KIT);
  await expect(section(page, "Refusé par le partenaire")).toContainText(
    "On ne peut pas le relancer pour le moment\u00a0: une réponse du partenaire reste à vérifier. Revenez dans quelques minutes. Si rien n’a changé, regardez le paiement et ses remboursements.",
  );
  await expect(
    section(page, "Refusé par le partenaire").getByRole("link", { name: "Ouvrir le paiement" }),
  ).toHaveAttribute("href", "/finances/paiements/pay_ben_kit");
  await expect(page.getByRole("link", { name: /^Dossier de l’acheteur en cours\s: C7JY-4RTP$/u })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_ben_kit",
  );
  // Not made again now, but asked about: the one next step the API offers.
  await expect(button(page, "Vérifier la décision")).toHaveCount(0);
  await expect(button(page, "Vérifier le statut")).toBeVisible();
  await accessible(page);
  await shoot(page, "S10-remboursement-refuse-bloque", ["390"]);

  await mock(context, { getStudioRefund: "example=awaiting_recovery" });
  await page.goto(`${LIST}/ref_debby_ventilateur_2`);
  await expect(badge(page)).toHaveText("Attend que la boutique rende l’argent");
  await expect(section(page, "Pas encore parti")).toContainText(
    "Le remboursement part dès que le partenaire a tout récupéré.",
  );
  await expect(page.locator(".record-actions form")).toHaveCount(0);
  await expect(fact(section(page, "Ce remboursement"), "Raison")).toHaveText("Dossier décidé pour l’acheteur");
  await accessible(page);
  await shoot(page, "S10-remboursement-attend-boutique", ["390", "1280"]);

  await mock(context, { getStudioRefund: "example=web-refund-replaced" });
  await page.goto(KIT);
  await expect(
    section(page, "Remplacé par un autre remboursement").getByRole("link", { name: "Ouvrir le nouveau remboursement" }),
  ).toHaveAttribute("href", `${LIST}/ref_ben_kit_2`);
  await expect(follow(page)).toHaveCount(0);
  await shoot(page, "S10-remboursement-remplace", ["390"]);

  // The partner took the payment back first: nothing is owed twice, and the page says why nothing left.
  await mock(context, { getStudioRefund: "example=web-refund-taken-back" });
  await page.goto(KIT);
  await expect(badge(page)).toHaveText("Fermé, rien n’a été rendu");
  await expect(section(page, "Plus rien à rendre")).toContainText("Mon Bro ne doit plus cet argent.");
  await expect(fact(section(page, "Le paiement d’origine"), "Repris par le partenaire")).toHaveText(
    /^5\s+000\s+F\s+CFA$/u,
  );
  await expect(page.getByText("À rendre depuis")).toHaveCount(0);
  await expect(page.locator(".record-actions form")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-paiement-repris", ["390", "1280"]);

  // Late, and it never left: the buyer can't have it, and there's nothing to ask the partner.
  await mock(context, { getStudioRefund: "example=web-refund-unsent" });
  await page.goto(`${LIST}/ref_ben_kit_2`);
  await expect(section(page, "Pas encore envoyé après 24 heures")).toContainText(
    /L’acheteur attend toujours son argent\.\s*L’envoi au partenaire est automatique et ne se lance pas d’ici\.\s*Si le problème continue/u,
  );
  await expect(page.locator("main").getByText("peut-être")).toHaveCount(0);
  await expect(button(page, "Vérifier le statut")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-jamais-envoye", ["390", "1280"]);
});

test("S10 / Remboursement: one that waits for a difference with the partner says so, before and after a day, and refused (F13)", async ({
  page,
  context,
}) => {
  const why = "Pour cet achat, le partenaire a peut-être moins d’argent que ce que Mon Bro a noté.";
  const waits = "Le remboursement ne peut pas partir avant que cette différence soit réglée. L’envoi est automatique.";
  const difference = page.getByRole("link", { name: /^Différence avec le partenaire à régler\s: K2DP-8XHT$/u });
  await signedIn(context, { getStudioRefund: "example=web-refund-held" });
  await page.goto(`${LIST}/ref_ben_kit_2`);
  await expect(section(page, "Pas encore parti")).toHaveText(`Pas encore parti${why}${waits}`);
  await expect(difference).toHaveAttribute("href", "/finances/differences/dif_ventilateur");
  await accessible(page);
  await shoot(page, "S10-remboursement-attend-difference");

  // A day later, nobody is sent to an administrator: what it waits for is known.
  await mock(context, { getStudioRefund: "example=web-refund-held-late" });
  await page.reload();
  await expect(section(page, "Pas encore envoyé après 24 heures")).toHaveText(
    `Pas encore envoyé après 24 heuresL’acheteur attend toujours son argent.${why}${waits}`,
  );
  await expect(difference).toBeVisible();
  await expect(follow(page)).toBeVisible();
  await accessible(page);
  await shoot(page, "S10-remboursement-attend-difference-en-retard", ["390"]);

  // The partner never had it: it isn't sent again meanwhile, and nothing says that it is.
  await mock(context, { getStudioRefund: "example=web-refund-held-not-received" });
  await page.goto(`${LIST}/ref_debby_huile`);
  await expect(section(page, "Pas de confirmation après 24 heures")).toHaveText(
    "Pas de confirmation après 24 heuresLe partenaire dit n’avoir jamais reçu la demande.Mon Bro ne lui renvoie rien pour le moment\u00a0: une différence avec le partenaire reste à régler.Si les réponses et les relevés du partenaire n’en montrent aucune trace pendant deux jours, ce remboursement pourra être relancé ici, une fois ce point réglé.",
  );
  await expect(difference).toBeVisible();

  // It waits for the shop's money too: the difference comes first, and it isn't said to leave with that money.
  await mock(context, { getStudioRefund: "example=web-refund-held-shop" });
  await page.goto(`${LIST}/ref_debby_ventilateur_2`);
  await expect(badge(page)).toHaveText("Attend que la boutique rende l’argent");
  await expect(section(page, "Pas encore parti")).toHaveText(`Pas encore parti${why}${waits}`);

  // Refused, no other is made meanwhile, and it isn't about a few minutes.
  await mock(context, { getStudioRefund: "example=web-refund-held-refused" });
  await page.goto(KIT);
  await expect(section(page, "Refusé par le partenaire")).toHaveText(
    `Refusé par le partenaireL’acheteur n’a rien reçu de ce remboursement.${why}On ne peut pas le relancer avant que cette différence soit réglée.`,
  );
  await expect(difference).toBeVisible();
  await expect(button(page, "Vérifier la décision")).toHaveCount(0);
  await expect(button(page, "Vérifier le statut")).toBeVisible();
  await accessible(page);
  await shoot(page, "S10-remboursement-refuse-difference", ["390"]);

  // Settled, it may be made again.
  await mock(context, { getStudioRefund: "example=web-refund-held-over" });
  await page.reload();
  await expect(page.getByRole("link", { name: /^Différence avec le partenaire réglée\s: K2DP-8XHT$/u })).toBeVisible();
  await expect(page.locator("main").getByText(why)).toHaveCount(0);
  await expect(button(page, "Vérifier la décision")).toBeVisible();
});

test("S10 / two forms in doubt at once: each send without an answer is named, and what's typed in one outlives the other (T54)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioRefund: "example=refused",
    relaunchStudioRefund: "code=502",
    followStudioRefund: "code=502",
  });
  await page.goto(KIT);
  await reason(page).fill("Refusé.");
  await button(page, "Vérifier la décision").click();
  await button(page, "Relancer le remboursement").click();
  await expect(panel(page)).toHaveText("Remboursement peut-être relancé");
  await follow(page).getByText("Suivre ce remboursement").click();
  await follow(page)
    .getByRole("radio", { name: /^Demain/u })
    .check();
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Suivi peut-être enregistré");
  const actions = page.locator(".record-actions");
  const maybeRelaunched = "un nouveau remboursement existe peut-être déjà";
  await expect(actions).toContainText(maybeRelaunched);
  await expect(actions).not.toContainText("votre suivi a peut-être été enregistré");
  await expect(reason(page)).toHaveValue("Refusé.");
  await accessible(page);
  await shoot(page, "S10-remboursement-deux-doutes", ["390"]);
  // The new refund checked again: the follow-up is named as what it is.
  await button(page, "Vérifier la décision").click();
  await expect(actions).toContainText("votre suivi a peut-être été enregistré");
  await expect(actions).toContainText(maybeRelaunched);
  await button(page, "Modifier").click();
  // The follow-up recorded: its own doubt ends, the reason typed for the new refund stays.
  await mock(context, { getStudioRefund: "example=refused", followStudioRefund: "example=web-refund-followed" });
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Suivi enregistré");
  await expect(actions).not.toContainText("votre suivi a peut-être été enregistré");
  await expect(actions).toContainText(maybeRelaunched);
  await expect(reason(page)).toHaveValue("Refusé.");
  await expect(button(page, "Enregistrer le suivi")).toBeHidden();
});

test("S10 / Relancer / changed by someone else, or no longer allowed: nothing false is said of this send or of the other", async ({
  page,
  context,
}) => {
  const press = async (read: string, refusal: string) => {
    await mock(context, { getStudioRefund: read, relaunchStudioRefund: refusal });
    await page.goto(KIT);
    await reason(page).fill("Refusé.");
    await button(page, "Vérifier la décision").click();
    await button(page, "Relancer le remboursement").click();
    await expect(panel(page)).toBeFocused();
  };
  await signedIn(context);
  // Someone relaunched it meanwhile: this send did nothing, which isn't that nothing was sent.
  await press("example=web-refund-then-replaced", "example=web-refund-relaunch-changed");
  await expect(panel(page)).toHaveText("Ce remboursement a changé");
  const actions = page.locator(".record-actions");
  await expect(actions).toContainText("Cet envoi n’a rien changé.");
  await expect(actions).not.toContainText("peut-être");
  await expect(section(page, "Remplacé par un autre remboursement")).toBeVisible();
  await expect(button(page, "Vérifier la décision")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S10-remboursement-relance-changee", ["390", "1280"]);
  await press("example=refused", "example=web-refund-relaunch-state");
  await expect(panel(page)).toHaveText("Relance non envoyée");
  await expect(actions).toContainText("Aucun autre remboursement n’a été créé par cet envoi.");
  await accessible(page);
});

test("S10 / Suivi: who follows it and when they look again, among four dates on the API's clock (T1)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioRefund: "example=web-refund-then-followed",
    followStudioRefund: "example=web-refund-followed",
  });
  await page.goto(HUILE);
  await expect(fact(follow(page), "Suivi par")).toHaveText("L’équipe Mon Bro");
  await expect(fact(follow(page), "À revoir")).toHaveText(/^5\s+décembre à 16\s+h$/u);
  await reason(page).fill(REASON);
  await follow(page).getByText("Changer le suivi").click();
  await expect(follow(page).locator("label.choice")).toHaveText([
    /^Dans 4 heures\s*5\s+décembre à 14\s+h$/u,
    /^Demain\s*6\s+décembre à 9\s+h$/u,
    /^Dans 2 jours\s*7\s+décembre à 9\s+h$/u,
    /^Dans une semaine\s*12\s+décembre à 9\s+h$/u,
  ]);
  await button(page, "Enregistrer le suivi").click();
  await expect(page.getByText("Choisissez une date.")).toBeVisible();
  await expect(follow(page).getByRole("group", { name: "Quand le revoir" })).toHaveAccessibleDescription(
    "Choisissez une date.",
  );
  await expect(follow(page).getByRole("radio").first()).toBeFocused();
  await accessible(page);
  await shoot(page, "S10-remboursement-suivi");
  await follow(page)
    .getByRole("radio", { name: /^Demain/u })
    .check();
  await follow(page).getByRole("textbox", { name: "Note (facultative)" }).fill("Le partenaire rappelle demain.");
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Suivi enregistré");
  await expect(panel(page)).toBeFocused();
  expect(await sent(`${API}/ref_debby_huile/follow-ups`, "POST")).toMatchObject([
    {
      body: { next_check_at: "2026-12-06T09:00:00.000Z", note: "Le partenaire rappelle demain." },
      ifMatch: '"3"',
      idempotencyKey: null,
    },
  ]);
  await expect(fact(follow(page), "Suivi par")).toHaveText("Ben");
  await expect(fact(follow(page), "À revoir")).toHaveText(/^6\s+décembre à 9\s+h$/u);
  await expect(button(page, "Enregistrer le suivi")).toBeHidden();
  // The refund moved on to its next version: what was typed for another form is still there.
  await expect(reason(page)).toHaveValue(REASON);
  await accessible(page);
  await shoot(page, "S10-remboursement-suivi-enregistre", ["390"]);
});

test("S10 / Suivi / no answer, then changed, then a date past: what was typed stays, and nothing false is said", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioRefund: "example=refused", followStudioRefund: "code=502" });
  await page.goto(KIT);
  await follow(page).getByText("Suivre ce remboursement").click();
  await follow(page)
    .getByRole("radio", { name: /^Dans 2 jours/u })
    .check();
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Suivi peut-être enregistré");
  await expect(follow(page).getByRole("radio", { name: /^Dans 2 jours/u })).toBeChecked();
  await mock(context, { getStudioRefund: "example=refused", followStudioRefund: "example=web-refund-follow-changed" });
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Ce remboursement a changé");
  await expect(page.getByText("Votre envoi précédent a peut-être été enregistré.")).toBeVisible();
  await expect(page.getByText("Cet envoi n’a rien changé.")).toHaveCount(0);
  await accessible(page);
  await mock(context, { getStudioRefund: "example=refused", followStudioRefund: "example=web-refund-follow-past" });
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Suivi non enregistré");
  await expect(page.getByText("Cette date est déjà passée. Choisissez de nouveau.")).toBeVisible();
  await shoot(page, "S10-remboursement-suivi-date-passee", ["390"]);
});

test("S10 / introuvable et indisponible: a missing one, one that can't be read, and an id Studio wouldn't write", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioRefund: "example=web-refund-missing" });
  await page.goto(`${LIST}/ref_inconnu`);
  await expect(title(page)).toHaveText("Remboursement introuvable");
  await standsIn(page, "Finances", { back: "Remboursements" });
  await accessible(page);
  await shoot(page, "S10-remboursement-introuvable", ["390"]);
  await resetSeen();
  await page.goto(`${LIST}/ref%20inconnu`);
  await expect(title(page)).toHaveText("Remboursement introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith(API))).toEqual([]);
  await mock(context, { getStudioRefund: "code=502" });
  await page.goto(`${HUILE}?etat=en-cours`);
  const alert = page.getByRole("alert", { name: "Remboursement indisponible" });
  await expect(alert.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${HUILE}?etat=en-cours`);
  await accessible(page);
  await shoot(page, "S10-remboursement-indisponible", ["390"]);
});

test("S10 is finance's and admin's: support is refused at its addresses, and finance reads them (T6)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    listStudioRefunds: "code=403, example=FORBIDDEN",
    getStudioRefund: "code=403, example=FORBIDDEN",
  });
  for (const path of [LIST, HUILE]) {
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
    await expect(section(page, "Cet écran demande le rôle Administration ou Finances.")).toBeVisible();
    await expect(menu(page).getByRole("link", { name: "Finances" })).toHaveCount(0);
  }
  await accessible(page);
  await shoot(page, "S10-remboursements-refuses", ["390"]);
  await signedIn(context, { getStudioOverview: "example=web-finance", listStudioRefunds: "example=to_check" });
  await page.goto(LIST);
  await expect(rows(page, "Remboursements à vérifier")).toHaveCount(2);
});
