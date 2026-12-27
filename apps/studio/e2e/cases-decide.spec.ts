// S07 / Décider, against the contract's mock (spec §17; ux §15, §19; F14's first half; FQ71, FQ125, FQ128; T6, T7, T9,
// T32, T34, T38, T43, T44, T54): from the case, an administrator reads both sides, sees what each end would move in the
// server's own sums, writes to each side apart, checks, and decides once. The sums hold ten minutes; one that moved
// decides nothing. Giving the money back waits until the shop was heard. A buyer who contests is answered here too.
// An answer lost on its way is e2e/resend.spec.ts's; the page before its scripts run, e2e/forms.spec.ts's.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, fact, mock, plant, resetSeen, seenByApi, shoot, studioSession, wayBack } from "./helpers.ts";

const CASE = "/assistance/dossiers/cas_ben_ventilateur";
const DECIDE = `${CASE}/decider`;
const API = "/v1/studio/support-cases/cas_ben_ventilateur";
const KEY = /^[0-9a-f-]{36}$/u;
const TO_BUYER = "La décision est en ta faveur. Tes 10 000 F te reviennent.";
const TO_SHOP = "L’article a été remis avec une grille cassée.";
const WHY = "Photo du client et réponse de la boutique concordent.";

async function open(
  page: Page,
  context: BrowserContext,
  read: string,
  asked: string,
  more: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, {
    getStudioSupportCase: `example=${read}`,
    previewStudioCaseDecision: asked.includes("=") ? asked : `example=${asked}`,
    ...more,
  });
  await resetSeen();
  await page.goto(DECIDE);
}
const sent = async (path: string) =>
  (await seenByApi()).filter((r) => r.method === "POST" && r.path.split("?")[0] === `${API}/${path}`);
const actions = (page: Page) => page.getByRole("region", { name: "Votre décision", exact: true });
const choice = (page: Page, name: string) => page.getByRole("radio", { name: new RegExp(`^${name}`, "u") });
/** What a choice says it moves, a line each. */
const effects = (page: Page, name: string) =>
  actions(page).locator("label").filter({ hasText: name }).locator(".block");
const EARLIER = /^Un envoi précédent est resté sans réponse\s: il a peut-être été enregistré\.$/u;
const words = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const result = (page: Page) => page.locator("#result-title");
const review = async (page: Page) => {
  await button(page, "Vérifier la décision").click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
  // The second click of the press that asked for the check never confirms it.
  await page.waitForTimeout(600);
};
/** The operator's own words once the case takes them no more, each under whose they were to be. */
const myWords = async (page: Page, title: string, shop: string | null = TO_SHOP) => {
  const mine = page.locator("section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  await expect(mine.locator(".facts > div")).toHaveText([
    `Ce que lira l’acheteur${TO_BUYER}`,
    ...(shop === null ? [] : [`Ce que lira la boutique${shop}`]),
    `Motif interne${WHY}`,
  ]);
};
const write = async (page: Page) => {
  await words(page, "Ce que lira l’acheteur").fill(TO_BUYER);
  await words(page, "Ce que lira la boutique").fill(`  ${TO_SHOP} `);
  await words(page, "Motif interne").fill(WHY);
};

