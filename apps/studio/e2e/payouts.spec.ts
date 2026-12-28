// S11, Finances' payouts, against the contract's mock (spec §12, §15 to §17, §19; ux §20; studio §9; F14; FQ124,
// FQ125, FQ129; T1, T6, T7, T9, T13, T34, T38, T41 to T44, T54): the payouts to send, to check, sent and finished; one
// payout, its account, its sales and what the partner holds for the shop; the last look before payouts leave, all or
// one, once and exactly as shown; « Vérifier le statut »; and the money that can't leave yet, with every reason and
// no button that releases it.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  box,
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
const LIST = "/finances/versements";
const LOOK = `${LIST}/envoi`;
const HELD = `${LIST}/bloques`;
const KIT = `${LIST}/pyo_a_1208`;
/** One the partner said nothing of in time. */
const UNSURE = `${LIST}/pyo_a_1209`;
const API = "/v1/studio/payouts";
const PREVIEWS = "/v1/studio/payout-sending-previews";
const SENDINGS = "/v1/studio/payout-sendings";
const SALES = "/v1/studio/held-sales";
const SIMULATION = "Simulation — aucun argent réel";
const REASON = "La boutique ne voit rien sur son compte.";
const KEY = /^[0-9a-f-]{36}$/u;
const TO_SEND = "example=to_send";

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
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
/** Said when a shop has several payouts to send, and nowhere else. */
const several = (page: Page) =>
  page.getByText("Un versement a un montant maximum : une boutique peut en avoir plusieurs.", { exact: true });
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });

/** What the pages don't need never reaches their HTML or their payload (T9, T13): no account's number, only its last
 * two digits. */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await sentHtml(page);
  for (const id of ["zone_", "ord_", "usr_", "var_"]) expect(html, id).not.toContain(`"${id}`);
  expect(html).not.toMatch(/\+226\s?\d|Debby/u);
}

test("S11 / À envoyer: each shop, its account by two digits, its sum, and the one way to send them", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPayouts: "example=web-payouts-first-page" });
  await page.goto(LIST);
  await expect(title(page)).toHaveText("Versements aux boutiques");
  await standsIn(page, "Finances", { tab: "Versements" });
  await expect(page.getByText("Rien ne part sans votre envoi.")).toBeVisible();
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  expect(await sent(API)).toMatchObject([{ path: `${API}?state=preparing&limit=100`, bearer: TOKEN }]);
  await expect(rows(page, "Versements à envoyer")).toHaveText([
    /^Boutique A\s*Gounghin\s*[A-Z0-9]{4}-[A-Z0-9]{4}\s*Réseau A ·\s\+226\s••\s••\s••\s42\s*Au nom de la boutique\s*40\s+000\s+F\s+CFA\s*8\s+décembre à .*Ouvrir/su,
    /^Boutique Awa\s*Pissy\s*L6RC-9WKB\s*Réseau B ·\s\+226\s••\s••\s••\s08\s*Au nom du propriétaire\s*28\s+500\s+F\s+CFA\s*8\s+décembre à .*Ouvrir/su,
  ]);
  await expect(link(page, "Vérifier et envoyer ces versements")).toHaveAttribute("href", LOOK);
  await expect(link(page, "Voir l’argent bloqué ou en attente")).toHaveAttribute("href", HELD);
  await expect(
    page.getByRole("navigation", { name: "Pages de la liste" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  // No total of money (studio §9.1), and nothing said to have arrived (T34).
  await expect(page.locator("main").getByText(/[Tt]otal|Réglé|Versé(?!\p{L})/u)).toHaveCount(0);
  await expect(several(page)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S11-versements-a-envoyer");

  // The next page is no other hundred to send: the first one is the only way to a sending.
  await page.goto(`${LIST}?curseur=page-2`);
  await expect(rows(page, "Versements à envoyer")).toHaveCount(2);
  await expect(link(page, "Vérifier et envoyer ces versements")).toHaveCount(0);
});

test("S11 / À vérifier, Envoyés, Terminés: every payout is in one list, and keeps it on the way back", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPayouts: "example=web-payouts-to-check", getStudioPayout: "example=to_verify" });
  await page.goto(LIST);
  const filter = page.locator(".filters-wide");
  await filter.getByRole("combobox", { name: "État" }).selectOption({ label: "À vérifier" });
  await filter.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=a-verifier`);
  expect((await sent(API)).at(-1)?.path).toBe(`${API}?state=to_verify`);
  await expect(rows(page, "Versements à vérifier")).toHaveText([
    /^Résultat toujours attendu\s*Boutique A\s*Gounghin.*40\s+000\s+F\s+CFA\s*8\s+décembre à 9\s+h\s*Ouvrir/su,
  ]);
  await expect(link(page, "Vérifier et envoyer ces versements")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S11-versements-a-verifier", ["390", "1280"]);
  await page.getByRole("link", { name: /^Ouvrir le versement/u }).click();
  await expect(title(page)).toHaveText(/^Versement /u);
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?etat=a-verifier`);

  await mock(context, { listStudioPayouts: "example=web-payouts-sent" });
  await page.goto(`${LIST}?etat=envoyes`);
  expect((await sent(API)).at(-1)?.path).toBe(`${API}?state=sent`);
  await expect(rows(page, "Versements envoyés")).toHaveText([/^Boutique A.*8\s+décembre à 10:05\s*Ouvrir/su]);
  await shoot(page, "S11-versements-envoyes", ["390"]);

  await mock(context, { listStudioPayouts: "example=web-payouts-over" });
  await page.goto(`${LIST}?etat=termines`);
  expect((await sent(API)).at(-1)?.path).toBe(`${API}?state=paid&state=refused`);
  await expect(rows(page, "Versements terminés")).toHaveText([
    /^Refusé par le partenaire\s*Boutique A.*8\s+décembre à 09:10\s*Ouvrir/su,
    /^Refusé\s: compte de la boutique à revoir\s*Boutique A.*J2QN-5VTX/su,
    /^Réglé\s*Boutique A.*7\s+décembre à .*Ouvrir/su,
  ]);
  await accessible(page);
  await shoot(page, "S11-versements-termines", ["390", "1280"]);
});

