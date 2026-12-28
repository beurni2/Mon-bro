// S12, Finances' statements and differences, against the contract's mock (spec §15 to §17, §19; ux §20; studio §9; F13;
// FQ127; T1, T6, T7, T9, T13, T14, T34, T38, T40, T44, T54): the partner's statements, one a day, with the days that
// miss theirs; one day, both sides next to each other; the differences to settle and the settled ones; one difference,
// the money it holds and no other's; « Vérifier le statut », which claims nothing; « Suivi »; and a proof attached.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  fact,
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
import { storage } from "./storage.ts";

const TOKEN = "mock-access-token-studio";
const STATEMENTS = "/finances/releves";
const DAY = `${STATEMENTS}/stm_1207`;
const LIST = "/finances/differences";
/** A refund that left with more than Mon Bro's accounts have. */
const FAN = `${LIST}/dif_ventilateur`;
/** A payout the partner's statement doesn't have. */
const PAYOUT = `${LIST}/dif_versement`;
const RICE = `${LIST}/dif_riz`;
const DAYS_API = "/v1/studio/statements";
const API = "/v1/studio/differences";
const SIMULATION = "Simulation — aucun argent réel";
const REASON = "Le relevé du 7 décembre ne donne pas la même somme.";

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
const standing = (page: Page) => page.locator(".record-actions .status").first();
const badge = (page: Page) => page.locator(".page-head .badge").first();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });
const follow = (page: Page) => page.getByRole("region", { name: "Suivi", exact: true });

/** What the pages don't need never reaches their HTML or their payload (T9, T13), nor the partner's file (T56). */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await sentHtml(page);
  for (const id of ["zone_", "br_", "mer_", "ord_", "usr_", "cor_", "upl_"]) expect(html, id).not.toContain(`"${id}`);
  expect(html).not.toMatch(/\+226\s?\d|\.csv|give_back|options/u);
}

test("S12 / Relevés: each day compared, what it came to, and the day whose statement is missing", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioStatements: "example=some" });
  await page.goto(STATEMENTS);
  await expect(title(page)).toHaveText("Relevés du partenaire");
  await standsIn(page, "Finances", { tab: "Relevés" });
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  await expect(page.getByText(/^Dernière actualisation · 8\s+décembre à 10\s+h$/u)).toBeVisible();
  expect(await sent(DAYS_API)).toMatchObject([{ path: DAYS_API, bearer: TOKEN }]);
  await expect(page.locator(".status")).toHaveCount(1);
  await expect(page.locator(".status")).toHaveText(
    /^Un relevé manque\s: 5\s+décembre\s2026\s*Mon Bro le redemande au partenaire automatiquement\.$/u,
  );
  await expect(rows(page, "Relevés, un par jour")).toHaveText([
    /^7\s+décembre\s2026\s*1 différence à régler\s*14\s*8\s+décembre à 05:50\s*Ouvrir/su,
    /^6\s+décembre\s2026\s*Tout concorde\s*9\s*7\s+décembre à 05:50\s*Ouvrir/su,
    /^4\s+décembre\s2026\s*Tout concorde\s*11\s*5\s+décembre à 05:50\s*Ouvrir/su,
  ]);
  await expect(page.getByRole("link", { name: "Page suivante" })).toHaveAttribute(
    "href",
    `${STATEMENTS}?curseur=c3RtXzEyMDQ`,
  );
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-releves");
  await page.getByRole("link", { name: /^Ouvrir le relevé du 7/u }).click();
  await expect(title(page)).toHaveText(/^Relevé du 7\s+décembre\s2026$/u);
});