test("S07 / Décider: both sides read, each end's sums from the server, then decided once for the buyer", async ({
  page,
  context,
}) => {
  await open(page, context, "web-decide-case", "web-decide", { decideStudioCase: "example=web-decided-back" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Décider de ce dossier");
  await expect(page.getByText("Simulation — aucun argent réel")).toBeVisible();
  await expect(fact(page.locator(".record-main"), "Ce que l’acheteur signale")).toHaveText("Produit défectueux");
  await expect(page.getByRole("region", { name: "Ce que l’acheteur écrit" })).toContainText("La grille du ventilateur");
  await expect(fact(page.getByRole("region", { name: "La boutique", exact: true }), "Sa réponse")).toContainText(
    "Oui, nous l’avons branché ensemble au comptoir.",
  );
  await expect(effects(page, "Remis comme convenu")).toHaveText([
    "Remis comme convenu",
    "Cette décision ne rend pas d’argent à l’acheteur.",
    "L’argent de la boutique pourra être versé 48\u00a0heures après la décision.",
  ]);
  await expect(effects(page, "Pas fourni comme convenu")).toHaveText([
    "Pas fourni comme convenu",
    /^10\s000\sF\sCFA à rendre à l’acheteur\.$/u,
    /^10\s000\sF\sCFA en moins pour la boutique, qui n’a pas encore été payée\.$/u,
  ]);
  await expect(page.getByText(/^Montants valables encore\s+(?:10|9)\s/u)).toBeVisible();
  // Nothing else was written: no empty list of it.
  await expect(page.getByRole("heading", { name: "Autres messages et notes" })).toHaveCount(0);
  // No sum is typed (T43), and nothing is chosen for the operator.
  await expect(page.getByRole("textbox")).toHaveCount(3);
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-decider");

  // Each side's words have their own field, and never speak of the other (T9).
  await expect(page.getByText(/^Ne dites pas ce que la boutique a répondu/u)).toBeVisible();
  await expect(page.getByText(/^N’écrivez ni le nom, ni le numéro, ni les mots de l’acheteur/u)).toBeVisible();
  await button(page, "Vérifier la décision").click();
  await expect(page.getByText("Choisissez la décision.")).toBeVisible();
  await expect(page.locator("#choice-legend")).toBeFocused();
  await expect(page.locator(".field-error").filter({ hasText: /\S/u })).toHaveCount(4);

  // Given back once handed over: what became of the product is asked.
  await choice(page, "Pas fourni comme convenu").check();
  await write(page);
  await button(page, "Vérifier la décision").click();
  await expect(page.getByText("Dites où est le produit.")).toBeVisible();
  await expect(page.locator("#product-legend")).toBeFocused();
  await expect(page.getByText("Si l’acheteur l’a encore, il doit d’abord le rapporter à la boutique.")).toBeVisible();
  await shoot(page, "S07-decider-produit");
  await page.getByRole("radio", { name: "Rapporté à la boutique" }).check();
  await review(page);
  const check = actions(page);
  await expect(fact(check, "Décision")).toContainText("Pas fourni comme convenu");
  await expect(fact(check, "Décision")).toContainText("à rendre à l’acheteur.");
  await expect(fact(check, "Le produit")).toHaveText("Rapporté à la boutique");
  await expect(fact(check, "Ce que lira l’acheteur")).toHaveText(TO_BUYER);
  await expect(fact(check, "Ce que lira la boutique")).toHaveText(TO_SHOP);
  await expect(fact(check, "Motif interne")).toHaveText(WHY);
  await accessible(page);
  await shoot(page, "S07-decider-verification");

  // Its words can be taken up again; nothing was sent.
  await button(page, "Modifier").click();
  await expect(words(page, "Ce que lira l’acheteur")).toHaveValue(TO_BUYER);
  expect(await sent("decision")).toHaveLength(0);
  await review(page);
  // The case is read again once decided: what's done is said even when that read fails.
  await mock(context, { getStudioSupportCase: "code=502", decideStudioCase: "example=web-decided-back" });
  await button(page, /^Confirmer\s: pas fourni comme convenu$/u).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("L’acheteur et la boutique peuvent la lire.")).toBeVisible();
  await expect(page.locator("main form")).toHaveCount(0);
  await shoot(page, "S07-decider-fait");
  const [made, ...more] = await sent("decision");
  expect(more).toHaveLength(0);
  expect(made).toMatchObject({
    body: {
      preview_id: "prv_case_ben",
      decision: "given_back",
      product: "returned",
      message: TO_BUYER,
      shop_message: TO_SHOP,
      reason: WHY,
    },
    ifMatch: '"5"',
  });
  expect(made?.idempotencyKey).toMatch(KEY);

  await mock(context, { getStudioSupportCase: "example=web-money-case-decided" });
  await page.getByRole("link", { name: "Revenir au dossier" }).click();
  await expect(page.getByRole("region", { name: "Décision", exact: true })).toContainText("Pas fourni comme convenu");
});

test("S07 / Décider: remis comme convenu asks nothing of the product, and names what still holds the money", async ({
  page,
  context,
}) => {
  await open(page, context, "web-decide-case", "web-decide-held", { decideStudioCase: "example=web-decided-agreed" });
  await expect(effects(page, "Remis comme convenu")).toHaveText([
    "Remis comme convenu",
    "Cette décision ne rend pas d’argent à l’acheteur.",
    /^L’argent de la boutique reste bloqué pour une autre raison\s:$/u,
    "La boutique n’a pas de compte de versement utilisable pour l’instant.",
  ]);
  await choice(page, "Remis comme convenu").check();
  await expect(page.getByRole("group", { name: /^Où est le produit/u })).toHaveCount(0);
  await write(page);
  await review(page);
  await button(page, /^Confirmer\s: remis comme convenu$/u).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  const [made] = await sent("decision");
  expect(made?.body).not.toHaveProperty("product");
  expect(made?.body).toMatchObject({ decision: "supplied_as_agreed" });
});

test("S07 / Décider: about a sale reported again, nothing of the shop's money moves, nor when it leaves (FQ145)", async ({
  page,
  context,
}) => {
  await open(page, context, "web-decide-case-again", "web-decide-again");
  await expect(effects(page, "Remis comme convenu")).toHaveText([
    "Remis comme convenu",
    "Cette décision ne rend pas d’argent à l’acheteur.",
    "Cette décision ne change rien à l’argent de la boutique.",
  ]);
  // The shop wasn't heard about this report: its money can't go back yet (FQ128).
  await expect(actions(page).getByRole("radio")).toHaveCount(1);
  await expect(
    page.getByText(/^Pour décider «\sPas fourni comme convenu\s», posez d’abord une question à la boutique/u),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-decider-de-nouveau");

  // The first decision is contested too: that case holds the money, not this one.
  await open(page, context, "web-decide-case-again-beside", "web-decide-again-beside");
  await expect(effects(page, "Remis comme convenu")).toHaveText([
    "Remis comme convenu",
    "Cette décision ne rend pas d’argent à l’acheteur.",
    /^L’argent de la boutique reste bloqué pour une autre raison\s:$/u,
    "Un autre dossier est ouvert sur cet achat.",
  ]);

  // Decided, and contested in its turn: it still holds nothing.
  await open(page, context, "web-money-case-again-appealed", "web-decide-again-appeal");
  await expect(effects(page, "Garder «")).toHaveText([
    /^Garder «\sRemis comme convenu\s»$/u,
    "Cette décision ne rend pas d’argent à l’acheteur.",
    "Cette décision ne change rien à l’argent de la boutique.",
  ]);
});

test("S07 / Décider: a shop already paid would owe that money, and a payout on its way makes it wait", async ({
  page,
  context,
}) => {
  await open(page, context, "web-decide-paid-case", "web-decide-paid");
  await expect(effects(page, "Remis comme convenu").last()).toHaveText(
    "La boutique garde l’argent qu’elle a déjà reçu.",
  );
  await expect(effects(page, "Pas fourni comme convenu")).toHaveText([
    "Pas fourni comme convenu",
    /^10\s000\sF\sCFA à rendre à l’acheteur\.$/u,
    /^La boutique a déjà été payée\s: elle devra rendre 10\s000\sF\sCFA\.$/u,
    "Le remboursement partira quand cet argent sera revenu chez le partenaire.",
  ]);
  await shoot(page, "S07-decider-boutique-payee");

  await open(page, context, "web-decide-paying-case", "web-decide-paying", {
    decideStudioCase: "example=web-decided-waiting",
  });
  await expect(effects(page, "Remis comme convenu").last()).toHaveText(
    "Cette décision ne change rien au versement de la boutique.",
  );
  // On its way, or contradicted: nobody knows yet whether the shop was paid (T34).
  await expect(effects(page, "Pas fourni comme convenu")).toHaveText([
    "Pas fourni comme convenu",
    /^10\s000\sF\sCFA à rendre à l’acheteur\.$/u,
    /^On ne sait pas encore si la boutique a été payée\. Si oui, elle devra rendre 10\s000\sF\sCFA\s; sinon, cette somme sera retirée de son argent\.$/u,
    "La décision s’appliquera dès qu’on le saura. D’ici là, ni l’acheteur ni la boutique ne la lisent.",
  ]);
  await choice(page, "Pas fourni comme convenu").check();
  await page.getByRole("radio", { name: "Jamais reçu par l’acheteur" }).check();
  await write(page);
  await review(page);
  await button(page, /^Confirmer\s: pas fourni comme convenu$/u).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  // Nobody is said to read it yet (ADR-077).
  await expect(page.getByText(/^Elle s’appliquera dès qu’on saura si la boutique a été payée/u)).toBeVisible();
  await expect(page.getByText("peuvent la lire")).toHaveCount(0);
  await shoot(page, "S07-decider-en-attente");
});

test("S07 / Décider: the money goes back only once the shop was heard", async ({ page, context }) => {
  await open(page, context, "web-money-case-promised", "web-decide-early");
  await expect(choice(page, "Remis comme convenu")).toBeVisible();
  await expect(choice(page, "Pas fourni comme convenu")).toHaveCount(0);
  await expect(
    page.getByText(
      /^Pour décider «\sPas fourni comme convenu\s», attendez la réponse de la boutique\. Elle a jusqu’au 9\s+décembre à 9\s+h\.$/u,
    ),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-decider-trop-tot");
});

test("S07 / Décider: a buyer who contests is answered with the first decision kept, or with the money back", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-appealed", "web-decide-appeal", {
    resolveStudioSupportCase: "example=web-decided-kept",
  });
  // Nobody else is waited for: the answer is what's written here.
  await expect(page.getByRole("region", { name: "Recours" })).toContainText("Envoyé le");
  await expect(page.getByText("En attente de la réponse")).toHaveCount(0);
  // What they contest, in the words they read, stands with the case's other messages.
  await expect(page.getByRole("region", { name: "Autres messages et notes" })).toContainText("Dossier résolu");
  await expect(actions(page).getByRole("radio")).toHaveCount(2);
  await choice(page, "Garder «\\sRemis comme convenu").check();
  // The shop is told nothing new.
  await expect(words(page, "Ce que lira la boutique")).toHaveCount(0);
  await words(page, "Ce que lira l’acheteur").fill("La décision est maintenue.");
  await words(page, "Motif interne").fill("Aucun élément nouveau.");
  await shoot(page, "S07-decider-recours");
  await review(page);
  await button(page, "Confirmer et garder la décision").click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(page.getByText("L’acheteur peut lire votre réponse.")).toBeVisible();
  expect(await sent("decision")).toHaveLength(0);
  expect(await sent("resolution")).toMatchObject([
    {
      body: { action: "answer_appeal", message: "La décision est maintenue.", reason: "Aucun élément nouveau." },
      ifMatch: '"7"',
    },
  ]);

  // The shop was never asked, or the decision came before its answer: only the first decision can be kept, and the way
  // to the money is said.
  for (const [asked, way] of [
    [
      "web-money-case-appealed-unasked",
      /^Pour décider «\sPas fourni comme convenu\s», posez d’abord une question à la boutique/u,
    ],
    [
      "web-money-case-appealed-unanswered",
      /^Pour décider «\sPas fourni comme convenu\s», posez de nouveau la question à la boutique/u,
    ],
  ] as const) {
    await open(page, context, asked, "web-decide-appeal-early");
    await expect(actions(page).getByRole("radio")).toHaveCount(1);
    await expect(page.getByText(way)).toBeVisible();
  }
});

