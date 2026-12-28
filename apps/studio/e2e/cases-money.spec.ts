// S07, a case about a payment, against the contract's mock (spec §17, §19; ux §15, §19; F14; FQ71, FQ128; T6,
// T8, T9, T13, T14, T34, T38, T43, T44, T54): it stands in « Dossiers » with the others, named by what it is;
// its page says what the buyer reports and writes, what the shop was asked and answered, and where the money
// is; « Écrire à la boutique » asks it or tells it something, never with the buyer's words; « Donner une date à
// l'acheteur » promises news, never money. The shop's money waits for a decision: such a case can't simply be
// closed. What a shop owes, a refund that never came, a shop's own question and money to get back each read
// on the same page. An answer lost on its way is e2e/resend.spec.ts's.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  fact,
  mock,
  plant,
  resetSeen,
  seenByApi,
  sentHtml,
  shoot,
  studioSession,
  wayBack,
} from "./helpers.ts";

const LIST = "/assistance/dossiers";
const FAN = `${LIST}/cas_ben_ventilateur`;
const API = "/v1/studio/support-cases";
const KEY = /^[0-9a-f-]{36}$/u;
const SIMULATION = "Simulation — aucun argent réel";
const QUESTION = "Avez-vous vérifié l’article avec le client avant la remise ?";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}
const open = async (
  page: Page,
  context: BrowserContext,
  fixture: string,
  more: Readonly<Record<string, string>> = {},
) => {
  await signedIn(context, { getStudioSupportCase: `example=${fixture}`, ...more });
  await page.goto(FAN);
};

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const about = (page: Page) => section(page, "Le dossier");
const money = (page: Page) => section(page, "L’argent de ce dossier");
const actions = (page: Page) => section(page, "Actions");
const offered = (page: Page) => actions(page).locator("summary");
const row = (page: Page, name: string): Locator => offered(page).filter({ hasText: name });
const history = (page: Page) => section(page, "Historique").getByRole("listitem");
const result = (page: Page) => page.locator("#result-title");
/** The words left in forms the case no longer offers, each after its field's name. */
const left = (page: Page) => actions(page).locator(".facts > div");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** What the page never needs stays out of its HTML and its payload (T9, T13): an id of the shop's or the
 * sale's, an operator's, a whole number, or the partner's reference, which is the payment's own page's. */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await sentHtml(page);
  for (const id of ["br_", "zone_", "ord_", "usr_", "var_"]) expect(html, id).not.toContain(`"${id}`);
  expect(html).not.toMatch(/\+226\s*\d|SIM-/u);
}

test("S07 / Dossiers: cases about money stand with the others, each by what it is, its shop, and what waits", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioSupportCases: "example=web-money-cases" });
  await page.goto(LIST);
  const rows = page.getByRole("table").locator("tbody").getByRole("row");
  await expect(rows).toHaveText([
    /^Problème sur un paiement\s*Remboursement non reçu\s*C7JY-4RTP\s*A8HV-2NZE\s*Pris en charge\s*Ben/u,
    /^Problème sur un paiement\s*Produit défectueux\s*D4VS-7NKE · Ventilateur.*B3KD-5RWU\s*Boutique A · Gounghin\s*Pris en charge\s*Attend la réponse de la boutique\s*Nouvelle promise à l’acheteur\s*:\s*9\s+décembre à 16\s+h, date passée/su,
    /^Question d’une boutique sur un versement\s*M5GR-8XDQ\s*Boutique A · Gounghin\s*À prendre en charge\s*Personne/u,
    /^Argent à récupérer\s*V6JM-2QTS · Ventilateur.*Boutique A · Gounghin\s*Pris en charge/su,
  ]);
  await expect(page.locator(".page-head .badge")).toHaveText(SIMULATION);
  await expect(page.getByRole("combobox", { name: "Type" }).locator("option")).toHaveCount(13);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-dossiers");

  // Before that date, it's news to come.
  await signedIn(context, { listStudioSupportCases: "example=web-money-cases-before" });
  await page.goto(LIST);
  await expect(rows.nth(1)).toContainText(/Nouvelle promise à l’acheteur\s*:\s*9\s+décembre à 16\s+h(?!,)/u);
});

