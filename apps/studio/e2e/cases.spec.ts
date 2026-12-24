// S04 / Dossiers against the contract's mock (spec §14, §17, §19; ux §19; studio §8.2, §12 FS-04; FQ71;
// T6, T7, T8, T9, T13, T14, T54): the list, the held cases first, a row each, filtered by state and by
// kind and paged by the API's cursor, with its two empty states, and the way back from a case to the
// list as it was left; one case, its account masked, what it's about, its evidence through links signed
// for this operator, its history with the internal notes marked; and each step on it, closed until it's
// chosen and one at a time (take, an internal note, a message to the buyer, an admin's resolution or
// answer to an appeal, checked before it's sent), with what Studio's server sent the API: the case's
// version in If-Match, one key per step kept across a retry of the same body, the body the contract
// names. Support sees that the decision is an admin's; a case Studio opened offers no message to a
// buyer who never reads it.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  mock,
  plant,
  refusedInDoubt,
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
const rows = (page: Page, name = "Dossiers d’assistance") =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const filters = (page: Page) => page.getByRole("form", { name: "Filtrer la liste" });
const result = (page: Page) => page.locator("#result-title");
/** A case's reference and badges, under its title. */
const reference = (page: Page) => page.locator(".page-head .reference");
const badges = (page: Page) => page.locator(".page-head .badge");
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
/** The line that opens an action's form. */
const row = (page: Page, name: string): Locator => actions(page).locator("summary").filter({ hasText: name });
/** Each action offered, in order. */
const offered = (page: Page) => actions(page).locator("summary");
const history = (page: Page) => page.getByRole("region", { name: "Historique" }).getByRole("listitem");

/** Opens "Résoudre le dossier", fills it in and asks to check it. */
async function check(page: Page, outcome: RegExp, message: string, reason: string): Promise<void> {
  await row(page, "Résoudre le dossier").click();
  await page.getByRole("radio", { name: outcome }).check();
  await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill(message);
  await page.getByRole("textbox", { name: "Motif interne" }).fill(reason);
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
}

/** Presses a button of the case's page and waits for Studio's server to answer the step. */
async function pressAndWait(page: Page, name: string): Promise<void> {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/assistance/dossiers/"),
  );
  await page.getByRole("button", { name }).click();
  await answered;
}

/** No whole number in the page: Debby's (+22600000002) and Ben's (+22600000001), the contract's
 * world, never reach it, nor any "+226" followed by a digit (T13). */
async function noWholeNumber(page: Page): Promise<void> {
  const html = await page.content();
  expect(html).not.toContain("00000002");
  expect(html).not.toContain("00000001");
  // \s takes the no-break spaces too.
  expect(html).not.toMatch(/\+226\s*\d/u);
}

const DEBBY = "/v1/studio/support-cases/cas_debby_a";
const BEN = "/v1/studio/support-cases/cas_ben_recovery";
const ADDED_NOTE = "Rappeler la boutique à 14 h pour la photo du rayon.";
const MESSAGE = "Pouvez-vous nous envoyer une photo de l’étiquette ?";
const DECIDED = "Le produit ne correspondait pas à l’offre : ta réservation est annulée et l’achat n’a pas été remis.";
const DECISION_REASON = "Photo et déclaration concordantes ; la boutique confirme un autre modèle en rayon.";

test("S04 / Dossiers: held cases first, each account by its reference, filtered by state and kind, paged by the API's cursor", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioSupportCases: "example=web-cases-queue" });
  await page.goto("/assistance/dossiers");
  await expect(title(page)).toHaveText("Dossiers d’assistance");
  await expect(page.getByText("Les dossiers qui suspendent un retrait d’abord, puis les plus anciens.")).toBeVisible();
  await standsIn(page, "Assistance", { tab: "Dossiers" });
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 11:30$/u)).toBeVisible();
  // The first page, unfiltered: nothing in the query.
  const [listed] = await sent("/v1/studio/support-cases");
  expect(listed).toMatchObject({ path: "/v1/studio/support-cases", bearer: TOKEN });
  // A row per case (studio §8.2): what it is, its reference and product, whose, its state, who
  // follows it and since when, then one way in. Only the held case says so, in words.
  await expect(rows(page)).toHaveText([
    /^Problème au retrait\s*C2XL-9PDF · Écranor 43EX1 · 43 pouces\s*A8HV-2NZE\s*Pris en charge\s*Retrait suspendu\s*Ben\s*3\s+décembre à 11:10\s*Ouvrir le dossier C2XL-9PDF$/u,
    /^Problème après l’achat\s*P7KC-4RNW · Télésahel 32TS · 32 pouces\s*M5QD-8XTA\s*Recours en cours\s*Ben\s*1er\s+décembre à 16\s+h\s*Ouvrir/u,
    /^Demande de suppression\s*D9PL-2KXM\s*W2HN-6PLC\s*Pris en charge\s*Un membre de l’équipe\s*2\s+décembre à 15\s+h\s*Ouvrir/u,
    /^Numéro perdu ou réattribué\s*R5JB-7TQS\s*B3KD-5RWU\s*À prendre en charge\s*Personne\s*3\s+décembre à 9\s+h\s*Ouvrir/u,
  ]);
  await expect(page.getByRole("link", { name: "Ouvrir le dossier C2XL-9PDF" })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_debby_a",
  );
  // Nothing chosen: nothing to clear.
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-dossiers");

  // The next page: the API's cursor, opaque to Studio.
  await mock(context, { listStudioSupportCases: "example=web-cases-last" });
  await page
    .getByRole("navigation", { name: "Pages de la liste" })
    .getByRole("link", { name: "Page suivante" })
    .click();
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers?curseur=page-2`);
  await expect(rows(page)).toHaveText([/^Autre demande\s*Q3VB-5HJE.*K7MW-3QAD/su]);
  const paged = (await sent("/v1/studio/support-cases")).at(-1);
  expect(queryOf(paged?.path ?? "")).toEqual({ cursor: "page-2" });
  await expect(page.getByRole("link", { name: "Page suivante" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute("href", "/assistance/dossiers");

  // Filtered: a choice changes nothing until "Afficher", which takes it to the API from the first
  // page, and a case's link carries it back.
  await mock(context, { listStudioSupportCases: "example=web-cases-appealed" });
  await filters(page).getByRole("combobox", { name: "État" }).selectOption({ label: "Recours en cours" });
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers?curseur=page-2`);
  await filters(page).getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers?etat=appealed&objet=`);
  await expect(rows(page, "Dossiers d’assistance filtrés")).toHaveCount(1);
  await expect(filters(page).getByRole("combobox", { name: "État" })).toHaveValue("appealed");
  await expect(filters(page).getByRole("combobox", { name: "Type" })).toHaveValue("");
  await expect(page.getByRole("link", { name: "Ouvrir le dossier P7KC-4RNW" })).toHaveAttribute(
    "href",
    "/assistance/dossiers/cas_m5qd_purchase?etat=appealed",
  );
  expect(queryOf((await sent("/v1/studio/support-cases")).at(-1)?.path ?? "")).toEqual({ state: "appealed" });
  await filters(page).getByRole("link", { name: "Effacer les filtres" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers`);
  await expect(filters(page).getByRole("combobox", { name: "État" })).toHaveValue("");
});

