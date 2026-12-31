// S04's accounts against the contract's mock (spec §19, §24, §32; studio §8.3; T6, T7, T13, T54):
// Recherche masquée, Aucun compte trouvé, Motif d'accès, Compte, Récupération ou suppression, each
// action closed until it's chosen, and Demande traitée, with what Studio's server sent
// the API: the search's digits in its body and nowhere else (never the address, never the page's
// answer), each command's Idempotency-Key kept across a retry of the same body, and the session's
// token. No page shows more of a number than its last two digits.
import { expect, test, type BrowserContext, type Page, type Response } from "@playwright/test";

import {
  accessible,
  BASE,
  fact,
  menu,
  mock,
  plant,
  notTaken,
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
const field = (page: Page) =>
  page.getByRole("searchbox", { name: "Référence du compte, ou les 4 à 8 derniers chiffres du numéro" });
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });
/** "Ouvrir" on an account's line. */
const openLine = (page: Page, reference: string) =>
  page.getByRole("button", { name: `Ouvrir le compte ${reference}`, exact: true });
const openIt = (page: Page) => page.getByRole("button", { name: "Ouvrir le compte", exact: true });
/** An action of the account's requests, opened. */
async function choose(page: Page, name: string) {
  const row = page.locator("details.action").filter({ has: page.locator("summary", { hasText: name }) });
  await row.locator("summary").click();
  return row.getByRole("form", { name, exact: true });
}
/** What was found is shown and said, and whoever types keeps the field (T51). */
async function saidInField(page: Page, found: string): Promise<void> {
  await expect(page.getByRole("heading", { name: found, exact: true })).toBeVisible();
  await expect(page.getByRole("search").getByRole("status")).toHaveText(found);
  await expect(field(page)).toBeFocused();
}
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

/** No whole number in the page: Ben's (+22600000001, the contract's world) never reaches it, nor any
 * "+226" followed by a digit (T13). */
async function noWholeNumber(page: Page): Promise<void> {
  const html = await page.content();
  expect(html).not.toContain("00000001");
  // \s takes the no-break spaces too.
  expect(html).not.toMatch(/\+226\s*\d/u);
}

/** The page's own answers to its server action at `path`, as Studio's server sent them: read through
 * the route, since the browser may not keep a streamed answer's body for the test to read. */
async function actionAnswers(page: Page, path: string): Promise<string[]> {
  const bodies: string[] = [];
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      bodies.push(await response.text());
      await route.fulfill({ response });
    },
  );
  return bodies;
}

/** Searches what's typed, once the page has answered the search. */
async function searchFor(page: Page, typed: string): Promise<Response> {
  await field(page).fill(typed);
  const answer = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/assistance/comptes",
  );
  await field(page).press("Enter");
  return answer;
}

test("S04 / Recherche masquée: the digits go to the API in the body, never in the address or the page's answer", async ({
  page,
  context,
}) => {
  await signedIn(context, { searchStudioAccounts: "example=web-accounts-two" });
  await page.goto("/assistance/comptes");
  await expect(title(page)).toHaveText("Comptes");
  await expect(
    page.getByText("Un compte reste masqué tant qu’un dossier et un motif ne justifient pas de l’ouvrir."),
  ).toBeVisible();
  await standsIn(page, "Assistance", { tab: "Comptes" });
  // The browser keeps no history of what's typed there.
  await expect(field(page)).toHaveAttribute("autocomplete", "off");
  const answers = await actionAnswers(page, "/assistance/comptes");
  await searchFor(page, "70 00 00 01");
  await saidInField(page, "2 comptes trouvés");
  // The address holds no digits, and neither does the page's answer: the field keeps them itself.
  expect(page.url()).toBe(`${BASE}/assistance/comptes`);
  expect(answers).toHaveLength(1);
  expect(answers[0]).toContain("B3KD-5RWU");
  expect(answers[0]).not.toContain("70000001");
  expect(answers[0]).not.toContain("70 00 00 01");
  await expect(field(page)).toHaveValue("70 00 00 01");
  const [searched] = await sent("/v1/studio/account-searches");
  expect(searched).toMatchObject({
    method: "POST",
    bearer: TOKEN,
    idempotencyKey: null,
    body: { by: "phone_digits", digits: "70000001" },
  });
  const table = page.getByRole("table", { name: "2 comptes trouvés" });
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("row").nth(1)).toContainText(
    /B3KD-5RWU.*\+226\s••\s••\s••\s01.*R5JB-7TQS · Numéro perdu ou réattribué · À prendre en charge/su,
  );
  await expect(table.getByRole("row").nth(2)).toContainText(/K7MW-3QAD.*Aucun/su);
  // Assistive technology hears the number's end in words, never the bullets.
  await expect(table.getByText("Numéro masqué, se terminant par 01")).toHaveCount(2);
  await expect(openLine(page, "B3KD-5RWU")).toBeVisible();
  await expect(page.getByText(/^Dernière actualisation · 4\s+décembre à 08:58$/u)).toBeVisible();
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-recherche-masquee");
});