test("S07 / Dossiers: finance reads those about money, chooses among their kinds, and works them without the account's page (FQ71)", async ({
  page,
  context,
}) => {
  const finance = { getStudioOverview: "example=web-finance" };
  await signedIn(context, { ...finance, listStudioSupportCases: "example=web-money-cases" });
  await page.goto(LIST);
  await expect(page.getByRole("table").locator("tbody").getByRole("row")).toHaveCount(4);
  await expect(page.getByRole("combobox", { name: "Type" }).locator("option")).toHaveText([
    "Tous",
    "Achat non retiré à temps",
    "Produit non fourni par la boutique",
    "Problème sur un paiement",
    "Argent à récupérer",
    "Question d’une boutique sur une vente",
    "Question d’une boutique sur un versement",
  ]);
  // None of them suspends a pickup.
  await expect(page.locator(".page-head")).toContainText("Les plus anciens d’abord.");
  await expect(page.locator(".page-head")).not.toContainText("retrait");
  await accessible(page);
  await shoot(page, "S07-dossiers-finances", ["1280", "390"]);
  // A colleague's link to a kind finance doesn't read opens the list without that choice; one it reads stays.
  await page.goto(`${LIST}?etat=open&objet=pickup_problem`);
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=open`);
  await page.goto(`${LIST}?objet=shop_payout`);
  await expect(page).toHaveURL(`${BASE}${LIST}?objet=shop_payout`);
  await expect(page.getByRole("combobox", { name: "Type" })).toHaveValue("shop_payout");
  // Refused by the service all the same: said so, with nothing of the list.
  await signedIn(context, {
    getStudioOverview: "example=web-overview-finance",
    listStudioSupportCases: "code=403, example=FORBIDDEN",
  });
  await page.goto(LIST);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.locator("main")).toContainText("Le service a refusé l’ouverture de cet écran.");
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);

  await open(page, context, "web-money-case-promised", finance);
  // The account's page isn't finance's; the payment's is.
  await expect(fact(about(page), "Compte")).toContainText("B3KD-5RWU");
  await expect(about(page).getByRole("link", { name: /compte/iu })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ouvrir le paiement" })).toBeVisible();
  // The steps are the same as support's; the decision is an administrator's.
  await expect(offered(page)).toHaveText([
    "Ajouter une note interne",
    "Écrire à l’acheteur",
    "Donner une date à l’acheteur",
  ]);
  await expect(actions(page).getByRole("link", { name: "Décider", exact: true })).toHaveCount(0);
  await expect(actions(page)).toContainText("administrateur");
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-dossier-finances", ["390", "1280"]);
});

test("S07 / Dossier: the report, the shop's side and the money, each sum the API's, and no way to close it", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-promised");
  await expect(title(page)).toHaveText("Problème sur un paiement");
  await expect(page.locator(".page-head .badge")).toHaveText(["Pris en charge", SIMULATION]);
  await expect(about(page).locator(".facts > div")).toHaveText([
    /^Ce que l’acheteur signale\s*Produit défectueux$/u,
    /^Compte\s*B3KD-5RWU/u,
    /^Suivi par\s*Ben$/u,
    /^Prochaine nouvelle à l’acheteur\s*9\s+décembre à 16\s+h$/u,
    /^Produit\s*Ventilateur sur pied 16 pouces$/u,
    /^Boutique\s*Boutique A · Gounghin$/u,
    /^Référence du dossier pour la boutique\s*W8DN-4HQP$/u,
    /^Achat\s*J5RX-9KTC · Minimum atteint$/u,
    /^Retrait en boutique\s*5\s+décembre à 11\s+h$/u,
  ]);
  await expect(section(page, "Ce que l’acheteur écrit")).toContainText("La grille du ventilateur est cassée.");
  await expect(fact(section(page, "La boutique"), "Notre question")).toHaveText(
    /^Avez-vous vérifié.*\?Réponse attendue avant le 9\s+décembre à 9\s+h$/u,
  );
  await expect(money(page).locator(".facts > div")).toHaveText([
    /^Paiement\s*Q6XC-3FHT · Confirmé\s*Ouvrir le paiement$/u,
    /^Reçu par le partenaire\s*15\s000\sF\sCFA$/u,
    /^Remboursé à l’acheteur\s*5\s000\sF\sCFA$/u,
    /^Argent de la boutique\s*10\s000\sF\sCFA · Bloqué\s*Un dossier est ouvert sur cet achat\.$/u,
  ]);
  await expect(page.getByRole("link", { name: "Ouvrir le paiement" })).toHaveAttribute(
    "href",
    "/finances/paiements/pay_ben_ventilateur",
  );
  // The money waits for a decision (FQ128): the case isn't closed, and nothing releases the money by hand (T43).
  // A question waits: the shop is asked nothing more until it answers.
  await expect(offered(page)).toHaveText([
    "Ajouter une note interne",
    "Écrire à l’acheteur",
    "Donner une date à l’acheteur",
  ]);
  // It's decided on its own page (cases-decide.spec.ts).
  await expect(actions(page).getByRole("link", { name: "Décider", exact: true })).toHaveAttribute(
    "href",
    `${FAN}/decider`,
  );
  // The question stands above; the history doesn't say it again.
  await expect(history(page)).toHaveText([
    /^Dossier ouvert\s*Par l’acheteur · 7\s+décembre à 08:40\s*1 photo$/u,
    /^Pris en charge\s*Par Ben/u,
    /^Question à la boutique\s*Par Ben · 7\s+décembre à 9\s+h$/u,
    /^Date donnée à l’acheteur\s*Par Ben · 7\s+décembre à 09:05\s*9\s+décembre à 16\s+h$/u,
  ]);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-dossier-question");
});

test("S07 / Dossier: another case on the same payment says that it isn't the one holding the shop's money (FQ130)", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-beside");
  await expect(fact(about(page), "Ce que l’acheteur signale")).toHaveText("Autre problème");
  await expect(section(page, "La boutique")).toHaveCount(0);
  await expect(fact(money(page), "Argent de la boutique")).toHaveText(
    /^10\s000\sF\sCFA · Bloqué\s*Un autre dossier est ouvert sur cet achat\.$/u,
  );
  // It holds nothing: an administrator closes it as any other.
  await expect(row(page, "Résoudre le dossier")).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-dossier-a-cote", ["390"]);
});

test("S07 / Dossier: a sale reported again after its decision holds nothing, until the shop is asked about it (FQ145)", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-again", { writeToStudioCaseShop: "example=web-money-asked-again" });
  await expect(section(page, "Ce que l’acheteur écrit")).toContainText("Le ventilateur s’est arrêté ce matin.");
  // Its hours are the first decision's: the shop is paid on time.
  await expect(fact(money(page), "Argent de la boutique")).toHaveText(
    /^10\s000\sF\sCFA · En attente\s*À verser à partir du 12\s+décembre à 11\s+h, si rien ne bloque d’ici là\s*Ce dossier ne bloque pas cet argent\s: un autre dossier sur cet achat a déjà été décidé «\sRemis comme convenu\s»\.$/u,
  );
  await accessible(page);
  await shoot(page, "S07-dossier-de-nouveau");

  // Asking the shop holds it, said where it's asked.
  await row(page, "Écrire à la boutique").click();
  await expect(page.getByRole("checkbox", { name: /^J’attends une réponse/u })).toBeChecked();
  await expect(page.getByText("Une question bloque l’argent de cet achat jusqu’à la décision.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-ecrire-boutique-de-nouveau");
  await page.getByRole("textbox", { name: "Message · Visible par la boutique" }).fill(QUESTION);
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Message envoyé à la boutique");
  await expect(fact(money(page), "Argent de la boutique")).toHaveText(
    /^10\s000\sF\sCFA · Bloqué\s*Un dossier est ouvert sur cet achat\.$/u,
  );
});

test("S07 / Écrire à la boutique: a question by default, said once, with nothing of the buyer's", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case", { writeToStudioCaseShop: "example=web-money-asked" });
  await row(page, "Écrire à la boutique").click();
  await expect(
    page.getByText(
      /^N’écrivez ni le nom, ni le numéro, ni les mots de l’acheteur, et ne parlez pas de ses photos\s*: la boutique ne les voit pas\.$/u,
    ),
  ).toBeVisible();
  const words = page.getByRole("textbox", { name: "Message · Visible par la boutique" });
  await expect(page.getByRole("checkbox", { name: /^J’attends une réponse/u })).toBeChecked();
  // This case holds that money already: asking changes nothing of it (FQ145).
  await expect(page.getByText(/Une question bloque/u)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-ecrire-boutique");

  // Nothing typed: nothing sent.
  await button(page, "Envoyer à la boutique").click();
  await expect(page.getByText("Saisissez le texte.")).toBeVisible();
  await expect(words).toBeFocused();
  expect(await sent(`${API}/cas_ben_ventilateur/shop-messages`, "POST")).toHaveLength(0);

  await words.fill(`  ${QUESTION}  `);
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Message envoyé à la boutique");
  await expect(result(page)).toBeFocused();
  const [write, ...more] = await sent(`${API}/cas_ben_ventilateur/shop-messages`, "POST");
  expect(more).toHaveLength(0);
  expect(write).toMatchObject({ body: { text: QUESTION, question: true }, ifMatch: '"2"' });
  expect(write?.idempotencyKey).toMatch(KEY);
  // What was sent isn't said again as words left.
  await expect(left(page)).toHaveCount(0);
  // The page read the case again: the question waits, and nothing more is written until it's answered.
  await expect(fact(section(page, "La boutique"), "Notre question")).toContainText("Réponse attendue avant le");
  await expect(row(page, "Écrire à la boutique")).toHaveCount(0);
});

test("S07 / Écrire à la boutique: a message once it has answered, and one refused meanwhile", async ({
  page,
  context,
}) => {
  const thanks = "Merci. Reprenez le ventilateur si le client le rapporte.";
  await open(page, context, "web-money-case-answered", { writeToStudioCaseShop: "example=web-money-messaged" });
  await row(page, "Écrire à la boutique").click();
  const words = page.getByRole("textbox", { name: "Message · Visible par la boutique" });
  await words.fill(thanks);
  await page.getByRole("checkbox", { name: /^J’attends une réponse/u }).uncheck();
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Message envoyé à la boutique");
  const [write] = await sent(`${API}/cas_ben_ventilateur/shop-messages`, "POST");
  expect(write?.body).toEqual({ text: thanks, question: false });
  await expect(history(page).last()).toHaveText(
    /^Message à la boutique · Visible par la boutique\s*Par Ben.*Merci\. Reprenez le ventilateur si le client le rapporte\.$/su,
  );

  // Someone else asked meanwhile: the case is read again, and their question waits for its answer.
  await open(page, context, "web-money-case", { writeToStudioCaseShop: "example=web-money-ask-state" });
  await row(page, "Écrire à la boutique").click();
  await words.fill(QUESTION);
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(fact(section(page, "La boutique"), "Notre question")).toContainText("Réponse attendue avant le");
  await expect(row(page, "Écrire à la boutique")).toHaveCount(0);
  // Its form is gone, so the words typed stand on their own, to be copied, whatever is done next.
  const unsent = actions(page).getByRole("heading", { name: "Votre texte, non enregistré" });
  const kept = `Message · Visible par la boutique${QUESTION}`;
  await expect(unsent).toBeVisible();
  await expect(left(page)).toHaveText([kept]);
  await accessible(page);
  await shoot(page, "S07-texte-garde");
  await mock(context, {
    getStudioSupportCase: "example=web-money-case-asked",
    updateStudioSupportCase: "example=web-case-noted",
  });
  await row(page, "Ajouter une note interne").click();
  await page.getByRole("textbox", { name: /^Note interne/u }).fill("Vu avec la boutique.");
  await button(page, "Enregistrer la note interne").click();
  await expect(result(page)).toHaveText("Note interne enregistrée");
  await expect(left(page)).toHaveText([kept]);

  // The same, seen by the case's version: no form is said to keep the text, since nothing can be written to the shop now.
  await open(page, context, "web-money-case", { writeToStudioCaseShop: "example=web-money-ask-version" });
  await row(page, "Écrire à la boutique").click();
  await words.fill(QUESTION);
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(actions(page).getByText("Votre texte est conservé")).toHaveCount(0);
  await expect(left(page)).toHaveText([kept]);
});

test("S07 / Écrire à la boutique: the words typed aren't lost with their form when another step finds the case changed", async ({
  page,
  context,
}) => {
  const words = page.getByRole("textbox", { name: "Message · Visible par la boutique" });
  const kept = `Message · Visible par la boutique${QUESTION}`;
  // Seen while another step is sent: the note keeps its form, and the words to the shop aren't lost with theirs.
  await open(page, context, "web-money-case", { updateStudioSupportCase: "example=web-case-version-conflict" });
  await row(page, "Écrire à la boutique").click();
  await words.fill(QUESTION);
  await expect(left(page)).toHaveCount(0);
  await row(page, "Ajouter une note interne").click();
  await page.getByRole("textbox", { name: /^Note interne/u }).fill("Vu avec la boutique.");
  await button(page, "Enregistrer la note interne").click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(page.getByRole("textbox", { name: /^Note interne/u })).toHaveValue("Vu avec la boutique.");
  await expect(row(page, "Écrire à la boutique")).toHaveCount(0);
  await expect(left(page)).toHaveText([kept]);
});

test("S07 / Écrire à la boutique: a question with no answer yet, then another refused, whose words are kept", async ({
  page,
  context,
}) => {
  const words = page.getByRole("textbox", { name: "Message · Visible par la boutique" });
  // A first question with no answer yet, then another refused: the first may be the one that waits, which is said, and
  // the words left aren't said not to be recorded.
  await open(page, context, "web-money-case", { writeToStudioCaseShop: "code=502" });
  await row(page, "Écrire à la boutique").click();
  await words.fill(QUESTION);
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Action peut-être faite");
  await expect(words).toHaveValue(QUESTION);
  await expect(left(page)).toHaveCount(0);
  await mock(context, {
    getStudioSupportCase: "example=web-money-case-asked",
    writeToStudioCaseShop: "example=web-money-ask-version",
  });
  await words.fill(`${QUESTION} Merci.`);
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(
    actions(page).getByText(/^Un envoi précédent est resté sans réponse\s: il a peut-être été enregistré\.$/u),
  ).toBeVisible();
  await expect(actions(page).getByRole("heading", { name: "Votre texte", exact: true })).toBeVisible();
  await expect(actions(page).getByText("Votre texte, non enregistré")).toHaveCount(0);
  await expect(left(page)).toHaveText([`Message · Visible par la boutique${QUESTION} Merci.`]);
});

test("S07 / Donner une date à l'acheteur: news, never money; a date chosen, and one that passed", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-asked", { promiseStudioCaseNews: "example=web-money-news" });
  await row(page, "Donner une date à l’acheteur").click();
  await expect(
    page.getByText("L’acheteur lit cette date dans son dossier. Elle promet une nouvelle, jamais un remboursement."),
  ).toBeVisible();
  await expect(page.getByRole("group", { name: /^Quand lui écrirez-vous/u }).getByRole("radio")).toHaveCount(4);
  await button(page, "Donner cette date").click();
  await expect(page.getByText("Choisissez une date.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Dans 4 heures/u })).toBeFocused();
  await accessible(page);
  await shoot(page, "S07-donner-date");

  await page.getByRole("radio", { name: /^Dans 2 jours\s*9\s+décembre à 9\s+h$/u }).check();
  await button(page, "Donner cette date").click();
  await expect(result(page)).toHaveText("Date donnée à l’acheteur");
  const [write, ...more] = await sent(`${API}/cas_ben_ventilateur/next-news`, "POST");
  expect(more).toHaveLength(0);
  expect(write).toMatchObject({ body: { next_news_at: "2026-12-09T09:00:00.000Z" }, ifMatch: '"3"' });
  await expect(fact(about(page), "Prochaine nouvelle à l’acheteur")).toHaveText(/^9\s+décembre à 16\s+h$/u);

  await open(page, context, "web-money-case-asked", { promiseStudioCaseNews: "example=web-money-news-past" });
  await row(page, "Donner une date à l’acheteur").click();
  await page.getByRole("radio", { name: /^Demain/u }).check();
  await button(page, "Donner cette date").click();
  await expect(result(page)).toHaveText("Action non faite");
  await expect(actions(page).getByText("Cette date est déjà passée. Choisissez de nouveau.")).toBeVisible();
});

test("S07 / Dossier: a shop that didn't answer, one that did, and a date for news gone by", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-late");
  await expect(fact(section(page, "La boutique"), "Notre question")).toContainText(
    /Sans réponse\. La boutique avait jusqu’au 9\s+décembre à 9\s+h\./u,
  );
  await expect(fact(about(page), "Prochaine nouvelle à l’acheteur")).toHaveText(
    /^9\s+décembre à 16\s+h\s*: cette date est passée\. Écrivez à l’acheteur\.$/u,
  );
  await shoot(page, "S07-dossier-sans-reponse");

  await open(page, context, "web-money-case-answered");
  const shop = section(page, "La boutique");
  await expect(fact(shop, "Notre question")).toContainText(/Répondu le 8\s+décembre à 10:05/u);
  await expect(fact(shop, "Sa réponse")).toHaveText("Oui, nous l’avons branché ensemble au comptoir.");
  // Its photo is a link signed for this operator, opened apart (T14).
  const photo = shop.getByRole("link", { name: "Photo 1 de la boutique, s’ouvre dans un nouvel onglet" });
  await expect(photo).toHaveAttribute("rel", "noopener noreferrer");
  await expect(photo).toHaveAttribute("href", /^https:/u);
  // Its words stand above: the history says that it answered, and no more.
  await expect(history(page).last()).toHaveText(
    /^Réponse de la boutique\s*Par la boutique · 8\s+décembre à 10:05\s*1 photo$/u,
  );
  await row(page, "Écrire à la boutique").click();
  await expect(page.getByRole("checkbox", { name: /^J’attends une réponse/u })).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-dossier-repondu");
});

test("S07 / Dossier: decided, what each side reads apart, and the shop's appeal", async ({ page, context }) => {
  await open(page, context, "web-money-case-contested");
  const decision = section(page, "Décision");
  await expect(decision.locator("p").first()).toHaveText("Pas fourni comme convenu");
  await expect(fact(decision, "Le produit")).toHaveText("Rapporté à la boutique");
  await expect(fact(decision, "Ce que lit l’acheteur")).toContainText("La décision est en ta faveur.");
  await expect(fact(decision, "Ce que lit la boutique")).toHaveText("L’article a été remis avec une grille cassée.");
  await expect(fact(decision, "Motif interne, jamais lu par l’acheteur ni par la boutique")).toContainText(
    "Photo du client",
  );
  // The sums as they stand now are the money's alone.
  await expect(decision.getByText("F CFA")).toHaveCount(0);
  await expect(fact(money(page), "Reste à rendre à l’acheteur")).toHaveText(/^10\s000\sF\sCFA\s*Pas encore envoyé$/u);
  await expect(fact(money(page), "Argent de la boutique")).toHaveText(/^Rien\s*: tout revient à l’acheteur$/u);
  const appeal = section(page, "La boutique conteste la décision");
  await expect(appeal).toContainText("La grille était entière quand le client est parti.");
  await expect(appeal).toContainText("la décision est maintenue.");
  // Resolved: only a note is left to add.
  await expect(offered(page)).toHaveText(["Ajouter une note interne"]);
  await accessible(page);
  await shoot(page, "S07-dossier-conteste");
});

test("S07 / Dossier: the shop was already paid, and owes that money, which its own case follows", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-owing");
  await expect(fact(money(page), "Reste à rendre à l’acheteur")).toHaveText(
    /^10\s000\sF\sCFA\s*Partira quand la boutique aura tout rendu\.$/u,
  );
  await expect(fact(money(page), "À rendre par la boutique")).toHaveText(
    /^10\s000\sF\sCFA\s*Pas encore revenu chez le partenaire\.\s*Ouvrir le dossier de cette somme$/u,
  );
  await expect(fact(money(page), "Référence à donner par la boutique")).toHaveText("R6YB-2KVN");
  await shoot(page, "S07-dossier-dette");

  await mock(context, { getStudioSupportCase: "example=web-money-recovery" });
  await page.getByRole("link", { name: "Ouvrir le dossier de cette somme" }).click();
  await expect(title(page)).toHaveText("Argent à récupérer");
  await expect(page).toHaveURL(`${BASE}${LIST}/cas_recovery_ventilateur`);
  // Opened by the server, for no buyer: no account, no words, and nothing to write to a buyer.
  await expect(about(page).getByText("Compte")).toHaveCount(0);
  await expect(section(page, "Ce que l’acheteur écrit")).toHaveCount(0);
  await expect(history(page).first()).toHaveText(/^Dossier ouvert\s*Ouvert automatiquement par Mon Bro/u);
  // Nobody closes it: it ends with the partner's word, or a correction.
  await expect(offered(page)).toHaveText(["Ajouter une note interne", "Écrire à la boutique"]);
  await expect(
    actions(page).getByText(
      /^Vous n’avez pas à fermer ce dossier\s*: il se ferme seul quand toute la somme est réglée\.$/u,
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Ouvrir le dossier de cette somme" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-argent-a-recuperer");

  // Some of it came back: what's left, of the whole it owed.
  await open(page, context, "web-money-part-back");
  await expect(fact(money(page), "Reste à rendre par la boutique")).toHaveText(
    /^4\s000\sF\sCFA\s*Sur 10\s000\sF\sCFA\s: une partie est déjà revenue chez le partenaire\.$/u,
  );
  await expect(fact(money(page), "Référence à donner par la boutique")).toHaveText("R6YB-2KVN");
  await expect(money(page).getByText("À rendre par la boutique", { exact: true })).toHaveCount(0);
  await shoot(page, "S07-argent-revenu-en-partie", ["390", "1280"]);

  await open(page, context, "web-money-recovered");
  await expect(fact(money(page), "Rendu par la boutique")).toHaveText(
    /^10\s000\sF\sCFA\s*Revenu chez le partenaire le 11\s+décembre à 9\s+h\.$/u,
  );
  await expect(money(page).getByText("Référence à donner par la boutique")).toHaveCount(0);
  await expect(history(page).last()).toHaveText(/^Argent de la boutique revenu\s*Confirmé par le partenaire/u);
});

test("S07 / Dossier: a refund that never came has no shop's side, and its proof is the team's alone", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-refund");
  await expect(fact(about(page), "Ce que l’acheteur signale")).toHaveText("Remboursement non reçu");
  await expect(section(page, "La boutique")).toHaveCount(0);
  await expect(fact(money(page), "Reste à rendre à l’acheteur")).toHaveText(/^6\s000\sF\sCFA\s*À vérifier$/u);
  const proofs = section(page, "Preuves");
  await expect(proofs).toContainText("Pour l’équipe Mon Bro seulement.");
  // A PDF is saved, never shown in a page (FQ37).
  await expect(proofs.getByRole("link", { name: "Document 1, un PDF à enregistrer" })).toHaveAttribute(
    "href",
    /^https:/u,
  );
  await expect(proofs.getByRole("listitem")).toContainText(/Par Ben · 5\s+décembre à 11\s+h/u);
  await expect(history(page).last()).toHaveText(/^Note interne · Jamais lue par l’acheteur.*1 preuve jointe$/su);
  // Nothing of a shop's waits: the case ends as any other does.
  await expect(offered(page)).toHaveText([
    "Ajouter une note interne",
    "Écrire à l’acheteur",
    "Donner une date à l’acheteur",
    "Résoudre le dossier",
  ]);
  await expect(
    proofs.getByText(/^Lien valable jusqu’au 5\s+décembre à 12\s+h\. Ensuite, rechargez la page\.$/u),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-dossier-remboursement");

  // Two of them: until when their links work is said once.
  await open(page, context, "web-money-case-two-proofs");
  await expect(proofs.getByRole("listitem")).toHaveText([/^Document 1\s*Par Ben · /u, /^Photo 2\s*Par Ben · /u]);
  await expect(
    proofs.getByText(/^Liens valables jusqu’au 5\s+décembre à 12\s+h\. Ensuite, rechargez la page\.$/u),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-dossier-preuves", ["390", "1280"]);

  // Support reads that the proof is there, never the file (T14).
  await open(page, context, "web-money-proof-closed", { getStudioOverview: "example=support" });
  await expect(proofs).toContainText("Seules les finances et l’administration peuvent ouvrir ces fichiers.");
  await expect(proofs.getByRole("listitem")).toContainText("Document 1");
  await expect(proofs.getByRole("listitem").getByRole("link")).toHaveCount(0);
  // Support attaches one all the same (FQ71).
  await expect(proofs.getByRole("link", { name: "Joindre une preuve" })).toBeVisible();
});

test("S07 / Dossier: a decision that waits for a payout is read by no one yet, and one changed after an appeal", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-waiting");
  const decision = section(page, "Décision");
  await expect(decision).toHaveCount(0);
  await expect(section(page, "Décision en attente").locator("p")).toHaveText([
    "Pas fourni comme convenu",
    "On ne sait pas encore si la boutique a été payée. La décision s’appliquera dès qu’on le saura. D’ici là, ni l’acheteur ni la boutique ne la lisent.",
  ]);
  await expect(history(page).last()).toHaveText(
    /^Décision enregistrée · Pas encore lue par l’acheteur\s*Par Ben.*La décision est en ta faveur\.$/su,
  );
  // Nothing is decided twice, nor closed; and no money is said to go back before the partner's word (T34).
  await expect(row(page, "Résoudre le dossier")).toHaveCount(0);
  await expect(actions(page).getByRole("link", { name: "Décider" })).toHaveCount(0);
  await expect(money(page).getByText("Reste à rendre à l’acheteur")).toHaveCount(0);
  // The shop may be written to, but asked nothing: the decision may apply before its two days end.
  await row(page, "Écrire à la boutique").click();
  await expect(actions(page).getByRole("textbox", { name: "Visible par la boutique" })).toBeVisible();
  await expect(actions(page).getByRole("checkbox")).toHaveCount(0);
  await expect(actions(page)).toContainText(
    "Une décision est en attente. La boutique recevra un message, pas une question.",
  );
  await accessible(page);
  await shoot(page, "S07-dossier-decision-en-attente");

  // Confirmed, then said otherwise: the shop isn't said to be paid beside a decision that waits to know (T34).
  await open(page, context, "web-money-case-waiting-doubted");
  await expect(fact(money(page), "Argent de la boutique")).toHaveText(/^10\s000\sF\sCFA · En cours de versement$/u);

  // A question typed before the decision came to wait: it's refused, and the words left go as a message, which is said.
  await open(page, context, "web-money-case-answered", { writeToStudioCaseShop: "example=web-money-ask-state" });
  await row(page, "Écrire à la boutique").click();
  const words = page.getByRole("textbox", { name: "Message · Visible par la boutique" });
  await words.fill(QUESTION);
  await expect(page.getByRole("checkbox", { name: /^J’attends une réponse/u })).toBeChecked();
  await mock(context, {
    getStudioSupportCase: "example=web-money-case-waiting",
    writeToStudioCaseShop: "example=web-money-ask-state",
  });
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(words).toHaveValue(QUESTION);
  await expect(actions(page)).toContainText("La boutique recevra un message, pas une question.");
  await mock(context, {
    getStudioSupportCase: "example=web-money-case-waiting",
    writeToStudioCaseShop: "example=web-money-messaged",
  });
  await button(page, "Envoyer à la boutique").click();
  await expect(result(page)).toHaveText("Message envoyé à la boutique");
  // The contract's case with a decision that waits is another one's, so the second write names it.
  const [question] = await sent(`${API}/cas_ben_ventilateur/shop-messages`, "POST");
  expect(question?.body).toEqual({ text: QUESTION, question: true });
  const [message, ...more] = await sent(`${API}/cas_debby_ventilateur/shop-messages`, "POST");
  expect(message?.body).toEqual({ text: QUESTION, question: false });
  expect(more).toHaveLength(0);

  await open(page, context, "web-money-case-changed");
  await expect(decision.locator("p").first()).toHaveText(/^Pas fourni comme convenu/u);
  // The appeal's answer is the decision's own words: said once.
  await expect(section(page, "Recours")).toContainText("La décision a été changée après ce recours.");
  await expect(page.getByText("La décision est en ta faveur.")).toHaveCount(1);
  await expect(history(page).filter({ hasText: "Dossier résolu" })).toContainText("conforme quand il t’a été remis");
  await shoot(page, "S07-dossier-apres-recours");
});

test("S07 / Dossier: a decision contested, by the buyer or by the shop, and where each is answered", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-appealed");
  await expect(page.locator(".page-head .badge").first()).toHaveText("Recours en cours");
  await expect(section(page, "Décision").locator("p").first()).toHaveText("Remis comme convenu");
  await expect(section(page, "Recours")).toContainText("En attente de la réponse d’un administrateur.");
  // Answering it would keep the decision and let the shop's money go: that's a decision, on its own page.
  await expect(row(page, "Répondre au recours")).toHaveCount(0);
  await expect(actions(page).getByRole("link", { name: "Décider", exact: true })).toBeVisible();
  // What the shop answered is never the buyer's to read (T9).
  await row(page, "Écrire à l’acheteur").click();
  await expect(
    page.getByText(/^Ne dites pas ce que la boutique a répondu\s*: l’acheteur ne le lit pas\.$/u),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-dossier-recours");

  // Changed since, while a payout is on its way: both decisions stand, each under its own title.
  await open(page, context, "web-money-case-appeal-waiting");
  await expect(section(page, "Décision").locator("p").first()).toHaveText("Remis comme convenu");
  await expect(section(page, "Décision en attente").locator("p").first()).toHaveText("Pas fourni comme convenu");
  await expect(row(page, "Répondre au recours")).toHaveCount(0);
  await accessible(page);
  // The answer is given: nobody is said to be waited for.
  await expect(section(page, "Recours").getByText(/^En attente/u)).toHaveCount(0);
  await shoot(page, "S07-dossier-recours-en-attente");

  await open(page, context, "web-money-case-shop-appealed");
  await expect(section(page, "La boutique conteste la décision")).toContainText(
    "En attente de la réponse d’un administrateur.",
  );
  // For its buyer, the case is resolved: nothing more is written to them.
  await expect(offered(page)).toHaveText([
    "Ajouter une note interne",
    "Écrire à la boutique",
    "Répondre à la boutique qui conteste",
  ]);
  await shoot(page, "S07-dossier-boutique-conteste");
});

test("S07 / Répondre à la boutique qui conteste: read by the shop alone, checked first, and no money moves", async ({
  page,
  context,
}) => {
  const answer = "Votre client a montré la grille cassée au comptoir : la décision est maintenue.";
  const reason = "La photo date du jour du retrait.";
  await open(page, context, "web-shop-appeal-case", { answerStudioShopAppeal: "example=web-shop-appeal-answered" });
  await row(page, "Répondre à la boutique qui conteste").click();
  await expect(page.getByText("La décision reste en place, et aucun argent ne bouge.")).toBeVisible();
  // Its own fields: what the buyer would read is asked nowhere.
  const words = page.getByRole("textbox", { name: "Ce que lira la boutique" });
  await expect(page.getByRole("textbox", { name: "Ce que lira l’acheteur" })).toHaveCount(0);
  await button(page, "Vérifier la décision").click();
  await expect(page.getByText("Indiquez ce que lira la boutique.")).toBeVisible();
  await expect(words).toBeFocused();
  await words.fill(answer);
  await page.getByRole("textbox", { name: "Motif interne" }).fill(reason);
  await button(page, "Vérifier la décision").click();
  await expect(page.locator("#check-title")).toBeFocused();
  await expect(actions(page).getByText(answer)).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-repondre-boutique");
  expect(await sent(`${API}/cas_ben_ventilateur/shop-appeal-answers`, "POST")).toHaveLength(0);
  await page.waitForTimeout(600);
  await button(page, "Confirmer et envoyer la réponse").click();
  await expect(result(page)).toHaveText("Réponse envoyée à la boutique");
  const [write, ...more] = await sent(`${API}/cas_ben_ventilateur/shop-appeal-answers`, "POST");
  expect(more).toHaveLength(0);
  expect(write).toMatchObject({ body: { message: answer, reason }, ifMatch: '"8"' });
  expect(write?.idempotencyKey).toMatch(KEY);
  await expect(section(page, "La boutique conteste la décision")).toContainText("Réponse");
  await expect(row(page, "Répondre à la boutique qui conteste")).toHaveCount(0);
  await expect(left(page)).toHaveCount(0);

  // Someone else answered meanwhile: this one is refused, and what was typed stands to be copied.
  await open(page, context, "web-shop-appeal-case", { answerStudioShopAppeal: "example=web-shop-appeal-taken" });
  await row(page, "Répondre à la boutique qui conteste").click();
  await words.fill(answer);
  await page.getByRole("textbox", { name: "Motif interne" }).fill(reason);
  await button(page, "Vérifier la décision").click();
  await page.waitForTimeout(600);
  await button(page, "Confirmer et envoyer la réponse").click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(row(page, "Répondre à la boutique qui conteste")).toHaveCount(0);
  await expect(actions(page).getByRole("heading", { name: "Votre texte, non enregistré" })).toBeVisible();
  await expect(left(page)).toHaveText([`Ce que lira la boutique${answer}`, `Motif interne${reason}`]);
});

test("S07 / Dossier: a payment the partner took back after the handover", async ({ page, context }) => {
  await open(page, context, "web-money-taken-back");
  await expect(title(page)).toHaveText("Argent à récupérer");
  await expect(money(page).locator(".facts > div")).toHaveText([
    /^Paiement\s*K3WS-6PZF · /u,
    /^Reçu par le partenaire\s*1\s000\sF\sCFA$/u,
    /^Repris par le partenaire\s*1\s000\sF\sCFA$/u,
    /^Payé au comptoir\s*1\s500\sF\sCFA/u,
    /^Argent de la boutique\s*1\s000\sF\sCFA · Bloqué/u,
  ]);
  await expect(row(page, "Résoudre le dossier")).toHaveCount(0);
  // The sale's buyer reads nothing of it, and nobody on the team opened it.
  await expect(actions(page).getByText("L’acheteur ne lit pas ce dossier.", { exact: true })).toBeVisible();
  await shoot(page, "S07-paiement-repris");

  // A second debit, already given back: it paid for no sale, so there's no shop to write to.
  await open(page, context, "web-money-taken-back-second");
  await expect(section(page, "La boutique")).toHaveCount(0);
  await expect(fact(money(page), "Remboursé à l’acheteur")).toHaveText(/^1\s000\sF\sCFA$/u);
  await expect(fact(money(page), "Argent de la boutique")).toHaveText(
    /^1\s000\sF\sCFA · En attente\s*À verser à partir du 6\s+décembre à 17:30, si rien ne bloque d’ici là$/u,
  );
  await expect(offered(page)).toHaveText(["Ajouter une note interne"]);
  await expect(actions(page).getByText(/ouvert par l’équipe/u)).toHaveCount(0);
  await expect(actions(page).getByText("L’acheteur ne lit pas ce dossier.", { exact: true })).toBeVisible();

  // Covered by what the sale still held: it ended by itself, and nobody decided anything.
  await open(page, context, "web-money-taken-back-covered");
  await expect(page.locator(".page-head .badge")).toHaveText(["Résolu", SIMULATION]);
  await expect(history(page).last()).toHaveText(/^Dossier résolu\s*Fermé automatiquement par Mon Bro · /u);
  await expect(offered(page)).toHaveText(["Ajouter une note interne"]);
  await expect(actions(page).getByText(/^Vous n’avez pas à fermer ce dossier/u)).toHaveCount(0);
  // Nor may anyone still: finance reads neither what's left nor when.
  await expect(page.getByRole("heading", { name: "Argent repris par le partenaire", exact: true })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-paiement-repris-couvert", ["390", "1280"]);
});

test("S07 / Dossier: a shop's own question names no buyer, and its answer is the shop's to read", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioSupportCase: "example=web-money-payout" });
  await page.goto(`${LIST}/cas_studio_shop_payout?etat=open&objet=shop_payout`);
  await expect(title(page)).toHaveText("Question d’une boutique sur un versement");
  await expect(about(page).locator(".facts > div")).toHaveText([
    /^Boutique\s*Boutique A · Gounghin$/u,
    /^Versement\s*Z3HK-9QLD · 40\s000\sF\sCFA · À vérifier\s*Ouvrir le versement$/u,
  ]);
  await expect(about(page).getByRole("link", { name: "Ouvrir le versement" })).toHaveAttribute(
    "href",
    "/finances/versements/pyo_a_1209",
  );
  await expect(section(page, "Ce que la boutique écrit")).toContainText("n’est pas arrivé sur notre compte.");
  await expect(history(page)).toHaveText([/^Dossier ouvert\s*Par la boutique/u]);
  await expect(offered(page)).toHaveText(["Ajouter une note interne", "Écrire à la boutique", "Résoudre le dossier"]);
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?etat=open&objet=shop_payout`);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-dossier-boutique");

  // About a sale: what it sold, and its own share, nothing of its customer's (T9).
  await signedIn(context, { getStudioSupportCase: "example=web-money-sale" });
  await page.goto(`${LIST}/cas_studio_shop_sale`);
  await expect(title(page)).toHaveText("Question d’une boutique sur une vente");
  await expect(page.locator(".page-head .badge")).toHaveText(["À prendre en charge", SIMULATION]);
  await expect(about(page).locator(".facts > div")).toHaveText([
    /^Produit\s*Ventilateur sur pied 16 pouces$/u,
    /^Boutique\s*Boutique A · Gounghin$/u,
    /^Vente\s*H6WN-2PQD$/u,
    /^Retrait en boutique\s*5\s+décembre à 15:20$/u,
    /^Prix final\s*10\s000\sF\sCFA$/u,
    /^Argent de la boutique\s*10\s000\sF\sCFA$/u,
  ]);
  await nothingUnshown(page);
  await shoot(page, "S07-dossier-vente");
  // Its shop reads the answer, never its customer's name, number or words (T9).
  await row(page, "Résoudre le dossier").click();
  await expect(page.getByRole("textbox", { name: "Ce que lira la boutique" })).toHaveAccessibleDescription(
    /^N’écrivez ni le nom, ni le numéro, ni les mots de l’acheteur/u,
  );
});