test("S12 / Relevés: none yet, many days missing, a page that emptied, and a list that can't be read", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioStatements: "example=none" });
  await page.goto(STATEMENTS);
  await expect(page.getByText("Aucun relevé pour le moment")).toBeVisible();
  await expect(page.locator(".status")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S12-releves-aucun", ["390", "1280"]);

  await mock(context, { listStudioStatements: "example=web-statements-many-missing" });
  await page.goto(STATEMENTS);
  const missing = page.locator(".status");
  await expect(missing).toContainText("9 relevés manquent");
  await expect(missing.getByRole("listitem")).toHaveCount(8);
  await expect(missing.getByRole("listitem").last()).toHaveText("et 2 autres");
  await accessible(page);
  await shoot(page, "S12-releves-manquants", ["390", "1280"]);

  // One that came and can't be read says why, and what to ask of the partner.
  await mock(context, { listStudioStatements: "example=unread" });
  await page.reload();
  await expect(missing).toHaveText(
    /^Le relevé du 5\s+décembre\s2026 ne peut pas être lu\s*Il est daté d’un autre jour, ou une de ses lignes l’est\.\s*Demandez au partenaire de le corriger\.\s*Mon Bro le redemande au partenaire automatiquement\.$/u,
  );
  await accessible(page);
  await shoot(page, "S12-releve-illisible");
  await mock(context, { listStudioStatements: "example=web-statements-some-unread" });
  await page.reload();
  await expect(missing.getByRole("listitem").first()).toHaveText(
    /^5\s+décembre\s2026\s*Ses soldes manquent ou ne vont pas avec ses lignes\.$/u,
  );
  await expect(missing.getByRole("listitem").last()).toHaveText(/^3\s+décembre\s2026$/u);
  await expect(missing).toContainText("Demandez au partenaire de corriger ceux qui ne peuvent pas être lus.");
  await shoot(page, "S12-releves-illisibles");

  // One more than seven is named, never counted alone.
  await mock(context, { listStudioStatements: "example=web-statements-eight-missing" });
  await page.goto(STATEMENTS);
  await expect(missing.getByRole("listitem")).toHaveCount(8);
  await expect(missing.getByRole("listitem").last()).toHaveText(/^28\s+novembre\s2026$/u);

  await mock(context, { listStudioStatements: "example=web-statements-page-emptied" });
  await page.goto(`${STATEMENTS}?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${STATEMENTS}`);
  await mock(context, { listStudioStatements: "example=web-statements-bad-cursor" });
  await resetSeen();
  await page.goto(`${STATEMENTS}?curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${STATEMENTS}`);

  await mock(context, { listStudioStatements: "code=502" });
  await page.goto(`${STATEMENTS}?curseur=page-2`);
  const alert = page.getByRole("alert", { name: "Relevés indisponibles" });
  await expect(alert.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${STATEMENTS}?curseur=page-2`);
  await accessible(page);
  await shoot(page, "S12-releves-indisponibles", ["390"]);
});

test("S12 / Relevé: both sides of a day as they were compared, and what it showed that differs", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioStatement: "example=differs",
    listStudioDifferences: "example=web-differences-of-day",
  });
  await page.goto(`${DAY}?curseur=page-2`);
  await expect(title(page)).toHaveText(/^Relevé du 7\s+décembre\s2026$/u);
  await standsIn(page, "Finances", { back: "Relevés" });
  await expect(wayBack(page)).toHaveAttribute("href", `${STATEMENTS}?curseur=page-2`);
  await expect(badge(page)).toHaveText("1 différence à régler");
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  expect(await sent(API)).toMatchObject([{ path: `${API}?statement_id=stm_1207&limit=100`, bearer: TOKEN }]);
  await expect(rows(page, "Différences de ce jour")).toHaveText([
    /^Montants différents\s*Remboursement à un acheteur\s*K2DP-8XHT\s*5\s+000\s+F\s+CFA\s*5\s+500\s+F\s+CFA\s*Ouvrir/su,
  ]);
  await expect(rows(page, "Les comptes du jour")).toHaveText([
    /^Au début du jour\s*612\s+000\s+F\s+CFA\s*612\s+000\s+F\s+CFA$/su,
    /^Argent entré\s*96\s+000\s+F\s+CFA\s*96\s+000\s+F\s+CFA$/su,
    /^Argent sorti\s*130\s+000\s+F\s+CFA\s*130\s+500\s+F\s+CFA$/su,
    /^À la fin du jour\s*578\s+000\s+F\s+CFA\s*577\s+500\s+F\s+CFA$/su,
  ]);
  const sums = section(page, "Les comptes du jour");
  await expect(fact(sums, "Différence à la fin du jour")).toHaveText(/^500\s+F\s+CFA$/u);
  await expect(fact(sums, "Mouvements du partenaire")).toHaveText("14");
  await expect(fact(sums, "Identiques chez nous")).toHaveText("13");
  await expect(sums.getByText("À remettre chez le partenaire, en tout")).toHaveCount(0);
  await expect(sums.getByText("Différence au début du jour")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-releve");
  await page.getByRole("link", { name: "Ouvrir la différence K2DP-8XHT" }).click();
  await expect(title(page)).toHaveText("Différence K2DP-8XHT");
});

test("S12 / Relevé: a day that agrees, with a correction and what's to put back; one being compared; one settled", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioStatement: "example=agrees" });
  await page.goto(`${STATEMENTS}/stm_1208`);
  await expect(badge(page)).toHaveText("Tout concorde");
  const sums = section(page, "Les comptes du jour");
  await expect(rows(page, "Les comptes du jour").nth(3)).toHaveText(
    /^Corrections\s*\u2212500\s+F\s+CFA\s*0\s+F\s+CFA$/su,
  );
  await expect(fact(sums, "À remettre chez le partenaire, en tout")).toHaveText(
    /^500\s+F\s+CFA\s*Les frais et les pertes approuvés jusqu’au 8\s+décembre\s2026, moins ce que Mon Bro a déjà remis\. Un acheteur ou une boutique ne les paie jamais\.$/su,
  );
  // What was apart at the start came from the day before, and this day's correction ended it.
  await expect(fact(sums, "Différence au début du jour")).toHaveText(
    /^500\s+F\s+CFA\s*Elle vient des jours d’avant\.$/su,
  );
  await expect(sums.getByText("Différence à la fin du jour")).toHaveCount(0);
  await expect(link(page, "Voir les différences")).toHaveCount(0);
  await expect(section(page, "Différences de ce jour")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S12-releve-concorde", ["390", "1280"]);
  // Still apart at its end, though the day itself agrees: said, with the way to what's left to settle.
  await mock(context, { getStudioStatement: "example=web-statement-left-by-before" });
  await page.reload();
  await expect(badge(page)).toHaveText("Tout concorde");
  await expect(fact(sums, "Différence au début du jour")).toContainText("Elle vient des jours d’avant.");
  await expect(fact(sums, "Différence à la fin du jour")).toHaveText(/^500\s+F\s+CFA$/u);
  await expect(link(page, "Voir les différences")).toHaveAttribute("href", LIST);
  await accessible(page);
  await shoot(page, "S12-releve-difference-d-avant", ["390", "1280"]);
  // A movement the two count on different days: said, since nothing of this day explains it.
  await mock(context, { getStudioStatement: "example=web-statement-other-day" });
  await page.reload();
  await expect(badge(page)).toHaveText("Tout concorde");
  await expect(fact(sums, "Différence à la fin du jour")).toHaveText(
    /^300\s+F\s+CFA\s*Un même mouvement ne compte pas le même jour chez nous et chez le partenaire\.$/su,
  );
  await expect(link(page, "Voir les différences")).toHaveAttribute("href", LIST);
  await accessible(page);
  await shoot(page, "S12-releve-mouvement-autre-jour", ["390", "1280"]);
  // The same with nothing left by the days before: there's no difference to go to.
  await mock(context, { getStudioStatement: "example=web-statement-learned-late" });
  await page.reload();
  await expect(fact(sums, "Différence à la fin du jour")).toHaveText(
    /^10\s+000\s+F\s+CFA\s*Un même mouvement ne compte pas le même jour/su,
  );
  await expect(link(page, "Voir les différences")).toHaveCount(0);
  await mock(context, { getStudioStatement: "example=checking" });
  await page.reload();
  await expect(badge(page)).toHaveText("Comparaison en cours");
  await expect(sums.getByText("Identiques chez nous")).toHaveCount(0);
  await shoot(page, "S12-releve-en-cours", ["390"]);
  await mock(context, { getStudioStatement: "example=web-statement-checking-gap" });
  await page.reload();
  await expect(badge(page)).toHaveText("Comparaison en cours");
  await expect(fact(sums, "Différence au début du jour")).toContainText("Elle vient des jours d’avant.");
  await expect(fact(sums, "Différence à la fin du jour")).toHaveCount(0);
  await expect(link(page, "Voir les différences")).toHaveCount(0);
  await mock(context, {
    getStudioStatement: "example=settled",
    listStudioDifferences: "example=web-differences-of-day-settled",
  });
  await page.goto(DAY);
  await expect(badge(page)).toHaveText("Différences réglées");
  await expect(rows(page, "Différences de ce jour")).toHaveText([/K2DP-8XHT\s*Réglée/su]);
  await expect(link(page, "Voir les différences")).toHaveCount(0);
  await shoot(page, "S12-releve-regle", ["390"]);

  // Its differences can't be read: the day still is, and the way to them all.
  await mock(context, { getStudioStatement: "example=differs", listStudioDifferences: "code=502" });
  await page.reload();
  await expect(page.getByText("Les différences de ce jour ne peuvent pas être lues pour le moment.")).toBeVisible();
  await expect(link(page, "Voir toutes les différences")).toHaveAttribute("href", LIST);
  await mock(context, { getStudioStatement: "example=settled", listStudioDifferences: "code=502" });
  await page.reload();
  await expect(link(page, "Voir toutes les différences")).toHaveAttribute("href", `${LIST}?etat=reglees`);
  await expect(rows(page, "Les comptes du jour")).toHaveCount(4);
  await accessible(page);

  await mock(context, { getStudioStatement: "example=web-statement-missing" });
  await page.reload();
  await expect(title(page)).toHaveText("Relevé introuvable");
  await mock(context, { getStudioStatement: "code=502" });
  await page.goto(`${DAY}?curseur=page-2`);
  await expect(
    page.getByRole("alert", { name: "Relevé indisponible" }).getByRole("link", { name: "Réessayer" }),
  ).toHaveAttribute("href", `${DAY}?curseur=page-2`);
});

test("S12 / Relevé: a day that began with less than the one before had ended with, which no line says", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioStatement: "example=off_statement",
    listStudioDifferences: "example=web-differences-of-day-no-line",
    getStudioDifference: "example=off_statement",
  });
  await page.goto(`${STATEMENTS}/stm_1209`);
  await expect(title(page)).toHaveText(/^Relevé du 9\s+décembre\s2026$/u);
  await expect(badge(page)).toHaveText("1 différence à régler");
  await expect(rows(page, "Différences de ce jour")).toHaveText([
    /^Chez le partenaire seulement\s*Argent sorti, absent des relevés\s*T6KH-3WPM\s*Rien\s*1\s+200\s+F\s+CFA\s*Ouvrir/su,
  ]);
  const sums = section(page, "Les comptes du jour");
  await expect(rows(page, "Les comptes du jour").first()).toHaveText(
    /^Au début du jour\s*571\s+500\s+F\s+CFA\s*570\s+300\s+F\s+CFA$/su,
  );
  await expect(fact(sums, "Mouvements du partenaire")).toHaveText("4");
  await expect(fact(sums, "Identiques chez nous")).toHaveText("4");
  // It's this very day's, so it isn't said to come from the days before.
  await expect(fact(sums, "Différence au début du jour")).toHaveText(/^1\s+200\s+F\s+CFA$/u);
  await expect(fact(sums, "Différence à la fin du jour")).toHaveText(/^1\s+200\s+F\s+CFA$/u);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-releve-debut-different");
  // The days before had left some of it already: said, beside a sum greater than this day's difference.
  await mock(context, {
    getStudioStatement: "example=web-statement-start-of-both",
    listStudioDifferences: "example=web-differences-of-day-no-line",
  });
  await page.reload();
  await expect(fact(sums, "Différence au début du jour")).toHaveText(
    /^1\s+700\s+F\s+CFA\s*Elle compte aussi ce qu’ont laissé les jours d’avant\.$/su,
  );
  await accessible(page);
  await shoot(page, "S12-releve-debut-et-jours-d-avant", ["390", "1280"]);

  await mock(context, { getStudioDifference: "example=off_statement" });
  await page.goto(`${LIST}/dif_sans_ligne`);
  await expect(standing(page)).toHaveText(
    /^Chez le partenaire seulement\s*Argent sorti, absent des relevés\s: 1\s+200\s+F\s+CFA\. Le 9\s+décembre\s2026, le compte chez le partenaire a commencé avec cette somme de moins que la veille au soir\.\s*Le partenaire ne peut pas être interrogé d’ici sur ce mouvement\. Si vous avez sa réponse écrite, joignez-la dans «\sPreuves\s»\.$/u,
  );
  await expect(button(page, "Vérifier le statut")).toHaveCount(0);
  await expect(link(page, "Corriger nos comptes")).toBeVisible();
  await expect(rows(page, "Les deux côtés")).toHaveText([
    /^Chez nous\s*Rien\s*$/su,
    /^Chez le partenaire\s*1\s+200\s+F\s+CFA\s*9\s+décembre à 0\s+h$/su,
  ]);
  await expect(link(page, "Ouvrir le relevé")).toHaveAttribute("href", `${STATEMENTS}/stm_1209`);
  await expect(section(page, "Argent bloqué")).toHaveCount(0);
  // The partner named no movement: there's its own reference alone.
  await expect(section(page, "Références")).not.toContainText("Chez le partenaire");
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-difference-absente-des-releves");
  await mock(context, { getStudioDifference: "example=off_statement_in" });
  await page.reload();
  await expect(standing(page)).toContainText(
    /^Chez le partenaire seulement\s*Argent entré, absent des relevés\s: 1\s+200\s+F\s+CFA\. Le 9\s+décembre\s2026, le compte chez le partenaire a commencé avec cette somme de plus que la veille au soir\./u,
  );
  await expect(standing(page)).not.toContainText("ni en frais ni en perte");

  // Our accounts may count it already, or it may be a payout's on its way: only our side may stand for now, and the page says why.
  await mock(context, { getStudioDifference: "example=off_statement_counted" });
  await page.reload();
  await expect(standing(page)).toContainText(
    "Pour l’instant, cet argent ne peut être noté ni en frais ni en perte : il est peut-être déjà compté ailleurs, parti avec un remboursement ou un versement encore sans réponse, ou expliqué par un relevé qui manque.",
  );
  await expect(link(page, "Corriger nos comptes")).toBeVisible();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-difference-peut-etre-comptee");

  // The account's first day should have begun with nothing.
  await mock(context, { getStudioDifference: "example=off_statement_first" });
  await page.goto(`${LIST}/dif_sans_ligne_premier_jour`);
  await expect(standing(page)).toContainText(
    /^Chez le partenaire seulement\s*Argent entré, absent des relevés\s: 100\s+000\s+F\s+CFA\. Le compte chez le partenaire avait déjà cette somme au début du 2\s+décembre\s2026\./u,
  );
  await accessible(page);
  await shoot(page, "S12-difference-premier-jour");
});

test("S12 / Différences: those to settle, both sides, the day and who follows each; then the settled ones", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioDifferences: "example=web-differences-first-page" });
  await page.goto(LIST);
  await expect(title(page)).toHaveText("Différences avec le partenaire");
  await standsIn(page, "Finances", { tab: "Différences" });
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  expect((await sent(API))[0]?.path).toBe(`${API}?state=open&state=correction_proposed`);
  await expect(rows(page, "Différences à régler")).toHaveText([
    /^Chez le partenaire seulement\s*Paiement d’un acheteur\s*B9QW-5TGC\s*Rien\s*4\s+000\s+F\s+CFA\s*5\s+décembre\s2026\s*Personne\s*Ouvrir/su,
    /^Montants différents\s*Paiement d’un acheteur\s*R3VN-7JLX\s*3\s+000\s+F\s+CFA\s*Somme demandée\s*2\s+500\s+F\s+CFA\s*5\s+décembre\s2026\s*Personne\s*Ouvrir/su,
    /^Montants différents\s*Remboursement à un acheteur\s*K2DP-8XHT\s*5\s+000\s+F\s+CFA\s*5\s+500\s+F\s+CFA\s*7\s+décembre\s2026\s*L’équipe Mon Bro\s*À revoir\s:\s9\s+décembre à 10\s+h\s*Ouvrir/su,
  ]);
  await expect(page.getByRole("link", { name: "Page suivante" })).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  // No total of money anywhere (studio §9.1).
  await expect(page.locator("main").getByText(/[Tt]otal/u)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-differences");

  await mock(context, {
    listStudioDifferences: "example=web-differences-settled",
    getStudioDifference: "example=settled_by_partner",
  });
  const filter = page.locator(".filters-wide");
  await filter.getByRole("combobox", { name: "État" }).selectOption({ label: "Réglées" });
  await filter.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=reglees`);
  expect((await sent(API)).at(-1)?.path).toBe(`${API}?state=settled`);
  await expect(rows(page, "Différences réglées")).toHaveText([
    /^Chez nous seulement\s*Versement à une boutique\s*G5MF-2WZP\s*45\s+000\s+F\s+CFA\s*Rien\s*24\s+novembre\s2026\s*Ouvrir/su,
  ]);
  await accessible(page);
  await shoot(page, "S12-differences-reglees", ["390", "1280"]);
  await page.getByRole("link", { name: "Ouvrir la différence G5MF-2WZP" }).click();
  await expect(title(page)).toHaveText("Différence G5MF-2WZP");
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?etat=reglees`);

  await mock(context, { listStudioDifferences: "example=none" });
  for (const [etat, words] of [
    ["", "Aucune différence à régler"],
    ["?etat=reglees", "Aucune différence réglée"],
  ] as const) {
    await page.goto(`${LIST}${etat}`);
    await expect(page.getByText(words)).toBeVisible();
  }
  await page.goto(LIST);
  await shoot(page, "S12-differences-aucune", ["390"]);
  await mock(context, { listStudioDifferences: "example=web-differences-page-emptied" });
  await resetSeen();
  await page.goto(`${LIST}?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await mock(context, { listStudioDifferences: "code=502" });
  await page.goto(`${LIST}?etat=reglees`);
  await expect(
    page.getByRole("alert", { name: "Différences indisponibles" }).getByRole("link", { name: "Réessayer" }),
  ).toHaveAttribute("href", `${LIST}?etat=reglees`);
});