test("S07 / Décider: ten minutes on the API's clock, then the sums are asked again and the words stay (T1)", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await open(page, context, "web-decide-case", "web-decide-moved");
  await choice(page, "Pas fourni comme convenu").check();
  await write(page);
  await words(page, "Motif interne").focus();
  await page.clock.runFor(601_000);
  // Said while the words are being typed, it takes neither the fields nor the focus: only the check waits.
  await expect(page.getByRole("alert").filter({ hasText: "Montants à revoir" })).toBeVisible();
  await expect(words(page, "Motif interne")).toBeFocused();
  await expect(words(page, "Motif interne")).toHaveValue(WHY);
  await expect(button(page, "Vérifier la décision")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-decider-perime");
  await button(page, "Voir les montants à jour").click();
  await expect(page.getByText(/^La boutique a déjà été payée/u)).toBeVisible();
  await expect(choice(page, "Pas fourni comme convenu")).toBeChecked();
  await expect(words(page, "Ce que lira l’acheteur")).toHaveValue(TO_BUYER);
  await expect(page.getByText(/^Montants valables encore/u)).toBeVisible();

  // Out of time during the check, it can't be confirmed: nothing stays to press but the new sums.
  await page.getByRole("radio", { name: "Rapporté à la boutique" }).check();
  await button(page, "Vérifier la décision").click();
  await expect(button(page, /^Confirmer/u)).toBeVisible();
  await page.clock.runFor(601_000);
  await expect(page.getByRole("heading", { name: "Montants à revoir" })).toBeFocused();
  await expect(button(page, /^Confirmer/u)).toHaveCount(0);
  await button(page, "Voir les montants à jour").click();
  await expect(words(page, "Ce que lira l’acheteur")).toHaveValue(TO_BUYER);
  expect(await sent("decision")).toHaveLength(0);
});