test("S04 / Aucun compte trouvé: a reference in any case, apart from a refusal or a service down", async ({
  page,
  context,
}) => {
  await signedIn(context, { searchStudioAccounts: "example=none" });
  await page.goto("/assistance/comptes");
  // What the field can't take is refused beside it, before anything is sent.
  await field(page).fill("27");
  await field(page).press("Enter");
  await expect(page.getByText("Saisissez de 4 à 8 derniers chiffres, ou une référence comme AB12-CD34.")).toBeVisible();
  await expect(field(page)).toBeFocused();
  expect(await sent("/v1/studio/account-searches")).toEqual([]);
  await searchFor(page, "b3kd5rwu");
  await saidInField(page, "Aucun compte trouvé");
  const none = page.getByRole("region", { name: "Aucun compte trouvé" });
  await expect(none).toContainText("Vérifiez la référence ou les chiffres saisis, puis cherchez de nouveau.");
  await expect(none.getByText(/^Dernière actualisation · 3\s+décembre à 11:40$/u)).toBeVisible();
  expect((await sent("/v1/studio/account-searches"))[0]?.body).toEqual({ by: "reference", reference: "B3KD-5RWU" });
  await accessible(page);
  await shoot(page, "S04-aucun-compte-trouve");
  await mock(context, { searchStudioAccounts: "code=502" });
  await searchFor(page, "0001");
  const failed = page.getByRole("alert").filter({ hasText: "Recherche non aboutie" });
  await expect(failed).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(page.getByRole("region", { name: "Aucun compte trouvé" })).toHaveCount(0);
  await mock(context, { searchStudioAccounts: "code=403, example=FORBIDDEN" });
  await searchFor(page, "0001");
  await expect(title(page)).toHaveText("Accès refusé");
});

test("S04 / Recherche masquée: past its limit, the search says when to try again, and shows nothing", async ({
  page,
  context,
}) => {
  await signedIn(context, { searchStudioAccounts: "example=web-accounts-throttled" });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  const limited = page.getByRole("alert").filter({ hasText: "Recherche non aboutie" });
  await expect(limited).toHaveText(/Trop de recherches en peu de temps\. Réessayez dans 2\smin 05\ss\./u);
  // Heard as an alert, and whoever types keeps the field (T51).
  await expect(field(page)).toBeFocused();
  // A limit, not a failure: nothing to report, no reference, and no results.
  await expect(limited).not.toContainText("Si le problème continue");
  await expect(limited).not.toContainText("Référence");
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(field(page)).toHaveValue("0001");
  await accessible(page);
  await shoot(page, "S04-recherche-limitee", ["1280", "390"]);
});

test("S04 / Motif d'accès: the operator's own account is refused, with the way back and nothing more to send", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    searchStudioAccounts: "example=web-accounts-two",
    openStudioAccount: "example=web-open-own-account",
  });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  await openLine(page, "B3KD-5RWU").click();
  await expect(page.getByRole("combobox", { name: "Dossier", exact: true })).toHaveValue("cas_ben_recovery");
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  await openIt(page).click();
  const refusedHere = page.getByRole("alert").filter({ hasText: "Compte non ouvert" });
  await expect(refusedHere).toContainText(
    "Vous ne pouvez pas ouvrir votre propre compte. Un autre membre de l’équipe peut l’ouvrir pour ce dossier.",
  );
  await expect(page.getByText("Référence req_web_open_own", { exact: true })).toBeVisible();
  await expect(page.locator("#problem-title")).toBeFocused();
  // Not the roles' refusal: the account keeps its reference alone, and the form goes, since nothing
  // opens on this account; the way back leads to the search.
  await expect(title(page)).toHaveText("Ouvrir le compte B3KD-5RWU");
  await expect(page.getByText(/\+226/u)).toHaveCount(0);
  await expect(reasonField(page)).toHaveCount(0);
  await expect(openIt(page)).toHaveCount(0);
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-motif-propre-compte", ["1280", "390"]);
  await page.getByRole("button", { name: "Revenir à la recherche" }).click();
  await expect(title(page)).toHaveText("Comptes");
  expect(await sent("/v1/studio/account-accesses")).toHaveLength(1);
  // The number is still in its field: its accounts are found again, with nothing to press.
  await expect(openLine(page, "B3KD-5RWU")).toBeVisible();
});