test("S11 / none, an old page, one refused and no answer: each says its own thing", async ({ page, context }) => {
  await signedIn(context, { listStudioPayouts: "example=none" });
  for (const [etat, name, clears] of [
    ["", "Aucun versement à envoyer", 0],
    ["?etat=a-verifier", "Aucun versement à vérifier", 1],
    ["?etat=envoyes", "Aucun versement en cours", 1],
    ["?etat=termines", "Aucun versement terminé", 1],
  ] as const) {
    await page.goto(`${LIST}${etat}`);
    await expect(section(page, name)).toBeVisible();
    await expect(section(page, name).getByRole("link")).toHaveCount(clears);
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(link(page, "Vérifier et envoyer ces versements")).toHaveCount(0);
    await accessible(page);
  }
  await page.goto(LIST);
  await shoot(page, "S11-versements-aucun", ["390", "1280"]);

  await mock(context, { listStudioPayouts: "example=web-payouts-page-emptied" });
  await page.goto(`${LIST}?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(rows(page, "Versements à envoyer")).toHaveCount(2);

  await mock(context, { listStudioPayouts: "example=web-payouts-bad-cursor" });
  await page.goto(`${LIST}?etat=termines&curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=termines`);
  await mock(context, { listStudioPayouts: "code=502" });
  await page.goto(`${LIST}?etat=envoyes&curseur=page-2`);
  const alert = page.getByRole("alert", { name: "Versements indisponibles" });
  await expect(alert.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    `${LIST}?etat=envoyes&curseur=page-2`,
  );
  await accessible(page);
  await shoot(page, "S11-versements-indisponibles", ["390", "1280"]);
});

test("S11 / Approbation: who gets how much, then sent once though its answer was lost, and nothing said to have arrived (F14, T34, T54)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioPayouts: TO_SEND,
    previewStudioPayouts: "example=two",
    sendStudioPayouts: "wait=2, code=502",
  });
  await page.goto(LIST);
  await link(page, "Vérifier et envoyer ces versements").click();
  await expect(page).toHaveURL(`${BASE}${LOOK}`);
  await expect(title(page)).toHaveText("Envoyer les versements");
  await expect(page).toHaveTitle(/^Envoyer les versements/u);
  await standsIn(page, "Finances", { back: "Versements" });
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  // Asked for exactly those to send, by a call that changes nothing and carries no key.
  expect(await sent(PREVIEWS, "POST")).toMatchObject([
    { bearer: TOKEN, body: { payout_ids: ["pyo_a_1208", "pyo_awa_1208"] }, idempotencyKey: null },
  ]);
  const check = section(page, "Qui reçoit combien");
  await expect(rows(page, "Qui reçoit combien")).toHaveText([
    /^Boutique A\s*Gounghin.*Réseau A ·\s\+226\s••\s••\s••\s42\s*Au nom de la boutique\s*40\s+000\s+F\s+CFA$/su,
    /^Boutique Awa\s*Pissy.*Réseau B ·\s\+226\s••\s••\s••\s08\s*Au nom du propriétaire\s*28\s+500\s+F\s+CFA$/su,
  ]);
  await expect(check.getByText(/^68\s+500\s+F\s+CFA pour 2 boutiques$/u)).toBeVisible();
  await expect(page.getByText("Un versement envoyé ne peut plus être annulé.")).toBeVisible();
  await expect(page.getByText(/^Montants valables encore (?:9|10)\s+min/u)).toBeVisible();
  await expect(link(page, "Annuler")).toHaveAttribute("href", LIST);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S11-envoi-a-verifier");

  await button(page, "Envoyer ces 2 versements").click();
  await expect(button(page, "Envoi…")).toBeDisabled();
  // Nothing leads off the page while it's on its way.
  await expect(button(page, "Annuler")).toBeDisabled();
  await expect(panel(page)).toHaveText("Cet envoi est peut-être parti");
  await expect(panel(page)).toBeFocused();
  await expect(page.locator("main")).toContainText("rien ne partira deux fois");
  await expect(page.locator("main")).not.toContainText(/Rien n’est parti|Annuler/u);
  await accessible(page);
  await shoot(page, "S11-envoi-incertain", ["390", "1280"]);

  await mock(context, { listStudioPayouts: "example=none", sendStudioPayouts: "example=sent" });
  await button(page, "Envoyer ces 2 versements").click();
  await expect(panel(page)).toHaveText("2 versements envoyés au partenaire");
  await expect(panel(page)).toBeFocused();
  await expect(page.getByText("Le partenaire doit encore confirmer que l’argent est arrivé.")).toBeVisible();
  const calls = await sent(SENDINGS, "POST");
  expect(calls).toHaveLength(2);
  expect(calls[0]).toMatchObject({ bearer: TOKEN, body: { preview_id: "prv_payouts_1" } });
  expect(calls[0]?.idempotencyKey).toMatch(KEY);
  expect(calls[1]?.idempotencyKey).toBe(calls[0]?.idempotencyKey);
  expect(calls[1]?.body).toEqual(calls[0]?.body);
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/peut-être|Réglé/u);
  // The list read again is empty: the sending itself says whose partner took it (T44).
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-envoi-fait", ["390", "1280"]);
  await link(page, "Revenir aux versements").click();
  await expect(section(page, "Aucun versement à envoyer")).toBeVisible();
});

test("S11 / money the partner refused twice says so in the list, on its page with the one to ask about, and at the last look", async ({
  page,
  context,
}) => {
  const times = "Argent déjà refusé 2 fois par le partenaire";
  await signedIn(context, {
    listStudioPayouts: "example=refused_before",
    getStudioPayout: "example=refused_before",
    previewStudioPayouts: "example=refused_before",
  });
  await page.goto(LIST);
  const said = rows(page, "Versements à envoyer").filter({ hasText: times });
  await expect(rows(page, "Versements à envoyer")).toHaveCount(2);
  await expect(said).toHaveCount(1);
  await expect(said).toContainText("Comptoir Issa");
  await accessible(page);
  await shoot(page, "S11-versements-deja-refuse");

  await said.getByRole("link", { name: /^Ouvrir le versement/u }).click();
  await expect(badge(page)).toHaveText("À envoyer");
  await expect(section(page, times)).toContainText(
    "Il peut encore refuser. Demandez-lui pourquoi, avec la référence du dernier versement refusé.",
  );
  await expect(section(page, times).getByRole("link", { name: "Ouvrir le versement M3KC-7PWX" })).toHaveAttribute(
    "href",
    `${LIST}/pyo_issa_1207?etat=termines`,
  );
  // It can still be sent: the partner may take it now.
  await expect(link(page, "Vérifier et envoyer")).toBeVisible();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S11-versement-deja-refuse");

  await page.goto(LOOK);
  await expect(rows(page, "Qui reçoit combien").filter({ hasText: times })).toHaveCount(1);
  await expect(page.getByText(/^115\s+000\s+F\s+CFA pour 2 boutiques$/u)).toBeVisible();
  await expect(several(page)).toHaveCount(0);
  await expect(button(page, "Envoyer ces 2 versements")).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-envoi-deja-refuse");
});

test("S11 / a shop whose money leaves in two payouts, more than the partner pays at once: why, in the list and at the last look, where it's one shop", async ({
  page,
  context,
}) => {
  const both = [/^Boutique A.*G7VM-5RPS/su, /^Boutique A.*V8KT-3MHP/su];
  await signedIn(context, {
    listStudioPayouts: "example=web-payouts-in-two",
    previewStudioPayouts: "example=web-payouts-look-in-two",
  });
  // Those sent may be of several days: nothing to explain there.
  await page.goto(`${LIST}?etat=envoyes`);
  await expect(rows(page, "Versements envoyés")).toHaveText(both);
  await expect(several(page)).toHaveCount(0);
  await page.goto(LIST);
  await expect(rows(page, "Versements à envoyer")).toHaveText(both);
  await expect(several(page)).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-versements-une-boutique");

  await link(page, "Vérifier et envoyer ces versements").click();
  await expect(rows(page, "Qui reçoit combien")).toHaveText(both);
  await expect(page.getByText(/^80\s+000\s+F\s+CFA pour 1 boutique$/u)).toBeVisible();
  await expect(several(page)).toBeVisible();
  await expect(button(page, "Envoyer ces 2 versements")).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-envoi-une-boutique");
});

test("S11 / Approbation: something moved, or time ran out: nothing leaves, and the sums are read again (T1)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioPayouts: TO_SEND,
    previewStudioPayouts: "example=web-payouts-look-then-one",
    sendStudioPayouts: "example=web-payouts-send-stale",
  });
  await page.goto(LOOK);
  await button(page, "Envoyer ces 2 versements").click();
  await expect(panel(page)).toHaveText("Cet envoi n’est pas parti");
  await expect(panel(page)).toBeFocused();
  await expect(page.getByText("Un montant ou un compte a pu changer. Relisez tout avant de confirmer.")).toBeVisible();
  // Read again: one is left, and the button says so.
  await expect(rows(page, "Qui reçoit combien")).toHaveCount(1);
  await expect(page.getByText(/^40\s+000\s+F\s+CFA pour 1 boutique$/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-envoi-change", ["390", "1280"]);
  await mock(context, {
    listStudioPayouts: TO_SEND,
    previewStudioPayouts: "example=web-payouts-look-one",
    sendStudioPayouts: "example=web-payouts-sent-one",
  });
  await button(page, "Envoyer ce versement").click();
  await expect(panel(page)).toHaveText("Versement envoyé au partenaire");
  const calls = await sent(SENDINGS, "POST");
  expect(calls.map(({ body }) => body)).toEqual([{ preview_id: "prv_payouts_1" }, { preview_id: "prv_payouts_one" }]);
  // Another preview, another sending: its own key.
  expect(calls[1]?.idempotencyKey).not.toBe(calls[0]?.idempotencyKey);

  // Its time over, the check goes, and nothing can be pressed but the way to new sums.
  await mock(context, { listStudioPayouts: TO_SEND, previewStudioPayouts: "example=web-payouts-look-ending" });
  await page.goto(LOOK);
  await expect(button(page, "Envoyer ces 2 versements")).toBeVisible();
  await expect(page.getByRole("alert", { name: "Montants à revoir" })).toContainText("Rien n’est parti.", {
    timeout: 8_000,
  });
  await expect(page.locator("#stale-title")).toBeFocused();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(button(page, "Envoyer ces 2 versements")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S11-envoi-perime", ["390"]);
  await mock(context, { listStudioPayouts: TO_SEND, previewStudioPayouts: "example=two" });
  await button(page, "Voir les montants à jour").click();
  await expect(rows(page, "Qui reçoit combien")).toHaveCount(2);
  await expect(page.locator("#check-title")).toBeFocused();
  expect(await sent(SENDINGS, "POST")).toHaveLength(2);
});

test("S11 / Approbation: one that can't leave says why; nothing left to send; what can't be read is never sent", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPayouts: TO_SEND, previewStudioPayouts: "example=one_left_out" });
  await page.goto(LOOK);
  const left = section(page, "Ne partent pas");
  await expect(left.getByRole("listitem")).toHaveText([
    /^Comptoir Issa · Patte d’Oie\s*D8JT-4QMV\s*Ses achats sont maintenant bloqués\.\s*Voir les achats bloqués$/su,
  ]);
  await expect(left.getByRole("link", { name: "Voir les achats bloqués" })).toHaveAttribute(
    "href",
    new RegExp(`^${HELD}\\?boutique=br_`, "u"),
  );
  // The shop, which payout, why, then the way there: a line each.
  const why = await box(left.getByText("Ses achats sont maintenant bloqués.", { exact: true }));
  expect(why.y).toBeGreaterThan((await box(left.getByText("Comptoir Issa · Patte d’Oie", { exact: true }))).y + 10);
  expect((await box(left.getByRole("link", { name: "Voir les achats bloqués" }))).y).toBeGreaterThan(why.y + 10);
  await expect(button(page, "Envoyer ces 2 versements")).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-envoi-un-bloque", ["390", "1280"]);

  // Sent by someone else meanwhile: said, with nothing to press.
  await mock(context, {
    listStudioPayouts: TO_SEND,
    previewStudioPayouts: "example=web-payouts-look-then-gone",
    sendStudioPayouts: "example=web-payouts-send-stale",
  });
  await page.goto(LOOK);
  await button(page, "Envoyer ces 2 versements").click();
  await expect(panel(page)).toBeFocused();
  await expect(section(page, "Ne partent pas")).toContainText("Déjà envoyé");
  await expect(page.getByRole("status", { name: "Rien à envoyer" })).toBeVisible();
  await expect(link(page, "Voir les versements envoyés")).toHaveCount(0);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S11-envoi-deja-parti", ["390"]);
  // All of them sent before the list was read again: it's empty, and the page leads to those that left.
  await mock(context, { previewStudioPayouts: "example=two" });
  await page.goto(LOOK);
  await expect(button(page, "Envoyer ces 2 versements")).toBeVisible();
  await mock(context, {
    listStudioPayouts: "example=none",
    sendStudioPayouts: "example=web-payouts-send-stale",
  });
  await button(page, "Envoyer ces 2 versements").click();
  await expect(panel(page)).toHaveText("Cet envoi n’est pas parti");
  await expect(page.locator("main")).not.toContainText("Relisez tout");
  await expect(link(page, "Voir les versements envoyés")).toHaveAttribute("href", `${LIST}?etat=envoyes`);

  await resetSeen();
  await page.goto(LOOK);
  await expect(page.getByRole("status", { name: "Rien à envoyer" })).toBeVisible();
  await expect(link(page, "Voir les versements envoyés")).toBeVisible();
  // No preview of nothing.
  expect(await sent(PREVIEWS, "POST")).toEqual([]);
  await accessible(page);
  await shoot(page, "S11-envoi-rien", ["390"]);

  // More than the hundred of one sending (T54): the page says so before it, and names no list once it's gone.
  await mock(context, {
    listStudioPayouts: "example=web-payouts-first-page",
    previewStudioPayouts: "example=two",
    sendStudioPayouts: "example=sent",
  });
  await page.goto(LOOK);
  const others = page.getByText("Voici les 2 premiers versements. Les autres partiront dans un deuxième envoi.");
  await expect(others).toBeVisible();
  await button(page, "Envoyer ces 2 versements").click();
  await expect(panel(page)).toHaveText("2 versements envoyés au partenaire");
  await expect(others).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  await resetSeen();

  for (const choices of [
    { listStudioPayouts: "code=502" },
    { listStudioPayouts: TO_SEND, previewStudioPayouts: "code=502" },
    { listStudioPayouts: TO_SEND, previewStudioPayouts: "example=web-payouts-look-missing" },
  ]) {
    await mock(context, choices);
    await page.goto(LOOK);
    await expect(page.getByRole("alert", { name: "Montants indisponibles" })).toBeVisible();
    // An earlier sending with no answer may have left: a page opened anew can't know, and doesn't say (T34).
    await expect(page.locator("main")).not.toContainText("Rien n’est parti");
    await expect(page.getByRole("button", { name: /^Envoyer/u })).toHaveCount(0);
  }
  await accessible(page);
  await shoot(page, "S11-envoi-indisponible", ["390"]);
  await mock(context, { listStudioPayouts: TO_SEND, previewStudioPayouts: "example=two" });
  await button(page, "Voir les montants à jour").click();
  await expect(button(page, "Envoyer ces 2 versements")).toBeVisible();
  expect(await sent(SENDINGS, "POST")).toEqual([]);
});

test("S11 / Approbation / refused, or the role gone: nothing of the payouts stays, and what's in doubt is said (T6)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioPayouts: TO_SEND,
    previewStudioPayouts: "example=two",
    sendStudioPayouts: "example=web-payouts-send-refused",
  });
  await page.goto(LOOK);
  await button(page, "Envoyer ces 2 versements").click();
  await expect(panel(page)).toHaveText("Cet envoi n’est pas parti");
  await expect(page.locator("main")).toContainText(/Référence\sreq_web_payouts_refused/u);
  await expect(button(page, "Envoyer ces 2 versements")).toBeVisible();
  await accessible(page);
  await mock(context, { sendStudioPayouts: "code=502" });
  await button(page, "Envoyer ces 2 versements").click();
  await expect(panel(page)).toHaveText("Cet envoi est peut-être parti");
  await mock(context, { sendStudioPayouts: "example=web-payouts-send-forbidden" });
  await button(page, "Envoyer ces 2 versements").click();
  await expect(panel(page)).toBeFocused();
  await expect(page.locator("main")).toContainText("Un envoi précédent est resté sans réponse");
  await expect(page.locator("main")).not.toContainText("Boutique A");
  await accessible(page);

  await mock(context, { listStudioPayouts: TO_SEND, previewStudioPayouts: "example=web-payouts-look-forbidden" });
  await page.goto(LOOK);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.locator("main")).not.toContainText("Boutique A");
});

test("S11 / Approbation / cut on its way: sent again by itself under one key (T54)", async ({ page, context }) => {
  await signedIn(context, {
    listStudioPayouts: TO_SEND,
    previewStudioPayouts: "example=two",
    sendStudioPayouts: "example=sent",
  });
  await page.goto(LOOK);
  await scripted(page, "main form");
  await dropAnswers(page, { arrived: true });
  await button(page, "Envoyer ces 2 versements").click();
  await expect(cut(page)).toBeVisible();
  await cut(page).getByRole("button", { name: "Renvoyer" }).click();
  await expect(panel(page)).toHaveText("2 versements envoyés au partenaire");
  const calls = await sent(SENDINGS, "POST");
  expect(calls).toHaveLength(2);
  expect(calls[1]?.idempotencyKey).toBe(calls[0]?.idempotencyKey);
});

test("S11 / Versement: to be sent, then looked at alone, and back to it", async ({ page, context }) => {
  await signedIn(context, {
    getStudioPayout: "example=preparing",
    previewStudioPayouts: "example=web-payouts-look-one",
    sendStudioPayouts: "example=web-payouts-sent-one",
  });
  await page.goto(KIT);
  await expect(title(page)).toHaveText(/^Versement [A-Z0-9]{4}-[A-Z0-9]{4}$/u);
  await standsIn(page, "Finances", { back: "Versements" });
  await expect(badge(page)).toHaveText("À envoyer");
  await expect(page.getByText(SIMULATION, { exact: true })).toBeVisible();
  const its = section(page, "Ce versement");
  await expect(fact(its, "Montant")).toHaveText(/^40\s+000\s+F\s+CFA$/u);
  await expect(fact(its, "Boutique")).toHaveText("Boutique A · Gounghin");
  await expect(fact(its, "Compte de la boutique")).toHaveText(
    /^Réseau A ·\s\+226\s••\s••\s••\s42\s*Au nom de la boutique\s*Vérifié par le partenaire le 20\s+novembre à 09:02$/su,
  );
  await expect(its.getByText("Frais déjà retirés")).toHaveCount(0);
  await expect(rows(page, "Achats de ce versement")).toHaveText([/^Kit solaire\s*C4TM-8NXR\s*40\s+000\s+F\s+CFA/su]);
  await expect(page.getByRole("link", { name: "Ouvrir le paiement de l’achat C4TM-8NXR" })).toHaveAttribute(
    "href",
    "/finances/paiements/pay_kit_c4tm",
  );
  const money = section(page, "Argent de la boutique chez le partenaire");
  await expect(fact(money, "En tout")).toHaveText(/^\d+\s+000\s+F\s+CFA$/u);
  await expect(fact(money, "Prêt à verser")).toHaveText(/^40\s+000\s+F\s+CFA$/u);
  await expect(money.getByRole("link", { name: "Voir les achats bloqués" })).toHaveAttribute(
    "href",
    new RegExp(`^${HELD}\\?boutique=br_\\w+$`, "u"),
  );
  await expect(money.getByRole("link", { name: "Voir les achats en attente" })).toHaveAttribute(
    "href",
    new RegExp(`^${HELD}\\?boutique=br_\\w+&etat=en-attente$`, "u"),
  );
  await expect(button(page, "Vérifier le statut")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S11-versement-a-envoyer");

  await link(page, "Vérifier et envoyer").click();
  await expect(page).toHaveURL(`${BASE}${KIT}/envoi`);
  await standsIn(page, "Finances", { back: "Versement" });
  await expect(wayBack(page)).toHaveAttribute("href", KIT);
  await expect(title(page)).toHaveText("Envoyer un versement");
  await expect(link(page, "Annuler")).toHaveAttribute("href", KIT);
  // Nothing but this payout is asked for.
  expect((await sent(PREVIEWS, "POST")).map(({ body }) => body)).toEqual([{ payout_ids: ["pyo_a_1208"] }]);
  expect(await sent(API)).toEqual([]);
  await button(page, "Envoyer ce versement").click();
  await expect(panel(page)).toHaveText("Versement envoyé au partenaire");
  await mock(context, { getStudioPayout: "example=sent" });
  await link(page, "Revenir au versement").click();
  await expect(badge(page)).toHaveText("Envoyé au partenaire");
  await expect(link(page, "Vérifier et envoyer")).toHaveCount(0);
  await expect(button(page, "Vérifier le statut")).toBeVisible();
  await expect(fact(section(page, "Argent de la boutique chez le partenaire"), "En cours de versement")).toHaveText(
    /^40\s+000\s+F\s+CFA$/u,
  );
  await accessible(page);
  await shoot(page, "S11-versement-envoye", ["390", "1280"]);

  // Opened again once it left: said, with the way to it and nothing to press.
  await mock(context, { previewStudioPayouts: "example=web-payouts-look-gone" });
  await page.goto(`${KIT}/envoi`);
  await expect(page.getByRole("status", { name: "Rien à envoyer" })).toBeVisible();
  await expect(section(page, "Ne partent pas")).toContainText("Déjà envoyé");
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);

  await mock(context, { previewStudioPayouts: "example=web-payouts-look-missing" });
  await page.goto(`${LIST}/pyo_nowhere/envoi`);
  await expect(title(page)).toHaveText("Versement introuvable");
});

test("S11 / Versement: no answer from the partner, asked again with a reason, and « Réglé » on its word alone (T34)", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPayout: "example=web-payout-then-paid",
    reconcileStudioPayout: "example=paid",
  });
  await page.goto(UNSURE);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(section(page, "Résultat toujours attendu")).toContainText(
    "La boutique a peut-être déjà reçu l’argent. Mon Bro ne lui verse rien une deuxième fois.",
  );
  await expect(page.getByRole("link", { name: /^Dossier de la boutique en cours\s: /u })).toHaveAttribute(
    "href",
    /^\/assistance\/dossiers\/cas_/u,
  );
  await expect(section(page, "Ce qui s’est passé").getByRole("listitem")).toHaveText([
    /^Versement préparé/u,
    /^Demande envoyée au partenaire\s*Par l’équipe Mon Bro.*40\s+000\s+F\s+CFA$/su,
    /^Réponse du partenaire\s:\sen attente/u,
    /^Question posée au partenaire/u,
    /^Pas de réponse du partenaire/u,
  ]);
  await expect(fact(section(page, "Références"), "Chez le partenaire")).toContainText("SIM-OUT-000044");
  // Never another in its place (T41), and nothing says it arrived (T34).
  await expect(page.getByText(/[Ee]nvoyer|Relancer/u)).toHaveCount(0);
  await expect(page.locator("main").getByText(/Réglé|Reçu par la boutique/u)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S11-versement-sans-reponse");

  await button(page, "Vérifier le statut").click();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(reason(page)).toBeFocused();
  expect(await sent(`${API}/pyo_a_1209/reconcile`, "POST")).toEqual([]);
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sconfirmé$/u);
  await expect(panel(page)).toBeFocused();
  expect(await sent(`${API}/pyo_a_1209/reconcile`, "POST")).toMatchObject([
    { bearer: TOKEN, body: { reason: REASON }, idempotencyKey: null },
  ]);
  await expect(badge(page)).toHaveText("Réglé");
  await expect(fact(section(page, "Ce versement"), "Reçu par la boutique")).toHaveText(/^8\s+décembre à 09:42$/u);
  await expect(page.locator(".record-actions form")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S11-versement-regle", ["390", "1280"]);
});

test("S11 / Vérifier le statut: each answer says what it is, and nothing more", async ({ page, context }) => {
  const ask = async (choice: string) => {
    await mock(context, { getStudioPayout: "example=to_verify", reconcileStudioPayout: choice });
    await reason(page).fill(REASON);
    await button(page, "Vérifier le statut").click();
    await expect(panel(page)).toBeFocused();
  };
  await signedIn(context, { getStudioPayout: "example=to_verify" });
  await page.goto(UNSURE);
  const said = page.locator(".record-actions .status").last();
  await ask("example=web-payout-check-nothing-to-ask");
  await expect(said).toContainText("Le résultat de ce versement est déjà connu");
  await expect(page.locator(".status.confirmed")).toHaveCount(0);
  await expect(reason(page)).toHaveValue("");
  await ask("example=web-payout-check-asked-recently");
  await expect(panel(page)).toHaveText("Déjà demandé à l’instant");
  await expect(reason(page)).toHaveValue(REASON);
  await ask("example=unreachable");
  await expect(panel(page)).toHaveText("Le partenaire ne répond pas");
  await accessible(page);
  await shoot(page, "S11-versement-prestataire-injoignable", ["390"]);
  await ask("code=502");
  await expect(panel(page)).toHaveText("Vérification non aboutie");
  await expect(page.getByText("On ne sait pas encore où en est ce versement.")).toBeVisible();
  await expect(reason(page)).toHaveValue(REASON);
  // Never had by the partner: the server sends the same one once more, an hour after it left (T41).
  await mock(context, {
    getStudioPayout: "example=web-payout-sent-then-not-received",
    reconcileStudioPayout: "example=web-payout-check-not-received",
  });
  await page.goto(UNSURE);
  await reason(page).fill(REASON);
  await button(page, "Vérifier le statut").click();
  await expect(panel(page)).toHaveText(/^Le partenaire a répondu\s:\sdemande jamais reçue$/u);
  await expect(section(page, "Aucune trace chez le partenaire")).toHaveText(
    "Aucune trace chez le partenaireS’il ne l’a toujours pas, Mon Bro lui renvoie le même versement une dernière fois, au plus tôt une heure après l’envoi.",
  );
  await expect(page.locator("main")).not.toContainText("peut-être");
  await accessible(page);
  await shoot(page, "S11-versement-jamais-recu-repart", ["390", "1280"]);

  // Gone, or the role: nothing of it stays (T6, T7).
  await mock(context, { getStudioPayout: "example=to_verify" });
  await page.goto(UNSURE);
  await ask("example=web-payout-check-gone");
  await expect(panel(page)).toHaveText("Versement introuvable");
  await expect(title(page)).toHaveText("Versement");
  await expect(page.locator("main")).not.toContainText("Boutique A");
  await mock(context, { getStudioPayout: "example=to_verify" });
  await page.goto(UNSURE);
  await ask("example=web-payout-check-forbidden");
  await expect(page.locator("main")).not.toContainText("Boutique A");
  await expect(page.locator("main")).toContainText(/Référence\sreq_web_payout_forbidden/u);
  await accessible(page);
});

test("S11 / Versement: an answer nobody can read, one for another sum, and the partner's refusals", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioPayout: "example=web-payout-unknown-status" });
  await page.goto(UNSURE);
  await expect(section(page, "Réponse du partenaire incomprise")).toContainText(
    "La boutique a peut-être reçu l’argent.",
  );
  await mock(context, { getStudioPayout: "example=web-payout-mismatch" });
  await page.goto(UNSURE);
  await expect(section(page, "Réponse qui ne correspond pas au versement")).toContainText(
    "La boutique a peut-être reçu l’argent.",
  );
  await expect(page.locator("main")).not.toContainText(/a déjà confirmé|avait d’abord dit/u);
  // The partner said « confirmé » of another sum: the payout isn't (T34).
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(page.getByText(/^Différence avec le partenaire à régler\s: Q4MB-6TWK$/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-versement-discordant", ["390", "1280"]);

  await mock(context, { getStudioPayout: "example=refused" });
  await page.goto(UNSURE);
  await expect(badge(page)).toHaveText("Refusé par le partenaire");
  await expect(section(page, "Ses achats non bloqués peuvent partir dans un autre versement")).toContainText(
    "Le partenaire dit n’avoir rien versé.",
  );
  await expect(page.locator(".record-actions").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S11-versement-refuse", ["390", "1280"]);
  // Its statement shows it paid all the same: nothing promises another payout before the difference is settled (F13).
  await mock(context, { getStudioPayout: "example=web-payout-paid-after-all" });
  await page.goto(UNSURE);
  await expect(section(page, "Versement peut-être payé malgré tout")).toContainText(
    "Tant que cette différence n’est pas réglée, aucun nouveau versement ne partira pour ces achats.",
  );
  await expect(page.locator("main")).not.toContainText(/autre versement|rien versé/u);
  await expect(page.getByText(/^Différence avec le partenaire à régler\s: V9XK-4BTD$/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-versement-refuse-paye", ["390", "1280"]);
  await mock(context, { getStudioPayout: "example=web-payout-refused-account" });
  await page.goto(UNSURE);
  await expect(page.locator("#trouble-title")).toHaveText(/^Refusé\s: compte de la boutique à revoir$/u);
  await expect(fact(section(page, "Ce versement"), "Frais déjà retirés")).toHaveText(/^400\s+F\s+CFA$/u);
  await expect(page.getByText(/^Dossier de la boutique résolu\s: F7KD-3QXN$/u)).toBeVisible();
  await expect(page.getByText(/^Différence avec le partenaire réglée\s: Q4MB-6TWK$/u)).toBeVisible();
  // The account is refused for good: another check of it is never promised (ux M18).
  await expect(
    page.getByText("Mon Bro n’y verse plus rien, sauf si le propriétaire de la boutique le donne à nouveau"),
  ).toBeVisible();
  await shoot(page, "S11-versement-refuse-compte", ["390"]);

  await mock(context, { getStudioPayout: "example=web-payout-missing" });
  await page.goto(UNSURE);
  await expect(title(page)).toHaveText("Versement introuvable");
  await mock(context, { getStudioPayout: "code=502" });
  await page.goto(`${UNSURE}?etat=envoyes`);
  await expect(
    page.getByRole("alert", { name: "Versement indisponible" }).getByRole("link", { name: "Réessayer" }),
  ).toHaveAttribute("href", `${UNSURE}?etat=envoyes`);
});

test("S11 / Versement: one the partner never had: what keeps it here, each reason with its way out; sent twice; then closed, never said to be refused, its sales free (T41, T42)", async ({
  page,
  context,
}) => {
  const main = page.locator("main");
  const never = "Résultat toujours attenduLe partenaire dit n’avoir jamais reçu ce versement.";
  const closes =
    "Si les réponses et les relevés du partenaire n’en montrent aucune trace pendant deux jours, ce versement sera fermé\u00a0: ses achats qui ne sont pas bloqués pourront partir dans un autre versement.";
  const kept = `${never}Mon Bro ne le lui renvoie pas pour le moment.`;
  const unsure = section(page, "Résultat toujours attendu");
  await signedIn(context, { getStudioPayout: "example=web-payout-kept-not-received" });
  await page.goto(UNSURE);
  await expect(unsure).toHaveText(
    `${kept}Un dossier est ouvert sur un achat de ce versement.Ouvrir le dossier C7JY-4RTPNos comptes et ceux du partenaire diffèrent.Ouvrir la différence Q4MB-6TWK${closes}`,
  );
  await expect(unsure.getByRole("link", { name: "Ouvrir le dossier C7JY-4RTP" })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_kit",
  );
  await expect(unsure.getByRole("link", { name: "Ouvrir la différence Q4MB-6TWK" })).toHaveAttribute(
    "href",
    "/finances/differences/dif_versement",
  );
  await expect(main).not.toContainText(/peut-être|refusé/iu);
  await accessible(page);
  await shoot(page, "S11-versement-jamais-recu-retenu", ["390", "1280"]);
  // The two that hold a whole shop say who settles them, or when they end.
  await mock(context, { getStudioPayout: "example=web-payout-kept-by-shop" });
  await page.goto(UNSURE);
  await expect(unsure).toHaveText(
    /^Résultat.*pour le moment\.Le compte de la boutique est vérifié\. Il pourra servir à partir du 11\s+décembre à 09:20\.Les activités de la boutique sont limitées ou suspendues\.Un administrateur en voit la raison/u,
  );
  // A case decided for the shop: its money waits again, and nothing blocks it.
  await mock(context, { getStudioPayout: "example=web-payout-kept-waiting" });
  await page.goto(UNSURE);
  await expect(unsure).toHaveText(
    `${kept}Un dossier sur un achat de ce versement a été réglé\u00a0: l’argent de cet achat attend 48 heures à partir de là.${closes}`,
  );
  // Sent again and not asked since, it may have arrived: what the partner said before doesn't count.
  await mock(context, { getStudioPayout: "example=web-payout-sent-again" });
  await page.goto(UNSURE);
  await expect(unsure).toHaveText(
    "Résultat toujours attenduLa boutique a peut-être déjà reçu l’argent. Mon Bro ne lui verse rien une deuxième fois.",
  );
  await mock(context, { getStudioPayout: "example=web-payout-twice-not-received" });
  await page.goto(UNSURE);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(unsure).toHaveText(
    `${never}Mon Bro ne le renvoie plus\u00a0: il est déjà parti deux fois, ou la boutique est payée sur un autre compte depuis.${closes}`,
  );
  await expect(button(page, "Vérifier le statut")).toBeVisible();
  await expect(main).not.toContainText(/peut-être|refusé/iu);
  await accessible(page);
  await shoot(page, "S11-versement-jamais-recu-deux-fois", ["390", "1280"]);
  // The partner had told us of it: it left once, and may have reached the shop.
  await mock(context, { getStudioPayout: "example=web-payout-told-of" });
  await page.goto(UNSURE);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(section(page, "Aucune trace chez le partenaire")).toHaveText(
    `Aucune trace chez le partenaireLe partenaire avait parlé de ce versement\u00a0: la boutique a peut-être reçu l’argent.${closes}`,
  );
  await accessible(page);
  await shoot(page, "S11-versement-trace-perdue", ["390", "1280"]);

  await mock(context, { getStudioPayout: "example=web-payout-never-had" });
  await page.goto(UNSURE);
  await expect(badge(page)).toHaveText("Aucune trace chez le partenaire");
  await expect(section(page, "Ses achats non bloqués peuvent partir dans un autre versement")).toContainText(
    "Le partenaire dit n’avoir rien versé.",
  );
  await expect(page.getByText("Fermé : aucune trace chez le partenaire")).toBeVisible();
  await expect(page.locator(".record-actions").getByRole("button")).toHaveCount(0);
  await expect(main).not.toContainText(/peut-être|refusé/iu);
  await accessible(page);
  await shoot(page, "S11-versement-jamais-recu-ferme", ["390", "1280"]);
});

test("S11 / Versement: the partner says otherwise of one it had refused, or paid: neither stands, and how it had ended is said (F13)", async ({
  page,
  context,
}) => {
  // Refused, then a message says it was paid: nothing says any more that it paid nothing, or that its sales can leave.
  // Nor when its record repeats the refusal too soon to be sure.
  await signedIn(context);
  for (const example of ["web-payout-refused-again", "web-payout-refused-then-confirmed"]) {
    await mock(context, { getStudioPayout: `example=${example}` });
    await page.goto(UNSURE);
    await expect(badge(page)).toHaveText("Refusé par le partenaire");
    await expect(section(page, "Versement peut-être payé malgré tout")).toHaveText(
      /Le partenaire a donné une autre réponse depuis\. Tant qu’on ne sait pas laquelle est la bonne, aucun nouveau versement ne partira pour ces achats\.$/u,
    );
    await expect(page.locator("main")).not.toContainText(/autre versement|rien versé/u);
    await expect(button(page, "Vérifier le statut")).toBeVisible();
  }
  await accessible(page);
  await shoot(page, "S11-versement-refuse-autre-reponse", ["390"]);

  await mock(context, { getStudioPayout: "example=web-payout-refused-and-confirmed" });
  await page.goto(UNSURE);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(section(page, "Réponse qui ne correspond pas au versement")).toHaveText(
    /Le partenaire avait d’abord dit que ce versement n’était pas parti\.\s*La boutique a peut-être reçu l’argent\./u,
  );
  await expect(page.locator("main")).not.toContainText(/autre versement|rien versé/u);
  await accessible(page);
  await shoot(page, "S11-versement-contredit", ["390", "1280"]);

  // Refused a moment ago, its record still to be asked: its sales can't leave yet, and nothing says they can.
  await mock(context, { getStudioPayout: "example=web-payout-refused-to-confirm" });
  await page.goto(UNSURE);
  await expect(section(page, "Refusé par le partenaire")).toHaveText(/Le partenaire dit n’avoir rien versé\.$/u);
  await expect(page.locator("main")).not.toContainText("autre versement");

  // Its sales may have left since in another payout: nothing says the shop is paid only once.
  await mock(context, { getStudioPayout: "example=web-payout-refused-no-answer" });
  await page.goto(UNSURE);
  await expect(section(page, "Résultat toujours attendu")).toHaveText(
    /Le partenaire avait d’abord dit que ce versement n’était pas parti\.\s*La boutique a peut-être déjà reçu l’argent\.$/u,
  );

  await mock(context, { getStudioPayout: "example=web-payout-paid-then-denied" });
  await page.goto(UNSURE);
  await expect(badge(page)).toHaveText("À vérifier");
  await expect(section(page, "Résultat toujours attendu")).toHaveText(
    /Le partenaire a déjà confirmé ce versement\.\s*La boutique a peut-être déjà reçu l’argent\. Mon Bro ne lui verse rien une deuxième fois\.$/u,
  );
  await expect(page.locator("main")).not.toContainText(/Réglé|Reçu par la boutique/u);
  await accessible(page);
});

test("S11 / Argent bloqué: every reason with where it's settled, and nothing that releases it (T42, T43)", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioHeldSales: "example=web-held-first-page" });
  await page.goto(HELD);
  await expect(title(page)).toHaveText("Argent bloqué ou en attente");
  await standsIn(page, "Finances", { back: "Versements" });
  await expect(page.getByText("Mon Bro ne débloque jamais cet argent à la main")).toBeVisible();
  expect(await sent(SALES)).toMatchObject([{ path: `${SALES}?state=held`, bearer: TOKEN }]);
  await expect(rows(page, "Achats dont l’argent est bloqué")).toHaveText([
    /^Polo.*Le partenaire a repris un paiement de cet achat\.\s*Ouvrir le dossier [A-Z0-9]{4}-[A-Z0-9]{4}.*Ouvrir le paiement/su,
    /^Ventilateur.*Un dossier est ouvert sur cet achat\.\s*Ouvrir le dossier [A-Z0-9]{4}-[A-Z0-9]{4}/su,
    /^Ventilateur.*Nos comptes et ceux du partenaire diffèrent\.\s*Ouvrir la différence K2DP-8XHT/su,
  ]);
  await expect(link(page, "Ouvrir la différence K2DP-8XHT")).toHaveAttribute(
    "href",
    "/finances/differences/dif_ventilateur",
  );
  await expect(page.locator("main form:visible button")).toHaveText(["Afficher"]);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S11-argent-bloque");

  await mock(context, { listStudioHeldSales: "example=web-held-refund-open" });
  await page.goto(HELD);
  await expect(rows(page, "Achats dont l’argent est bloqué")).toHaveText([
    /Un remboursement de cet achat n’est pas terminé\.\s*Ouvrir le remboursement V3PC-7HYD\s*Les activités de la boutique sont limitées ou suspendues\.\s*Un administrateur en voit la raison dans «\sBoutiques\s» ou dans l’historique de «\sFonctions\s»\.\s*\d+\s+décembre à/su,
    /La boutique n’a pas de compte de versement utilisable pour l’instant\.\s*Son propriétaire le donne dans Espace Pro, puis le partenaire le vérifie\.\s*\d+\s+décembre à/su,
    // With no record of a difference, it may be an answer of the partner's still to be checked.
    /Nos comptes et ceux du partenaire diffèrent, ou une de ses réponses reste à vérifier\.\s*\d+\s+décembre à/su,
  ]);
  await accessible(page);
  await shoot(page, "S11-argent-bloque-raisons", ["390", "1280"]);
  await expect(link(page, "Ouvrir le remboursement V3PC-7HYD")).toHaveAttribute(
    "href",
    "/finances/remboursements/ref_ben_kit",
  );

  await mock(context, { listStudioHeldSales: "example=web-held-waiting" });
  await page.goto(`${HELD}?etat=en-attente`);
  expect((await sent(SALES)).at(-1)?.path).toBe(`${SALES}?state=waiting`);
  await expect(rows(page, "Achats dont l’argent est en attente")).toHaveText([
    /^Kit solaire\s*T7WQ-3DLN.*75\s+000\s+F\s+CFA\s*Attend le retrait du produit/su,
    /^Kit solaire\s*Y2HB-6VPG.*45\s+000\s+F\s+CFA\s*À verser à partir du 9\s+décembre à 12\s+h, si rien ne bloque d’ici là/su,
  ]);
  await accessible(page);
  await shoot(page, "S11-argent-en-attente", ["390", "1280"]);
});

test("S11 / Argent bloqué / one shop's: what the partner holds for it, until when its new account waits, and none", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioHeldSales: "example=web-held-whole-branch" });
  const shop = `${HELD}?boutique=br_boutique_awa_pissy`;
  await page.goto(shop);
  expect(await sent(SALES)).toMatchObject([{ path: `${SALES}?state=held&branch_id=br_boutique_awa_pissy` }]);
  const money = section(page, "Boutique Awa · Pissy");
  await expect(fact(money, "En tout")).toHaveText(/^98\s+500\s+F\s+CFA$/u);
  await expect(fact(money, "Bloqué")).toHaveText(/^38\s+500\s+F\s+CFA$/u);
  await expect(money.getByText("En cours de versement")).toHaveCount(0);
  await expect(rows(page, "Achats dont l’argent est bloqué").first()).toHaveText(
    /Le compte de la boutique est vérifié\. Il pourra servir à partir du 11\s+décembre à 15\s+h\./su,
  );
  await expect(page.locator("main")).not.toContainText("n’est pas vérifié");
  // Two reasons and more on one sale, never the first alone (T42).
  await expect(rows(page, "Achats dont l’argent est bloqué").nth(1)).toHaveText(
    /à partir du 11\s+décembre à 15\s+h\..*Un dossier est ouvert sur cet achat\.\s*Ouvrir le dossier H3TM-6WRD.*partenaire diffèrent\.\s*Ouvrir la différence D5GP-3YKW/su,
  );
  await accessible(page);
  await shoot(page, "S11-argent-bloque-boutique", ["390", "1280"]);
  // Its choices keep the shop; the way out of it keeps the choice.
  const filter = page.locator(".filters-wide");
  await filter.getByRole("combobox", { name: "État" }).selectOption({ label: "En attente" });
  await mock(context, { listStudioHeldSales: "example=web-held-whole-branch-waiting" });
  await filter.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}${shop}&etat=en-attente`);
  await expect(link(page, "Voir toutes les boutiques")).toHaveAttribute("href", `${HELD}?etat=en-attente`);

  // A sale the partner took back is listed, and its money is no longer in the sums: the page says so.
  await expect(page.locator("main")).not.toContainText("ne comptent pas");
  await mock(context, { listStudioHeldSales: "example=web-held-taken-back" });
  await page.goto(`${HELD}?boutique=br_maison_awa_gounghin`);
  const sums = section(page, "Maison Awa · Gounghin");
  await expect(fact(sums, "En tout")).toHaveText(/^0\s+F\s+CFA$/u);
  await expect(sums).toContainText("Ces montants ne comptent pas l’argent que le partenaire a repris.");
  await accessible(page);
  await shoot(page, "S11-argent-bloque-repris", ["390", "1280"]);

  // One shop's sums with no sale beside them say by themselves whether they're made up (T44).
  for (const [name, labels] of [
    ["none", 1],
    ["real", 0],
  ] as const) {
    await mock(context, { listStudioHeldSales: `example=web-held-branch-${name}` });
    await page.goto(`${HELD}?boutique=br_boutique_awa_pissy`);
    await expect(section(page, "Aucun argent bloqué")).toBeVisible();
    await expect(fact(section(page, "Argent de la boutique chez le partenaire"), "En tout")).toHaveText(
      /^60\s000\s+F\s+CFA$/u,
    );
    await expect(page.getByText("Simulation — aucun argent réel")).toHaveCount(labels);
  }

  await mock(context, { listStudioHeldSales: "example=none" });
  await page.goto(HELD);
  await expect(section(page, "Aucun argent bloqué")).toBeVisible();
  await shoot(page, "S11-argent-bloque-aucun", ["390"]);
  await page.goto(`${HELD}?etat=en-attente`);
  await expect(section(page, "Aucun argent en attente")).toBeVisible();
  await mock(context, { listStudioHeldSales: "example=web-held-bad-cursor" });
  await page.goto(`${shop}&curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${shop}`);
  await mock(context, { listStudioHeldSales: "code=502" });
  await page.goto(`${shop}&curseur=page-2`);
  await expect(
    page.getByRole("alert", { name: "Liste indisponible" }).getByRole("link", { name: "Réessayer" }),
  ).toHaveAttribute("href", `${shop}&curseur=page-2`);
  await accessible(page);
});