test("S12 / Différence: how the two sides differ, the money it holds and no other's, and where each part is", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioDifference: "example=amount", reconcileStudioDifference: "example=same" });
  await page.goto(FAN);
  await expect(title(page)).toHaveText("Différence K2DP-8XHT");
  await standsIn(page, "Finances", { back: "Différences" });
  await expect(badge(page)).toHaveText("À régler");
  await expect(standing(page)).toHaveText(
    /^Montants différents\s*Remboursement à un acheteur\s: 5\s+000\s+F\s+CFA chez nous, 5\s+500\s+F\s+CFA chez le partenaire\.$/u,
  );
  const sides = section(page, "Les deux côtés");
  await expect(fact(sides, "Montant de la différence")).toHaveText(/^500\s+F\s+CFA$/u);
  await expect(rows(page, "Les deux côtés")).toHaveText([
    /^Chez nous\s*5\s+000\s+F\s+CFA\s*7\s+décembre à 09:12$/su,
    /^Chez le partenaire\s*5\s+500\s+F\s+CFA\s*7\s+décembre à 09:12$/su,
  ]);
  await expect(link(page, "Ouvrir le paiement Y7CG-4MNT")).toHaveAttribute(
    "href",
    "/finances/paiements/pay_ventilateur_ecart",
  );
  await expect(link(page, "Ouvrir le remboursement J8SB-6XLP")).toHaveAttribute(
    "href",
    "/finances/remboursements/ref_ventilateur_ecart",
  );
  await expect(link(page, "Ouvrir le relevé")).toHaveAttribute("href", DAY);
  await expect(section(page, "Argent bloqué")).toContainText("aucun nouveau versement ne partira pour ces achats.");
  await expect(rows(page, "Argent bloqué")).toHaveText([/^H6WN-2PQD\s*Boutique A\s*Gounghin\s*10\s+000\s+F\s+CFA$/su]);
  await expect(fact(section(page, "Références"), "Chez le partenaire")).toContainText("SIM-REF-000240");
  await expect(section(page, "Références").getByText("Dans nos comptes")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-difference");

  // The partner says the same: nothing is settled, and nothing says that money moved (T34).
  await button(page, "Vérifier le statut").click();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(reason(page)).toBeFocused();
  expect(await sent(`${API}/dif_ventilateur/reconcile`, "POST")).toEqual([]);
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toBeFocused();
  await expect(page.getByRole("status").filter({ has: panel(page) })).toHaveText(
    /^Le partenaire a répondu\s*Sa réponse est dans «\sCe qui s’est passé\s»\. Elle ne règle pas cette différence\.$/u,
  );
  await expect(page.locator(".status.confirmed")).toHaveCount(0);
  await expect(reason(page)).toHaveValue("");
  expect(await sent(`${API}/dif_ventilateur/reconcile`, "POST")).toMatchObject([
    { bearer: TOKEN, body: { reason: REASON }, idempotencyKey: null, ifMatch: null },
  ]);
  await accessible(page);
  await shoot(page, "S12-difference-reponse", ["390", "1280"]);
});

