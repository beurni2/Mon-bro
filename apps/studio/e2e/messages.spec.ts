// S04 / Messages signalés against the contract's mock (spec §19; ux §19; T6, T7, T9, T13, T54), as
// handoff 4's part 8 draws it (F27 to F33): the queue on "À examiner", "Décidés" and "Tous", paged by the
// API's cursor (one it no longer takes reads the first page), with its two empty states; one report,
// the message as it was when reported, by side and never a name, never the rest of the thread; and an
// admin's decision, kept or hidden with a reason, which decides the message's other open reports too,
// with what Studio's server sent the API: one key per body kept across a retry, a new one for edited
// words, the body the contract names; a refusal of the role ends the step. Support reads that the
// decision is an admin's.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  mock,
  plant,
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
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const queryOf = (path: string) => Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? ""));
const queue = (page: Page, name = "Messages signalés") => page.getByRole("list", { name, exact: true });
const result = (page: Page) => page.locator("#result-title");
const byState = (page: Page) => page.getByRole("navigation", { name: "Filtrer par état" });

/** Presses "Enregistrer la décision" and waits for Studio's server to answer it. */
async function decideAndWait(page: Page): Promise<void> {
  const answered = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/assistance/signalements/messages/"),
  );
  await page.getByRole("button", { name: "Enregistrer la décision" }).click();
  await answered;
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
  await expect(byState(page).getByRole("link", { name: "À examiner" })).toHaveAttribute("aria-current", "page");
  const [listed] = await sent(REPORTS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "open" });
  const cards = queue(page).getByRole("listitem");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText(
    /Vos prix sont du vol, vous êtes des escrocs\..*Message msg_tv43_r_awa_2 · Maison Awa · Gounghin.*Écrit par l’acheteur.*Propos abusifs · Insultes envers la boutique\..*Signalé par la boutique · 2\s+décembre à 09:20.*À examiner.*Examiner/su,
  );
  await expect(cards.nth(1)).toContainText(
    /Passez directement à la boutique.*Message msg_tv51_w_wend_3 · Wend Électronique · Pissy.*Écrit par la boutique.*Coordonnées personnelles.*Signalé par l’acheteur · 2\s+décembre à 09:41.*À examiner/su,
  );
  await expect(
    page.getByRole("link", { name: "Examiner le message msg_tv43_r_awa_2 signalé le 2 décembre à 09:20" }),
  ).toHaveAttribute("href", "/assistance/signalements/messages/rpt_msg_awa_r");
  await nothingUnshown(page);
  await accessible(page);

  // Pages follow the API's cursor, opaque to Studio.
  await expect(
    page.getByRole("navigation", { name: "Pages de la file" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", "/assistance/signalements/messages?curseur=page-2");

  // Decided: each with its decision, and a link that carries the filter back.
  await mock(context, { listStudioMessageReports: "example=web-messages-decided" });
  await byState(page).getByRole("link", { name: "Décidés" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/messages?etat=decided`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({ state: "decided" });
  const decided = queue(page, "Messages signalés filtrés").getByRole("listitem");
  await expect(decided).toHaveCount(1);
  await expect(decided).toContainText(/Vos prix sont du vol.*Message masqué.*Voir la décision/su);
  await expect(
    page.getByRole("link", { name: "Voir la décision sur le message msg_tv43_r_awa_2 signalé le 2 décembre à 09:20" }),
  ).toHaveAttribute("href", "/assistance/signalements/messages/rpt_msg_awa_r?etat=decided");
  // A full load, so the check reads the page's whole payload, not only the first page's.
  await page.reload();
  await nothingUnshown(page);

  // Every report: no state in the API's query; each card says where its report stands.
  await mock(context, { listStudioMessageReports: "example=web-messages-all" });
  await byState(page).getByRole("link", { name: "Tous" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/signalements/messages?etat=tous`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({});
  const every = queue(page, "Messages signalés filtrés").getByRole("listitem");
  await expect(every).toHaveCount(3);
  await expect(every.locator(".badge")).toHaveText(["À examiner", "À examiner", "Message masqué"]);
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
  await expect(page.getByRole("heading", { name: "Aucun dossier à traiter" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await expect(page.getByText(/^Dernière actualisation · /u)).toBeVisible();
  await expect(queue(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S04-messages-signales-vide", ["390", "1280"]);

  await page.goto("/assistance/signalements/messages?etat=decided");
  await expect(page.getByRole("heading", { name: "Aucun résultat pour ces filtres" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute(
    "href",
    "/assistance/signalements/messages",
  );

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
  await expect(page.getByText("Message msg_tv43_r_awa_2 · Maison Awa · Gounghin", { exact: true })).toBeVisible();
  const message = page.getByRole("region", { name: "Le message", exact: true });
  await expect(message).toContainText(
    /Vos prix sont du vol, vous êtes des escrocs\..*Écrit par l’acheteur · Envoyé le 2\s+décembre à 09:15.*Message au moment du signalement.*Le message tel qu’il était au moment du signalement\. Le reste de la conversation n’est pas visible dans Studio\./su,
  );
  // Quoted, by the page's style: what was written is never mixed with the team's words.
  await expect(message.getByRole("blockquote")).toHaveText("Vos prix sont du vol, vous êtes des escrocs.");
  const report = page.getByRole("region", { name: "Signalement", exact: true });
  await expect(report).toContainText(
    /Propos abusifs.*Insultes envers la boutique\..*Signalé par la boutique · Reçu le 2\s+décembre à 09:20/su,
  );
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/assistance/signalements/messages",
  );
  const keep = page.getByRole("radio", { name: /Conserver le message/u });
  const hide = page.getByRole("radio", { name: /Masquer le message/u });
  await expect(keep).not.toBeChecked();
  await expect(hide).not.toBeChecked();
  await expect(
    page.getByText("Cette décision vaut pour tous les signalements encore ouverts de ce message."),
  ).toBeVisible();
  await nothingUnshown(page);
  await confirmedBy(
    page,
    page.getByRole("button", { name: "Enregistrer la décision", exact: true }),
    "Ben · Administration · prise d’effet à la confirmation",
  );
  await accessible(page);
  await shoot(page, "S04-message-signale");

  // Nothing chosen: said, and nothing sent.
  await decideAndWait(page);
  await expect(page.getByText("Choisissez de conserver ou de masquer le message.")).toBeVisible();
  await expect(keep).toBeFocused();
  expect(await sent(`${AWA}/decision`, "POST")).toHaveLength(0);

  await hide.check();
  await page.getByRole("textbox", { name: "Motif" }).fill(HIDDEN_REASON);
  await decideAndWait(page);
  await expect(result(page)).toHaveText("Décision enregistrée");
  const [decided] = await sent(`${AWA}/decision`, "POST");
  expect(decided).toMatchObject({ bearer: TOKEN, ifMatch: null, body: { outcome: "hidden", reason: HIDDEN_REASON } });
  expect(decided?.idempotencyKey).toMatch(UUID);
  // Read again: the decision in place of the form.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Décision de modération" })).toContainText(
    /Message masqué.*Propos injurieux envers la boutique\..*Ben · 2\s+décembre à 10:20/su,
  );
  expect(await sent(AWA)).toHaveLength(2);
  await shoot(page, "S04-message-signale-decide", ["390", "1280"]);
  await page.reload();
  await expect(page.getByRole("region", { name: "Décision de modération" })).toContainText(/Message masqué/u);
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
  await page.getByRole("radio", { name: /Masquer le message/u }).check();
  const reason = page.getByRole("textbox", { name: "Motif" });
  await reason.fill(HIDDEN_REASON);
  await decideAndWait(page);
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(reason).toHaveValue(HIDDEN_REASON);
  // In the form's own card, above what it asks to send again.
  await expect(page.getByRole("region", { name: "Décision de modération" })).toContainText(
    /Décision peut-être enregistrée.*Le service n’a pas répondu.*Conserver le message/su,
  );
  await accessible(page);
  await shoot(page, "S04-message-signale-peut-etre-enregistree", ["390", "1280"]);
  // The same choice and words: the same key, so the API records it once (T54).
  await decideAndWait(page);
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
  await reason.fill("Propos injurieux répétés envers la boutique.");
  await decideAndWait(page);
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
  await expect(page.getByRole("region", { name: "Décision de modération" })).toContainText(/Message masqué/u);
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
  await page.getByRole("radio", { name: /Masquer le message/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill(HIDDEN_REASON);
  await decideAndWait(page);
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(page.getByText("Référence req_web_message_forbidden")).toBeVisible();
  await expect(result(page)).toBeFocused();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enregistrer la décision" })).toHaveCount(0);
  // The refusal's way back, the only one, is to the queue as filtered.
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/assistance/signalements/messages?etat=tous",
  );
  expect(await sent(`${AWA}/decision`, "POST")).toHaveLength(1);

  // Read again (the role given back), the decision goes through.
  await mock(context, {
    getStudioMessageReport: "example=web-message-open-then-hidden",
    decideStudioMessageReport: "example=web-message-decided-hidden",
  });
  await resetSeen();
  await page.reload();
  await page.getByRole("radio", { name: /Masquer le message/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill(HIDDEN_REASON);
  await decideAndWait(page);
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
  await page.getByRole("radio", { name: /Conserver le message/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Propos vifs mais sans insulte.");
  await decideAndWait(page);
  await expect(result(page)).toHaveText("Signalement déjà décidé");
  await expect(page.getByRole("region", { name: "Votre motif, non enregistré" })).toContainText(
    "Propos vifs mais sans insulte.",
  );
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Décision de modération" })).toContainText(/Message masqué/u);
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
  await expect(page.getByRole("region", { name: "Décision réservée à l’Administration" })).toContainText(
    "Seul un administrateur peut décider de ce signalement.",
  );
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/assistance/signalements/messages?etat=tous",
  );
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
