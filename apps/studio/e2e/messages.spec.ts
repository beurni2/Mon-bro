// S04 / Messages signalés against the contract's mock (spec §19; ux §19; studio §8.4; T6, T7, T9, T13,
// T54): the list, a row per report, on "À examiner", "Décidés" and "Tous", paged by the API's cursor
// (one it no longer takes reads the first page), with its two empty states; one report, the message as
// it was when reported, by side and never a name, never the rest of the thread; and an admin's
// decision, kept or hidden with a reason, checked before it's sent, which decides the message's other
// open reports too, with what Studio's server sent the API: one key per body kept across a retry, a
// new one for edited words, the body the contract names; a refusal of the role ends the step. Support
// reads that the decision is an admin's.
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

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const queryOf = (path: string) => Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? ""));
/** A list's rows, by the table's name. */
const rows = (page: Page, name = "Messages signalés") =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const filters = (page: Page) => page.getByRole("form", { name: "Filtrer la liste" });
const result = (page: Page) => page.locator("#result-title");
const decision = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });

/** Chooses a state in the list's filter and shows it. */
async function show(page: Page, state: string): Promise<void> {
  await filters(page).getByRole("combobox", { name: "État" }).selectOption({ label: state });
  await filters(page).getByRole("button", { name: "Afficher" }).click();
}

/** Presses a button of the decision and waits for Studio's server to answer it. */
async function pressAndWait(page: Page, name: string): Promise<void> {
  const answered = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/assistance/signalements/messages/"),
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
 * (T9): the threads' ids above all (spec §19: never the thread), the merchants' and zones' ids and
 * the operator's user id. */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await page.content();
  for (const id of [
    "thr_tv43_r_awa",
    "thr_tv51_w_wend",
    "mer_maison_awa",
    "mer_wend_electronique",
    "zone_gounghin",
    "zone_pissy",
    "usr_founder",
  ]) {
    expect(html).not.toContain(id);
  }
}

const REPORTS = "/v1/studio/message-reports";
const AWA = "/v1/studio/message-reports/rpt_msg_awa_r";
const HIDDEN_REASON = "Propos injurieux envers la boutique.";