test("S07 / Décider: sums that moved, or a case decided meanwhile, decide nothing", async ({ page, context }) => {
  await open(page, context, "web-decide-case", "web-decide-moved", { decideStudioCase: "example=web-decided-stale" });
  await choice(page, "Pas fourni comme convenu").check();
  await page.getByRole("radio", { name: "Rapporté à la boutique" }).check();
  await write(page);
  await review(page);
  await button(page, /^Confirmer/u).click();
  await expect(result(page)).toHaveText("La situation a changé");
  await expect(result(page)).toBeFocused();
  // Read again: the shop was paid meanwhile, and the check is made anew.
  await expect(page.getByText(/^La boutique a déjà été payée/u)).toBeVisible();
  await expect(button(page, "Vérifier la décision")).toBeVisible();
  await expect(words(page, "Motif interne")).toHaveValue(WHY);
  await accessible(page);
  await shoot(page, "S07-decider-montants-changes");

  await open(page, context, "web-decide-case-taken", "web-decide", { decideStudioCase: "example=web-decided-changed" });
  await choice(page, "Remis comme convenu").check();
  await write(page);
  await review(page);
  await button(page, /^Confirmer/u).click();
  await expect(result(page)).toHaveText("Ce dossier est déjà décidé");
  // What was recorded isn't this operator's, and their words aren't lost.
  await expect(page.getByText("Votre envoi n’a rien changé.")).toBeVisible();
  await myWords(page, "Votre texte, non enregistré");
  await expect(page.getByRole("link", { name: "Revenir au dossier" })).toHaveAttribute("href", CASE);
  await shoot(page, "S07-decider-deja-decide");
});

