// S04 / Dossiers against the contract's mock (spec §14, §17, §19; ux §19; FQ71; T6, T7, T8, T9, T13,
// T14, T54): the queue, the held cases first, filtered by state and by kind and paged by the API's
// cursor, with its two empty states; one case, its account masked, what it's about, its evidence
// through links signed for this operator, its history with the internal notes marked; and each step
// on it (take, an internal note, a message to the buyer, an admin's resolution or answer to an
// appeal), with what Studio's server sent the API: the case's version in If-Match, one key per step
// kept across a retry of the same body, the body the contract names. Support sees that the decision
// is an admin's; a case Studio opened offers no message to a buyer who never reads it.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  mock,
  plant,
  refusedInDoubt,
  resetSeen,
  seenByApi,
  shoot,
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
const queue = (page: Page, name = "Dossiers d’assistance") => page.getByRole("list", { name, exact: true });
const caseCard = (page: Page, reference: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: reference, exact: true }) });
const result = (page: Page) => page.locator("#result-title");

/** Presses a button of the case's page and waits for Studio's server to answer the step. */
async function pressAndWait(page: Page, name: string): Promise<void> {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/litiges/dossiers/"),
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

test("S04 / Dossiers: held cases first, each account masked, filtered by state and paged by the API's cursor", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioSupportCases: "example=web-cases-queue" });
  await page.goto("/litiges/dossiers");
  await expect(title(page)).toHaveText("Dossiers d’assistance");
  await expect(page.getByText("Les dossiers qui suspendent un retrait d’abord, puis les plus anciens.")).toBeVisible();
  const sections = page.getByRole("navigation", { name: "Rubriques de Litiges" });
  await expect(sections.getByRole("link", { name: "Dossiers" })).toHaveAttribute("aria-current", "page");
  await expect(sections.getByRole("link", { name: "Comptes acheteurs" })).toHaveAttribute("href", "/litiges");
  await expect(page.getByRole("link", { name: "Litiges" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 11:30$/u)).toBeVisible();
  await expect(page.getByText("Accès Administration", { exact: true })).toBeVisible();
  // The first page, unfiltered: nothing in the query.
  const [listed] = await sent("/v1/studio/support-cases");
  expect(listed).toMatchObject({ path: "/v1/studio/support-cases", bearer: TOKEN });
  // A card per case: its reference beside "Retrait suspendu" or its state, then what F09 draws.
  await expect(queue(page).getByRole("listitem")).toHaveText([
    /^C2XL-9PDF\s*Retrait suspendu\s*Problème au retrait\s*A8HV-2NZE.*\+226\s••\s••\s••\s02\s*Numéro masqué, se terminant par 02\s*Écranor 43EX1 · 43 pouces\s*État\s*Pris en charge\s*Pris en charge par\s*Ben\s*Ouvert\s*3\s+décembre à 11:10\s*Mis à jour\s*3\s+décembre à 11:30\s*Ouvrir le dossier$/su,
    /^P7KC-4RNW\s*Recours en cours\s*Problème après l’achat\s*M5QD-8XTA.*Télésahel 32TS · 32 pouces\s*État\s*Recours en cours\s*Pris en charge par\s*Ben/su,
    /^D9PL-2KXM\s*Pris en charge\s*Demande de suppression\s*W2HN-6PLC.*Compte de l’acheteur\s*État\s*Pris en charge\s*Pris en charge par\s*Un membre de l’équipe\s*Ouvert\s*2\s+décembre à 15\sh\s*Mis à jour\s*2\s+décembre à 15:20/su,
    /^R5JB-7TQS\s*À prendre en charge\s*Numéro perdu ou réattribué\s*B3KD-5RWU.*Compte de l’acheteur\s*État\s*À prendre en charge\s*Pris en charge par\s*Personne\s*Ouvert\s*3\s+décembre à 9\sh/su,
  ]);
  // Only the held case says so, in words and by its card's forest edge.
  await expect(queue(page).getByText("Retrait suspendu")).toHaveCount(1);
  await expect(caseCard(page, "C2XL-9PDF")).toHaveCSS("border-left-width", "3px");
  await expect(caseCard(page, "R5JB-7TQS")).toHaveCSS("border-left-width", "1px");
  await expect(queue(page).getByText("Numéro masqué, se terminant par 02")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Ouvrir le dossier C2XL-9PDF" })).toHaveAttribute(
    "href",
    "/litiges/dossiers/cas_debby_a",
  );
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-dossiers");

  // The next page: the API's cursor, opaque to Studio.
  await mock(context, { listStudioSupportCases: "example=web-cases-last" });
  await page.getByRole("navigation", { name: "Pages de la file" }).getByRole("link", { name: "Page suivante" }).click();
  await expect(page).toHaveURL(`${BASE}/litiges/dossiers?curseur=page-2`);
  await expect(queue(page).getByRole("listitem")).toHaveText([/^Q3VB-5HJE.*Autre demande.*K7MW-3QAD/su]);
  const paged = (await sent("/v1/studio/support-cases")).at(-1);
  expect(queryOf(paged?.path ?? "")).toEqual({ cursor: "page-2" });
  await expect(page.getByRole("link", { name: "Page suivante" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute("href", "/litiges/dossiers");

  // Filtered by state: the filter goes to the API, and a case's link carries it back.
  await mock(context, { listStudioSupportCases: "example=web-cases-appealed" });
  await page
    .getByRole("navigation", { name: "Filtrer par état" })
    .getByRole("link", { name: "Recours en cours" })
    .click();
  await expect(page).toHaveURL(`${BASE}/litiges/dossiers?etat=appealed`);
  await expect(
    page.getByRole("navigation", { name: "Filtrer par état" }).getByRole("link", { name: "Recours en cours" }),
  ).toHaveAttribute("aria-current", "page");
  const filtered = queue(page, "Dossiers d’assistance filtrés");
  await expect(filtered.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Ouvrir le dossier P7KC-4RNW" })).toHaveAttribute(
    "href",
    "/litiges/dossiers/cas_m5qd_purchase?etat=appealed",
  );
  expect(queryOf((await sent("/v1/studio/support-cases")).at(-1)?.path ?? "")).toEqual({ state: "appealed" });
});

test("S04 / Dossiers / vide and aucun résultat: no case to handle, none for these filters, or the service down", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioSupportCases: "example=empty" });
  await page.goto("/litiges/dossiers");
  const empty = page.getByRole("region", { name: "Aucun dossier à traiter" });
  await expect(empty).toContainText("Aucun dossier n’attend d’action pour le moment.");
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 11:30$/u)).toBeVisible();
  // The order the queue follows says nothing of an empty one (F10, F11).
  await expect(page.getByText("Les dossiers qui suspendent un retrait d’abord")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S04-dossiers-vide");

  await page.goto("/litiges/dossiers?etat=resolved&objet=deletion_request");
  const none = page.getByRole("region", { name: "Aucun résultat pour ces filtres" });
  await expect(none).toContainText("Aucun dossier ne correspond à ces filtres.");
  await expect(none.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/litiges/dossiers");
  expect(queryOf((await sent("/v1/studio/support-cases")).at(-1)?.path ?? "")).toEqual({
    state: "resolved",
    kind: "deletion_request",
  });
  await expect(
    page.getByRole("navigation", { name: "Filtrer par objet" }).getByRole("link", { name: "Demande de suppression" }),
  ).toHaveAttribute("aria-current", "page");
  await accessible(page);
  await shoot(page, "S04-dossiers-aucun-resultat");

  // A filter Studio doesn't know is no filter, and never reaches the API.
  await page.goto("/litiges/dossiers?etat=archive&objet=%3Cscript%3E");
  await expect(page.getByRole("region", { name: "Aucun dossier à traiter" })).toBeVisible();
  expect(queryOf((await sent("/v1/studio/support-cases")).at(-1)?.path ?? "")).toEqual({});

  await mock(context, { listStudioSupportCases: "code=502" });
  await page.goto("/litiges/dossiers?etat=open");
  const down = page.getByRole("alert").filter({ hasText: "Dossiers indisponibles" });
  await expect(down).toBeVisible();
  await expect(down.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/litiges/dossiers?etat=open");
});

test("S04 / Dossier: a held case, its account masked, its evidence signed for this operator, its internal notes marked", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-held" });
  await page.goto("/litiges/dossiers/cas_debby_a?etat=in_review");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  await expect(page.getByText("Problème au retrait · Pris en charge", { exact: true })).toBeVisible();
  await expect(page.locator(".page-head > .badge")).toHaveText("Retrait suspendu");
  await expect(page.getByRole("region", { name: "Retrait suspendu pendant l’examen" })).toContainText(
    "La remise reste suspendue pendant l’examen.",
  );
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 11:30$/u)).toBeVisible();
  expect((await sent(DEBBY)).map((r) => r.bearer)).toEqual([TOKEN]);

  const account = page.getByRole("region", { name: "Compte", exact: true });
  await expect(account).toContainText(/A8HV-2NZE.*\+226\s••\s••\s••\s02/su);
  await expect(account.getByRole("button", { name: "Copier la référence A8HV-2NZE" })).toBeVisible();
  await expect(account.getByRole("region", { name: "Compte masqué" })).toContainText(
    "Le compte reste masqué. Pour l’ouvrir, recherchez-le dans Comptes acheteurs",
  );
  const subject = page.getByRole("region", { name: "Objet du dossier" });
  await expect(subject).toContainText(/Produit\s*Écranor 43EX1 · 43 pouces/u);
  await expect(subject).toContainText(/Boutique\s*Wend Électronique · Pissy/u);
  await expect(subject).toContainText(/Réservation\s*W4RT-6MHC/u);
  await expect(subject).toContainText(/État de la réservation\s*À retirer/u);
  await expect(subject).toContainText(/État de l’achat\s*À remettre/u);
  await expect(subject).toContainText(/Total convenu\s*160\s000\sF\sCFA/u);
  await expect(subject).toContainText(/Reste à payer au retrait\s*160\s000\sF\sCFA/u);
  await expect(subject).toContainText(/Échéance\s*3\s+décembre à 17\s+h, suspendue pendant l’examen/u);
  await expect(page.getByRole("region", { name: "Déclaration" })).toContainText(
    "Le produit présenté ne correspond pas à l’offre. Je n’ai pas accepté la remise.",
  );

  // The photo opens apart, with no referrer, through a link signed for this operator (T14).
  const evidence = page.getByRole("link", { name: "Photo 1, s’ouvre dans un nouvel onglet" });
  await expect(evidence).toHaveAttribute(
    "href",
    "https://storage.example.invalid/object/sign/private/cases/upl_case_debby_1?token=mock",
  );
  await expect(evidence).toHaveAttribute("target", "_blank");
  await expect(evidence).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByText(/^Lien valable jusqu’au 3\s+décembre à 12:30$/u)).toBeVisible();

  const history = page.getByRole("region", { name: "Historique" }).getByRole("listitem");
  await expect(history).toHaveCount(5);
  await expect(history.nth(0)).toContainText(/Dossier ouvert.*Par l’acheteur/su);
  await expect(history.nth(1)).toContainText(/Preuve ajoutée.*1 photo/su);
  await expect(history.nth(2)).toContainText(/Pris en charge.*Par Ben/su);
  await expect(history.nth(3)).toContainText(
    /Message à l’acheteur.*Par Ben.*Visible par l’acheteur.*demandé des précisions/su,
  );
  await expect(history.nth(4)).toContainText(/Note interne.*Par Ben.*Jamais lue par l’acheteur.*Boutique appelée/su);
  // Each step a heading of its own; what the buyer reads and never reads told in words, not by the box.
  await expect(history.getByRole("heading", { level: 3 })).toHaveText([
    "Dossier ouvert",
    "Preuve ajoutée",
    "Pris en charge",
    "Message à l’acheteur",
    "Note interne",
  ]);
  await expect(history.getByText("Visible par l’acheteur", { exact: true })).toHaveCount(1);
  await expect(history.nth(4)).toHaveClass("internal");

  // An admin on a held case in review: the two outcomes its hold allows, a message, a note; no take.
  await expect(page.getByRole("button", { name: "Prendre en charge" })).toHaveCount(0);
  const outcomes = page.getByRole("group", { name: "Issue" }).getByRole("radio");
  await expect(outcomes).toHaveCount(2);
  await expect(page.getByRole("radio", { name: /^Lever le blocage/u })).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Annuler la réservation/u })).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Clore le dossier/u })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Ce que lira l’acheteur" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Écrire à l’acheteur" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Note interne", level: 2 })).toBeVisible();
  await expect(page.getByText("Seul un administrateur peut décider de ce dossier.")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/litiges/dossiers?etat=in_review",
  );
  await noWholeNumber(page);
  await confirmedBy(page, page.getByRole("button", { name: "Résoudre le dossier", exact: true }));
  await accessible(page);
  await shoot(page, "S04-dossier");
});