test("S04 / Motif d'accès: no case opens on the operator's own account, not even one in doubt, and the way back keeps the results", async ({
  page,
  context,
}) => {
  await signedIn(context, { searchStudioAccounts: "example=web-accounts-two", createStudioSupportCase: "code=502" });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  await openLine(page, "K7MW-3QAD").click();
  await page.getByRole("combobox", { name: "Objet du nouveau dossier" }).selectOption("account_recovery");
  await page.getByRole("textbox", { name: "Ce que la personne a demandé" }).fill("Numéro déclaré perdu par téléphone.");
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  // No answer: the case may have opened.
  await openIt(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Dossier peut-être ouvert" })).toBeVisible();
  // The same send again, under the same key: the API refuses it as the operator's own account, so
  // neither it nor the send in doubt opened a case (ADR-058).
  await mock(context, {
    searchStudioAccounts: "example=web-accounts-two",
    createStudioSupportCase: "example=web-case-own-account",
  });
  await openIt(page).click();
  const refusedHere = page.getByRole("alert").filter({ hasText: "Compte non ouvert" });
  await expect(refusedHere).toContainText(
    "Vous ne pouvez pas ouvrir de dossier sur votre propre compte. Un autre membre de l’équipe peut s’en charger.",
  );
  await expect(page.getByText("Référence req_web_case_own", { exact: true })).toBeVisible();
  await expect(page.locator("#problem-title")).toBeFocused();
  await expect(page.getByText("a peut-être déjà ouvert un dossier")).toHaveCount(0);
  await expect(reasonField(page)).toHaveCount(0);
  const cases = await sent("/v1/studio/support-cases");
  expect(cases).toHaveLength(2);
  expect(cases[1]?.idempotencyKey).toBe(cases[0]?.idempotencyKey);
  expect(await sent("/v1/studio/account-accesses")).toEqual([]);
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-motif-propre-compte-dossier", ["1280", "390"]);
  // Nothing opened, so the way back leads to the results the account was chosen from.
  await page.getByRole("button", { name: "Revenir à la recherche" }).click();
  await expect(title(page)).toHaveText("Comptes");
  await expect(openLine(page, "K7MW-3QAD")).toBeVisible();
});

test("S04 / Motif d'accès: a new case opened once, then the account opened for it under one key", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    searchStudioAccounts: "example=web-accounts-two",
    createStudioSupportCase: "example=web-case-k7mw",
    openStudioAccount: "code=502",
    getStudioAccount: "example=web-account-ben",
  });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  await openLine(page, "K7MW-3QAD").click();
  await expect(title(page)).toHaveText("Ouvrir le compte K7MW-3QAD");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Numéro masqué, se terminant par 01")).toHaveCount(1);
  await expect(page.getByText("L’accès dure une heure, pour un seul dossier.")).toBeVisible();
  // No open case: the form opens one, with what the person said, and asks for no choice.
  const caseField = page.getByRole("combobox", { name: "Dossier", exact: true });
  await expect(caseField).toHaveCount(0);
  await expect(page.getByText(/^Ce compte n’a aucun dossier ouvert\s: un nouveau sera créé\.$/u)).toBeVisible();
  await openIt(page).click();
  await expect(page.getByText("Indiquez ce que la personne a demandé.")).toBeVisible();
  await expect(page.getByText("Indiquez le motif de l’accès.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Ce que la personne a demandé" })).toBeFocused();
  expect(await sent("/v1/studio/support-cases")).toEqual([]);
  await page.getByRole("combobox", { name: "Objet du nouveau dossier" }).selectOption("account_recovery");
  await page.getByRole("textbox", { name: "Ce que la personne a demandé" }).fill("Numéro déclaré perdu par téléphone.");
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  await accessible(page);
  await shoot(page, "S04-motif-d-acces");
  // The case opens; the access gets no answer: the case stays chosen and kept.
  await openIt(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Accès peut-être ouvert" })).toContainText(
    "réessayer avec le même dossier et le même motif reprend la même demande",
  );
  await expect(caseField).toHaveValue("cas_k7mw_recovery");
  await expect(page.getByText("Dossier N4TG-8BZE ouvert pour ce compte.")).toBeVisible();
  await expect(reasonField(page)).toHaveValue("Examiner la déclaration de numéro perdu.");
  await mock(context, {
    searchStudioAccounts: "example=web-accounts-two",
    createStudioSupportCase: "example=web-case-k7mw",
    getStudioAccount: "example=web-account-ben",
  });
  await openIt(page).click();
  await page.waitForURL("**/assistance/comptes/acs_ben_1");
  await expect(title(page)).toHaveText("Compte B3KD-5RWU");
  const cases = await sent("/v1/studio/support-cases");
  expect(cases).toHaveLength(1);
  expect(cases[0]).toMatchObject({
    bearer: TOKEN,
    body: { account_id: "acc_k7mw", kind: "account_recovery", statement: "Numéro déclaré perdu par téléphone." },
  });
  expect(cases[0]?.idempotencyKey).toMatch(UUID);
  const opens = await sent("/v1/studio/account-accesses");
  expect(opens.map((o) => o.body)).toEqual([
    { account_id: "acc_k7mw", case_id: "cas_k7mw_recovery", reason: "Examiner la déclaration de numéro perdu." },
    { account_id: "acc_k7mw", case_id: "cas_k7mw_recovery", reason: "Examiner la déclaration de numéro perdu." },
  ]);
  expect(opens[0]?.idempotencyKey).toMatch(UUID);
  expect(opens[1]?.idempotencyKey).toBe(opens[0]?.idempotencyKey);
});