test("S04 / Messages signalés: the reports to examine, the oldest first, then decided ones and every one", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioMessageReports: "example=web-messages-queue" });
  await page.goto("/assistance/signalements/messages");
  await expect(title(page)).toHaveText("Messages signalés");
  await standsIn(page, "Assistance", { tab: "Signalements" });
  await expect(page.getByText(/^Dernière actualisation · 2\s+décembre à 10\s+h$/u)).toBeVisible();
  await expect(filters(page).getByRole("combobox", { name: "État" }).locator("option:checked")).toHaveText(
    "À examiner",
  );
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  const [listed] = await sent(REPORTS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "open" });
  await expect(rows(page)).toHaveText([
    /^Vos prix sont du vol, vous êtes des escrocs\.\s*Écrit par l’acheteur · Maison Awa · Gounghin\s*Propos abusifs\s*Signalé par la boutique\s*2\s+décembre à 09:20\s*À examiner\s*Examiner/u,
    /^Passez directement à la boutique.*Écrit par la boutique · Wend Électronique · Pissy\s*Coordonnées personnelles\s*Signalé par l’acheteur\s*2\s+décembre à 09:41\s*À examiner\s*Examiner/su,
  ]);
  await expect(
    page.getByRole("link", { name: "Examiner le message msg_Obp2tNUEc5Gcq4b2zEyiQtv43 signalé le 2 décembre à 09:20" }),
  ).toHaveAttribute("href", "/assistance/signalements/messages/rpt_msg_awa_r");
  await nothingUnshown(page);
  await accessible(page);

  // Pages follow the API's cursor, opaque to Studio.
  await expect(
    page.getByRole("navigation", { name: "Pages de la liste" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", "/assistance/signalements/messages?curseur=page-2");

  // Decided: each with its decision, and a link that carries the filter back.
  await mock(context, { listStudioMessageReports: "example=web-messages-decided" });
  await show(page, "Décidés");
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/messages?etat=decided`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "decided" });
  await expect(rows(page, "Messages signalés filtrés")).toHaveText([/Vos prix sont du vol.*Message masqué\s*Voir/su]);
  await expect(
    page.getByRole("link", { name: "Voir le message msg_Obp2tNUEc5Gcq4b2zEyiQtv43 signalé le 2 décembre à 09:20" }),
  ).toHaveAttribute("href", "/assistance/signalements/messages/rpt_msg_awa_r?etat=decided");
  // A full load, so the check reads the page's whole payload, not only the first page's.
  await page.reload();
  await nothingUnshown(page);

  // Every report: no state in the API's query; each row says where its report stands.
  await mock(context, { listStudioMessageReports: "example=web-messages-all" });
  await show(page, "Tous");
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/messages?etat=tous`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({});
  const every = rows(page, "Messages signalés filtrés");
  await expect(every).toHaveCount(3);
  await expect(every.locator('[data-label="État"]')).toHaveText(["À examiner", "À examiner", "Message masqué"]);
  await page.reload();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-messages-signales");
});

test("S04 / Messages signalés / vide, aucun résultat and an old page: nothing to examine, nothing for this filter, the first page", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioMessageReports: "example=empty" });
  await page.goto("/assistance/signalements/messages");
  await expect(page.getByRole("heading", { name: "Aucun message à examiner" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await expect(page.getByText(/^Dernière actualisation · /u)).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S04-messages-signales-vide", ["390", "1280"]);

  await page.goto("/assistance/signalements/messages?etat=decided");
  await expect(page.getByRole("heading", { name: "Aucun résultat pour ces filtres" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute(
    "href",
    "/assistance/signalements/messages",
  );

  // A page whose reports were all decided since: the first page, never "nothing to examine".
  await mock(context, { listStudioMessageReports: "example=web-messages-page-emptied" });
  await resetSeen();
  await page.goto("/assistance/signalements/messages?curseur=page-2");
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/messages`);
  await expect(rows(page)).toHaveCount(2);

  // A page's cursor the API no longer takes: the first page, with the same filter.
  await mock(context, { listStudioMessageReports: "example=web-messages-bad-cursor" });
  await resetSeen();
  await page.goto("/assistance/signalements/messages?etat=decided&curseur=old-page");
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/messages?etat=decided`);
  const asked = (await sent(REPORTS)).map((r) => queryOf(r.path));
  expect(asked[0]).toEqual({ state: "decided", cursor: "old-page" });
  expect(asked.at(-1)).toEqual({ state: "decided" });
  // Refused without a cursor, the queue is unavailable, with a retry that keeps the filter.
  await expect(page.getByRole("heading", { name: "Messages signalés indisponibles" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/assistance/signalements/messages?etat=decided",
  );
});

test("S04 / Message signalé: the message as it was, never the thread, and an admin hides it with a reason, once", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioMessageReport: "example=web-message-open-then-hidden",
    decideStudioMessageReport: "example=hidden",
  });
  await page.goto("/assistance/signalements/messages/rpt_msg_awa_r");
  await expect(title(page)).toHaveText("Examiner un message signalé");
  await expect(page).toHaveTitle(/Message signalé/u);
  await standsIn(page, "Assistance", { back: "Messages" });
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/signalements/messages");
  await expect(
    page.getByText("Message msg_Obp2tNUEc5Gcq4b2zEyiQtv43 · Maison Awa · Gounghin", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".page-head .badge")).toHaveText("À examiner");
  const message = page.getByRole("region", { name: "Le message", exact: true });
  await expect(message).toContainText(
    /Vos prix sont du vol, vous êtes des escrocs\..*Écrit par l’acheteur · Envoyé le 2\s+décembre à 09:15.*Le message tel qu’il était au moment du signalement\. Le reste de la conversation n’est pas visible dans Studio\./su,
  );
  // Quoted, by the page's style: what was written is never mixed with the team's words.
  await expect(message.getByRole("blockquote")).toHaveText("Vos prix sont du vol, vous êtes des escrocs.");
  const report = page.getByRole("region", { name: "Signalement", exact: true });
  await expect(report).toContainText(
    /Propos abusifs.*Insultes envers la boutique\..*Signalé par la boutique · Reçu le 2\s+décembre à 09:20/su,
  );
  const keep = page.getByRole("radio", { name: /Conserver le message/u });
  const hide = page.getByRole("radio", { name: /Masquer le message/u });
  await expect(keep).not.toBeChecked();
  await expect(hide).not.toBeChecked();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-message-signale");

  // Nothing chosen: said, and nothing to check.
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByText("Choisissez de conserver ou de masquer le message.")).toBeVisible();
  await expect(keep).toBeFocused();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toHaveCount(0);

  // What it does, to what, and why (studio §4.4, §14.1), and that it settles every open report of the
  // message; nothing sent yet, and "Modifier" gives the words back.
  await check(page, /Masquer le message/u, HIDDEN_REASON);
  const facts = decision(page).locator(".facts");
  await expect(facts.locator("dt")).toHaveText(["Décision", "Le message", "Motif"]);
  await expect(facts.locator("dd").nth(0)).toHaveText(
    /^Masquer le message\s*Le message apparaît masqué, sans son texte, pour l’acheteur et pour la boutique/u,
  );
  await expect(facts.locator("dd").nth(1)).toHaveText("Vos prix sont du vol, vous êtes des escrocs.");
  await expect(facts.locator("dd").nth(2)).toHaveText(HIDDEN_REASON);
  await expect(
    page.getByText("Cette décision vaut pour tous les signalements encore ouverts de ce message."),
  ).toBeVisible();
  await expect(page.locator("main .primary:visible")).toHaveText(["Confirmer et masquer le message"]);
  await accessible(page);
  await shoot(page, "S04-message-signale-verification", ["390", "1280"]);
  await page.getByRole("button", { name: "Modifier" }).click();
  await expect(keep).toBeFocused();
  await expect(hide).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue(HIDDEN_REASON);
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  expect(await sent(`${AWA}/decision`, "POST")).toHaveLength(0);
  await pressAndWait(page, "Confirmer et masquer le message");
  await expect(result(page)).toHaveText("Décision enregistrée");
  const [decided] = await sent(`${AWA}/decision`, "POST");
  expect(decided).toMatchObject({ bearer: TOKEN, ifMatch: null, body: { outcome: "hidden", reason: HIDDEN_REASON } });
  expect(decided?.idempotencyKey).toMatch(UUID);
  // Read again: the decision in place of the form.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(title(page)).toHaveText("Message signalé");
  await expect(page.locator(".page-head .badge")).toHaveText("Message masqué");
  await expect(decision(page)).toContainText(
    /Message masqué.*Ben · 2\s+décembre à 10:20.*Propos injurieux envers la boutique\./su,
  );
  expect(await sent(AWA)).toHaveLength(2);
  await shoot(page, "S04-message-signale-decide", ["390", "1280"]);
  await page.reload();
  await expect(decision(page)).toContainText(/Message masqué/u);
  await nothingUnshown(page);
  await accessible(page);
});

test("S04 / Message signalé / décision peut-être enregistrée: the same words keep their key, edited ones take a new one", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioMessageReport: "example=web-message-open-then-hidden",
    decideStudioMessageReport: "code=502",
  });
  await page.goto("/assistance/signalements/messages/rpt_msg_awa_r");
  await check(page, /Masquer le message/u, HIDDEN_REASON);
  await pressAndWait(page, "Confirmer et masquer le message");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(result(page)).toBeFocused();
  // Above the check, which stays: the same words to confirm again.
  await expect(decision(page)).toContainText(
    /Décision peut-être enregistrée.*Le service n’a pas répondu.*Vérifiez avant de confirmer.*Propos injurieux envers la boutique\./su,
  );
  await accessible(page);
  await shoot(page, "S04-message-signale-peut-etre-enregistree", ["390", "1280"]);
  // The same choice and words: the same key, so the API records it once (T54).
  await pressAndWait(page, "Confirmer et masquer le message");
  const tries = await sent(`${AWA}/decision`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries.map((r) => r.body)).toEqual([
    { outcome: "hidden", reason: HIDDEN_REASON },
    { outcome: "hidden", reason: HIDDEN_REASON },
  ]);

  // Edited, it's another body under a new key, which meets the message decided meanwhile.
  await mock(context, {
    getStudioMessageReport: "example=web-message-open-then-hidden",
    decideStudioMessageReport: "example=web-message-already-decided",
  });
  await page.getByRole("button", { name: "Modifier" }).click();
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
  ).toBeVisible();
  await check(page, /Masquer le message/u, "Propos injurieux répétés envers la boutique.");
  await pressAndWait(page, "Confirmer et masquer le message");
  await expect(result(page)).toHaveText("Signalement déjà décidé");
  await expect(
    page.getByText(
      "Votre tentative précédente, restée sans réponse, est peut-être celle qui a été enregistrée : vérifiez la décision ci-dessous.",
    ),
  ).toBeVisible();
  const all = await sent(`${AWA}/decision`, "POST");
  expect(all).toHaveLength(3);
  expect(all[2]?.idempotencyKey).toMatch(UUID);
  expect(all[2]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
  await expect(decision(page)).toContainText(/Message masqué/u);
});

