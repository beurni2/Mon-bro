// S12 and S07, correcting Mon Bro's accounts, against the contract's mock (spec §16, §17, §19; ux §20; F13; FQ127, FQ129;
// T6, T7, T9, T13, T34, T38, T40, T42, T43, T44, T54): for a difference with the partner, or a payment it took back, one
// person says what happened, among what the server offers, with what each would change; another approves it, or not; and
// money no order holds is given back to whoever paid it. Each is sent once, whatever the answer, and never with a sum.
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
  studioSession,
} from "./helpers.ts";

const LIST = "/finances/differences";
const FAN = `${LIST}/dif_ventilateur`;
const POLO = "/assistance/dossiers/cas_recovery_polo";
const API = "/v1/studio";
const KEY = /^[0-9a-f-]{36}$/u;
const WHY = "Le partenaire confirme par écrit 500 F de frais.";
const TO_SHOP = "Le client a repris son paiement : cette somme est à votre charge.";
const SIMULATION = "Simulation — aucun argent réel";

const read = (example: string) => ({ getStudioDifference: `example=${example}` });
const readCase = (example: string) => ({ getStudioSupportCase: `example=${example}` });
async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>>,
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
  await page.goto(path);
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) =>
  (await seenByApi()).filter((r) => r.method === "POST" && r.path === `${API}${path}`);
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const panel = (page: Page) => page.locator("#result-title");
/** What was just done, under its title. */
const said = (page: Page) =>
  page
    .getByRole("status")
    .filter({ has: panel(page) })
    .locator("p");
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });
/** Why somebody approves, refuses, or takes back their own: beside the proposal's own reason. */
const note = (page: Page) => page.getByRole("textbox", { name: "Votre motif", exact: true });
const choice = (page: Page, name: string) => page.getByRole("radio", { name: new RegExp(`^${name}`, "u") });
/** What each choice says it changes, under its name. */
const choices = (page: Page) => page.getByRole("group").locator("label");
/** The form's own errors, not the page's announcer. */
const errors = (page: Page) => page.locator("main form [role=alert]").filter({ hasText: /./u });

/** What the page doesn't need stays out of its HTML and its payload (T9, T13). */
async function nothingUnshown(page: Page): Promise<void> {
  // Read on its own: a page reached by a link still holds the payload of the one before.
  await page.reload();
  await scripted(page, "form.edit-form");
  const html = await sentHtml(page);
  for (const id of ["br_", "zone_", "mer_", "ord_", "usr_", "upl_"]) expect(html, id).not.toContain(`"${id}`);
  expect(html).not.toMatch(/\+226\s*\d|SIM-/u);
}

test("S12 / Corriger nos comptes: what happened and why, proposed once, with what each choice would change", async ({
  page,
  context,
}) => {
  const choicesMade = { ...read("amount"), proposeStudioDifferenceCorrection: "example=proposed" };
  await open(page, context, `${FAN}?curseur=page-2`, choicesMade);
  const way = section(page, "Régler cette différence");
  await expect(way.getByRole("link")).toHaveText(["Corriger nos comptes"]);
  await accessible(page);
  await shoot(page, "S12-difference-a-regler");
  await way.getByRole("link").click();
  await expect(page).toHaveURL(`${BASE}${FAN}/corriger?curseur=page-2`);
  await expect(title(page)).toHaveText("Corriger nos comptes");
  await expect(page.getByText(/^Différence K2DP-8XHT$/u)).toBeVisible();
  await expect(page.getByText(SIMULATION)).toBeVisible();
  await expect(
    page.getByText(/^Remboursement à un acheteur\s: 5\s000\sF\sCFA chez nous, 5\s500\sF\sCFA chez le partenaire\.$/u),
  ).toBeVisible();
  await expect(
    page.getByText("Rien ne change tant qu’une autre personne n’a pas approuvé la correction."),
  ).toBeVisible();
  await expect(choices(page)).toHaveText([
    /^Frais gardés par le partenaire\s*Mon Bro paie 500\sF\sCFA de frais\.$/u,
    /^Nos comptes sont justes\s*Nos comptes ne changent pas\. Si le partenaire s’est trompé, c’est à lui de corriger son côté\.\s*Il faut d’abord joindre la réponse écrite du partenaire\.$/u,
    /^Perte à la charge de Mon Bro\s*Mon Bro perd 500\sF\sCFA\. Ni l’acheteur ni la boutique ne les paient\.$/u,
  ]);
  // What all of them would free is said once, under them.
  await expect(fact(page, "Une fois la correction approuvée")).toHaveText(
    /^Achat H6WN-2PQD\s: 10\s000\sF\sCFA pour Boutique A · Gounghin ne seront plus bloqués\.$/u,
  );
  await expect(choice(page, "Nos comptes sont justes")).toBeDisabled();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-corriger-nos-comptes");

  // Nothing said: both are asked for, the first of them under the cursor, and nothing is sent.
  await button(page, "Proposer la correction").click();
  await expect(errors(page)).toHaveText(["Choisissez comment régler cette différence.", /./u]);
  await expect(page.locator("#kind-legend")).toBeFocused();
  await accessible(page);
  await shoot(page, "S12-corriger-incomplet", ["390"]);
  await choice(page, "Frais gardés par le partenaire").check();
  await button(page, "Proposer la correction").click();
  await expect(errors(page)).toHaveCount(1);
  await expect(reason(page)).toBeFocused();
  expect(await sent("/differences/dif_ventilateur/corrections")).toEqual([]);

  await reason(page).fill(`  ${WHY} `);
  await button(page, "Proposer la correction").click();
  await expect(panel(page)).toHaveText("Correction proposée");
  await expect(panel(page)).toBeFocused();
  await expect(page.getByText("Une autre personne doit l’approuver. Rien n’a encore changé.")).toBeVisible();
  const [only, ...others] = await sent("/differences/dif_ventilateur/corrections");
  expect(others).toEqual([]);
  // What happened and why, at the version read: never a sum (T43).
  expect(only).toMatchObject({ body: { kind: "partner_fee", reason: WHY }, ifMatch: '"2"' });
  expect(only?.idempotencyKey).toMatch(KEY);
  await accessible(page);
  await shoot(page, "S12-correction-proposee");
  await link(page, "Revenir à la différence").click();
  await expect(page).toHaveURL(`${BASE}${FAN}?curseur=page-2`);
});

