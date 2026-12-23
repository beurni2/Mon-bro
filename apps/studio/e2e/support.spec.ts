// S04's accounts against the contract's mock (spec §19, §24, §32; ux §19; T6, T7, T13, T54):
// Recherche masquée and Aucun compte trouvé (handoff 3's F01, F02), Motif d'accès (F03), Compte
// (F04), Récupération ou suppression (F05) and Demande traitée (F06), with what Studio's server sent
// the API: the search's digits in its body and nowhere else (never the address, never the page's
// answer), each command's Idempotency-Key kept across a retry of the same body, and the session's
// token. No page shows more of a number than its last two digits.
import { expect, test, type BrowserContext, type Page, type Response } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  menu,
  mock,
  plant,
  refusedInDoubt,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TOKEN = "mock-access-token-studio";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const field = (page: Page) => page.getByRole("searchbox", { name: "Référence ou derniers chiffres du téléphone" });
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });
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
  await page.getByRole("button", { name: "Rechercher" }).click();
  return answer;
}

test("S04 / Recherche masquée: the digits go to the API in the body, never in the address or the page's answer", async ({
  page,
  context,
}) => {
  await signedIn(context, { searchStudioAccounts: "example=web-accounts-two" });
  await page.goto("/assistance/comptes");
  await expect(title(page)).toHaveText("Assistance acheteurs");
  await expect(page.getByText("Rechercher par référence ou par derniers chiffres du téléphone")).toBeVisible();
  await standsIn(page, "Assistance", { tab: "Comptes" });
  // The browser keeps no history of what's typed there.
  await expect(field(page)).toHaveAttribute("autocomplete", "off");
  const answers = await actionAnswers(page, "/assistance/comptes");
  await searchFor(page, "70 00 00 01");
  await expect(page.getByRole("heading", { name: "Comptes trouvés" })).toBeFocused();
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
  await expect(page.getByText("2 comptes trouvés.")).toBeVisible();
  const table = page.getByRole("table", { name: "Comptes trouvés, masqués" });
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("row").nth(1)).toContainText(
    /B3KD-5RWU.*\+226\s••\s••\s••\s01.*R5JB-7TQS · Numéro perdu ou réattribué · À prendre en charge/su,
  );
  await expect(table.getByRole("row").nth(2)).toContainText(/K7MW-3QAD.*Aucun dossier ouvert/su);
  // Assistive technology hears the number's end in words, never the bullets.
  await expect(table.getByText("Numéro masqué, se terminant par 01")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Copier la référence B3KD-5RWU" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Indiquer le motif d’accès au compte B3KD-5RWU", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Les résultats restent masqués. Un dossier et un motif sont nécessaires avant d’ouvrir un compte."),
  ).toBeVisible();
  await expect(page.getByText(/^Recherche actualisée · 4\s+décembre à 08:58$/u)).toBeVisible();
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
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page.getByText("Saisissez de 4 à 8 derniers chiffres, ou une référence comme AB12-CD34.")).toBeVisible();
  await expect(field(page)).toBeFocused();
  expect(await sent("/v1/studio/account-searches")).toEqual([]);
  await searchFor(page, "b3kd5rwu");
  // The button pressed was disabled while the search ran: focus goes to the outcome (T51).
  await expect(page.getByRole("heading", { name: "Aucun compte trouvé" })).toBeFocused();
  const none = page.getByRole("region", { name: "Aucun compte trouvé" });
  await expect(none).toContainText(
    "Aucun compte ne correspond à cette recherche. Vérifiez la référence ou les derniers chiffres saisis.",
  );
  await expect(none.getByText(/^Recherche actualisée · 3\s+décembre à 11:40$/u)).toBeVisible();
  expect((await sent("/v1/studio/account-searches"))[0]?.body).toEqual({ by: "reference", reference: "B3KD-5RWU" });
  await page.getByRole("button", { name: "Modifier la recherche" }).click();
  await expect(field(page)).toBeFocused();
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
  await expect(page.locator("#problem-title")).toBeFocused();
  // A limit, not a failure: nothing to report, no reference, and no results.
  await expect(limited).not.toContainText("Si le problème continue");
  await expect(limited).not.toContainText("Référence");
  // What a result takes to open is still said, as F06 draws it.
  await expect(page.getByText("Un dossier et un motif sont nécessaires avant d’ouvrir un compte.")).toBeVisible();
  await expect(page.getByRole("table", { name: "Comptes trouvés, masqués" })).toHaveCount(0);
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
  await page.getByRole("button", { name: "Indiquer le motif d’accès au compte B3KD-5RWU", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Dossier associé" })).toHaveValue("cas_ben_recovery");
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  await page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" }).click();
  const refusedHere = page.getByRole("alert").filter({ hasText: "Compte non ouvert" });
  await expect(refusedHere).toContainText(
    "Vous ne pouvez pas ouvrir votre propre compte. Un autre membre de l’équipe peut l’ouvrir pour ce dossier.",
  );
  await expect(page.getByText("Référence req_web_open_own", { exact: true })).toBeVisible();
  await expect(page.locator("#problem-title")).toBeFocused();
  // Not the roles' refusal: the account keeps its reference alone (F07), and the form goes, since
  // nothing opens on this account; the way back leads to the search.
  await expect(title(page)).toHaveText("Justifier l’accès au compte");
  await expect(page.getByText("Résultat masqué · B3KD-5RWU")).toBeVisible();
  await expect(page.getByRole("region", { name: "Compte B3KD-5RWU" })).toHaveCount(0);
  await expect(page.getByText(/\+226/u)).toHaveCount(0);
  await expect(reasonField(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" })).toHaveCount(0);
  await expect(page.getByText("Choisissez le dossier et indiquez le besoin de consultation")).toHaveCount(0);
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-motif-propre-compte", ["1280", "390"]);
  await page.getByRole("button", { name: "Revenir à la recherche" }).click();
  await expect(title(page)).toHaveText("Assistance acheteurs");
  expect(await sent("/v1/studio/account-accesses")).toHaveLength(1);
});

test("S04 / Motif d'accès: no case opens on the operator's own account, not even one in doubt, and the way back keeps the results", async ({
  page,
  context,
}) => {
  await signedIn(context, { searchStudioAccounts: "example=web-accounts-two", createStudioSupportCase: "code=502" });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  await page.getByRole("button", { name: "Indiquer le motif d’accès au compte K7MW-3QAD", exact: true }).click();
  await page.getByRole("combobox", { name: "Objet du nouveau dossier" }).selectOption("account_recovery");
  await page.getByRole("textbox", { name: "Ce que la personne a demandé" }).fill("Numéro déclaré perdu par téléphone.");
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  // No answer: the case may have opened.
  await page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Dossier peut-être ouvert" })).toBeVisible();
  // The same send again, under the same key: the API refuses it as the operator's own account, so
  // neither it nor the send in doubt opened a case (ADR-058).
  await mock(context, {
    searchStudioAccounts: "example=web-accounts-two",
    createStudioSupportCase: "example=web-case-own-account",
  });
  await page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" }).click();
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
  await expect(title(page)).toHaveText("Assistance acheteurs");
  await expect(
    page.getByRole("button", { name: "Indiquer le motif d’accès au compte K7MW-3QAD", exact: true }),
  ).toBeVisible();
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
  await page.getByRole("button", { name: "Indiquer le motif d’accès au compte K7MW-3QAD", exact: true }).click();
  await expect(title(page)).toHaveText("Justifier l’accès au compte");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Résultat masqué · K7MW-3QAD")).toBeVisible();
  await expect(page.getByRole("region", { name: "Accès au compte non ouvert" })).toContainText(
    "Choisissez le dossier et indiquez le besoin de consultation avant de continuer.",
  );
  // No open case: the form opens one, with what the person said.
  const caseField = page.getByRole("combobox", { name: "Dossier associé" });
  await expect(caseField.getByRole("option")).toHaveText(["Ouvrir un nouveau dossier pour ce compte"]);
  await page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" }).click();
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
  await page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" }).click();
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
  await page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" }).click();
  await page.waitForURL("**/assistance/comptes/acs_ben_1");
  await expect(title(page)).toHaveText("Compte acheteur");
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
  await page.getByRole("button", { name: "Indiquer le motif d’accès au compte B3KD-5RWU", exact: true }).click();
  const caseField = page.getByRole("combobox", { name: "Dossier associé" });
  await expect(caseField).toHaveValue("cas_ben_recovery");
  await expect(caseField.getByRole("option")).toHaveText([
    "R5JB-7TQS · Numéro perdu ou réattribué · À prendre en charge",
    "Ouvrir un nouveau dossier pour ce compte",
  ]);
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  await page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Dossier résolu" })).toContainText(
    "Ce dossier a été résolu entre-temps.",
  );
  await expect(caseField.getByRole("option")).toHaveText(["Ouvrir un nouveau dossier pour ce compte"]);
  await expect(reasonField(page)).toHaveValue("Examiner la déclaration de numéro perdu.");
  // "Annuler" goes back to the results, as they were.
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(title(page)).toHaveText("Assistance acheteurs");
  await expect(page.getByRole("table", { name: "Comptes trouvés, masqués" }).getByRole("row")).toHaveCount(3);
});

test("S04 / Motif d'accès: a refusal after an access that got no answer says the account may be open, never that nothing changed", async ({
  page,
  context,
}) => {
  const accounts = { searchStudioAccounts: "example=web-accounts-two" } as const;
  await signedIn(context, { ...accounts, openStudioAccount: "code=502" });
  await page.goto("/assistance/comptes");
  await searchFor(page, "0001");
  await page.getByRole("button", { name: "Indiquer le motif d’accès au compte B3KD-5RWU", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Dossier associé" })).toHaveValue("cas_ben_recovery");
  await reasonField(page).fill("Examiner la déclaration de numéro perdu.");
  const openIt = page.getByRole("button", { name: "Ouvrir le compte pour ce dossier" });
  await openIt.click();
  await expect(page.getByRole("alert").filter({ hasText: "Accès peut-être ouvert" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, { ...accounts, openStudioAccount: "code=422, example=INVALID_REQUEST" });
  await reasonField(page).fill("Examiner la déclaration de numéro perdu par téléphone.");
  await openIt.click();
  await expect(page.locator("#problem-title")).toBeFocused();
  await refusedInDoubt(page, "Un envoi précédent resté sans réponse a peut-être déjà ouvert l’accès.");
  const keys = (await sent("/v1/studio/account-accesses")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
  await shoot(page, "S04-motif-refuse-apres-doute", ["1280", "390"]);
});

test("S04 / Compte: the access and the account, still masked, with the requests its case allows", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioAccount: "example=web-account-ben" });
  await page.goto("/assistance/comptes/acs_ben_1");
  await expect(title(page)).toHaveText("Compte acheteur");
  await expect(page.getByText("Compte B3KD-5RWU · dossier R5JB-7TQS")).toBeVisible();
  const accessCard = page.getByRole("region", { name: "Accès lié au dossier R5JB-7TQS" });
  await expect(accessCard).toContainText("Numéro perdu ou réattribué · À prendre en charge");
  await expect(accessCard).toContainText("Motif · Examiner la déclaration de numéro perdu.");
  await expect(accessCard.getByText(/^Ouvert par Ben · 4\s+décembre à 09:05$/u)).toBeVisible();
  await expect(accessCard.getByText(/^Accès valable jusqu’au 4\s+décembre à 10:05$/u)).toBeVisible();
  // The access's case and each of the account's cases lead to their page in S04 / Dossiers.
  await expect(accessCard.getByRole("link", { name: "Revenir au dossier" })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_ben_recovery",
  );
  const accountCard = page.getByRole("region", { name: "Compte B3KD-5RWU" });
  await expect(accountCard).toContainText(/Téléphone\s*\+226\s••\s••\s••\s01/u);
  await expect(accountCard).toContainText(/État du compte\s*Actif/u);
  await expect(accountCard).toContainText(/Zones\s*Gounghin · Pissy/u);
  await expect(accountCard).toContainText(/Sessions actives\s*2/u);
  await expect(
    accountCard.getByRole("link", { name: "R5JB-7TQS · Numéro perdu ou réattribué · À prendre en charge" }),
  ).toHaveAttribute("href", "/assistance/dossiers/cas_ben_recovery");
  // A lost number's case offers the recovery, not the deletion (handoff 3's D1: the case's own).
  const actions = page.getByRole("region", { name: "Actions autorisées" });
  await expect(actions.getByRole("link", { name: "Examiner la récupération" })).toHaveAttribute(
    "href",
    "/assistance/comptes/acs_ben_1/recuperation",
  );
  await expect(actions.getByRole("link", { name: "Examiner une demande de suppression" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Historique des paiements protégé" })).toBeVisible();
  expect((await sent("/v1/studio/account-accesses/acs_ben_1"))[0]).toMatchObject({ method: "GET", bearer: TOKEN });
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-compte");
  await mock(context, { getStudioAccount: "example=web-account-deletion" });
  await page.goto("/assistance/comptes/acs_w2hn_1");
  await expect(page.getByRole("link", { name: "Examiner une demande de suppression" })).toHaveAttribute(
    "href",
    "/assistance/comptes/acs_w2hn_1/suppression",
  );
  await expect(page.getByRole("link", { name: "Examiner la récupération" })).toHaveCount(0);
});

test("S04 / Compte: an account that can't be read says so under the page's name, with another try and the way back", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioAccount: "code=502" });
  await page.goto("/assistance/comptes/acs_ben_1");
  await expect(title(page)).toHaveText("Compte acheteur");
  const panel = page.getByRole("alert", { name: "Compte indisponible" });
  await expect(panel.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/assistance/comptes/acs_ben_1");
  await expect(panel.getByRole("link", { name: "Revenir à la recherche" })).toHaveAttribute(
    "href",
    "/assistance/comptes",
  );
});

test("S04 / Compte: an access that ended, one not found, and an id Studio wouldn't send", async ({ page, context }) => {
  await signedIn(context, { getStudioAccount: "example=web-account-ended" });
  await page.goto("/assistance/comptes/acs_ben_1");
  await expect(title(page)).toHaveText("Compte acheteur");
  await expect(page.getByRole("region", { name: "Accès terminé" })).toContainText(
    "L’accès à ce compte a pris fin. Ouvrez-le de nouveau depuis la recherche, avec un dossier et un motif.",
  );
  await expect(page.getByRole("link", { name: "Revenir à la recherche" })).toHaveAttribute(
    "href",
    "/assistance/comptes",
  );
  await accessible(page);
  await shoot(page, "S04-acces-termine", ["1280", "390"]);
  await mock(context, { getStudioAccount: "example=web-account-missing" });
  await page.goto("/assistance/comptes/acs_autre");
  await expect(title(page)).toHaveText("Compte acheteur");
  await expect(page.getByRole("region", { name: "Accès introuvable" })).toContainText(
    "Cet accès est introuvable. Ouvrez le compte depuis la recherche, avec un dossier et un motif.",
  );
  await shoot(page, "S04-acces-introuvable", ["1280", "390"]);
  await resetSeen();
  await page.goto("/assistance/comptes/a.b");
  await expect(page.getByRole("region", { name: "Accès introuvable" })).toBeVisible();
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
  await expect(title(page)).toHaveText("Récupération ou suppression");
  const card = page.getByRole("form", { name: "Numéro perdu ou réattribué" });
  await expect(card).toContainText(/État\s*Aucune récupération enregistrée/u);
  await expect(card).toContainText(/Sessions actives\s*2/u);
  await expect(card.getByRole("region", { name: "Paiements toujours protégés" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Enregistrer la récupération" })).toBeVisible();
  await confirmedBy(page, card.getByRole("button", { name: "Révoquer les anciennes sessions" }));
  await card.getByRole("button", { name: "Révoquer les anciennes sessions" }).click();
  await expect(page.getByText("Indiquez le motif.")).toBeVisible();
  await expect(reasonField(page)).toBeFocused();
  expect(await sent("/v1/studio/account-accesses/acs_ben_1/session-revocations")).toEqual([]);
  await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte.");
  await accessible(page);
  await shoot(page, "S04-recuperation-ou-suppression");
  await card.getByRole("button", { name: "Révoquer les anciennes sessions" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Action peut-être faite" })).toBeVisible();
  await mock(context, { getStudioAccount: "example=web-account-ben" });
  await card.getByRole("button", { name: "Révoquer les anciennes sessions" }).click();
  await expect(title(page)).toHaveText("Demande traitée");
  await expect(page.getByText("Dossier R5JB-7TQS · compte B3KD-5RWU")).toBeVisible();
  await expect(page.getByRole("region", { name: "Anciennes sessions révoquées" })).toContainText(
    "L’accès par les anciennes sessions est interrompu. La récupération du compte reste à vérifier.",
  );
  const changed = page.getByRole("region", { name: "Ce qui a changé" });
  await expect(changed).toContainText(/Sessions révoquées\s*2/u);
  await expect(changed).toContainText(/Sessions actives après\s*0/u);
  await expect(changed).toContainText(/Historique des paiements\s*Toujours protégé/u);
  const recorded = page.getByRole("region", { name: "Action enregistrée" });
  await expect(recorded.getByText(/^Un membre de l’équipe · 4\s+décembre à 09:10$/u)).toBeVisible();
  await expect(recorded).toContainText("Numéro déclaré perdu ; sécuriser le compte.");
  const revocations = await sent("/v1/studio/account-accesses/acs_ben_1/session-revocations");
  expect(revocations.map((r) => [r.method, r.bearer, r.body])).toEqual([
    ["POST", TOKEN, { reason: "Numéro déclaré perdu ; sécuriser le compte." }],
    ["POST", TOKEN, { reason: "Numéro déclaré perdu ; sécuriser le compte." }],
  ]);
  expect(revocations[0]?.idempotencyKey).toMatch(UUID);
  expect(revocations[1]?.idempotencyKey).toBe(revocations[0]?.idempotencyKey);
  // F06's "Revenir au dossier" leads to the case's page.
  await expect(page.getByRole("link", { name: "Revenir au dossier" })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_ben_recovery",
  );
  await accessible(page);
  await shoot(page, "S04-demande-traitee");
  // Back to the account, read again: no session left.
  await page.getByRole("link", { name: "Revenir au compte" }).click();
  await expect(title(page)).toHaveText("Compte acheteur");
  await expect(page.getByRole("region", { name: "Compte B3KD-5RWU" })).toContainText(/Sessions actives\s*0/u);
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
  // On the left what a deletion does (F05), on the right what's done here.
  await expect(page.getByRole("region", { name: "Demande de suppression" })).toHaveText(
    /État\s*Aucune demande enregistrée\s*À retirer · accès, sessions, nouvelles activités et données facultatives du profil\.\s*À conserver · pièces/u,
  );
  await expect(page.getByRole("region", { name: "Échéance de conservation non établie." })).toContainText(
    "La suppression définitive reste indisponible.",
  );
  const card = page.getByRole("form", { name: "Enregistrer la demande" });
  const finalize = page
    .getByRole("region", { name: "Suppression définitive" })
    .getByRole("button", { name: "Finaliser la suppression" });
  await expect(finalize).toBeDisabled();
  await expect(finalize).toHaveAccessibleDescription("Échéance de conservation non établie.");
  // Unavailable, yet reached from the keyboard, so its reason is heard.
  await finalize.focus();
  await expect(finalize).toBeFocused();
  await expect(page.getByRole("button", { name: "Révoquer les anciennes sessions" })).toHaveCount(0);
  await reasonField(page).fill("Demande confirmée par la personne au téléphone.");
  await confirmedBy(page, page.getByRole("button", { name: /^Enregistrer/u }));
  await accessible(page);
  await shoot(page, "S04-suppression");
  await card.getByRole("button", { name: "Enregistrer la demande" }).click();
  await expect(title(page)).toHaveText("Demande traitée");
  await expect(page.getByRole("region", { name: "Demande de suppression enregistrée" })).toBeVisible();
  const changed = page.getByRole("region", { name: "Ce qui a changé" });
  await expect(changed).toContainText(/Avant\s*Actif/u);
  await expect(changed).toContainText(/Après\s*Suppression demandée/u);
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
  await expect(page.getByRole("button", { name: "Révoquer les anciennes sessions" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enregistrer la récupération" })).toHaveCount(0);
});

test("S04 / Récupération: a conflict reads the account again, and an access that ended says so", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioAccount: "example=web-account-ben" });
  await page.goto("/assistance/comptes/acs_ben_1/recuperation");
  await expect(title(page)).toHaveText("Récupération ou suppression");
  await mock(context, {
    getStudioAccount: "example=web-account-ended",
    revokeStudioAccountSessions: "example=web-revoke-conflict",
  });
  await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte.");
  await page.getByRole("button", { name: "Révoquer les anciennes sessions" }).click();
  await expect(page.getByRole("region", { name: "Accès terminé" })).toBeVisible();
  await expect(title(page)).toHaveText("Compte acheteur");
  await expect(page.getByRole("link", { name: "Revenir à la recherche" })).toBeVisible();
});

test("S04 is support's and admin's: finance sees no Assistance and its search is refused before asking", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "example=web-support" });
  await page.goto("/a-traiter");
  await expect(menu(page).getByRole("link", { name: "Assistance" })).toHaveAttribute("href", "/assistance/dossiers");
  await mock(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
  await expect(menu(page).getByRole("link", { name: "Assistance" })).toHaveCount(0);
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
    await page.getByRole("button", { name: "Rechercher" }).click();
    await answer;
    await page.waitForLoadState();
    expect(page.url()).toBe(`${BASE}/assistance/comptes`);
    const [searched] = await sent("/v1/studio/account-searches");
    expect(searched?.body).toEqual({ by: "phone_digits", digits: "70000001" });
    await noWholeNumber(page);
    await page.goto("/assistance/comptes/acs_ben_1/recuperation");
    await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte.");
    const pressed = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByRole("button", { name: "Révoquer les anciennes sessions" }).click();
    await pressed;
    await page.waitForLoadState();
    expect(page.url()).toBe(`${BASE}/assistance/comptes/acs_ben_1/recuperation`);
    const [revocation] = await sent("/v1/studio/account-accesses/acs_ben_1/session-revocations");
    expect(revocation?.body).toEqual({ reason: "Numéro déclaré perdu ; sécuriser le compte." });
  });
});

test("S04 / Récupération: a refusal after a revocation that got no answer says it may have been made, never that nothing changed", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioAccount: "example=web-account-ben", revokeStudioAccountSessions: "code=502" });
  await page.goto("/assistance/comptes/acs_ben_1/recuperation");
  const card = page.getByRole("form", { name: "Numéro perdu ou réattribué" });
  await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte.");
  await card.getByRole("button", { name: "Révoquer les anciennes sessions" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Action peut-être faite" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, {
    getStudioAccount: "example=web-account-ben",
    revokeStudioAccountSessions: "code=422, example=INVALID_REQUEST",
  });
  await reasonField(page).fill("Numéro déclaré perdu ; sécuriser le compte au plus vite.");
  await card.getByRole("button", { name: "Révoquer les anciennes sessions" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Action non faite" })).toBeVisible();
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const tries = await sent("/v1/studio/account-accesses/acs_ben_1/session-revocations");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});