test("S04 / Dossier: a note goes with the case's version and its own key, and the buyer never reads it", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-noted",
  });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  const note = page.getByRole("textbox", { name: "Note", exact: true });
  await expect(note).toHaveAccessibleDescription(/Visible de l’équipe seulement, jamais de l’acheteur\./u);
  // Nothing typed: said beside the field, nothing sent.
  await page.getByRole("button", { name: "Ajouter la note" }).click();
  await expect(page.getByText("Saisissez le texte.")).toBeVisible();
  await expect(note).toBeFocused();
  await expect(note).toHaveAttribute("aria-invalid", "true");
  expect(await sent(`${DEBBY}/actions`, "POST")).toEqual([]);

  await note.fill(ADDED_NOTE);
  await page.getByRole("button", { name: "Ajouter la note" }).click();
  await expect(result(page)).toHaveText("Note ajoutée");
  await expect(result(page)).toBeFocused();
  await expect(note).toHaveValue("");
  const [posted] = await sent(`${DEBBY}/actions`, "POST");
  expect(posted).toMatchObject({ bearer: TOKEN, ifMatch: '"5"', body: { action: "note", text: ADDED_NOTE } });
  expect(posted?.idempotencyKey).toMatch(UUID);
  // The case read again shows the note, marked as never the buyer's.
  const history = page.getByRole("region", { name: "Historique" }).getByRole("listitem");
  await expect(history).toHaveCount(6);
  await expect(history.nth(5)).toContainText(/Note interne.*Jamais lue par l’acheteur.*Rappeler la boutique/su);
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
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  const press = () => pressAndWait(page, "Envoyer le message");
  await message.fill(MESSAGE);
  await press();
  await expect(result(page)).toHaveText("Action peut-être faite");
  await expect(result(page)).toBeFocused();
  await expect(
    page.getByText(
      "Le service n’a pas répondu. L’action a peut-être été faite : réessayer sans rien changer la reprend, sans la refaire.",
    ),
  ).toBeVisible();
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
  await expect(page.getByRole("region", { name: "Historique" }).getByRole("listitem")).toHaveCount(6);
  await accessible(page);
  await shoot(page, "S04-dossier-a-change", ["390", "1280"]);

  // Sent again on the version read: a new key, since the attempts in doubt were answered.
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-messaged",
  });
  await press();
  await expect(result(page)).toHaveText("Message envoyé");
  await expect(message).toHaveValue("");
  const all = await sent(`${DEBBY}/actions`, "POST");
  expect(all).toHaveLength(4);
  expect(all[3]?.ifMatch).toBe('"6"');
  expect(all[3]?.idempotencyKey).toMatch(UUID);
  expect(all[3]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});