test("S04 / Motif d'accès: an account's open case is chosen first; a case resolved meanwhile leaves the list", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    searchStudioAccounts: "example=web-accounts-two",
    openStudioAccount: "example=web-open-resolved",
  });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  await openLine(page, "B3KD-5RWU").click();
  const caseField = page.getByRole("combobox", { name: "Dossier", exact: true });
  await expect(caseField).toHaveValue("cas_ben_recovery");
  await expect(caseField.getByRole("option")).toHaveText([
    "R5JB-7TQS · Numéro perdu ou réattribué · À prendre en charge",
    "Ouvrir un nouveau dossier",
  ]);
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  await openIt(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Dossier résolu" })).toContainText(
    "Ce dossier a été résolu entre-temps.",
  );
  await expect(caseField).toHaveCount(0);
  await expect(page.getByText(/^Ce compte n’a aucun dossier ouvert/u)).toBeVisible();
  await expect(reasonField(page)).toHaveValue("Examiner la déclaration de numéro perdu.");
  // "Annuler" goes back to the results, as they were.
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(title(page)).toHaveText("Comptes");
  await expect(page.getByRole("table", { name: "2 comptes trouvés" }).getByRole("row")).toHaveCount(3);
});

test("S04 / Motif d'accès: a refusal after an access that got no answer says the account may be open, never that nothing changed", async ({
  page,
  context,
}) => {
  const accounts = { searchStudioAccounts: "example=web-accounts-two" } as const;
  await signedIn(context, { ...accounts, openStudioAccount: "code=502" });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  await openLine(page, "B3KD-5RWU").click();
  await expect(page.getByRole("combobox", { name: "Dossier", exact: true })).toHaveValue("cas_ben_recovery");
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  await openIt(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Accès peut-être ouvert" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, { ...accounts, openStudioAccount: "code=422, example=INVALID_REQUEST" });
  await reasonField(page).fill("Examiner la déclaration de numéro perdu par téléphone.");
  await openIt(page).click();
  await expect(page.locator("#problem-title")).toBeFocused();
  await notTaken(page, "Un envoi précédent resté sans réponse a peut-être déjà ouvert l’accès.");
  const keys = (await sent("/v1/studio/account-accesses")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
  await shoot(page, "S04-motif-refuse-apres-doute", ["1280", "390"]);
});

test("S04 / Compte: a role refused after a send with no answer says that send may have been recorded", async ({
  page,
  context,
}) => {
  const earlier = "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.";
  const answers = { searchStudioAccounts: "example=web-accounts-two", getStudioAccount: "example=web-account-ben" };
  const forbidden = "code=403, example=FORBIDDEN";
  await signedIn(context, { ...answers, openStudioAccount: "code=502" });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  await openLine(page, "B3KD-5RWU").click();
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  await openIt(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Accès peut-être ouvert" })).toBeVisible();
  // The same words under the same key: the role is refused before anything the API holds under it.
  await mock(context, { ...answers, openStudioAccount: forbidden });
  await openIt(page).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText(earlier, { exact: true })).toBeVisible();
  await accessible(page);

  await mock(context, { ...answers, revokeStudioAccountSessions: "code=502" });
  await page.goto("/assistance/comptes/acs_ben_1/recuperation");
  const revoke = await choose(page, "Révoquer les anciennes sessions");
  await reasonField(page).fill("Numéro déclaré perdu.");
  await revoke.getByRole("button", { name: "Révoquer les sessions" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Action peut-être faite" })).toBeVisible();
  await mock(context, { ...answers, revokeStudioAccountSessions: forbidden });
  await page.getByRole("button", { name: "Révoquer les sessions" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText(earlier, { exact: true })).toBeVisible();

  // Refused at once, with nothing sent before: nothing is said of an earlier send.
  await page.goto("/assistance/comptes/acs_ben_1/recuperation");
  const again = await choose(page, "Révoquer les anciennes sessions");
  await reasonField(page).fill("Numéro déclaré perdu.");
  await again.getByRole("button", { name: "Révoquer les sessions" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText(earlier, { exact: true })).toHaveCount(0);
});

test("S04 / Compte: the access and the account, still masked, with the requests its case allows", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioAccount: "example=web-account-ben" });
  await page.goto("/assistance/comptes/acs_ben_1");
  await expect(title(page)).toHaveText("Compte B3KD-5RWU");
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/comptes");
  await expect(page.locator(".head-line .badge")).toHaveText("Actif");
  await expect(page.getByRole("button", { name: "Copier la référence B3KD-5RWU" })).toBeVisible();
  await expect(page.getByText(/^Accès ouvert jusqu’au 4\s+décembre à 10:05\.$/u)).toBeVisible();
  const account = page.getByRole("region", { name: "Le compte" });
  await expect(fact(account, "Numéro")).toContainText(/\+226\s••\s••\s••\s01/u);
  await expect(fact(account, "Zones")).toHaveText("Gounghin · Pissy");
  await expect(fact(account, "Sessions actives")).toHaveText("2");
  await expect(fact(account, "Paiements")).toHaveText(
    /^Historique non affiché\s: il faut d’abord des preuves complémentaires\.$/u,
  );
  const access = page.getByRole("region", { name: "Cet accès" });
  await expect(fact(access, "Dossier")).toHaveText("R5JB-7TQS · Numéro perdu ou réattribué · À prendre en charge");
  await expect(fact(access, "Motif")).toHaveText("Examiner la déclaration de numéro perdu.");
  await expect(fact(access, "Ouvert")).toHaveText(/^Ben · 4\s+décembre à 09:05$/u);
  // A lost number's case offers the recovery, not the deletion (handoff 3's D1: the case's own); its
  // page in S04 / Dossiers is the last.
  const actions = page.getByRole("region", { name: "Actions", exact: true }).getByRole("link");
  await expect(actions).toHaveText(["Récupération du compte", "Voir le dossier R5JB-7TQS"]);
  await expect(actions.nth(0)).toHaveAttribute("href", "/assistance/comptes/acs_ben_1/recuperation");
  await expect(actions.nth(1)).toHaveAttribute("href", "/assistance/dossiers/cas_ben_recovery");
  expect((await sent("/v1/studio/account-accesses/acs_ben_1"))[0]).toMatchObject({ method: "GET", bearer: TOKEN });
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-compte");
  await mock(context, { getStudioAccount: "example=web-account-deletion" });
  await page.goto("/assistance/comptes/acs_w2hn_1");
  await expect(page.getByRole("link", { name: "Demande de suppression" })).toHaveAttribute(
    "href",
    "/assistance/comptes/acs_w2hn_1/suppression",
  );
  await expect(page.getByRole("link", { name: "Récupération du compte" })).toHaveCount(0);
});

test("S04 / Compte: an account that can't be read says so under the page's name, with another try and the way back", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioAccount: "code=502" });
  await page.goto("/assistance/comptes/acs_ben_1");
  await expect(title(page)).toHaveText("Compte");
  const panel = page.getByRole("alert", { name: "Compte indisponible" });
  await expect(panel.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/assistance/comptes/acs_ben_1");
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/comptes");
});

test("S04 / Compte: an access that ended, one not found, and an id Studio wouldn't send", async ({ page, context }) => {
  await signedIn(context, { getStudioAccount: "example=web-account-ended" });
  await page.goto("/assistance/comptes/acs_ben_1");
  await expect(title(page)).toHaveText("Accès terminé");
  await expect(
    page.getByText("Pour revoir ce compte, ouvrez-le de nouveau depuis la recherche, avec un dossier et un motif."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Chercher un compte" })).toHaveAttribute("href", "/assistance/comptes");
  await accessible(page);
  await shoot(page, "S04-acces-termine", ["1280", "390"]);
  await mock(context, { getStudioAccount: "example=web-account-missing" });
  await page.goto("/assistance/comptes/acs_autre");
  await expect(title(page)).toHaveText("Accès introuvable");
  await expect(
    page.getByText("Ouvrez le compte depuis la recherche, avec un dossier et un motif.", { exact: true }),
  ).toBeVisible();
  await shoot(page, "S04-acces-introuvable", ["1280", "390"]);
  await resetSeen();
  await page.goto("/assistance/comptes/a.b");
  await expect(title(page)).toHaveText("Accès introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/account-accesses"))).toEqual([]);
});

test("S04 / Récupération: revoking asks for the reason, keeps its key across no answer, and shows the count (F06)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioAccount: "example=web-account-ben",
    revokeStudioAccountSessions: "code=502",
  });
  await page.goto("/assistance/comptes/acs_ben_1/recuperation");
  await expect(title(page)).toHaveText("Récupération du compte");
  await expect(page.getByText("Compte B3KD-5RWU · dossier R5JB-7TQS")).toBeVisible();
  // The way back opens the account, not the search.
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/comptes/acs_ben_1");
  const standing = page.getByRole("region", { name: "Situation du compte" });
  await expect(fact(standing, "Récupération")).toHaveText("Aucune récupération enregistrée");
  await expect(fact(standing, "Sessions actives")).toHaveText("2");
  await expect(fact(standing, "Paiements")).toHaveText(/^Historique non affiché/u);
  // Each action is closed until it's chosen, one open at a time, with its own reason.
  await expect(page.locator("details.action > summary")).toHaveText([
    "Révoquer les anciennes sessions",
    "Enregistrer la récupération",
  ]);
  await expect(reasonField(page)).toHaveCount(0);
  const recovery = await choose(page, "Enregistrer la récupération");
  await expect(recovery).toContainText("Le compte attend alors des preuves complémentaires.");
  const revoke = await choose(page, "Révoquer les anciennes sessions");
  await expect(recovery).toBeHidden();
  await expect(revoke).toContainText("Les anciennes sessions n’ouvriront plus le compte.");
  await revoke.getByRole("button", { name: "Révoquer les sessions" }).click();
  await expect(page.getByText("Indiquez le motif.")).toBeVisible();
  await expect(reasonField(page)).toBeFocused();
  expect(await sent("/v1/studio/account-accesses/acs_ben_1/session-revocations")).toEqual([]);
  await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte.");
  await accessible(page);
  await shoot(page, "S04-recuperation-ou-suppression");
  await revoke.getByRole("button", { name: "Révoquer les sessions" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Action peut-être faite" })).toBeVisible();
  await mock(context, { getStudioAccount: "example=web-account-ben" });
  await revoke.getByRole("button", { name: "Révoquer les sessions" }).click();
  await expect(title(page)).toHaveText("Demande traitée");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Compte B3KD-5RWU · dossier R5JB-7TQS")).toBeVisible();
  await expect(page.getByRole("region", { name: "Anciennes sessions révoquées" })).toContainText(
    "L’accès par les anciennes sessions est interrompu. La récupération du compte reste à vérifier.",
  );
  const done = page.getByRole("main");
  await expect(fact(done, "Sessions révoquées")).toHaveText("2");
  await expect(fact(done, "Sessions encore actives")).toHaveText("0");
  await expect(fact(done, "Enregistré")).toHaveText(/^Un membre de l’équipe · 4\s+décembre à 09:10$/u);
  await expect(fact(done, "Motif")).toHaveText("Numéro déclaré perdu ; sécuriser le compte.");
  const revocations = await sent("/v1/studio/account-accesses/acs_ben_1/session-revocations");
  expect(revocations.map((r) => [r.method, r.bearer, r.body])).toEqual([
    ["POST", TOKEN, { reason: "Numéro déclaré perdu ; sécuriser le compte." }],
    ["POST", TOKEN, { reason: "Numéro déclaré perdu ; sécuriser le compte." }],
  ]);
  expect(revocations[0]?.idempotencyKey).toMatch(UUID);
  expect(revocations[1]?.idempotencyKey).toBe(revocations[0]?.idempotencyKey);
  await expect(page.getByRole("link", { name: "Voir le dossier R5JB-7TQS" })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_ben_recovery",
  );
  await accessible(page);
  await shoot(page, "S04-demande-traitee");
  // Back to the account, read again: no session left.
  await page.getByRole("link", { name: "Revenir au compte" }).click();
  await expect(title(page)).toHaveText("Compte B3KD-5RWU");
  await expect(fact(page.getByRole("region", { name: "Le compte" }), "Sessions actives")).toHaveText("0");
});