test("S11 / roles and session: finance and administration alone, and a lapsed session signs out (T6)", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPayouts: TO_SEND, getStudioOverview: "example=web-finance" });
  await page.goto(LIST);
  await expect(menu(page).getByRole("link", { name: "Finances" })).toBeVisible();
  // The dossiers about its work are finance's to open (FQ71).
  await mock(context, { getStudioPayout: "example=to_verify", getStudioOverview: "example=web-finance" });
  await page.goto(KIT);
  await expect(page.getByRole("link", { name: /^Dossier de la boutique en cours\s: /u })).toBeVisible();
  await mock(context, { listStudioHeldSales: "example=held", getStudioOverview: "example=web-finance" });
  await page.goto(HELD);
  await expect(page.getByRole("link", { name: /^Ouvrir le dossier/u }).first()).toBeVisible();

  for (const [path, operation] of [
    [LIST, "listStudioPayouts"],
    [KIT, "getStudioPayout"],
    [HELD, "listStudioHeldSales"],
    [LOOK, "listStudioPayouts"],
  ] as const) {
    await mock(context, { [operation]: "code=403", getStudioOverview: "example=web-support" });
    await page.goto(path);
    await expect(title(page), path).toHaveText("Accès refusé");
    await expect(page.locator("main")).not.toContainText("F CFA");
    await mock(context, { [operation]: "code=401" });
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/connexion/u);
    await plant(context, "__Host-mb_session", studioSession());
  }
});