test("S04 / Message signalé: the API refusing a role that changed ends the step, until the page is read again", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioMessageReport: "example=web-message-open-then-hidden",
    decideStudioMessageReport: "example=web-message-decision-forbidden",
  });
  await page.goto("/assistance/signalements/messages/rpt_msg_awa_r?etat=tous");
  await check(page, /Masquer le message/u, HIDDEN_REASON);
  await pressAndWait(page, "Confirmer et masquer le message");
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(page.getByText("Référence req_web_message_forbidden")).toBeVisible();
  await expect(result(page)).toBeFocused();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
  // The way back stays, to the list as filtered.
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/signalements/messages?etat=tous");
  expect(await sent(`${AWA}/decision`, "POST")).toHaveLength(1);

  // Read again (the role given back), the decision goes through.
  await mock(context, {
    getStudioMessageReport: "example=web-message-open-then-hidden",
    decideStudioMessageReport: "example=web-message-decided-hidden",
  });
  await resetSeen();
  await page.reload();
  await check(page, /Masquer le message/u, HIDDEN_REASON);
  await pressAndWait(page, "Confirmer et masquer le message");
  await expect(result(page)).toHaveText("Décision enregistrée");
  const posts = await sent(`${AWA}/decision`, "POST");
  expect(posts.map((r) => r.body)).toEqual([{ outcome: "hidden", reason: HIDDEN_REASON }]);
});