test("S07 / Décider: words never sent aren't lost when someone else decided while the sums were asked again", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await open(page, context, "web-decide-case-taken", "web-decide");
  await choice(page, "Remis comme convenu").check();
  await write(page);
  await page.clock.runFor(601_000);
  await button(page, "Voir les montants à jour").click();
  await expect(result(page)).toHaveText("Ce dossier est déjà décidé");
  await myWords(page, "Votre texte, non enregistré");
  // Nothing was sent, so nothing is said of a send.
  await expect(page.getByText(/envoi/u)).toHaveCount(0);
  expect(await sent("decision")).toHaveLength(0);

  // The words typed for the shop, before choosing to keep the first decision, were for no one.
  await open(page, context, "web-decide-appeal-taken", "web-decide-appeal");
  await choice(page, "Pas fourni comme convenu").check();
  await write(page);
  await choice(page, "Garder «\\sRemis comme convenu").check();
  await page.clock.runFor(601_000);
  await button(page, "Voir les montants à jour").click();
  await expect(result(page)).toHaveText("Ce dossier est déjà décidé");
  await myWords(page, "Votre texte, non enregistré", null);
});

test("S07 / Décider: words changed after a lost answer, then refused, are told from the ones in doubt", async ({
  page,
  context,
}) => {
  await open(page, context, "web-decide-case-taken", "web-decide", { decideStudioCase: "code=502" });
  await choice(page, "Remis comme convenu").check();
  await write(page);
  await words(page, "Ce que lira l’acheteur").fill("Un premier texte.");
  await review(page);
  await button(page, /^Confirmer/u).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await button(page, "Modifier").click();
  await words(page, "Ce que lira l’acheteur").fill(TO_BUYER);
  await mock(context, {
    getStudioSupportCase: "example=web-decide-case-taken",
    previewStudioCaseDecision: "example=web-decide",
    decideStudioCase: "example=web-decided-changed",
  });
  await review(page);
  await button(page, /^Confirmer/u).click();
  await expect(result(page)).toHaveText("Ce dossier est déjà décidé");
  await expect(
    page.getByText(
      "Votre dernier envoi n’a rien changé. Un envoi précédent, resté sans réponse, a peut-être été enregistré.",
    ),
  ).toBeVisible();
  await myWords(page, "Votre dernier texte");
});