test("S04 / Suppression: the request recorded; finalising stays unavailable until Stage 8", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioAccount: "example=web-account-deletion",
    recordStudioAccountRequest: "example=web-recorded-deletion",
  });
  await page.goto("/assistance/comptes/acs_w2hn_1/suppression");
  await expect(title(page)).toHaveText("Demande de suppression");
  await expect(page.getByText("Compte W2HN-6PLC · dossier D9PL-2KXM")).toBeVisible();
  const request = page.getByRole("region", { name: "La demande" });
  await expect(fact(request, "Demande")).toHaveText("Aucune demande enregistrée");
  await expect(fact(request, "À retirer")).toHaveText(
    "Accès, sessions, nouvelles activités et données optionnelles du profil.",
  );
  await expect(fact(request, "À conserver")).toHaveText(
    "Pièces nécessaires aux obligations financières et aux litiges ouverts, sous accès restreint.",
  );
  const finalize = page.getByRole("button", { name: "Finaliser la suppression" });
  await expect(finalize).toBeDisabled();
  await expect(finalize).toHaveAccessibleDescription("Échéance de conservation non établie.");
  // Unavailable, yet reached from the keyboard, so its reason is heard.
  await finalize.focus();
  await expect(finalize).toBeFocused();
  // Only the case's own action.
  await expect(page.locator("details.action > summary")).toHaveText(["Enregistrer la demande"]);
  const record = await choose(page, "Enregistrer la demande");
  await expect(record).toContainText("Le compte ne sera pas encore supprimé.");
  await reasonField(page).fill("Demande confirmée par la personne au téléphone.");
  await accessible(page);
  await shoot(page, "S04-suppression");
  await record.getByRole("button", { name: "Enregistrer la demande" }).click();
  await expect(title(page)).toHaveText("Demande traitée");
  await expect(page.getByRole("region", { name: "Demande de suppression enregistrée" })).toBeVisible();
  await expect(fact(page.getByRole("main"), "Compte")).toHaveText("Actif, puis Suppression demandée");
  const [requested] = await sent("/v1/studio/account-accesses/acs_w2hn_1/account-requests");
  expect(requested).toMatchObject({
    method: "POST",
    bearer: TOKEN,
    body: { kind: "deletion", reason: "Demande confirmée par la personne au téléphone." },
  });
  expect(requested?.idempotencyKey).toMatch(UUID);
  // The recovery isn't this case's (D1): typed into the address, its page offers no action.
  await page.goto("/assistance/comptes/acs_w2hn_1/recuperation");
  await expect(page.getByText("Aucune action n’est possible sur ce compte pour l’instant.")).toBeVisible();
  await expect(page.locator("details.action")).toHaveCount(0);
});