test("S12 / Vérifier le statut: its answer settles the difference, or each other answer says what it is", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioDifference: "example=web-difference-then-settled",
    reconcileStudioDifference: "example=web-difference-check-explained",
  });
  await page.goto(PAYOUT);
  await expect(standing(page)).toHaveText(
    /^Montants différents\s*Versement à une boutique\s: 45\s+000\s+F\s+CFA demandés, 44\s+500\s+F\s+CFA chez le partenaire\.\s*Les choix pour régler cette différence peuvent s’afficher ici après un prochain relevé ou une réponse du partenaire\.$/u,
  );
  await expect(rows(page, "Les deux côtés").nth(1)).toHaveText(/^Chez le partenaire\s*44\s+500\s+F\s+CFA/su);
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toHaveText("Le partenaire a répondu");
  await expect(page.locator(".status.confirmed")).toHaveText(/Sa réponse règle cette différence\.$/u);
  await expect(badge(page)).toHaveText("Réglée");
  await expect(standing(page)).toHaveText(
    /^Différence réglée\s*Le partenaire et nos comptes disent maintenant la même chose\.\s*25\s+novembre à 08:01$/u,
  );
  // The two sides are what was compared, said to be past.
  await expect(section(page, "Ce que disaient les deux côtés")).toContainText(/44\s+500\s+F\s+CFA/u);
  await expect(section(page, "Les deux côtés")).toHaveCount(0);
  // Settled: nothing more to ask or to follow.
  await expect(page.locator(".record-actions form")).toHaveCount(0);
  await expect(follow(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S12-difference-reglee-partenaire", ["390", "1280"]);

  const ask = async (choice: string, [path, example]: readonly [string, string] = [FAN, "amount"]) => {
    await mock(context, { getStudioDifference: `example=${example}`, reconcileStudioDifference: choice });
    await page.goto(path);
    await reason(page).fill(REASON);
    await button(page, "Vérifier le statut").click();
    await expect(panel(page)).toBeFocused();
  };
  const said = page.locator(".record-actions .status").last();
  // Its statement lacks it, whatever it answers: the next one may have it.
  await ask("example=web-difference-check-still-missing", [PAYOUT, "missing_payout"]);
  await expect(said).toHaveText(
    /^Le partenaire a répondu.*Elle ne règle pas cette différence\.\s*Un prochain relevé peut encore avoir ce mouvement\.$/su,
  );
  await ask("example=unreachable");
  await expect(panel(page)).toHaveText("Le partenaire ne répond pas");
  // Not asked: the reason is still there for the next press.
  await expect(reason(page)).toHaveValue(REASON);
  await ask("example=web-difference-check-asked-recently");
  await expect(panel(page)).toHaveText("Déjà demandé à l’instant");
  await expect(reason(page)).toHaveValue(REASON);
  await ask("example=web-difference-check-nothing-to-ask");
  await expect(said).toContainText("Cette différence est déjà réglée.");
  await ask("code=502");
  await expect(panel(page)).toHaveText("Vérification non aboutie");
  await expect(said).toContainText("On ne sait pas encore ce que dit le partenaire.");
  await shoot(page, "S12-difference-verification-non-aboutie", ["390"]);
  // Gone, or the role: nothing of it stays (T6, T7).
  await ask("example=web-difference-check-gone");
  await expect(panel(page)).toHaveText("Différence introuvable");
  await expect(title(page)).toHaveText("Différence");
  await expect(page.locator("main")).not.toContainText("Boutique A");
  await ask("example=web-difference-check-forbidden");
  await expect(page.locator("main")).toContainText(/Référence\sreq_web_difference_forbidden/u);
  await expect(page.locator("main")).not.toContainText("Boutique A");
  await accessible(page);
});