test("S07 / Décider: a case that changed while its sums were asked again is to be read first, its new words shown", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await open(page, context, "web-decide-case-added", "web-decide-moved");
  await choice(page, "Remis comme convenu").check();
  await write(page);
  await page.clock.runFor(601_000);
  await button(page, "Voir les montants à jour").click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(result(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Autres messages et notes" })).toContainText(
    "La boutique me l’a échangé ce matin.",
  );
  await expect(words(page, "Ce que lira l’acheteur")).toHaveValue(TO_BUYER);
  await accessible(page);
  await shoot(page, "S07-decider-dossier-change");
});

test("S07 / Décider: no answer is said as a doubt, outlives the ten minutes, and is settled by the same press sent again", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await open(page, context, "web-decide-case", "web-decide", { decideStudioCase: "code=502" });
  await choice(page, "Remis comme convenu").check();
  await write(page);
  await button(page, "Vérifier la décision").click();
  await page.clock.runFor(1_000);
  await button(page, /^Confirmer/u).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Décision enregistrée")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-decider-sans-reponse");
  // The sums' time is over: only the same key can say whether it was decided.
  await page.clock.runFor(601_000);
  await expect(page.getByRole("heading", { name: "Montants à revoir" })).toHaveCount(0);
  await mock(context, {
    getStudioSupportCase: "example=web-decide-case",
    previewStudioCaseDecision: "example=web-decide",
    decideStudioCase: "example=web-decided-agreed",
  });
  await button(page, /^Confirmer/u).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  const [first, second, ...more] = await sent("decision");
  expect(more).toHaveLength(0);
  expect(second?.idempotencyKey).toMatch(KEY);
  expect([second?.idempotencyKey, second?.ifMatch, second?.body]).toEqual([
    first?.idempotencyKey,
    first?.ifMatch,
    first?.body,
  ]);
});

test("S07 / Décider: a role or a case gone when the decision is sent takes the case off the page (T6, T7)", async ({
  page,
  context,
}) => {
  for (const [answer, title] of [
    ["code=403, example=FORBIDDEN", /^Le service a refusé cette action/u],
    ["code=404, example=NOT_FOUND", /introuvable/u],
  ] as const) {
    await open(page, context, "web-decide-case", "web-decide", { decideStudioCase: answer });
    await choice(page, "Remis comme convenu").check();
    await write(page);
    await review(page);
    await button(page, /^Confirmer/u).click();
    await expect(result(page)).toHaveText(title);
    await expect(result(page)).toBeFocused();
    for (const gone of ["La grille du ventilateur", "D4VS-7NKE", TO_BUYER, "Boutique A"]) {
      await expect(page.locator("main")).not.toContainText(gone);
    }
    await accessible(page);
  }
});

test("S07 / Décider: before the page's scripts run, sums that can't be read keep what was typed (T13)", async ({
  page,
  context,
}) => {
  await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => route.abort());
  await open(page, context, "web-decide-case", "web-decide");
  await choice(page, "Remis comme convenu").check();
  await write(page);
  await mock(context, { getStudioSupportCase: "example=web-decide-case", previewStudioCaseDecision: "code=502" });
  await button(page, "Vérifier la décision").click();
  await expect(page.getByRole("heading", { name: "Montants indisponibles" })).toBeVisible();
  await mock(context, {
    getStudioSupportCase: "example=web-decide-case",
    previewStudioCaseDecision: "example=web-decide",
  });
  await button(page, "Voir les montants à jour").click();
  await expect(choice(page, "Remis comme convenu")).toBeChecked();
  await expect(words(page, "Ce que lira l’acheteur")).toHaveValue(TO_BUYER);
  await expect(words(page, "Motif interne")).toHaveValue(WHY);
  expect(await sent("decision")).toHaveLength(0);
});