test("S04 / Dossier / résolu: an admin resolves a held case with an outcome its hold allows, what the buyer reads and the reason", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held-resolved",
    resolveStudioSupportCase: "example=web-case-decided",
  });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  const submit = page.getByRole("button", { name: "Résoudre le dossier" });
  // Nothing chosen or typed: each said beside its field, focus on the first, nothing sent.
  await submit.click();
  await expect(page.getByText("Choisissez l’issue.")).toBeVisible();
  await expect(page.getByText("Indiquez ce que lira l’acheteur.")).toBeVisible();
  await expect(page.getByText("Indiquez le motif interne.")).toBeVisible();
  await expect(page.locator("#outcome-legend")).toBeFocused();
  expect(await sent(`${DEBBY}/resolution`, "POST")).toEqual([]);

  await page.getByRole("radio", { name: /^Annuler la réservation/u }).check();
  await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill(DECIDED);
  await page.getByRole("textbox", { name: "Motif interne" }).fill(DECISION_REASON);
  await submit.click();
  await expect(result(page)).toHaveText("Dossier résolu");
  await expect(result(page)).toBeFocused();
  const [decided] = await sent(`${DEBBY}/resolution`, "POST");
  expect(decided).toMatchObject({
    bearer: TOKEN,
    ifMatch: '"5"',
    body: { action: "resolve", outcome: "reservation_cancelled", message: DECIDED, reason: DECISION_REASON },
  });
  expect(decided?.idempotencyKey).toMatch(UUID);

  // The case read again: resolved, the hold released, the decision recorded with its money.
  await expect(page.getByText("Problème au retrait · Résolu", { exact: true })).toBeVisible();
  await expect(page.getByText("Retrait suspendu pendant l’examen")).toHaveCount(0);
  const decision = page.getByRole("region", { name: "Décision", exact: true });
  await expect(decision.locator(".badge")).toHaveText("Réservation annulée");
  await expect(decision).toContainText(`Ce que lit l’acheteur${DECIDED}`);
  await expect(decision).toContainText(`Motif interne${DECISION_REASON}`);
  await expect(decision).toContainText(/Payé en ligne\s*0\sF\sCFA/u);
  await expect(decision).toContainText(/À rembourser\s*0\sF\sCFA/u);
  await expect(decision).toContainText(/Décidé par Ben · 3\s+décembre à 12:30/u);
  const subject = page.getByRole("region", { name: "Objet du dossier" });
  await expect(subject).toContainText(/État de la réservation\s*Close par un dossier/u);
  await expect(subject).toContainText(/État de l’achat\s*Annulée/u);
  // Its deadline went with the reservation.
  await expect(subject).not.toContainText("Échéance");
  // The decision's words are the buyer's to read; its reason, the team's alone.
  await expect(
    page.getByRole("region", { name: "Historique" }).getByRole("listitem").filter({ hasText: "Dossier résolu" }),
  ).toContainText("Visible par l’acheteur");
  // Nothing left to decide or to write to the buyer; a note still.
  await expect(page.getByRole("heading", { name: "Résoudre le dossier" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Écrire à l’acheteur" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ajouter la note" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S04-dossier-resolu");
});

test("S04 / Dossier: an outcome the case no longer allows, and a decision the API refuses", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    resolveStudioSupportCase: "example=web-case-outcome-refused",
  });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  await page.getByRole("radio", { name: /^Lever le blocage/u }).check();
  await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill("La remise peut reprendre.");
  await page.getByRole("textbox", { name: "Motif interne" }).fill("Le bon modèle est revenu en rayon.");
  await page.getByRole("button", { name: "Résoudre le dossier" }).click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(
    page.getByText("Cette issue ne correspond plus au dossier. Il a été relu : choisissez de nouveau."),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Ce que lira l’acheteur" })).toHaveValue("La remise peut reprendre.");
  await expect(page.getByRole("textbox", { name: "Motif interne" })).toHaveValue("Le bon modèle est revenu en rayon.");
  expect(await sent(DEBBY)).toHaveLength(2);

  // The operator's roles changed since the page's read: the API refuses, and says so (T6).
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    resolveStudioSupportCase: "example=web-case-decision-forbidden",
  });
  await page.getByRole("button", { name: "Résoudre le dossier" }).click();
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Référence req_web_case_forbidden")).toBeVisible();
  // The refusal ends the steps: the page's read no longer says what this operator may do, so no form
  // is offered again until the case is read again.
  await expect(page.getByRole("button", { name: "Résoudre le dossier" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Envoyer le message" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ajouter la note" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  // The record stays; one way back, in the forms' place (F20).
  await expect(page.getByRole("region", { name: "Compte", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute("href", "/litiges/dossiers");
  await accessible(page);
  await shoot(page, "S04-dossier-action-refusee", ["390", "1280"]);
  // Read again, the forms come back.
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(page.getByRole("button", { name: "Ajouter la note" })).toBeVisible();
});

test("S04 / Dossier: a case gone between the read and the press ends the steps, and leads back to the queue", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-update-gone",
  });
  await page.goto("/litiges/dossiers/cas_debby_a?etat=in_review");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  await page.getByRole("textbox", { name: "Note", exact: true }).fill(ADDED_NOTE);
  await page.getByRole("button", { name: "Ajouter la note" }).click();
  await expect(result(page)).toHaveText("Dossier introuvable");
  await expect(result(page)).toBeFocused();
  const panel = page.getByRole("alert").filter({ has: result(page) });
  await expect(panel.getByText("Ce dossier est introuvable. Revenez à la file des dossiers.")).toBeVisible();
  // The case gone takes its record with it: no account, product or amount stays (F21; T7).
  await expect(title(page)).toHaveText("Dossier d’assistance");
  await expect(page.getByText("C2XL-9PDF", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Compte", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Objet du dossier" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Historique" })).toHaveCount(0);
  await expect(page.getByText("Retrait suspendu", { exact: false })).toHaveCount(0);
  // Back to the queue as it was opened from, its filter kept.
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/litiges/dossiers?etat=in_review",
  );
  // No earlier step is in doubt, so none is said.
  await expect(page.getByText("Un envoi précédent est resté sans réponse", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ajouter la note" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Envoyer le message" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Résoudre le dossier" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await sent(`${DEBBY}/actions`, "POST")).toHaveLength(1);
  await accessible(page);
  await shoot(page, "S04-dossier-introuvable-action", ["390", "1280"]);
});

test("S04 / Dossier: a step that ends the others says another step may have been made", async ({ page, context }) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-held", updateStudioSupportCase: "code=502" });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill(MESSAGE);
  await pressAndWait(page, "Envoyer le message");
  await expect(result(page)).toHaveText("Action peut-être faite");
  // The message got no answer; the decision is then refused for the operator's roles: the forms go,
  // and the panel says the message may have been sent, since reading the page again forgets it.
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    resolveStudioSupportCase: "example=web-case-decision-forbidden",
  });
  await page.getByRole("radio", { name: /^Annuler la réservation/u }).check();
  await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill(DECIDED);
  await page.getByRole("textbox", { name: "Motif interne" }).fill(DECISION_REASON);
  await page.getByRole("button", { name: "Résoudre le dossier" }).click();
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
  ).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);

  // The same with a case gone.
  await mock(context, { getStudioSupportCase: "example=web-case-held", updateStudioSupportCase: "code=502" });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill(MESSAGE);
  await pressAndWait(page, "Envoyer le message");
  await expect(result(page)).toHaveText("Action peut-être faite");
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-update-gone",
  });
  await page.getByRole("textbox", { name: "Note", exact: true }).fill(ADDED_NOTE);
  await page.getByRole("button", { name: "Ajouter la note" }).click();
  await expect(result(page)).toHaveText("Dossier introuvable");
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
  ).toBeVisible();
  await accessible(page);
});