test("S12 / Différence: twice at the partner, money nobody asked for, a payout after its refusal, a sum only asked for", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioDifference: "example=twice" });
  await page.goto(FAN);
  await expect(standing(page)).toHaveText(
    /^En double chez le partenaire\s*Remboursement à un acheteur\s: 2\s+000\s+F\s+CFA chez nous, 2 fois 2\s+000\s+F\s+CFA chez le partenaire\.$/u,
  );
  await expect(rows(page, "Les deux côtés").nth(1)).toHaveText(/^Chez le partenaire\s*2 fois 2\s+000\s+F\s+CFA/su);
  await expect(fact(section(page, "Les deux côtés"), "Montant de la différence")).toHaveText(/^2\s+000\s+F\s+CFA$/u);
  await accessible(page);
  await shoot(page, "S12-difference-en-double", ["390", "1280"]);

  await mock(context, { getStudioDifference: "example=not_asked" });
  await page.reload();
  await expect(standing(page)).toContainText("Mon Bro n’avait rien noté pour cet argent.");
  await expect(rows(page, "Les deux côtés").first()).toHaveText(/^Chez nous\s*Rien\s*$/su);
  // One side alone has it: its sum isn't said twice.
  await expect(fact(section(page, "Les deux côtés"), "Montant de la différence")).toHaveCount(0);
  await expect(section(page, "Argent bloqué")).toHaveCount(0);
  await expect(link(page, "Ouvrir le relevé")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S12-difference-jamais-demandee", ["390", "1280"]);
  await mock(context, { getStudioDifference: "example=given_back" });
  await page.reload();
  await expect(standing(page)).toContainText(
    "Un remboursement rend cet argent à la personne qui l’a payé. Ouvrez-le pour voir où il en est.",
  );
  await expect(link(page, "Ouvrir le remboursement T5NR-2CXG")).toBeVisible();
  // On its way back, never said to have arrived (T34).
  await expect(page.locator("main").getByText(/Remboursé(?!\p{L})/u)).toHaveCount(0);
  await shoot(page, "S12-difference-argent-a-rendre", ["390"]);

  await mock(context, { getStudioDifference: "example=paid_after_refusal" });
  await page.reload();
  await expect(standing(page)).toContainText(/^Chez le partenaire seulement\s*Versement à une boutique\s: 40/u);
  await expect(standing(page)).not.toContainText("D’autres choix");
  // The partner may have paid it: never said that the shop has nothing (T34, F13).
  await expect(section(page, "Argent bloqué")).toContainText(
    "Tant que cette différence n’est pas réglée, aucun nouveau versement ne partira pour ces achats.",
  );
  await expect(page.locator("main")).not.toContainText(/ne reçoit pas|n’a rien reçu/u);
  await expect(link(page, "Ouvrir le versement N8PJ-4TGF")).toHaveAttribute("href", "/finances/versements/pyo_a_1210");
  await expect(section(page, "Ce qui s’est passé")).toContainText("Pas de réponse claire du partenaire");
  await mock(context, { getStudioDifference: "example=wrong_amount" });
  await page.reload();
  await expect(rows(page, "Les deux côtés")).toHaveText([
    /^Chez nous\s*3\s+000\s+F\s+CFA\s*Somme demandée/su,
    /^Chez le partenaire\s*2\s+500\s+F\s+CFA/su,
  ]);
  await expect(standing(page)).toContainText(/3\s+000\s+F\s+CFA demandés, 2\s+500\s+F\s+CFA chez le partenaire\./u);
  await shoot(page, "S12-difference-somme-demandee", ["390"]);
  // Nobody here asked for it: the partner can't be asked about it from here, and the page says what may be done.
  await mock(context, { getStudioDifference: "example=web-difference-never-asked" });
  await page.reload();
  await expect(standing(page)).toContainText(
    /Le partenaire ne peut pas être interrogé d’ici sur ce mouvement\. Si vous avez sa réponse écrite, joignez-la dans «\sPreuves\s»\.$/u,
  );
  await expect(button(page, "Vérifier le statut")).toHaveCount(0);
  await expect(follow(page)).toBeVisible();
  // What a shop gave back, left out by its statement: a later one may have it.
  await mock(context, { getStudioDifference: "example=web-difference-shop-return-missing" });
  await page.reload();
  await expect(standing(page)).toContainText(
    /^Chez nous seulement\s*Argent rendu par une boutique\s: 45\s+000\s+F\s+CFA\. Le relevé du partenaire n’a pas ce mouvement\.\s*Le partenaire ne peut pas être interrogé d’ici sur ce mouvement\. Si vous avez sa réponse écrite, joignez-la dans «\sPreuves\s»\.\s*Un prochain relevé peut encore avoir ce mouvement\.$/u,
  );
});