test("S12 / Corriger nos comptes: what each kind of difference offers, in the server's own sums", async ({
  page,
  context,
}) => {
  // Received with more than was asked: the payment counts for its order, and the rest goes back.
  await open(page, context, `${LIST}/dif_trop/corriger`, read("too_much"));
  await expect(choices(page)).toHaveText([
    /^Compter ce paiement pour son achat\s*Ce paiement de 3\s500\sF\sCFA compte pour l’achat W4BZ-9KPS\.\s*500\sF\sCFA de trop sont à rendre à l’acheteur\.$/u,
  ]);
  await shoot(page, "S12-corriger-paiement-en-trop", ["390", "1280"]);

  // What would still be held for another reason is never said payable (T42).
  await mock(context, read("twice"));
  await page.goto(`${LIST}/dif_double/corriger`);
  await expect(fact(page, "Une fois la correction approuvée")).toHaveText(
    /resteront bloqués pour une autre raison\.$/u,
  );

  // Only the partner's written answer lets our side stand: it's attached first.
  await mock(context, read("missing_payout"));
  await page.goto(`${LIST}/dif_versement/corriger?curseur=page-2`);
  await expect(choice(page, "Nos comptes sont justes")).toBeDisabled();
  await expect(button(page, "Proposer la correction")).toHaveCount(0);
  await expect(reason(page)).toHaveCount(0);
  await expect(link(page, "Joindre une preuve")).toHaveAttribute("href", `${LIST}/dif_versement/preuve?curseur=page-2`);
  await accessible(page);
  await shoot(page, "S12-corriger-preuve-d-abord");
  // Of money that no line says, each of the three needs it: that's said once, and so is the way to attach it.
  await mock(context, read("off_statement"));
  await page.goto(`${LIST}/dif_sans_ligne/corriger`);
  await expect(choices(page)).toHaveText([
    /^Nos comptes sont justes\s*Nos comptes ne changent pas\. Si le partenaire s’est trompé, c’est à lui de corriger son côté\.$/u,
    /^Frais gardés par le partenaire\s*Mon Bro paie 1\s200\sF\sCFA de frais\.$/u,
    /^Perte à la charge de Mon Bro\s*Mon Bro perd 1\s200\sF\sCFA\. Ni l’acheteur ni la boutique ne les paient\.$/u,
  ]);
  await expect(page.getByText("Il faut d’abord joindre la réponse écrite du partenaire.")).toHaveCount(1);
  await expect(link(page, "Joindre une preuve")).toHaveAttribute("href", `${LIST}/dif_sans_ligne/preuve`);
  await expect(button(page, "Proposer la correction")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-corriger-preuve-pour-tous");

  // A payout of which a message alone says another sum: a statement may give more to choose from.
  await mock(context, read("web-difference-before-statement"));
  await page.goto(`${LIST}/dif_versement`);
  await expect(section(page, "Montants différents")).toContainText(
    "Les choix pour régler cette différence peuvent s’afficher ici après un prochain relevé ou une réponse du partenaire.",
  );
  await expect(link(page, "Corriger nos comptes")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S12-difference-avant-le-releve", ["390", "1280"]);
  // Then our side stands with the partner's written answer, and that says the payout is confirmed: something changes.
  await mock(context, read("web-difference-other-sum"));
  await page.goto(`${LIST}/dif_versement`);
  await expect(page.locator("main")).not.toContainText("après un prochain relevé");
  await link(page, "Corriger nos comptes").click();
  await expect(choices(page)).toHaveText([/^Nos comptes sont justes\s*45\s000\sF\sCFA comptent comme envoyés\.$/u]);
  await accessible(page);
  await shoot(page, "S12-corriger-versement-confirme", ["390", "1280"]);
  // The partner sent it all, in parts: the sums don't differ, and two people still have to say that it's whole.
  await mock(context, read("web-difference-in-parts"));
  await page.goto(`${LIST}/dif_versement`);
  await expect(section(page, "En plusieurs fois chez le partenaire")).toContainText(
    /Versement à une boutique\s: 45\s000\sF\sCFA demandés\. Le partenaire a la même somme, en plusieurs fois\./u,
  );
  await expect(page.locator("main")).not.toContainText(/Montants différents|Montant de la différence/u);
  await expect(link(page, "Corriger nos comptes")).toBeVisible();
  await accessible(page);
  await shoot(page, "S12-difference-en-plusieurs-fois", ["390", "1280"]);
  // Sent twice, says the partner, and its statement has it once: only our side may stand yet, and more may come.
  await mock(context, read("web-difference-stated-once"));
  await page.goto(`${LIST}/dif_versement`);
  const twice = section(page, "En double chez le partenaire");
  const more = "D’autres choix peuvent s’ajouter après un prochain relevé ou une réponse du partenaire.";
  await expect(twice).toContainText(more);
  await expect(link(page, "Corriger nos comptes")).toBeVisible();
  // Once a statement has both, a loss may be chosen, and nothing more is announced.
  await mock(context, read("twice"));
  await page.reload();
  await expect(twice).toBeVisible();
  await expect(twice).not.toContainText(more);

  // A refund the partner has still to answer about comes first.
  await mock(context, read("waits"));
  await page.goto(FAN);
  const way = section(page, "Régler cette différence");
  await expect(way).toContainText(
    "Avant de corriger nos comptes, il faut la réponse du partenaire sur le remboursement B7RX-5NJD.",
  );
  await expect(way.getByRole("link")).toHaveText(["Ouvrir le remboursement B7RX-5NJD"]);
  await shoot(page, "S12-difference-attend-remboursement", ["390", "1280"]);
  await page.goto(`${FAN}/corriger`);
  await expect(page.locator("#none-title")).toHaveText("Rien à corriger pour le moment");
  await expect(page.locator("form.edit-form")).toHaveCount(0);
  await expect(link(page, "Ouvrir le remboursement B7RX-5NJD")).toHaveAttribute(
    "href",
    "/finances/remboursements/ref_ventilateur_ecart_2",
  );
  await accessible(page);
  await shoot(page, "S12-corriger-rien", ["390"]);
});

test("S12 / Correction à approuver: somebody else reads what it changes, then approves or refuses it, once", async ({
  page,
  context,
}) => {
  await open(page, context, FAN, { ...read("to_decide"), decideStudioCorrection: "example=approved" });
  const way = section(page, "Correction à approuver");
  await expect(way).toContainText("Une correction attend votre accord.");
  await way.getByRole("link", { name: "Lire et décider" }).click();
  await expect(title(page)).toHaveText("Correction à approuver");
  await expect(page.locator("form.edit-form .facts > div")).toHaveText([
    /^Correction\s*Frais gardés par le partenaire$/u,
    /^Ce qui change\s*Mon Bro paie 500\sF\sCFA de frais\.\s*Achat H6WN-2PQD\s: 10\s000\sF\sCFA pour Boutique A · Gounghin ne seront plus bloqués\.$/u,
    /^Proposée par\s*L’équipe Mon Bro\s*8\s+décembre à 10:20$/u,
    `Motif${WHY}`,
    "PreuvesLire les preuves jointes",
  ]);
  await expect(link(page, "Lire les preuves jointes")).toHaveAttribute("href", FAN);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-correction-a-approuver");
  // Nothing is approved without a reason.
  await button(page, "Approuver la correction").click();
  await expect(note(page)).toBeFocused();
  expect(await sent("/corrections/cor_frais/decision")).toEqual([]);
  await note(page).fill("Vu avec le relevé.");
  await button(page, "Approuver la correction").click();
  await expect(panel(page)).toHaveText("Correction approuvée");
  await expect(page.getByText("Cette différence est réglée.")).toBeVisible();
  const [only, ...others] = await sent("/corrections/cor_frais/decision");
  expect(others).toEqual([]);
  // At the correction's own version, not the difference's.
  expect(only).toMatchObject({ body: { decision: "approve", note: "Vu avec le relevé." }, ifMatch: '"1"' });
  expect(only?.idempotencyKey).toMatch(KEY);
  await shoot(page, "S12-correction-approuvee", ["390", "1280"]);

  await mock(context, { ...read("to_decide"), decideStudioCorrection: "example=refused" });
  await page.goto(`${FAN}/corriger`);
  await note(page).fill("Ces frais ne sont pas écrits au contrat.");
  await button(page, "Refuser la correction").click();
  await expect(panel(page)).toHaveText("Correction refusée");
  await expect(page.getByText("Nos comptes n’ont pas changé.")).toBeVisible();
});

test("S12 / Correction à approuver: whoever proposed it can only take it back (FQ127)", async ({ page, context }) => {
  await open(page, context, FAN, { ...read("proposed"), decideStudioCorrection: "example=withdrawn" });
  const way = section(page, "Correction à approuver");
  await expect(way).toContainText(/Vous l’avez proposée\s: une autre personne doit l’approuver\./u);
  await way.getByRole("link", { name: "Voir ma proposition" }).click();
  await expect(button(page, "Approuver la correction")).toHaveCount(0);
  await expect(button(page, "Refuser la correction")).toHaveCount(0);
  // « Annuler » is said once: leaving says where it goes.
  await expect(link(page, "Annuler")).toHaveCount(0);
  await expect(link(page, "Revenir à la différence")).toBeVisible();
  await expect(page.getByText(/^Vous l’avez proposée\s: une autre personne doit l’approuver\.$/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S12-ma-correction");
  await note(page).fill("Proposée par erreur.");
  await button(page, "Annuler ma proposition").click();
  await expect(panel(page)).toHaveText("Proposition annulée");
  expect((await sent("/corrections/cor_frais/decision"))[0]).toMatchObject({
    body: { decision: "refuse", note: "Proposée par erreur." },
  });
  // Its page says so too, everywhere the same.
  await mock(context, read("web-difference-correction-taken-back"));
  await link(page, "Revenir à la différence").click();
  const corrections = section(page, "Corrections");
  await expect(corrections.locator(".badge")).toHaveText("Annulée");
  await expect(fact(corrections, "Annulée par")).toHaveText(/8\s+décembre à 11\s+h$/u);
  await expect(page.locator("main")).toContainText("Correction annulée");
  await expect(page.locator("main")).not.toContainText(/Correction refusée|Refusée par/u);
  await accessible(page);
  await shoot(page, "S12-difference-correction-annulee", ["390", "1280"]);
});

test("S12 / Correction à approuver: nobody approves it while the partner has to answer about something else first", async ({
  page,
  context,
}) => {
  const wait = "Avant de corriger nos comptes, il faut la réponse du partenaire sur le remboursement B7RX-5NJD.";
  await open(page, context, FAN, {
    ...read("web-difference-correction-waits"),
    decideStudioCorrection: "example=refused",
  });
  const way = section(page, "Correction à approuver");
  await expect(way).toContainText(wait);
  await expect(way.getByRole("link")).toHaveText(["Ouvrir le remboursement B7RX-5NJD", "Lire la correction"]);
  await way.getByRole("link", { name: "Lire la correction" }).click();
  await expect(title(page)).toHaveText("Correction à approuver");
  await expect(page.getByText(wait)).toBeVisible();
  await expect(link(page, "Ouvrir le remboursement B7RX-5NJD")).toBeVisible();
  // Whose it is, the answer doesn't tell: nobody reads that it's theirs, and anyone may refuse it.
  await expect(page.locator("main")).not.toContainText("Vous l’avez proposée");
  await expect(button(page, "Approuver la correction")).toHaveCount(0);
  await expect(button(page, "Annuler ma proposition")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S12-correction-attend-le-partenaire", ["390", "1280"]);
  await note(page).fill("Ce n’est plus la bonne.");
  await button(page, "Refuser la correction").click();
  await expect(panel(page)).toHaveText("Correction refusée");
  expect((await sent("/corrections/cor_frais/decision"))[0]).toMatchObject({ body: { decision: "refuse" } });

  // Its author may do so too: the answer says that it was theirs.
  await mock(context, {
    ...read("web-difference-correction-waits"),
    decideStudioCorrection: "example=withdrawn",
  });
  await page.goto(`${FAN}/corriger`);
  await note(page).fill("Proposée par erreur.");
  await button(page, "Refuser la correction").click();
  await expect(panel(page)).toHaveText("Proposition annulée");
});

test("S12 / Rendre cet argent: money no order holds goes back to whoever paid it, and leads to its refund", async ({
  page,
  context,
}) => {
  const place = `${LIST}/dif_sans_demande`;
  await open(page, context, place, { ...read("not_asked"), giveBackStudioDifference: "example=given_back" });
  await section(page, "Régler cette différence").getByRole("link", { name: "Rendre cet argent" }).click();
  await expect(page).toHaveURL(`${BASE}${place}/rendre`);
  await expect(title(page)).toHaveText("Rendre cet argent");
  await expect(fact(page, "Somme à rendre")).toHaveText(
    /^4\s000\sF\sCFA\s*À la personne qui l’a payée, et à personne d’autre\.$/u,
  );
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-rendre-cet-argent");
  await reason(page).fill("Reçu sans demande de notre part.");
  await button(page, /^Rendre 4\s000\sF\sCFA$/u).click();
  await expect(panel(page)).toHaveText("Remboursement demandé");
  await expect(link(page, "Ouvrir le remboursement T5NR-2CXG")).toBeVisible();
  const [only, ...others] = await sent("/differences/dif_sans_demande/returns");
  expect(others).toEqual([]);
  expect(only).toMatchObject({ body: { reason: "Reçu sans demande de notre part." }, ifMatch: '"1"' });
  await accessible(page);
  await shoot(page, "S12-remboursement-demande");

  // A lost answer: the only press left is the same one, whose answer leads to the one refund.
  await resetSeen();
  await mock(context, { ...read("not_asked"), giveBackStudioDifference: "code=502" });
  await page.goto(`${place}/rendre`);
  await scripted(page, "form.edit-form");
  await reason(page).fill("Reçu sans demande de notre part.");
  await button(page, /^Rendre 4\s000\sF\sCFA$/u).click();
  await expect(panel(page)).toHaveText("Envoi peut-être enregistré");
  await mock(context, { ...read("not_asked"), giveBackStudioDifference: "example=given_back" });
  await button(page, "Réessayer").click();
  await expect(panel(page)).toHaveText("Remboursement demandé");
  const [first, second, ...more] = await sent("/differences/dif_sans_demande/returns");
  expect(more).toEqual([]);
  expect(second).toEqual(first);

  // A difference with nothing to give back has no such button, whatever its address says.
  await mock(context, read("amount"));
  await page.goto(`${FAN}/rendre`);
  await expect(page.locator("#none-title")).toHaveText("Rien à rendre pour le moment");
  await expect(page.locator("form.edit-form")).toHaveCount(0);
});

test("S12 / Corriger nos comptes: a lost answer is asked again under its own key, and each refusal is said", async ({
  page,
  context,
}) => {
  const lost = { ...read("amount"), proposeStudioDifferenceCorrection: "code=502" };
  await open(page, context, `${FAN}/corriger`, lost);
  await scripted(page, "form.edit-form");
  await choice(page, "Frais gardés par le partenaire").check();
  await reason(page).fill(WHY);
  await button(page, "Proposer la correction").click();
  await expect(panel(page)).toHaveText("Envoi peut-être enregistré");
  // Held as it was sent: the only press left is the same one.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(fact(page.locator("form.edit-form"), "Correction")).toHaveText("Frais gardés par le partenaire");
  await expect(reason(page)).toHaveAttribute("readonly", "");
  await accessible(page);
  await shoot(page, "S12-correction-sans-reponse");
  await mock(context, { ...read("amount"), proposeStudioDifferenceCorrection: "example=proposed" });
  await button(page, "Réessayer").click();
  await expect(panel(page)).toHaveText("Correction proposée");
  const [first, second, ...others] = await sent("/differences/dif_ventilateur/corrections");
  expect(others).toEqual([]);
  expect(second).toEqual(first);

  for (const [answer, heading, line] of [
    ["code=409, example=VERSION_CONFLICT", "Cette différence a changé", "Rien n’a été enregistré. Relisez"],
    ["code=409, example=STATE_CONFLICT", "Cette différence a changé", "Rien n’a été enregistré. Relisez"],
    ["code=404, example=NOT_FOUND", "Différence introuvable", ""],
    ["code=403, example=FORBIDDEN", /^Le service a refusé cette action/u, ""],
  ] as const) {
    await mock(context, { ...read("amount"), proposeStudioDifferenceCorrection: answer });
    await page.goto(`${FAN}/corriger`);
    await scripted(page, "form.edit-form");
    await choice(page, "Perte à la charge de Mon Bro").check();
    await reason(page).fill(WHY);
    await button(page, "Proposer la correction").click();
    await expect(panel(page), answer).toHaveText(heading);
    await expect(panel(page), answer).toBeFocused();
    if (line === "") {
      // Gone, or refused: nothing of it stays (T6, T7).
      await expect(page.locator("form.edit-form")).toHaveCount(0);
      await expect(page.getByText("K2DP-8XHT")).toHaveCount(0);
    } else {
      await expect(page.locator("main")).toContainText(line);
      await expect(reason(page)).toHaveValue(WHY);
    }
  }

  // Taken back, and another proposed meanwhile: the note written for the first never stands under the second.
  await mock(context, { ...read("to_decide"), decideStudioCorrection: "code=409, example=VERSION_CONFLICT" });
  await page.goto(`${FAN}/corriger`);
  await scripted(page, "form.edit-form");
  await note(page).fill("Frais écrits au contrat.");
  await mock(context, {
    ...read("web-difference-other-correction"),
    decideStudioCorrection: "code=409, example=VERSION_CONFLICT",
  });
  await button(page, "Approuver la correction").click();
  await expect(panel(page)).toHaveText("Cette différence a changé");
  await expect(fact(page.locator("form.edit-form"), "Correction")).toHaveText("Perte à la charge de Mon Bro");
  await expect(note(page)).toHaveValue("");
  await expect(page.locator("main section").filter({ hasText: "Votre texte, non enregistré" })).toContainText(
    "Frais écrits au contrat.",
  );
  await accessible(page);
  await shoot(page, "S12-autre-correction", ["390"]);
  // Still there after another press, to copy.
  await button(page, "Approuver la correction").click();
  await expect(note(page)).toBeFocused();
  await expect(page.locator("main")).toContainText("Frais écrits au contrat.");

  // What it would do moved since it was proposed: nothing is recorded, and what's open now is shown.
  await mock(context, { ...read("to_decide"), decideStudioCorrection: "code=409, example=PREVIEW_STALE" });
  await page.goto(`${FAN}/corriger`);
  await scripted(page, "form.edit-form");
  await note(page).fill("Vu avec le relevé.");
  await mock(context, { ...read("outdated"), decideStudioCorrection: "code=409, example=PREVIEW_STALE" });
  await button(page, "Approuver la correction").click();
  await expect(panel(page)).toHaveText("La situation a changé");
  await expect(title(page)).toHaveText("Corriger nos comptes");
  // The words of that decision are kept to copy, and never become the reason of a new proposal.
  await expect(fact(page, "Motif")).toHaveText("Vu avec le relevé.");
  await expect(reason(page)).toHaveValue("");
  await accessible(page);
  await shoot(page, "S12-correction-plus-possible");
});

test("S07 / Décider qui paie: a payment the partner took back is the shop's or Mon Bro's to bear, and the shop reads why", async ({
  page,
  context,
}) => {
  await open(page, context, `${POLO}?etat=open`, {
    ...readCase("web-correct-case"),
    proposeStudioCaseCorrection: "example=proposed",
  });
  const way = section(page, "Argent repris par le partenaire");
  await expect(way.getByRole("link")).toHaveText(["Décider qui paie"]);
  await accessible(page);
  await shoot(page, "S07-argent-repris-a-decider");
  await way.getByRole("link").click();
  await expect(page).toHaveURL(`${BASE}${POLO}/corriger?etat=open`);
  await expect(title(page)).toHaveText("Décider qui paie");
  await expect(page.getByText(/^Le partenaire a repris 1\s000\sF\sCFA\.$/u)).toBeVisible();
  await expect(choices(page)).toHaveText([
    /^À la charge de la boutique\s*1\s000\sF\sCFA en moins sur l’argent à verser à la boutique\.$/u,
    /^Perte à la charge de Mon Bro\s*Mon Bro perd 1\s000\sF\sCFA\. Ni l’acheteur ni la boutique ne les paient\.\s*Achat .+\s: 1\s000\sF\sCFA pour .+ ne seront plus bloqués\.$/u,
  ]);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-decider-qui-paie");
  await button(page, "Proposer la correction").click();
  await expect(errors(page)).toHaveText(["Choisissez qui paie cette somme.", /./u, /./u]);
  await choice(page, "À la charge de la boutique").check();
  await page.getByRole("textbox", { name: "Ce que lira la boutique", exact: true }).fill(TO_SHOP);
  await reason(page).fill("Polo remis, le client a repris son paiement.");
  await button(page, "Proposer la correction").click();
  await expect(panel(page)).toHaveText("Correction proposée");
  const [only, ...others] = await sent("/support-cases/cas_recovery_polo/corrections");
  expect(others).toEqual([]);
  expect(only).toMatchObject({
    body: { kind: "shop_bears", reason: "Polo remis, le client a repris son paiement.", shop_message: TO_SHOP },
    ifMatch: '"1"',
  });

  // Somebody else finds it in « Dossiers », where it says that it waits for them.
  await mock(context, {
    ...readCase("web-correct-case-to-decide"),
    listStudioSupportCases: "example=web-correct-cases",
    decideStudioCorrection: "example=case_approved",
  });
  await page.goto("/assistance/dossiers");
  await expect(page.getByRole("table").locator("tbody").getByRole("row")).toHaveText([
    /^Argent à récupérer\s*E9TB-4LXN · Polo en coton.*Pris en charge\s*Correction à approuver\s*Ben/su,
  ]);
  await shoot(page, "S07-dossiers-correction", ["390", "1280"]);
  await page.getByRole("link", { name: "Ouvrir le dossier E9TB-4LXN" }).click();
  await expect(title(page)).toHaveText("Argent à récupérer");
  await section(page, "Correction à approuver").getByRole("link", { name: "Lire et décider" }).click();
  await expect(title(page)).toHaveText("Correction à approuver");
  await expect(fact(page.locator("form.edit-form"), "Ce que lira la boutique")).toHaveText(
    "Le paiement repris par le prestataire reste à la charge de la boutique.",
  );
  await accessible(page);
  await shoot(page, "S07-correction-a-approuver");
  await note(page).fill("Vu avec le partenaire.");
  await button(page, "Approuver la correction").click();
  await expect(panel(page)).toHaveText("Correction approuvée");
  await expect(said(page)).toHaveText(["La boutique peut lire votre décision dans son dossier."]);

  // Read again, the case is over, and says what was decided and by whom.
  await mock(context, readCase("web-correct-case-settled"));
  await link(page, "Revenir au dossier").click();
  await expect(section(page, "Corrections").locator(".badge")).toHaveText("Approuvée");
  await expect(fact(section(page, "L’argent de ce dossier"), "Argent de la boutique")).toHaveText(/^Rien$/u);
  await expect(fact(section(page, "Décision"), "Correction")).toHaveText("M7XE-3HFQ");
  await expect(section(page, "Correction à approuver")).toHaveCount(0);
  await expect(link(page, "Décider qui paie")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-argent-repris-decide");
});

test("S07 / Décider qui paie: what's waited for, one's own proposal, and no such page for support (T6)", async ({
  page,
  context,
}) => {
  await open(page, context, POLO, readCase("web-correct-case-waits"));
  await expect(section(page, "Argent repris par le partenaire")).toContainText(
    "Avant de décider qui paie, il faut vérifier le versement F2KV-8TNB avec le partenaire.",
  );
  await expect(link(page, "Décider qui paie")).toHaveCount(0);
  // Before the partner's statement has it, nothing may be decided: both pages say when it may.
  await mock(context, readCase("web-correct-case-soon"));
  await page.goto(POLO);
  const soon = "Vous pourrez décider qui paie quand ce paiement sera vérifié avec le partenaire.";
  await expect(section(page, "Argent repris par le partenaire")).toHaveText(
    new RegExp(`^Argent repris par le partenaire\\s*${soon}$`, "u"),
  );
  await accessible(page);
  await shoot(page, "S07-argent-repris-avant-le-releve", ["390", "1280"]);
  await page.goto(`${POLO}/corriger`);
  await expect(page.locator("#none-title")).toHaveText("Rien à décider ici");
  await expect(page.getByText(soon, { exact: true })).toBeVisible();
  // Part of it settled already: the sum asked about is what's left.
  await mock(context, readCase("web-correct-case-part"));
  await page.goto(POLO);
  await expect(section(page, "Argent repris par le partenaire")).toHaveText(
    /^Argent repris par le partenaire\s*Il reste 500\sF\sCFA à régler\.\s*Décider qui paie$/u,
  );
  await shoot(page, "S07-argent-repris-en-partie", ["390", "1280"]);
  await page.goto(`${POLO}/corriger`);
  await expect(page.getByText(/^Il reste 500\sF\sCFA à régler\.$/u)).toBeVisible();
  await expect(choices(page)).toHaveText([/^Perte à la charge de Mon Bro\s*Mon Bro perd 500\sF\sCFA\./u]);
  await shoot(page, "S07-decider-qui-paie-le-reste", ["390"]);
  // The partner is asked about it again meanwhile: what's left is still said, and what comes first.
  await mock(context, readCase("web-correct-case-part-asked-again"));
  await page.goto(POLO);
  const first = "Avant de décider qui paie, il faut vérifier le paiement K3WS-6PZF avec le partenaire.";
  await expect(section(page, "Argent repris par le partenaire")).toHaveText(
    new RegExp(
      `^Argent repris par le partenaire\\s*Il reste 500\\sF\\sCFA à régler\\.\\s*${first}\\s*Ouvrir le paiement K3WS-6PZF$`,
      "u",
    ),
  );

  // One's own proposal, by one's name; read without it, that it can't be approved is all that's sure.
  await mock(context, readCase("web-correct-case-own"));
  await page.goto(POLO);
  const waiting = section(page, "Correction à approuver");
  await expect(waiting).toContainText(/Vous l’avez proposée\s: une autre personne doit l’approuver\./u);
  await waiting.getByRole("link", { name: "Voir ma proposition" }).click();
  await expect(button(page, "Approuver la correction")).toHaveCount(0);
  await expect(button(page, "Annuler ma proposition")).toBeVisible();
  await mock(context, { ...readCase("web-correct-case-own"), getStudioOverview: "code=502" });
  await page.goto(POLO);
  await expect(waiting).toContainText("Vous ne pouvez pas approuver cette correction pour le moment.");
  await expect(waiting).not.toContainText("Vous l’avez proposée");
  await waiting.getByRole("link", { name: "Lire la correction" }).click();
  await expect(page.locator("form.edit-form")).toContainText(
    "Vous ne pouvez pas approuver cette correction pour le moment.",
  );
  // Somebody else's, which nobody may approve while the partner is asked again.
  await mock(context, readCase("web-correct-case-asked-again"));
  await page.goto(POLO);
  await expect(waiting).toContainText(first);
  await waiting.getByRole("link", { name: "Lire la correction" }).click();
  await expect(page.locator("form.edit-form")).toContainText(first);
  await expect(page.locator("main")).not.toContainText("Vous l’avez proposée");
  await expect(button(page, "Approuver la correction")).toHaveCount(0);
  await expect(button(page, "Annuler ma proposition")).toHaveCount(0);
  await expect(button(page, "Refuser la correction")).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-correction-pas-encore-approuvable", ["390", "1280"]);

  // What support reads has neither the choices nor the corrections, and its page says who may.
  await mock(context, { ...readCase("web-money-taken-back"), getStudioOverview: "example=support" });
  await page.goto(POLO);
  await expect(link(page, "Décider qui paie")).toHaveCount(0);
  await page.goto(`${POLO}/corriger`);
  await expect(title(page)).toHaveText(/refusé/iu);
  await expect(page.locator("form.edit-form")).toHaveCount(0);
});

test("S07 / Décider qui paie: a part is borne by the shop, then the rest by Mon Bro, and the case says both", async ({
  page,
  context,
}) => {
  const approve = async (receipt: string, after: Readonly<Record<string, string>>) => {
    await note(page).fill("Vu avec le partenaire.");
    await mock(context, { ...after, decideStudioCorrection: `example=${receipt}` });
    await button(page, "Approuver la correction").click();
    await expect(panel(page)).toHaveText("Correction approuvée");
  };
  await open(page, context, `${POLO}/corriger`, readCase("web-correct-case-to-decide"));
  await approve("case_approved", readCase("web-correct-case-part"));
  // It isn't over: what's left is said with what was done.
  await expect(said(page)).toHaveText([
    "La boutique peut lire votre décision dans son dossier.",
    /^Il reste 500\sF\sCFA à régler\.$/u,
  ]);
  await shoot(page, "S07-correction-approuvee-en-partie", ["390"]);
  // The rest waits in its turn: what it is, and how much.
  await mock(context, readCase("web-correct-case-rest-to-decide"));
  await page.goto(`${POLO}/corriger`);
  await expect(page.getByText(/^Il reste 500\sF\sCFA à régler\.$/u)).toBeVisible();
  await expect(fact(page.locator("form.edit-form"), "Correction")).toHaveText("Perte à la charge de Mon Bro");
  await approve("web-correct-rest-approved", readCase("web-correct-case-part-lost"));
  await expect(said(page)).toHaveText([
    "La boutique peut lire votre décision dans son dossier.",
    "Ce dossier est résolu.",
  ]);
  await link(page, "Revenir au dossier").click();
  await expect(section(page, "Décision").locator("p.strong")).toHaveText(
    "La boutique paie une partie, Mon Bro paie le reste",
  );
  await expect(section(page, "Corrections").getByRole("heading", { level: 3 })).toHaveText([
    "Perte à la charge de Mon Bro",
    "À la charge de la boutique",
  ]);
  await expect(section(page, "Argent repris par le partenaire")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-argent-repris-partage", ["390", "1280"]);

  // Its shop contests its part meanwhile: all is settled, and an administrator still answers.
  await mock(context, readCase("web-correct-case-rest-to-decide"));
  await page.goto(`${POLO}/corriger`);
  await approve("web-correct-rest-approved", readCase("web-correct-case-part-contested"));
  await expect(said(page)).toHaveText([
    "La boutique peut lire votre décision dans son dossier.",
    "On sait maintenant qui paie toute la somme. Il reste à répondre à la boutique qui conteste.",
  ]);
  // The case can't be read again: what was done is said, and nothing of what it left.
  await mock(context, readCase("web-correct-case-rest-to-decide"));
  await page.goto(`${POLO}/corriger`);
  await approve("web-correct-rest-approved", { getStudioSupportCase: "code=502" });
  await expect(said(page)).toHaveCount(0);
});

test("S07 / Décider qui paie: a payment no shop had anything of asks for the case's end, and names no shop", async ({
  page,
  context,
}) => {
  await open(page, context, `${POLO}/corriger`, {
    ...readCase("web-correct-second"),
    proposeStudioCaseCorrection: "code=409, example=STATE_CONFLICT",
  });
  await expect(choices(page)).toHaveText([/^Perte à la charge de Mon Bro\s*Mon Bro perd 1\s000\sF\sCFA\./u]);
  const end = page.getByRole("textbox", { name: "Conclusion du dossier", exact: true });
  await expect(page.getByText(/ce que lira la boutique|la boutique ne les voit pas/iu)).toHaveCount(0);
  await choice(page, "Perte à la charge de Mon Bro").check();
  await reason(page).fill("Payé deux fois, remboursé, puis repris.");
  await button(page, "Proposer la correction").click();
  await expect(errors(page)).toHaveText(["Indiquez la conclusion du dossier."]);
  await expect(end).toBeFocused();
  await accessible(page);
  await shoot(page, "S07-decider-qui-paie-sans-boutique", ["390", "1280"]);
  const words = "Paiement fait en double : la perte est pour Mon Bro.";
  await end.fill(words);
  await button(page, "Proposer la correction").click();
  await expect(panel(page)).toHaveText("Le dossier a changé");
  const [only, ...others] = await sent("/support-cases/cas_recovery_polo/corrections");
  expect(others).toEqual([]);
  expect(only).toMatchObject({ body: { kind: "loss", shop_message: words } });

  await mock(context, {
    ...readCase("web-correct-second-to-decide"),
    decideStudioCorrection: "example=web-correct-second-approved",
  });
  await page.goto(`${POLO}/corriger`);
  await expect(fact(page.locator("form.edit-form"), "Conclusion du dossier")).toHaveText(/^Paiement fait en double/u);
  await expect(page.getByText("Ce que lira la boutique")).toHaveCount(0);
  await note(page).fill("Vu avec le partenaire.");
  await mock(context, {
    ...readCase("web-correct-second-settled"),
    decideStudioCorrection: "example=web-correct-second-approved",
  });
  await button(page, "Approuver la correction").click();
  await expect(panel(page)).toHaveText("Correction approuvée");
  await expect(said(page)).toHaveText(["Ce dossier est résolu."]);
  await link(page, "Revenir au dossier").click();
  await expect(section(page, "Décision").locator("p.strong")).toHaveText("La perte est pour Mon Bro");
  await expect(fact(section(page, "Décision"), "Conclusion du dossier")).toHaveText(/^Paiement fait en double/u);
});