test("S04 / Récupération: a conflict reads the account again, and an access that ended says so", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioAccount: "example=web-account-ben" });
  await page.goto("/assistance/comptes/acs_ben_1/recuperation");
  await expect(title(page)).toHaveText("Récupération du compte");
  const revoke = await choose(page, "Révoquer les anciennes sessions");
  await mock(context, {
    getStudioAccount: "example=web-account-ended",
    revokeStudioAccountSessions: "example=web-revoke-conflict",
  });
  await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte.");
  await revoke.getByRole("button", { name: "Révoquer les sessions" }).click();
  await expect(title(page)).toHaveText("Accès terminé");
  await expect(page.getByRole("link", { name: "Chercher un compte" })).toBeVisible();
});

test("S04's accounts are support's and admin's: finance finds the dossiers alone, and its search is refused before asking", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "example=web-support" });
  await page.goto("/a-traiter");
  await expect(menu(page).getByRole("link", { name: "Assistance" })).toHaveAttribute("href", "/assistance/dossiers");
  await mock(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
  // Of Assistance, the dossiers alone (S07): the area opens on them, and shows no way to the accounts.
  await expect(menu(page).getByRole("link", { name: "Assistance" })).toHaveAttribute("href", "/assistance/dossiers");
  await expect(page.locator('a[href^="/assistance/comptes"]')).toHaveCount(0);
  await resetSeen();
  await page.goto("/assistance/comptes");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  expect(await sent("/v1/studio/account-searches")).toEqual([]);
});