test("S12 / Vérifier le statut: what may be done isn't there for some minutes after the question, and the page says so", async ({
  page,
  context,
}) => {
  const soon =
    /Mon Bro vient d’interroger le partenaire\. Les choix pour régler cette différence peuvent s’afficher ici dans quelques minutes\s: actualisez la page\.$/u;
  await signedIn(context, {
    getStudioDifference: "example=web-difference-then-asked",
    reconcileStudioDifference: "example=web-difference-check-other-sum",
  });
  await page.goto(RICE);
  await expect(link(page, "Rendre cet argent")).toBeVisible();
  await expect(standing(page)).not.toHaveText(soon);
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toHaveText("Le partenaire a répondu");
  await expect(link(page, "Rendre cet argent")).toHaveCount(0);
  await expect(standing(page)).toHaveText(soon);
  await accessible(page);
  await shoot(page, "S12-difference-argent-a-rendre-bientot", ["390", "1280"]);
  // The next one to open it reads why too, and a question without an answer says no less.
  await mock(context, {
    getStudioDifference: "example=web-difference-just-asked",
    reconcileStudioDifference: "example=unreachable",
  });
  await page.reload();
  await expect(standing(page)).toHaveText(soon);
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  // Mon Bro goes on asking by itself: nobody is told that nothing changed, or to press again.
  await expect(page.locator(".record-actions .status").last()).toHaveText(
    /^Le partenaire ne répond pas\s*Mon Bro continue de lui demander\.$/u,
  );
  await expect(standing(page)).toHaveText(soon);
});