test("S07 / Décider: before the page's scripts run, a lost answer stays in doubt whatever can be read next (T13, T54)", async ({
  page,
  context,
}) => {
  await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => route.abort());
  await open(page, context, "web-decide-case", "web-decide");
  await choice(page, "Remis comme convenu").check();
  await write(page);
  await button(page, "Vérifier la décision").click();
  await mock(context, {
    getStudioSupportCase: "example=web-decide-case",
    previewStudioCaseDecision: "code=502",
    decideStudioCase: "code=502",
  });
  await button(page, /^Confirmer/u).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(page.getByText(EARLIER)).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Montants indisponibles" })).toBeVisible();
  // Nothing to confirm again without the sums, and nothing said to be unchanged.
  await expect(page.getByText(/Confirmez-la|Rien n’a été/u)).toHaveCount(0);
  await expect(button(page, /^Confirmer/u)).toHaveCount(0);

  // The case moved meanwhile, and is still to be decided: what was sent stays in doubt.
  await mock(context, {
    getStudioSupportCase: "example=web-decide-case-moved",
    previewStudioCaseDecision: "example=web-decide",
  });
  await button(page, "Voir les montants à jour").click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(page.getByText(EARLIER)).toBeVisible();
  await expect(page.getByText(/Rien n’a été/u)).toHaveCount(0);
  await expect(words(page, "Ce que lira l’acheteur")).toHaveValue(TO_BUYER);

  // Decided since, maybe by that send: the words shown are the last ones typed, which weren't sent.
  await words(page, "Ce que lira l’acheteur").fill("Un second texte.");
  await mock(context, { getStudioSupportCase: "example=web-money-case-decided" });
  await button(page, "Vérifier la décision").click();
  await expect(result(page)).toHaveText("Ce dossier est déjà décidé");
  await expect(page.getByText(EARLIER)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Votre dernier texte" })).toBeVisible();
  await expect(page.locator(".kept-text").first()).toHaveText("Un second texte.");
});

test("S07 / Décider: before the page's scripts run, a case that changed meanwhile is read before its check (T13)", async ({
  page,
  context,
}) => {
  await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => route.abort());
  await open(page, context, "web-decide-case-added", "web-decide");
  await choice(page, "Remis comme convenu").check();
  await write(page);
  await button(page, "Vérifier la décision").click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(button(page, /^Confirmer/u)).toHaveCount(0);
  await expect(words(page, "Ce que lira l’acheteur")).toHaveValue(TO_BUYER);
  // Read again, it's checked at its new version.
  await button(page, "Vérifier la décision").click();
  await expect(button(page, /^Confirmer/u)).toBeVisible();
  expect(await sent("decision")).toHaveLength(0);
});

test("S07 / Décider: a case with nothing to decide, sums that can't be read, and a case or a role gone", async ({
  page,
  context,
}) => {
  await open(page, context, "web-money-case-decided", "web-decide");
  await expect(result(page)).toHaveText("Ce dossier est déjà décidé");
  // Nothing was asked of the API for it.
  expect(await sent("decision-previews")).toHaveLength(0);
  await open(page, context, "web-money-case-waiting", "web-decide");
  await expect(result(page)).toHaveText("Une décision est déjà prise");
  await open(page, context, "web-decide-case", "web-decide-closed");
  await expect(result(page)).toHaveText("Rien à décider ici");

  await open(page, context, "web-decide-case", "code=502");
  await expect(page.getByRole("heading", { name: "Montants indisponibles" })).toBeVisible();
  await expect(page.getByText("Le service ne répond pas. Rien n’a été modifié.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-decider-indisponible");
  await mock(context, {
    getStudioSupportCase: "example=web-decide-case",
    previewStudioCaseDecision: "example=web-decide",
  });
  await button(page, "Voir les montants à jour").click();
  await expect(choice(page, "Remis comme convenu")).toBeVisible();

  await open(page, context, "code=404", "web-decide", { getStudioSupportCase: "code=404" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dossier introuvable");
  await open(page, context, "web-decide-case", "web-decide", { getStudioOverview: "example=support" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accès refusé");
  expect(await sent("decision-previews")).toHaveLength(0);
  await open(page, context, "web-decide-case", "web-decide");
  await expect(wayBack(page)).toHaveAttribute("href", CASE);
});