test("S04 / Dossiers on a phone: the filters open under one line that says what is chosen", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioSupportCases: "example=web-cases-queue" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/assistance/dossiers");
  const line = page.locator("summary").filter({ hasText: "Filtrer" });
  await expect(line).toHaveText("Filtrer");
  await expect(line).toBeVisible();
  expect((await line.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await expect(filters(page)).toHaveCount(0);
  await line.click();
  await filters(page).getByRole("combobox", { name: "Type" }).selectOption({ label: "Demande de suppression" });
  await filters(page).getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers?etat=&objet=deletion_request`);
  await expect(line).toHaveText("Filtrer · Demande de suppression");
  expect(queryOf((await sent("/v1/studio/support-cases")).at(-1)?.path ?? "")).toEqual({ kind: "deletion_request" });
  await accessible(page);
});

test("S04 / Dossier: the way back returns to the list as it was left: its filters, its page and its place", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioSupportCases: "example=web-cases-queue",
    getStudioSupportCase: "example=web-case-recovery",
  });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto("/assistance/dossiers?etat=open&curseur=page-2");
  const link = page.getByRole("link", { name: "Ouvrir le dossier R5JB-7TQS" });
  await link.scrollIntoViewIfNeeded();
  const left = await page.evaluate(() => window.scrollY);
  expect(left).toBeGreaterThan(300);
  await link.click();
  await expect(title(page)).toHaveText("Numéro perdu ou réattribué");
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers/cas_ben_recovery?etat=open&curseur=page-2`);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/dossiers?curseur=page-2&etat=open");
  // The list is slow to come: what stands for it is too short to be scrolled, and the place is kept
  // until the list is there.
  await mock(context, { listStudioSupportCases: "wait=1, example=web-cases-queue" });
  await resetSeen();
  await wayBack(page).click();
  await expect(page.locator(".loading")).toBeVisible();
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers?curseur=page-2&etat=open`);
  await expect(title(page)).toHaveText("Dossiers d’assistance");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(left);
  // Read again, never the list as it was in memory.
  expect((await sent("/v1/studio/support-cases")).map((r) => queryOf(r.path))).toEqual([
    { state: "open", cursor: "page-2" },
  ]);
});

test("S04 / Dossiers: a page's cursor the API no longer takes leads to the first page, with the same filter", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioSupportCases: "example=web-cases-bad-cursor" });
  await page.goto("/assistance/dossiers?etat=open&curseur=old-page");
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers?etat=open`);
  const asked = (await sent("/v1/studio/support-cases")).map((r) => queryOf(r.path));
  expect(asked[0]).toEqual({ state: "open", cursor: "old-page" });
  expect(asked.at(-1)).toEqual({ state: "open" });
  // Refused without a cursor, the queue is unavailable, with a retry that keeps the filter.
  await expect(page.getByRole("heading", { name: "Dossiers indisponibles" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/assistance/dossiers?etat=open");
});

test("S04 / Dossiers: a page whose cases were all handled since leads to the first one, never to an empty list", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioSupportCases: "example=web-cases-page-emptied",
    getStudioSupportCase: "example=web-case-recovery",
  });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto("/assistance/dossiers/cas_ben_recovery?etat=open&curseur=page-2");
  await page.evaluate(() => {
    window.scrollTo(0, 400);
  });
  await wayBack(page).click();
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers?etat=open`);
  await expect(rows(page, "Dossiers d’assistance filtrés")).toHaveCount(1);
  expect((await sent("/v1/studio/support-cases")).map((r) => queryOf(r.path))).toEqual([
    { state: "open", cursor: "page-2" },
    { state: "open" },
  ]);
  // From the top: no place was left on that page.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("S04 / Dossiers / vide and aucun résultat: no case to handle, none for these filters, or the service down", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioSupportCases: "example=empty" });
  await page.goto("/assistance/dossiers");
  const empty = page.getByRole("region", { name: "Aucun dossier à traiter" });
  await expect(empty).toContainText("Aucun dossier n’attend d’action pour le moment.");
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 11:30$/u)).toBeVisible();
  // The order the queue follows says nothing of an empty one (F10, F11).
  await expect(page.getByText("Les dossiers qui suspendent un retrait d’abord")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S04-dossiers-vide");

  await page.goto("/assistance/dossiers?etat=resolved&objet=deletion_request");
  const none = page.getByRole("region", { name: "Aucun résultat pour ces filtres" });
  await expect(none).toContainText("Modifiez ou effacez les filtres.");
  await expect(none.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/assistance/dossiers");
  expect(queryOf((await sent("/v1/studio/support-cases")).at(-1)?.path ?? "")).toEqual({
    state: "resolved",
    kind: "deletion_request",
  });
  // One way to clear them, where the list says there is nothing.
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(1);
  await expect(filters(page).getByRole("combobox", { name: "Type" })).toHaveValue("deletion_request");
  await accessible(page);
  await shoot(page, "S04-dossiers-aucun-resultat");

  // A filter Studio doesn't know is no filter, and never reaches the API.
  await page.goto("/assistance/dossiers?etat=archive&objet=%3Cscript%3E");
  await expect(page.getByRole("region", { name: "Aucun dossier à traiter" })).toBeVisible();
  expect(queryOf((await sent("/v1/studio/support-cases")).at(-1)?.path ?? "")).toEqual({});

  await mock(context, { listStudioSupportCases: "code=502" });
  await page.goto("/assistance/dossiers?etat=open");
  const down = page.getByRole("alert").filter({ hasText: "Dossiers indisponibles" });
  await expect(down).toBeVisible();
  await expect(down.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/assistance/dossiers?etat=open");
});

test("S04 / Dossier: a held case, its account masked, its evidence signed for this operator, its internal notes marked", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-held" });
  await page.goto("/assistance/dossiers/cas_debby_a?etat=in_review");
  await expect(title(page)).toHaveText("Problème au retrait");
  await standsIn(page, "Assistance", { back: "Dossiers" });
  await expect(reference(page)).toHaveText("Dossier C2XL-9PDF");
  await expect(badges(page)).toHaveText(["Pris en charge", "Retrait suspendu"]);
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 11:30$/u)).toBeVisible();
  expect((await sent(DEBBY)).map((r) => r.bearer)).toEqual([TOKEN]);

  // The facts, once each, in one list: the account by its masked number, never opened from here.
  const subject = page.getByRole("region", { name: "Le dossier" });
  await expect(subject).toContainText(/Compte\s*A8HV-2NZE · .*\+226\s••\s••\s••\s02/su);
  await expect(subject.getByText("Numéro masqué, se terminant par 02")).toHaveCount(1);
  await expect(subject.getByRole("button", { name: "Copier la référence A8HV-2NZE" })).toBeVisible();
  await expect(subject.getByRole("link", { name: "Rechercher dans Comptes" })).toHaveAttribute(
    "href",
    "/assistance/comptes",
  );
  await expect(subject.locator("dt")).toHaveText([
    "Compte",
    "Suivi par",
    "Produit",
    "Boutique",
    "Réservation",
    "État de l’achat",
    "Total convenu",
    "Reste à payer au retrait",
    "Échéance",
  ]);
  await expect(subject.locator("dd").nth(1)).toHaveText("Ben");
  await expect(subject.locator("dd").nth(2)).toHaveText("Écranor 43EX1 · 43 pouces");
  await expect(subject.locator("dd").nth(3)).toHaveText("Wend Électronique · Pissy");
  await expect(subject.locator("dd").nth(4)).toHaveText("W4RT-6MHC · À retirer");
  await expect(subject.locator("dd").nth(5)).toHaveText("À remettre");
  await expect(subject.locator("dd").nth(6)).toHaveText(/^160\s000\sF\sCFA$/u);
  await expect(subject.locator("dd").nth(7)).toHaveText(/^160\s000\sF\sCFA$/u);
  await expect(subject.locator("dd").nth(8)).toHaveText(/^3\s+décembre à 17\s+h, suspendue pendant l’examen$/u);

  // The photo opens apart, with no referrer, through a link signed for this operator (T14).
  const statement = page.getByRole("region", { name: "Déclaration" });
  await expect(statement).toContainText(
    "Le produit présenté ne correspond pas à l’offre. Je n’ai pas accepté la remise.",
  );
  const evidence = statement.getByRole("link", { name: "Photo 1, s’ouvre dans un nouvel onglet" });
  await expect(evidence).toHaveAttribute(
    "href",
    "https://storage.example.invalid/object/sign/private/cases/upl_case_debby_1?token=mock",
  );
  await expect(evidence).toHaveAttribute("target", "_blank");
  await expect(evidence).toHaveAttribute("rel", "noopener noreferrer");
  await expect(
    statement.getByText(/^Lien valable jusqu’au 3\s+décembre à 12:30\. Ensuite, rechargez la page\.$/u),
  ).toBeVisible();

  // Each step a heading of its own; what the buyer reads and never reads told in words, not by the
  // note's edge; the statement, above, isn't said twice.
  await expect(history(page).getByRole("heading", { level: 3 })).toHaveText([
    "Dossier ouvert",
    "Ajout de photos",
    "Pris en charge",
    "Message · Visible par l’acheteur",
    "Note interne · Jamais lue par l’acheteur",
  ]);
  await expect(history(page).nth(0)).toHaveText(/^Dossier ouvert\s*Par l’acheteur · 3\s+décembre à 11:10$/u);
  await expect(history(page).nth(1)).toContainText("1 photo");
  await expect(history(page).nth(2)).toContainText("Par Ben");
  await expect(history(page).nth(3)).toContainText(/Par Ben.*demandé des précisions/su);
  await expect(history(page).nth(4)).toContainText(/Par Ben.*Boutique appelée/su);
  await expect(page.getByText("Je n’ai pas accepté la remise.", { exact: false })).toHaveCount(1);

  // An admin on a held case in review: a note, a message, a decision, each closed until it's chosen,
  // and nothing to take. No form or box stands open on arrival.
  await expect(page.getByRole("button", { name: "Prendre en charge" })).toHaveCount(0);
  await expect(offered(page)).toHaveText(["Ajouter une note interne", "Écrire à l’acheteur", "Résoudre le dossier"]);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByText("Seul un administrateur peut décider de ce dossier.")).toHaveCount(0);
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/dossiers?etat=in_review");
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-dossier");

  // One open at a time, what was typed in the other kept; the decision offers the two outcomes the
  // case's hold allows.
  await row(page, "Ajouter une note interne").click();
  await page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" }).fill(ADDED_NOTE);
  await row(page, "Résoudre le dossier").click();
  await expect(page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Décision" }).getByRole("radio")).toHaveCount(2);
  await expect(page.getByRole("radio", { name: /^Lever le blocage/u })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: /^Annuler la réservation/u })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: /^Clore le dossier/u })).toHaveCount(0);
  // One main button on the page: the open action's.
  await expect(page.locator("main .primary:visible")).toHaveText(["Vérifier la décision"]);
  await accessible(page);
  await row(page, "Ajouter une note interne").click();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" })).toHaveValue(ADDED_NOTE);
  expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
});

test("S04 / Dossier: a note goes with the case's version and its own key, and the buyer never reads it", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-noted",
  });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await row(page, "Ajouter une note interne").click();
  const note = page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" });
  // Nothing typed: said beside the field, nothing sent.
  await page.getByRole("button", { name: "Enregistrer la note interne" }).click();
  await expect(page.getByText("Saisissez le texte.")).toBeVisible();
  await expect(note).toBeFocused();
  await expect(note).toHaveAttribute("aria-invalid", "true");
  expect(await sent(`${DEBBY}/actions`, "POST")).toEqual([]);

  await note.fill(ADDED_NOTE);
  await page.getByRole("button", { name: "Enregistrer la note interne" }).click();
  await expect(result(page)).toHaveText("Note interne enregistrée");
  await expect(result(page)).toBeFocused();
  // Its form closes, empty.
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await row(page, "Ajouter une note interne").click();
  await expect(note).toHaveValue("");
  const [posted] = await sent(`${DEBBY}/actions`, "POST");
  expect(posted).toMatchObject({ bearer: TOKEN, ifMatch: '"5"', body: { action: "note", text: ADDED_NOTE } });
  expect(posted?.idempotencyKey).toMatch(UUID);
  // The case read again shows the note, marked as never the buyer's.
  await expect(history(page)).toHaveCount(6);
  await expect(history(page).nth(5)).toContainText(/Note interne · Jamais lue par l’acheteur.*Rappeler la boutique/su);
  expect(await sent(DEBBY)).toHaveLength(2);
  await accessible(page);
});

test("S04 / Dossier / action peut-être faite and a changé: what was typed stays, a retry keeps its key, a new version takes a new one", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "code=502",
  });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await row(page, "Écrire à l’acheteur").click();
  const message = page.getByRole("textbox", { name: "Message · Visible par l’acheteur" });
  const press = () => pressAndWait(page, "Envoyer à l’acheteur");
  await message.fill(MESSAGE);
  await press();
  await expect(result(page)).toHaveText("Action peut-être faite");
  await expect(result(page)).toBeFocused();
  await expect(
    page.getByText(
      "Le service n’a pas répondu. L’action a peut-être été faite : réessayer sans rien changer la reprend, sans la refaire.",
    ),
  ).toBeVisible();
  // Its form stays open, as it was typed.
  await expect(message).toHaveValue(MESSAGE);
  await shoot(page, "S04-dossier-action-peut-etre-faite", ["390", "1280"]);
  // The same message again, at the same version: the same key, so the API makes it once (T54).
  await press();
  await expect(result(page)).toHaveText("Action peut-être faite");
  const tries = await sent(`${DEBBY}/actions`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[0]?.idempotencyKey).toMatch(UUID);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries.map((r) => [r.ifMatch, r.body])).toEqual([
    ['"5"', { action: "message", text: MESSAGE }],
    ['"5"', { action: "message", text: MESSAGE }],
  ]);

  // Someone changed the case meanwhile: read again, the message kept.
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-version-conflict",
  });
  await press();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(
    page.getByText("Le dossier a changé depuis votre lecture et a été relu : vérifiez-le. Votre texte est conservé."),
  ).toBeVisible();
  await expect(message).toHaveValue(MESSAGE);
  await expect(history(page)).toHaveCount(6);
  await accessible(page);
  await shoot(page, "S04-dossier-a-change", ["390", "1280"]);

  // Sent again on the version read: a new key, since the attempts in doubt were answered.
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-messaged",
  });
  await press();
  await expect(result(page)).toHaveText("Message envoyé à l’acheteur");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  const all = await sent(`${DEBBY}/actions`, "POST");
  expect(all).toHaveLength(4);
  expect(all[3]?.ifMatch).toBe('"6"');
  expect(all[3]?.idempotencyKey).toMatch(UUID);
  expect(all[3]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});

test("S04 / Dossier / vérification and résolu: an admin checks what a decision does and what the buyer will read, then confirms it", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held-resolved",
    resolveStudioSupportCase: "example=web-case-decided",
  });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await row(page, "Résoudre le dossier").click();
  const verify = page.getByRole("button", { name: "Vérifier la décision" });
  // Nothing chosen or typed: each said beside its field, focus on the first, nothing to check yet.
  await verify.click();
  await expect(page.getByText("Choisissez la décision.")).toBeVisible();
  await expect(page.getByText("Indiquez ce que lira l’acheteur.")).toBeVisible();
  await expect(page.getByText("Indiquez le motif interne.")).toBeVisible();
  await expect(page.locator("#outcome-legend")).toBeFocused();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toHaveCount(0);

  await page.getByRole("radio", { name: /^Annuler la réservation/u }).check();
  await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill(DECIDED);
  await page.getByRole("textbox", { name: "Motif interne" }).fill(DECISION_REASON);
  await verify.click();
  // What it does, to what, the amount, the buyer's words and the reason (studio §4.4, §14.1), in the
  // form's place; nothing sent yet.
  const heading = page.getByRole("heading", { name: "Vérifiez avant de confirmer" });
  await expect(heading).toBeFocused();
  const facts = actions(page).locator(".facts");
  await expect(facts.locator("dt")).toHaveText([
    "Décision",
    "Réservation",
    "Reste à payer au retrait",
    "Ce que lira l’acheteur",
    "Motif interne",
  ]);
  await expect(facts.locator("dd").nth(0)).toHaveText(
    /^Annuler la réservation\s*La réservation est libérée une fois\s+: ses unités redeviennent disponibles, son code ne vaut plus et l’achat est annulé\.$/u,
  );
  await expect(facts.locator("dd").nth(1)).toHaveText("W4RT-6MHC · Écranor 43EX1 · 43 pouces");
  await expect(facts.locator("dd").nth(2)).toHaveText(/^160\s000\sF\sCFA$/u);
  await expect(facts.locator("dd").nth(3)).toHaveText(DECIDED);
  await expect(facts.locator("dd").nth(4)).toHaveText(DECISION_REASON);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.locator("main .primary:visible")).toHaveText(["Confirmer et annuler la réservation"]);
  expect(await sent(`${DEBBY}/resolution`, "POST")).toEqual([]);
  await accessible(page);
  await shoot(page, "S04-dossier-verification");

  // "Modifier" gives the words back; still nothing sent.
  await page.getByRole("button", { name: "Modifier" }).click();
  await expect(page.locator("#outcome-legend")).toBeFocused();
  await expect(page.getByRole("radio", { name: /^Annuler la réservation/u })).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Ce que lira l’acheteur" })).toHaveValue(DECIDED);
  await expect(page.getByRole("textbox", { name: "Motif interne" })).toHaveValue(DECISION_REASON);
  expect(await sent(`${DEBBY}/resolution`, "POST")).toEqual([]);
  await verify.click();
  await expect(heading).toBeFocused();

  await page.getByRole("button", { name: "Confirmer et annuler la réservation" }).click();
  await expect(result(page)).toHaveText("Dossier résolu");
  await expect(result(page)).toBeFocused();
  const decisions = await sent(`${DEBBY}/resolution`, "POST");
  expect(decisions).toHaveLength(1);
  expect(decisions[0]).toMatchObject({
    bearer: TOKEN,
    ifMatch: '"5"',
    body: { action: "resolve", outcome: "reservation_cancelled", message: DECIDED, reason: DECISION_REASON },
  });
  expect(decisions[0]?.idempotencyKey).toMatch(UUID);

  // The case read again: resolved, the hold released, the decision recorded with its money.
  await expect(badges(page)).toHaveText(["Résolu"]);
  const decision = page.getByRole("region", { name: "Décision", exact: true });
  await expect(decision).toContainText(/Réservation annulée\s*Décidé par Ben · 3\s+décembre à 12:30/u);
  await expect(decision.locator("dt")).toHaveText([
    "Payé en ligne",
    "Payé au retrait",
    "À rembourser",
    "Ce que lit l’acheteur",
    "Motif interne, jamais lu par l’acheteur",
  ]);
  await expect(decision.locator("dd").nth(0)).toHaveText(/^0\sF\sCFA$/u);
  await expect(decision.locator("dd").nth(2)).toHaveText(/^0\sF\sCFA$/u);
  await expect(decision.locator("dd").nth(3)).toHaveText(DECIDED);
  await expect(decision.locator("dd").nth(4)).toHaveText(DECISION_REASON);
  const subject = page.getByRole("region", { name: "Le dossier" });
  await expect(subject).toContainText(/Réservation\s*W4RT-6MHC · Close par un dossier/u);
  await expect(subject).toContainText(/État de l’achat\s*Annulée/u);
  // Its deadline went with the reservation.
  await expect(subject).not.toContainText("Échéance");
  // The decision's words stand above, so its step in the history doesn't say them again.
  await expect(page.getByText(DECIDED)).toHaveCount(1);
  await expect(history(page).filter({ hasText: "Dossier résolu" })).toHaveText(
    /^Dossier résolu\s*Par Ben · 3\s+décembre à 12:30$/u,
  );
  // Nothing left to decide or to write to the buyer; a note still.
  await expect(offered(page)).toHaveText(["Ajouter une note interne"]);
  await accessible(page);
  await shoot(page, "S04-dossier-resolu");
});

test("S04 / Dossier: a decision that got no answer keeps its check, and confirming it again is the same decision", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-held", resolveStudioSupportCase: "code=502" });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await check(page, /^Annuler la réservation/u, DECIDED, DECISION_REASON);
  await pressAndWait(page, "Confirmer et annuler la réservation");
  await expect(result(page)).toHaveText("Action peut-être faite");
  await expect(result(page)).toBeFocused();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
  await pressAndWait(page, "Confirmer et annuler la réservation");
  const tries = await sent(`${DEBBY}/resolution`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries[1]?.body).toEqual(tries[0]?.body);
  await accessible(page);

  // Its words changed, it's checked again, and goes under a new key; until an answer, the page keeps
  // saying that the first send may have been recorded.
  const earlier = page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  await page.getByRole("button", { name: "Modifier" }).click();
  await expect(earlier).toBeVisible();
  await page.getByRole("textbox", { name: "Motif interne" }).fill(`${DECISION_REASON} Vu avec la boutique.`);
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
  await expect(earlier).toBeVisible();
  await pressAndWait(page, "Confirmer et annuler la réservation");
  const all = await sent(`${DEBBY}/resolution`, "POST");
  expect(all).toHaveLength(3);
  expect(all[2]?.idempotencyKey).toMatch(UUID);
  expect(all[2]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});

test("S04 / Dossier: a decision checked on a case that changed since is checked again before it can be confirmed", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-noted",
    resolveStudioSupportCase: "example=web-case-decision-conflict",
  });
  await page.goto("/assistance/dossiers/cas_debby_a");
  const heading = page.getByRole("heading", { name: "Vérifiez avant de confirmer" });
  await check(page, /^Annuler la réservation/u, DECIDED, DECISION_REASON);
  // Another action opened and closed: the check stands.
  await row(page, "Ajouter une note interne").click();
  await row(page, "Résoudre le dossier").click();
  await expect(heading).toBeVisible();
  // A note recorded moves the case to another version: the form is back, its words kept.
  await row(page, "Ajouter une note interne").click();
  await page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" }).fill(ADDED_NOTE);
  await page.getByRole("button", { name: "Enregistrer la note interne" }).click();
  await expect(result(page)).toHaveText("Note interne enregistrée");
  await expect(history(page)).toHaveCount(6);
  await row(page, "Résoudre le dossier").click();
  await expect(heading).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /^Annuler la réservation/u })).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Ce que lira l’acheteur" })).toHaveValue(DECIDED);
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(heading).toBeFocused();
  // The same when the case changed between the check and the confirmation: refused, read again, and
  // the words kept to be checked again.
  await page.getByRole("button", { name: "Confirmer et annuler la réservation" }).click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(heading).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Ce que lira l’acheteur" })).toHaveValue(DECIDED);
  await expect(page.getByRole("button", { name: "Vérifier la décision" })).toBeVisible();
  expect((await sent(`${DEBBY}/resolution`, "POST")).map((r) => r.ifMatch)).toEqual(['"6"']);
});

test("S04 / Dossier: the check needs no answer from the service, and a double press never confirms it", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    resolveStudioSupportCase: "example=web-case-decided",
  });
  await page.goto("/assistance/dossiers/cas_debby_a");
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST") posts += 1;
  });
  await check(page, /^Annuler la réservation/u, DECIDED, DECISION_REASON);
  await page.getByRole("button", { name: "Modifier" }).click();
  await expect(page.locator("#outcome-legend")).toBeFocused();
  // The second click of the press that asked for the check, wherever it lands, is not a confirmation.
  await page.getByRole("button", { name: "Vérifier la décision" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    setTimeout(() => {
      document.querySelector<HTMLButtonElement>('button[value="confirm"]')?.click();
    }, 50);
  });
  await expect(page.getByRole("button", { name: "Confirmer et annuler la réservation" })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
  expect(posts).toBe(0);
});

test("S04 / Dossier: an outcome the case no longer allows, and a decision the API refuses", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    resolveStudioSupportCase: "example=web-case-outcome-refused",
  });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await check(page, /^Lever le blocage/u, "La remise peut reprendre.", "Le bon modèle est revenu en rayon.");
  await page.getByRole("button", { name: "Confirmer et lever le blocage" }).click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(
    page.getByText("Cette décision ne correspond plus au dossier. Il a été relu : choisissez de nouveau."),
  ).toBeVisible();
  // To be chosen again, so the form is back, its words kept.
  await expect(page.getByRole("textbox", { name: "Ce que lira l’acheteur" })).toHaveValue("La remise peut reprendre.");
  await expect(page.getByRole("textbox", { name: "Motif interne" })).toHaveValue("Le bon modèle est revenu en rayon.");
  expect(await sent(DEBBY)).toHaveLength(2);

  // The operator's roles changed since the page's read: the API refuses, and says so (T6).
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    resolveStudioSupportCase: "example=web-case-decision-forbidden",
  });
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await page.getByRole("button", { name: "Confirmer et lever le blocage" }).click();
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Référence req_web_case_forbidden")).toBeVisible();
  // The refusal ends the steps: the page's read no longer says what this operator may do, so no form
  // is offered again until the case is read again.
  await expect(offered(page)).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
  // The record stays, and the way back to the list.
  await expect(page.getByRole("region", { name: "Le dossier" })).toBeVisible();
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/dossiers");
  await accessible(page);
  await shoot(page, "S04-dossier-action-refusee", ["390", "1280"]);
  // Read again, the actions come back.
  await page.goto("/assistance/dossiers/cas_debby_a");
  await expect(row(page, "Ajouter une note interne")).toBeVisible();
});

test("S04 / Dossier: a case gone between the read and the press ends the steps, and leads back to the list", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-update-gone",
  });
  await page.goto("/assistance/dossiers/cas_debby_a?etat=in_review");
  await row(page, "Ajouter une note interne").click();
  await page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" }).fill(ADDED_NOTE);
  await page.getByRole("button", { name: "Enregistrer la note interne" }).click();
  await expect(result(page)).toHaveText("Dossier introuvable");
  await expect(result(page)).toBeFocused();
  const panel = page.getByRole("alert").filter({ has: result(page) });
  await expect(panel.getByText("Ce dossier est introuvable. Revenez à la liste des dossiers.")).toBeVisible();
  // The case gone takes its record with it: no account, product or amount stays (F21; T7).
  await expect(title(page)).toHaveText("Dossier d’assistance");
  await expect(reference(page)).toHaveText("Dossier C2XL-9PDF");
  await expect(badges(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Le dossier" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Historique" })).toHaveCount(0);
  await expect(actions(page)).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  // Back to the list as it was opened from, its filter kept.
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/dossiers?etat=in_review");
  // No earlier step is in doubt, so none is said.
  await expect(page.getByText("Un envoi précédent est resté sans réponse", { exact: false })).toHaveCount(0);
  expect(await sent(`${DEBBY}/actions`, "POST")).toHaveLength(1);
  await accessible(page);
  await shoot(page, "S04-dossier-introuvable-action", ["390", "1280"]);
});

test("S04 / Dossier: a step that ends the others says another step may have been made", async ({ page, context }) => {
  const writeUnanswered = async () => {
    await mock(context, { getStudioSupportCase: "example=web-case-held", updateStudioSupportCase: "code=502" });
    await page.goto("/assistance/dossiers/cas_debby_a");
    await row(page, "Écrire à l’acheteur").click();
    await page.getByRole("textbox", { name: "Message · Visible par l’acheteur" }).fill(MESSAGE);
    await pressAndWait(page, "Envoyer à l’acheteur");
    await expect(result(page)).toHaveText("Action peut-être faite");
  };
  const earlier = page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  await signedIn(context);
  await writeUnanswered();
  // The message got no answer; the decision is then refused for the operator's roles: the forms go,
  // and the panel says the message may have been sent, since reading the page again forgets it.
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    resolveStudioSupportCase: "example=web-case-decision-forbidden",
  });
  await check(page, /^Annuler la réservation/u, DECIDED, DECISION_REASON);
  await page.getByRole("button", { name: "Confirmer et annuler la réservation" }).click();
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(earlier).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);

  // The same with a case gone.
  await writeUnanswered();
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-update-gone",
  });
  await row(page, "Ajouter une note interne").click();
  await page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" }).fill(ADDED_NOTE);
  await page.getByRole("button", { name: "Enregistrer la note interne" }).click();
  await expect(result(page)).toHaveText("Dossier introuvable");
  await expect(earlier).toBeVisible();
  await accessible(page);
});

test("S04 / Dossier / support: support notes and writes, and reads that the decision is an admin's", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "example=web-support", getStudioSupportCase: "example=web-case-held" });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Problème au retrait");
  await expect(offered(page)).toHaveText(["Ajouter une note interne", "Écrire à l’acheteur"]);
  await expect(actions(page).getByText("Seul un administrateur peut décider de ce dossier.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S04-dossier-support", ["390", "1280"]);
});

test("S04 / Dossier: a case Studio opened, which its buyer never reads, taken, closed only, with no message to the buyer", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-recovery",
    updateStudioSupportCase: "example=web-case-taken",
  });
  await page.goto("/assistance/dossiers/cas_ben_recovery");
  await expect(title(page)).toHaveText("Numéro perdu ou réattribué");
  await expect(reference(page)).toHaveText("Dossier R5JB-7TQS");
  await expect(badges(page)).toHaveText(["À prendre en charge"]);
  await expect(page.getByText("Ce dossier concerne le compte, sans réservation ni achat.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Déclaration" })).toContainText(
    /Numéro déclaré perdu.*Aucune photo jointe\./su,
  );
  await expect(history(page)).toHaveText([/^Dossier ouvert\s*Par Ben · 3\s+décembre à 9\s+h$/u]);
  // Taking it is the page's main action while nothing else is open; no message is offered.
  await expect(offered(page)).toHaveText(["Ajouter une note interne", "Résoudre le dossier"]);
  await expect(page.locator("main .primary:visible")).toHaveText(["Prendre en charge"]);
  await expect(actions(page).getByText("L’acheteur ne lit pas ce dossier, ouvert par l’équipe.")).toBeVisible();
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-dossier-ouvert-par-l-equipe", ["390", "1280"]);
  // One outcome allowed: said, not asked, and its words are the case's conclusion.
  await row(page, "Résoudre le dossier").click();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(actions(page).getByText("Clore le dossier", { exact: true })).toBeVisible();
  await expect(page.locator("main .primary:visible")).toHaveText(["Vérifier la décision"]);
  await page.getByRole("textbox", { name: "Conclusion du dossier" }).fill("Compte sécurisé.");
  await page.getByRole("textbox", { name: "Motif interne" }).fill("Appel vérifié.");
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(actions(page).locator(".facts dt")).toHaveText([
    "Décision",
    "Dossier",
    "Conclusion du dossier",
    "Motif interne",
  ]);
  await expect(page.getByRole("button", { name: "Confirmer et clore le dossier" })).toBeVisible();

  await page.getByRole("button", { name: "Prendre en charge" }).click();
  await expect(result(page)).toHaveText("Dossier pris en charge");
  await expect(result(page)).toBeFocused();
  const [taken] = await sent(`${BEN}/actions`, "POST");
  expect(taken).toMatchObject({ bearer: TOKEN, ifMatch: '"1"', body: { action: "take" } });
  expect(taken?.idempotencyKey).toMatch(UUID);
  expect(await sent(`${BEN}/resolution`, "POST")).toEqual([]);
  // The decision being written stays open, to be checked again on the case as it now is.
  await expect(page.getByRole("textbox", { name: "Conclusion du dossier" })).toHaveValue("Compte sécurisé.");
  await expect(badges(page)).toHaveText(["Pris en charge"]);
  await expect(page.getByRole("button", { name: "Prendre en charge" })).toHaveCount(0);
  // A step only Studio takes, with no operator named, is never the buyer's.
  await expect(history(page).nth(1)).toContainText(/Pris en charge.*Par un membre de l’équipe/su);

  // Closed, its conclusion is the team's: no step says the buyer reads it.
  await mock(context, { getStudioSupportCase: "example=web-case-recovery-closed" });
  await page.reload();
  await expect(page.getByRole("region", { name: "Décision", exact: true })).toContainText(
    /Dossier clos.*Conclusion du dossier\s*Compte sécurisé : les anciens accès sont fermés\./su,
  );
  await expect(history(page)).toHaveCount(3);
  await expect(page.getByText("Visible par l’acheteur")).toHaveCount(0);
  await expect(page.getByText("Ce que lit l’acheteur")).toHaveCount(0);

  // Taken by someone else meanwhile: the step the state no longer allows, and the case read again.
  await resetSeen();
  await mock(context, {
    getStudioSupportCase: "example=web-case-recovery",
    updateStudioSupportCase: "example=web-case-state-conflict",
  });
  await page.goto("/assistance/dossiers/cas_ben_recovery");
  await expect(badges(page)).toHaveText(["À prendre en charge"]);
  await page.getByRole("button", { name: "Prendre en charge" }).click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(page.getByText("L’état du dossier ne permet plus cette action. Le dossier a été relu.")).toBeVisible();
  await expect(badges(page)).toHaveText(["Pris en charge"]);
});

test("S04 / Dossier / recours: an admin answers the appeal, and the resolution stands", async ({ page, context }) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-appealed",
    resolveStudioSupportCase: "example=web-case-appeal-answered",
  });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Problème au retrait");
  await expect(badges(page)).toHaveText(["Recours en cours"]);
  const appeal = page.getByRole("region", { name: "Recours", exact: true });
  await expect(appeal).toContainText("Je souhaite que les différences avec l’offre soient réexaminées.");
  await expect(appeal).toContainText(/Envoyé le 3\s+décembre à 13\s+h/u);
  await expect(appeal).toContainText("En attente de la réponse d’un administrateur.");
  await expect(page.getByRole("region", { name: "Décision" })).toContainText(/Réservation annulée/u);
  // An appealed case may be taken, and written to; its decision is the appeal's answer.
  await expect(page.getByRole("button", { name: "Prendre en charge" })).toBeVisible();
  await expect(offered(page)).toHaveText(["Ajouter une note interne", "Écrire à l’acheteur", "Répondre au recours"]);
  await accessible(page);
  await shoot(page, "S04-dossier-recours");

  // Typed over two lines, and sent so: a browser posts the line break as two characters (src/form.ts).
  const answer = "Nous avons réexaminé ton dossier : la décision est maintenue.\nAucun paiement n’a été fait.";
  await row(page, "Répondre au recours").click();
  await expect(
    page.getByText("La décision reste en place et rien n’est défait : notez dans la réponse toute solution convenue."),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill(answer);
  await page.getByRole("textbox", { name: "Motif interne" }).fill("Aucun élément nouveau.");
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await page.getByRole("button", { name: "Confirmer et envoyer la réponse" }).click();
  await expect(result(page)).toHaveText("Réponse envoyée");
  const [answered] = await sent(`${DEBBY}/resolution`, "POST");
  expect(answered).toMatchObject({
    ifMatch: '"7"',
    body: { action: "answer_appeal", message: answer, reason: "Aucun élément nouveau." },
  });
  expect(answered?.idempotencyKey).toMatch(UUID);
  await expect(badges(page)).toHaveText(["Résolu"]);
  await expect(appeal).toContainText(/Réponse\s*Nous avons réexaminé ton dossier/u);
  await expect(appeal).toContainText(/Répondu le 3\s+décembre à 16\s+h/u);
  await expect(offered(page)).toHaveText(["Ajouter une note interne"]);
  // The appeal and its answer are read above; the history says when, and by whom.
  await expect(history(page).filter({ hasText: "Recours envoyé" })).toContainText("Par l’acheteur");
  await expect(history(page).filter({ hasText: "Recours répondu" })).toContainText("Par Ben");
});

test("S04 / Dossier: a reservation that expired keeps when it did", async ({ page, context }) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-expired" });
  await page.goto("/assistance/dossiers/cas_debby_a");
  const subject = page.getByRole("region", { name: "Le dossier" });
  await expect(subject).toContainText(/Réservation\s*W4RT-6MHC · Expirée/u);
  await expect(subject.locator("dd").last()).toHaveText(/^3\s+décembre à 17\s+h$/u);
  await expect(page.getByText(/suspendue pendant l’examen/u)).toHaveCount(0);
});

test("S04 / Dossier introuvable, a case address Studio refuses before asking, and the service down", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-missing" });
  await page.goto("/assistance/dossiers/cas_someone_else?objet=other");
  await expect(title(page)).toHaveText("Dossier introuvable");
  await expect(page.getByText("Ce dossier est introuvable. Revenez à la liste des dossiers.")).toBeVisible();
  await expect(wayBack(page)).toHaveAttribute("href", "/assistance/dossiers?objet=other");
  await accessible(page);

  // An id the contract can't name never reaches the API.
  await resetSeen();
  await page.goto(`/assistance/dossiers/${"x".repeat(65)}`);
  await expect(title(page)).toHaveText("Dossier introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/support-cases"))).toEqual([]);

  await mock(context, { getStudioSupportCase: "code=502" });
  await page.goto("/assistance/dossiers/cas_debby_a?etat=open&curseur=page-2");
  await expect(title(page)).toHaveText("Dossier d’assistance");
  await expect(
    page.getByRole("alert", { name: "Dossier indisponible" }).getByRole("link", { name: "Réessayer" }),
  ).toHaveAttribute("href", "/assistance/dossiers/cas_debby_a?etat=open&curseur=page-2");
});

test("S04 / Dossier: a refusal after an action that got no answer says it may have been made, never that nothing changed", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-held", updateStudioSupportCase: "code=502" });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await row(page, "Écrire à l’acheteur").click();
  const message = page.getByRole("textbox", { name: "Message · Visible par l’acheteur" });
  await message.fill(MESSAGE);
  await pressAndWait(page, "Envoyer à l’acheteur");
  await expect(result(page)).toHaveText("Action peut-être faite");
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "code=422, example=INVALID_REQUEST",
  });
  await message.fill(`${MESSAGE} Merci.`);
  await pressAndWait(page, "Envoyer à l’acheteur");
  await expect(result(page)).toHaveText("Action non faite");
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const tries = await sent(`${DEBBY}/actions`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});