test("S12 / Différence: a correction proposed, refused, out of date or approved, under the sums it never changes (T40)", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioDifference: "example=proposed" });
  await page.goto(FAN);
  await expect(badge(page)).toHaveText("Correction à approuver");
  const corrections = section(page, "Corrections");
  await expect(corrections.getByRole("heading", { level: 3 })).toHaveText("Frais gardés par le partenaire");
  await expect(corrections.locator(".badge")).toHaveText("À approuver");
  await expect(fact(corrections, "Ce qui change")).toHaveText(
    /^Mon Bro paie 500\sF\sCFA de frais\.\s*Achat H6WN-2PQD\s: 10\s000\sF\sCFA pour Boutique A · Gounghin ne seront plus bloqués\.$/u,
  );
  await expect(fact(corrections, "Proposée par")).toHaveText(/ · \d/u);
  await expect(section(page, "Preuves")).toContainText("Document 1");
  await expect(rows(page, "Les deux côtés").first()).toHaveText(/^Chez nous\s*5\s+000\s+F\s+CFA/su);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-difference-correction-proposee");
  await mock(context, { getStudioDifference: "example=refused" });
  await page.reload();
  await expect(badge(page)).toHaveText("À régler");
  await expect(corrections.locator(".badge")).toHaveText("Refusée");
  await expect(fact(corrections, "Refusée par")).toHaveText(/ · \d/u);
  // It never happened: what it says is what was proposed.
  await expect(fact(corrections, "Ce qui change")).toHaveCount(0);
  await expect(fact(corrections, "Ce qui était proposé")).toHaveText(/^Mon Bro paie 500\sF\sCFA de frais\.$/u);
  await shoot(page, "S12-difference-correction-refusee", ["390"]);
  await mock(context, { getStudioDifference: "example=outdated" });
  await page.reload();
  await expect(corrections.locator(".badge")).toHaveText("Sans effet");
  await expect(section(page, "Ce qui s’est passé")).toContainText(
    /La correction n’est plus valable\s: la situation a changé/u,
  );
  await shoot(page, "S12-difference-correction-perimee", ["390", "1280"]);
  // While the partner is asked, one may still stand again: its history doesn't say that it ended.
  await mock(context, { getStudioDifference: "example=web-difference-correction-paused" });
  await page.goto(`${LIST}/dif_trop`);
  await expect(standing(page)).toContainText("peuvent s’afficher ici dans quelques minutes");
  await expect(corrections.locator(".badge")).toHaveText("Sans effet");
  await expect(page.locator("main")).not.toContainText("la situation a changé");
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-difference-correction-en-attente", ["390", "1280"]);
  await page.goto(FAN);
  await mock(context, { getStudioDifference: "example=settled" });
  await page.reload();
  await expect(standing(page)).toContainText("Une correction de nos comptes a été approuvée.");
  await expect(corrections.locator(".badge")).toHaveText("Approuvée");
  await expect(fact(section(page, "Ce que disaient les deux côtés"), "Ce qui différait")).toHaveText(
    "Montants différents",
  );
  await expect(rows(page, "Ce que disaient les deux côtés")).toHaveText([/5\s+000\s+F\s+CFA/su, /5\s+500\s+F\s+CFA/su]);
  await expect(section(page, "Argent bloqué")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S12-difference-reglee-correction", ["390", "1280"]);
});

test("S12 / Suivi: who follows a difference and when they look again, once, whatever the answer", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioDifference: "example=web-difference-then-followed",
    followStudioDifference: "example=web-difference-followed",
  });
  await page.goto(RICE);
  await reason(page).fill(REASON);
  await follow(page).getByText("Suivre cette différence").click();
  await button(page, "Enregistrer le suivi").click();
  await expect(page.getByText("Choisissez une date.")).toBeVisible();
  await follow(page)
    .getByRole("radio", { name: /^Demain/u })
    .check();
  await follow(page).getByRole("textbox", { name: "Note (facultative)" }).fill("Vu avec Awa.");
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Suivi enregistré");
  await expect(panel(page)).toBeFocused();
  const [first, ...others] = await sent(`${API}/dif_riz/follow-ups`, "POST");
  expect(others).toEqual([]);
  expect(first).toMatchObject({ body: { note: "Vu avec Awa." }, idempotencyKey: null });
  expect(first?.ifMatch).toMatch(/^"\d+"$/u);
  await expect(fact(follow(page), "Suivi par")).toHaveText("Ben");
  await expect(fact(follow(page), "À revoir")).toHaveText(/^6\s+décembre à 9\s+h$/u);
  // What was typed for another form is still there.
  await expect(reason(page)).toHaveValue(REASON);
  await accessible(page);
  await shoot(page, "S12-difference-suivie", ["390", "1280"]);

  await mock(context, {
    getStudioDifference: "example=web-difference-followed-now",
    followStudioDifference: "code=502",
  });
  await follow(page).getByText("Changer le suivi").click();
  await follow(page)
    .getByRole("radio", { name: /^Dans 2 jours/u })
    .check();
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Suivi peut-être enregistré");
  await mock(context, {
    getStudioDifference: "example=web-difference-followed-now",
    followStudioDifference: "example=web-difference-follow-changed",
  });
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Cette différence a changé");
  await expect(page.getByText("Votre envoi précédent a peut-être été enregistré.")).toBeVisible();
  await mock(context, {
    getStudioDifference: "example=web-difference-followed-now",
    followStudioDifference: "example=web-difference-follow-settled",
  });
  await button(page, "Enregistrer le suivi").click();
  await expect(panel(page)).toHaveText("Suivi non enregistré");
  await expect(page.getByText("Cette différence est déjà réglée.")).toBeVisible();
});