test.describe("before the page's scripts run", () => {
  // A form pressed before React takes over (a slow connection, a script that failed) is sent by the
  // browser itself: as a POST to Studio's server, never as a GET that would put its fields in the
  // address, the history or a log (T13). The page's own scripts are refused here; the streamed
  // content still shows, as React's inline instructions need none of them.
  test.beforeEach(async ({ page }) => {
    await page.route(/\/_next\/static\/.*\.js$/u, (route) => route.abort());
  });

  test("S04's forms post to Studio's server, so the digits and the reason never reach the address", async ({
    page,
    context,
  }) => {
    await signedIn(context, {
      searchStudioAccounts: "example=web-accounts-two",
      getStudioAccount: "example=web-account-ben",
      revokeStudioAccountSessions: "code=502",
    });
    await page.goto("/assistance/comptes");
    await field(page).fill("70 00 00 01");
    const answer = page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/assistance/comptes",
    );
    await field(page).press("Enter");
    await answer;
    await page.waitForLoadState();
    expect(page.url()).toBe(`${BASE}/assistance/comptes`);
    const [searched] = await sent("/v1/studio/account-searches");
    expect(searched?.body).toEqual({ by: "phone_digits", digits: "70000001" });
    await noWholeNumber(page);
    await page.goto("/assistance/comptes/acs_ben_1/recuperation");
    const revoke = await choose(page, "Révoquer les anciennes sessions");
    await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte.");
    const pressed = page.waitForResponse((r) => r.request().method() === "POST");
    await revoke.getByRole("button", { name: "Révoquer les sessions" }).click();
    await pressed;
    await page.waitForLoadState();
    expect(page.url()).toBe(`${BASE}/assistance/comptes/acs_ben_1/recuperation`);
    const [revocation] = await sent("/v1/studio/account-accesses/acs_ben_1/session-revocations");
    expect(revocation?.body).toEqual({ reason: "Numéro déclaré perdu ; sécuriser le compte." });
    // Answered by the server alone, the action stays open with its words, and says how it ended.
    await expect(page.getByRole("alert").filter({ hasText: "Action peut-être faite" })).toBeVisible();
    await expect(reasonField(page)).toHaveValue("Numéro déclaré perdu ; sécuriser le compte.");
  });
});

test("S04 / Récupération: a refusal after a revocation that got no answer says it may have been made, never that nothing changed", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioAccount: "example=web-account-ben", revokeStudioAccountSessions: "code=502" });
  await page.goto("/assistance/comptes/acs_ben_1/recuperation");
  const revoke = await choose(page, "Révoquer les anciennes sessions");
  await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte.");
  await revoke.getByRole("button", { name: "Révoquer les sessions" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Action peut-être faite" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, {
    getStudioAccount: "example=web-account-ben",
    revokeStudioAccountSessions: "code=422, example=INVALID_REQUEST",
  });
  await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte au plus vite.");
  await revoke.getByRole("button", { name: "Révoquer les sessions" }).click();
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const tries = await sent("/v1/studio/account-accesses/acs_ben_1/session-revocations");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});