test("S04 / Dossier / support: support takes, notes and writes, and reads that the decision is an admin's", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "example=web-support", getStudioSupportCase: "example=web-case-held" });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  await expect(page.getByRole("region", { name: "Décision réservée à l’Administration" })).toContainText(
    "Seul un administrateur peut décider de ce dossier.",
  );
  await expect(page.getByText("à la confirmation", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Résoudre le dossier" })).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Envoyer le message" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ajouter la note" })).toBeVisible();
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
  await page.goto("/litiges/dossiers/cas_ben_recovery");
  await expect(title(page)).toHaveText("Dossier R5JB-7TQS");
  await expect(page.getByText("Numéro perdu ou réattribué · À prendre en charge", { exact: true })).toBeVisible();
  await expect(page.getByText("Ce dossier concerne le compte, sans réservation ni achat.")).toBeVisible();
  await expect(page.getByText("Aucune preuve jointe.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Historique" }).getByRole("listitem")).toContainText(
    /Dossier ouvert.*Par Ben.*Numéro déclaré perdu/su,
  );
  await expect(page.getByRole("heading", { name: "Écrire à l’acheteur" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Issue" }).getByRole("radio")).toHaveCount(1);
  await expect(page.getByRole("radio", { name: /^Clore le dossier/u })).toBeVisible();
  const conclusion = page.getByRole("textbox", { name: "Conclusion du dossier" });
  await expect(conclusion).toHaveAccessibleDescription(/L’acheteur ne lit pas ce dossier, ouvert par l’équipe\./u);
  await noWholeNumber(page);
  await accessible(page);
  await shoot(page, "S04-dossier-ouvert-par-l-equipe", ["390", "1280"]);

  await page.getByRole("button", { name: "Prendre en charge" }).click();
  await expect(result(page)).toHaveText("Dossier pris en charge");
  await expect(result(page)).toBeFocused();
  const [taken] = await sent(`${BEN}/actions`, "POST");
  expect(taken).toMatchObject({ bearer: TOKEN, ifMatch: '"1"', body: { action: "take" } });
  expect(taken?.idempotencyKey).toMatch(UUID);
  await expect(page.getByText("Numéro perdu ou réattribué · Pris en charge", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Prendre en charge" })).toHaveCount(0);
  // A step only Studio takes, with no operator named, is never the buyer's.
  await expect(page.getByRole("region", { name: "Historique" }).getByRole("listitem").nth(1)).toContainText(
    /Pris en charge.*Par un membre de l’équipe/su,
  );

  // Closed, its conclusion is the team's: no step says the buyer reads it.
  await mock(context, { getStudioSupportCase: "example=web-case-recovery-closed" });
  await page.reload();
  const steps = page.getByRole("region", { name: "Historique" }).getByRole("listitem");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(2)).toContainText(/Dossier résolu.*Compte sécurisé : les anciens accès sont fermés\./su);
  await expect(page.getByText("Visible par l’acheteur")).toHaveCount(0);
  await expect(page.getByText("Ce que lit l’acheteur")).toHaveCount(0);

  // Taken by someone else meanwhile: the step the state no longer allows, and the case read again.
  await resetSeen();
  await mock(context, {
    getStudioSupportCase: "example=web-case-recovery",
    updateStudioSupportCase: "example=web-case-state-conflict",
  });
  await page.goto("/litiges/dossiers/cas_ben_recovery");
  await expect(page.getByText("Numéro perdu ou réattribué · À prendre en charge", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Prendre en charge" }).click();
  await expect(result(page)).toHaveText("Action impossible");
  await expect(page.getByText("L’état du dossier ne permet plus cette action. Le dossier a été relu.")).toBeVisible();
  await expect(page.getByText("Numéro perdu ou réattribué · Pris en charge", { exact: true })).toBeVisible();
});

test("S04 / Dossier / recours: an admin answers the appeal, and the resolution stands", async ({ page, context }) => {
  await signedIn(context, {
    getStudioSupportCase: "example=web-case-appealed",
    resolveStudioSupportCase: "example=web-case-appeal-answered",
  });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  await expect(page.getByText("Problème au retrait · Recours en cours", { exact: true })).toBeVisible();
  const appeal = page.getByRole("region", { name: "Recours", exact: true });
  await expect(appeal).toContainText("Je souhaite que les différences avec l’offre soient réexaminées.");
  await expect(appeal).toContainText(/Envoyé le 3\s+décembre à 13\s+h/u);
  await expect(appeal.getByRole("region", { name: "Recours en cours" })).toContainText(
    "En attente de la réponse d’un administrateur.",
  );
  await expect(page.getByRole("region", { name: "Décision" })).toContainText(/Réservation annulée/u);
  // An appealed case may be taken, and written to; its decision is the appeal's answer.
  await expect(page.getByRole("button", { name: "Prendre en charge" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Envoyer le message" })).toBeVisible();
  await expect(
    page.getByText("La décision reste en place et rien n’est défait : notez dans la réponse toute solution convenue."),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S04-dossier-recours");

  // Typed over two lines, and sent so: a browser posts the line break as two characters (src/form.ts).
  const answer = "Nous avons réexaminé ton dossier : la décision est maintenue.\nAucun paiement n’a été fait.";
  await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill(answer);
  await page.getByRole("textbox", { name: "Motif interne" }).fill("Aucun élément nouveau.");
  await page.getByRole("button", { name: "Répondre au recours" }).click();
  await expect(result(page)).toHaveText("Réponse envoyée");
  const [answered] = await sent(`${DEBBY}/resolution`, "POST");
  expect(answered).toMatchObject({
    ifMatch: '"7"',
    body: { action: "answer_appeal", message: answer, reason: "Aucun élément nouveau." },
  });
  expect(answered?.idempotencyKey).toMatch(UUID);
  await expect(page.getByText("Problème au retrait · Résolu", { exact: true })).toBeVisible();
  await expect(appeal).toContainText(/Réponse\s*Nous avons réexaminé ton dossier/u);
  await expect(appeal).toContainText(/Répondu le 3\s+décembre à 16\s+h/u);
  await expect(page.getByRole("heading", { name: "Répondre au recours" })).toHaveCount(0);
  // The answer is the buyer's to read, as the decision and the messages are; the appeal is the buyer's own.
  const steps = page.getByRole("region", { name: "Historique" }).getByRole("listitem");
  await expect(steps.filter({ hasText: "Recours répondu" })).toContainText("Visible par l’acheteur");
  await expect(steps.filter({ hasText: "Recours envoyé" })).not.toContainText("Visible par l’acheteur");
});

test("S04 / Dossier: a reservation that expired keeps when it did", async ({ page, context }) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-expired" });
  await page.goto("/litiges/dossiers/cas_debby_a");
  const subject = page.getByRole("region", { name: "Objet du dossier" });
  await expect(subject).toContainText(/État de la réservation\s*Expirée/u);
  await expect(subject).toContainText(/Échéance\s*3\s+décembre à 17\s+h$/u);
  await expect(page.getByText(/suspendue pendant l’examen/u)).toHaveCount(0);
});

test("S04 / Dossier introuvable, a case address Studio refuses before asking, and the service down", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-missing" });
  await page.goto("/litiges/dossiers/cas_someone_else?objet=other");
  await expect(title(page)).toHaveText("Dossier d’assistance");
  const missing = page.getByRole("region", { name: "Dossier introuvable" });
  await expect(missing).toContainText("Ce dossier est introuvable. Revenez à la file des dossiers.");
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/litiges/dossiers?objet=other",
  );
  await accessible(page);

  // An id the contract can't name never reaches the API.
  await resetSeen();
  await page.goto(`/litiges/dossiers/${"x".repeat(65)}`);
  await expect(missing).toBeVisible();
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/support-cases"))).toEqual([]);

  await mock(context, { getStudioSupportCase: "code=502" });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier d’assistance");
  await expect(
    page.getByRole("alert", { name: "Dossier indisponible" }).getByRole("link", { name: "Réessayer" }),
  ).toHaveAttribute("href", "/litiges/dossiers/cas_debby_a");
});

test("S04 / Dossier: a refusal after an action that got no answer says it may have been made, never that nothing changed", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioSupportCase: "example=web-case-held", updateStudioSupportCase: "code=502" });
  await page.goto("/litiges/dossiers/cas_debby_a");
  await expect(title(page)).toHaveText("Dossier C2XL-9PDF");
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  await message.fill(MESSAGE);
  await pressAndWait(page, "Envoyer le message");
  await expect(result(page)).toHaveText("Action peut-être faite");
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "code=422, example=INVALID_REQUEST",
  });
  await message.fill(`${MESSAGE} Merci.`);
  await pressAndWait(page, "Envoyer le message");
  await expect(result(page)).toHaveText("Action non faite");
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const tries = await sent(`${DEBBY}/actions`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});