test("S12 / Joindre une preuve: the partner's written answer goes to the difference, once, with its note", async ({
  page,
  context,
}) => {
  const put = await storage(context);
  const proof = {
    getStudioDifference: "example=amount",
    createStudioProofUpload: "example=web-proof-ticket",
    getStudioProofUpload: "example=web-proof-file-ready",
    addStudioDifferenceProofs: "example=attached",
  };
  await signedIn(context, proof);
  await page.goto(`${FAN}?curseur=page-2`);
  await section(page, "Preuves").getByRole("link", { name: "Joindre une preuve" }).click();
  await expect(title(page)).toHaveText("Joindre une preuve");
  await expect(page).toHaveURL(`${BASE}${FAN}/preuve?curseur=page-2`);
  await expect(page.getByText(/^Différence K2DP-8XHT$/u)).toBeVisible();
  await expect(link(page, "Annuler")).toHaveAttribute("href", `${FAN}?curseur=page-2`);
  await accessible(page);
  await shoot(page, "S12-difference-preuve", ["390", "1280"]);
  await scripted(page, "main form");
  await page
    .locator("#field-file")
    .setInputFiles({ name: "reponse.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 a test") });
  await page
    .getByRole("textbox", { name: "Ce que montre ce fichier" })
    .fill("Le partenaire écrit qu’il a gardé des frais.");
  await button(page, "Joindre ce fichier").click();
  await expect(panel(page)).toHaveText("Fichier joint");
  await expect(panel(page)).toBeFocused();
  await expect(link(page, "Revenir à la différence")).toHaveAttribute("href", `${FAN}?curseur=page-2`);
  expect(put).toHaveLength(1);
  const attached = await sent(`${API}/dif_ventilateur/proofs`, "POST");
  expect(attached).toHaveLength(1);
  expect(attached[0]).toMatchObject({
    body: { proof_upload_ids: ["upl_proof_1"], note: "Le partenaire écrit qu’il a gardé des frais." },
  });
  expect(attached[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  expect(attached[0]?.ifMatch).toMatch(/^"\d+"$/u);
  await accessible(page);
  await shoot(page, "S12-difference-preuve-jointe", ["390"]);
  await mock(context, { getStudioDifference: "example=web-difference-proved" });
  await link(page, "Revenir à la différence").click();
  await expect(section(page, "Preuves")).toContainText("Document 1");

  await mock(context, { getStudioDifference: "example=web-difference-missing" });
  await page.goto(`${FAN}/preuve`);
  await expect(title(page)).toHaveText("Différence introuvable");
  await mock(context, { getStudioDifference: "code=502" });
  await page.goto(`${FAN}/preuve`);
  await expect(page.getByRole("alert", { name: "Différence indisponible" })).toBeVisible();
});

test("S12: the other records lead to their difference, and a missing one says only that (T7)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPayout: "example=web-payout-mismatch",
    listStudioHeldSales: "example=held",
    getStudioPayment: "example=not_asked",
    getStudioRefund: "example=web-refund-differs",
    getStudioDifference: "example=web-difference-missing",
  });
  for (const [path, words, href] of [
    ["/finances/paiements/pay_unasked", /^Différence avec le partenaire à régler\s: B9QW-5TGC$/u, "dif_sans_demande"],
    [
      "/finances/remboursements/ref_debby_huile",
      /^Différence avec le partenaire à régler\s: K2DP-8XHT$/u,
      "dif_ventilateur",
    ],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: words })).toHaveAttribute("href", `${LIST}/${href}`);
  }
  await page.goto("/finances/versements/pyo_a_1209");
  await expect(
    page.getByRole("link", { name: /^Différence avec le partenaire à régler\s: Q4MB-6TWK$/u }),
  ).toHaveAttribute("href", `${LIST}/dif_versement`);
  await page.goto("/finances/versements/bloques");
  await expect(page.getByRole("link", { name: /^Ouvrir la différence/u }).first()).toHaveAttribute(
    "href",
    /^\/finances\/differences\/dif_/u,
  );
  await page.goto(`${LIST}/dif_inconnue`);
  await expect(title(page)).toHaveText("Différence introuvable");
  await standsIn(page, "Finances", { back: "Différences" });
  await accessible(page);
  await shoot(page, "S12-difference-introuvable", ["390"]);
  await resetSeen();
  await page.goto(`${LIST}/dif%20inconnue`);
  await expect(title(page)).toHaveText("Différence introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith(API))).toEqual([]);
  await mock(context, { getStudioDifference: "code=502" });
  await page.goto(`${FAN}?etat=reglees`);
  await expect(
    page.getByRole("alert", { name: "Différence indisponible" }).getByRole("link", { name: "Réessayer" }),
  ).toHaveAttribute("href", `${FAN}?etat=reglees`);
});

test("S12: support is told whose pages these are, and nothing of them", async ({ page, context }) => {
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    listStudioStatements: "code=403, example=FORBIDDEN",
    getStudioStatement: "code=403, example=FORBIDDEN",
    listStudioDifferences: "code=403, example=FORBIDDEN",
    getStudioDifference: "code=403, example=FORBIDDEN",
  });
  for (const path of [STATEMENTS, DAY, LIST, FAN, `${FAN}/preuve`]) {
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
    await expect(page.locator("main")).not.toContainText(/K2DP|F\s+CFA/u);
  }
  await accessible(page);
});