test("S04 / Message signalé / déjà décidé: another report of the message decided first, said, the reason kept", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioMessageReport: "example=web-message-open-then-hidden",
    decideStudioMessageReport: "example=web-message-already-decided",
  });
  await page.goto("/assistance/signalements/messages/rpt_msg_awa_r");
  await check(page, /Conserver le message/u, "Propos vifs mais sans insulte.");
  await pressAndWait(page, "Confirmer et conserver le message");
  await expect(result(page)).toHaveText("Signalement déjà décidé");
  await expect(page.getByRole("alert").filter({ has: result(page) })).toContainText(
    /Votre motif, non enregistré\s*Propos vifs mais sans insulte\./u,
  );
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(decision(page)).toContainText(/Message masqué/u);
  await accessible(page);
});

test("S04 / Message signalé / support: the message and the report, and that the decision is an admin's", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    getStudioMessageReport: "example=web-message-wend",
  });
  await page.goto("/assistance/signalements/messages/rpt_msg_wend_b?etat=tous");
  await expect(title(page)).toHaveText("Examiner un message signalé");
  await expect(page.getByText("Message msg_tv51_w_wend_3 · Wend Électronique · Pissy", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Le message", exact: true })).toContainText(/Écrit par la boutique/u);
  await expect(page.getByRole("region", { name: "Signalement", exact: true })).toContainText(
    /Coordonnées personnelles.*Signalé par l’acheteur/su,
  );
  await expect(decision(page)).toHaveText(/^Décision\s*Seul un administrateur peut décider de ce signalement\.$/u);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/signalements/messages?etat=tous");
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-message-signale-support", ["390", "1280"]);
});

test("S04 / Message signalé: a report that isn't there, or an id Studio wouldn't send, is missing", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioMessageReport: "example=web-message-missing" });
  await page.goto("/assistance/signalements/messages/rpt_msg_gone");
  await expect(title(page)).toHaveText("Message signalé introuvable");
  await expect(page.getByText("Ce signalement n’existe pas ou n’est plus accessible.")).toBeVisible();
  await resetSeen();
  await page.goto("/assistance/signalements/messages/..%2Fx");
  await expect(title(page)).toHaveText("Message signalé introuvable");
  expect(await sent("/v1/studio/message-reports/..%2Fx")).toHaveLength(0);
});
