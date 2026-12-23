// S03's verification against the contract's mock (studio §7.1, §7.2, §12 FS-03, §14.1, §15; spec §18,
// §19, §32; T6, T7, T13, T14, T54): the list of shops' files, which opens on those that wait for
// Studio, filtered by state and paged by the API's cursor, with its two empty states, and the way back
// to it as it was left; a shop's file as Studio reads it, its phone masked, its photos and documents
// closed until they're asked for; a document read with a reason, through a short-lived link that is in
// that link alone and leaves the page when it runs out or is closed; and Studio's four answers, each on
// its own row of "Actions": information asked, an approval, a restriction and a refusal, the last three
// checked before they're sent, with what Studio's server sent the API: the body, If-Match with the
// version the page read, and the Idempotency-Key kept across a retry. Then no answer, a file changed or
// decided meanwhile, and a refusal.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  mock,
  notTaken,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
/** "Dernière actualisation · 8 décembre à 23:25": the mock's Date header is the real clock, so on
 * the hour it reads "9 décembre à 0 h" (FQ29). */
const REFRESHED = /^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u;
const FILES = "/v1/studio/verifications";
const AWA = "/boutiques/ver_maison_awa";
const READ = `${FILES}/ver_maison_awa`;
const DECISIONS = `${READ}/decisions`;
/** The contract's example link (createDocumentReadUrl's `url`). */
const READ_URL = "https://storage.example.invalid/object/sign/private/doc_comptoir_issa_1?token=mock";
const SIGNED = "storage.example.invalid/object/sign";
const EARLIER = "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.";
const NOTE = "Pièces et adresse conformes.";
const RESTRICTED = "Stock à vérifier avant publication.";
const REJECTED = "L’adresse de retrait et la façade n’ont pas pu être vérifiées.";
const ASKED = "Veuillez remplacer la photo de façade illisible et confirmer l’adresse de retrait.";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const asked = async () =>
  (await sent(FILES)).map((r) => Object.fromEntries(new URLSearchParams(r.path.split("?")[1] ?? "")));
const rows = (page: Page, name = "Boutiques à examiner") =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const filters = (page: Page) => page.getByRole("form", { name: "Filtrer la liste" });
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const decision = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });
/** The line that opens an action's form, and the form it opens. */
const row = (page: Page, name: RegExp): Locator => actions(page).locator("summary").filter({ hasText: name });
const ASK = /^Demander des informations$/u;
const APPROVE = /^Approuver$/u;
const RESTRICT = /^Approuver avec une restriction$/u;
const REJECT = /^Refuser$/u;
const form = (page: Page): Locator => actions(page).locator("details[open]");
const box = (page: Page, name: string): Locator => form(page).getByRole("checkbox", { name, exact: true });
const result = (page: Page) => page.locator("#result-title");
const check = (page: Page) => page.getByRole("heading", { name: "Vérifiez avant de confirmer" });
/** What the check says: each fact, its label and its value. */
const checked = (page: Page) => form(page).locator(".facts > div");
const note = (page: Page) => form(page).getByRole("textbox", { name: "Note interne", exact: true });
const reason = (page: Page) => form(page).getByRole("textbox", { name: "Motif lu par la boutique" });
const message = (page: Page) => form(page).getByRole("textbox", { name: "Message lu par la boutique" });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

/** The mock's answers from now on: the shop's file as read, then a decision's or a document's. */
const answers = (context: BrowserContext, example: string, others: Readonly<Record<string, string>> = {}) =>
  mock(context, { getStudioVerification: `example=${example}`, ...others });

async function openFile(page: Page, context: BrowserContext, example = "web-awa"): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await answers(context, example);
  await resetSeen();
  await page.goto(AWA);
  await expect(title(page)).toHaveText("Maison Awa");
}

/** Asks to check the open form, and waits for the check. */
async function toCheck(page: Page): Promise<void> {
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(check(page)).toBeFocused();
}

/** Presses a button and waits for Studio's server to answer the step. */
async function press(page: Page, name: string): Promise<void> {
  const answered = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === AWA);
  await form(page).getByRole("button", { name, exact: true }).click();
  await answered;
}

/** Writes a refusal and has it checked. */
async function refuse(page: Page, words: string): Promise<void> {
  await row(page, REJECT).click();
  await reason(page).fill(words);
  await toCheck(page);
}

/** No run of eight digits or more, with or without spaces between them, anywhere in the page: the
 * business phone shows only its last two digits (T13). */
async function noFullPhone(page: Page): Promise<void> {
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/(?:\d[\s.\u00a0\u202f-]?){8,}/u);
}

test("S03 / Boutiques opens on the shops that wait for Studio: a row each, with one way in (F35)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto("/boutiques");
  await expect(title(page)).toHaveText("Boutiques");
  await standsIn(page, "Boutiques", null);
  await expect(page.getByText("Les dossiers de vérification envoyés par les boutiques.")).toBeVisible();
  await expect(page.getByText(REFRESHED)).toBeVisible();
  expect(await asked()).toEqual([{ status: "submitted" }]);
  expect((await sent(FILES)).at(-1)?.bearer).toBe("mock-access-token-studio");
  await expect(page.getByRole("columnheader")).toHaveText(["Boutique", "État", "Pièces", "Reçu", "Action"]);
  await expect(rows(page)).toHaveText([
    /^Comptoir Issa\s*À examiner\s*1\s*1er\s+décembre à 10:05\s*Examiner le dossier ver_comptoir_issa, Comptoir Issa$/u,
  ]);
  await expect(rows(page).getByRole("link")).toHaveAttribute("href", "/boutiques/ver_comptoir_issa");
  await expect(filters(page).getByRole("combobox", { name: "État" }).getByRole("option")).toHaveText([
    "À examiner",
    "Informations demandées",
    "Vérifiée",
    "Restreinte",
    "Refusée",
    "Dossier incomplet",
    "Tous les états",
  ]);
  // Nothing chosen: nothing to clear.
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S03-file");
});

test("a state goes to the API, a row carries it, pages follow the cursor, and the way back returns to the list as it was", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioVerifications: "example=web-queue", getStudioVerification: "example=web-awa" });
  await page.goto("/boutiques");
  await filters(page).getByRole("combobox", { name: "État" }).selectOption({ label: "Tous les états" });
  // A choice changes nothing until "Afficher".
  await expect(page).toHaveURL(`${BASE}/boutiques`);
  await filters(page).getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/boutiques?statut=tous`);
  expect((await asked()).at(-1)).toEqual({});
  // What doesn't wait for Studio is read, not examined.
  const listed = rows(page, "Boutiques filtrées");
  await expect(listed).toHaveText([
    /^Boutique Issa\s*Informations demandées\s*0\s*30\s+novembre à 16\s+h\s*Voir le dossier/u,
    /^Comptoir Issa\s*À examiner\s*1\s*1er\s+décembre à 10:05\s*Examiner/u,
    /^Maison Awa\s*2 boutiques\s*À examiner\s*2\s*2\s+décembre à 08:05\s*Examiner/u,
    /^Wend Électronique\s*Dossier incomplet\s*0\s*Pas encore envoyé\s*Voir le dossier/u,
  ]);
  await accessible(page);
  await shoot(page, "S03-file-tous-les-etats", ["1280", "390", "320"]);

  await page.getByRole("link", { name: "Page suivante" }).click();
  await expect(page).toHaveURL(`${BASE}/boutiques?statut=tous&curseur=page-2`);
  expect((await asked()).at(-1)).toEqual({ cursor: "page-2" });
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute("href", "/boutiques?statut=tous");
  await listed.nth(2).getByRole("link").click();
  await expect(title(page)).toHaveText("Maison Awa");
  await standsIn(page, "Boutiques", { back: "Boutiques" });
  await wayBack(page).click();
  await expect(title(page)).toHaveText("Boutiques");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ statut: "tous", curseur: "page-2" });
  await filters(page).getByRole("link", { name: "Effacer les filtres" }).click();
  await expect(page).toHaveURL(`${BASE}/boutiques`);
  expect((await asked()).at(-1)).toEqual({ status: "submitted" });
});

test("nothing to examine and nothing for this state are told apart (spec §22); a page emptied since leads to the first", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioVerifications: "example=empty" });
  await page.goto("/boutiques");
  const empty = page.getByRole("region", { name: "Aucune boutique à examiner" });
  await expect(empty).toContainText("Un dossier apparaît ici dès qu’une boutique l’envoie.");
  await expect(page.getByText(REFRESHED)).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S03-file-vide", ["1280", "390"]);
  await page.goto("/boutiques?statut=needs_information");
  const none = page.getByRole("region", { name: "Aucun résultat pour ces filtres" });
  await expect(none).toContainText("Modifiez ou effacez les filtres.");
  await expect(none.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/boutiques");
  await accessible(page);
  await shoot(page, "S03-file-filtree");
  await resetSeen();
  await page.goto("/boutiques?statut=rejected&curseur=page-2");
  await expect(page).toHaveURL(`${BASE}/boutiques?statut=rejected`);
  expect(await asked()).toEqual([{ status: "rejected", cursor: "page-2" }, { status: "rejected" }]);
});

test("a role without shops is refused; a list the API doesn't answer says so, with a way to try again", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioOverview: "example=web-finance",
    listStudioVerifications: "code=403, example=FORBIDDEN",
  });
  await page.goto("/boutiques");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Cet écran demande le rôle Administration ou Support.")).toBeVisible();
  await expect(page.getByText("Votre rôle Finances ne permet pas d’ouvrir cet écran.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Boutiques" })).toHaveCount(0);
  await mock(context, { listStudioVerifications: "code=502" });
  await page.goto("/boutiques?statut=approved");
  const panel = page.getByRole("alert").filter({ hasText: "Boutiques indisponibles" });
  await expect(panel).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(panel.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/boutiques?statut=approved");
});

test("a shop's file: what it says of itself, each branch, what to check, then its history, with four answers (studio §7.2)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await standsIn(page, "Boutiques", { back: "Boutiques" });
  await expect(page.locator(".page-head")).toContainText(
    /À examiner\s*2 boutiques\s*Dossier reçu le 2\s+décembre à 08:05\s*Dernière actualisation · /u,
  );
  const info = page.getByRole("region", { name: "Informations de la boutique" }).locator(".facts > div");
  await expect(info).toHaveText([
    /^Nom commercial\s*Maison Awa$/u,
    /^Téléphone\s*\+226\s••\s••\s••\s27$/u,
    // A category the catalog no longer lists is named as unknown, never by its id.
    /^Catégories\s*Alimentation, Vêtements, Catégorie inconnue$/u,
    /^Inscription\s*28\s+novembre à 9\s+h$/u,
    // The Plans d'offre are checked apart from the shop (spec §18).
    /^Plans d’offre\s*Non évalués\s*À vérifier à part\s: identité de règlement, préparation opérationnelle et activation du service\.$/u,
    /^Note de la boutique\s*La façade a été repeinte/u,
  ]);
  const address = page.getByRole("region", { name: "Adresse et repère" });
  await expect(address.getByRole("heading", { level: 3 })).toHaveText([
    /^Maison Awa\s·\sGounghin$/u,
    /^Boutique Awa\s·\sPissy$/u,
  ]);
  await expect(address.locator(".facts > div")).toHaveText([
    /^Zone\s*Gounghin, Ouagadougou$/u,
    /^Adresse\s*Adresse fictive, Gounghin$/u,
    /^Repère\s*Repère fictif$/u,
    // Days in a row with the same hours are said once.
    /^Horaires\s*Lundi au jeudi\s·\s8\sh\s–\s19\sh\s*Vendredi\s·\s8\sh\s–\s12:30, 15\sh\s–\s19\sh\s*Samedi\s·\s8\sh\s–\s19\sh\s*Dimanche\s·\sFermé$/u,
    /^Zone\s*Pissy, Ouagadougou$/u,
    /^Adresse\s*Adresse fictive, Pissy$/u,
    /^Horaires\s*Aucun horaire indiqué$/u,
  ]);
  const checks = page.getByRole("region", { name: "Éléments à vérifier" });
  await expect(checks.locator(".checks > li")).toHaveText([
    /^Photo de la façade\s*Maison Awa\s·\sGounghin\s*Ouvrir la photo 1, Maison Awa\s·\sGounghin \(nouvelle fenêtre\)\s*Ouvrir la photo 2/u,
    /^Photo de la façade\s*Boutique Awa\s·\sPissy\s*Aucune photo envoyée$/u,
    /^Pièce d’identité\s*PDF\s·\s482\sko\s·\senvoyée le 1er\s+décembre à 09:50\s*Consulter la pièce/u,
    /^Justificatif de la boutique\s*Maison Awa\s·\sGounghin\s*Photo JPEG\s·\s1,5\sMo/u,
  ]);
  const photo = checks.getByRole("link", {
    name: /^Ouvrir la photo 1\s?, Maison Awa\s· Gounghin \(nouvelle fenêtre\)$/u,
  });
  await expect(photo).toHaveAttribute("target", "_blank");
  await expect(photo).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByRole("main").locator("img")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Historique" }).getByRole("listitem")).toHaveText([
    /^Dossier commencé\s*La boutique\s·\s28\s+novembre à 9\s+h$/u,
    /^Dossier envoyé\s*La boutique\s·\s1er\s+décembre à 10\s+h$/u,
    /^Informations demandées\s*Studio\s·\s1er\s+décembre à 15\s+h\s*Message lu par la boutique\s*Veuillez remplacer la photo de façade illisible\.$/u,
    /^Dossier envoyé\s*La boutique\s·\s2\s+décembre à 08:05$/u,
  ]);
  // Four answers, all closed: nothing is chosen for the operator.
  await expect(actions(page).locator("summary")).toHaveText([ASK, APPROVE, RESTRICT, REJECT]);
  await expect(form(page)).toHaveCount(0);
  await noFullPhone(page);
  expect(await page.content()).not.toContain(SIGNED);
  await accessible(page);
  await shoot(page, "S03-dossier");
});

test("a shop with one branch is named with it, and says nothing twice", async ({ page, context }) => {
  await signIn(context);
  await page.goto("/boutiques/ver_comptoir_issa");
  await expect(title(page)).toHaveText(/^Comptoir Issa\s· Patte d’Oie$/u);
  await expect(page.locator(".page-head")).not.toContainText("boutiques");
  await expect(page.getByRole("region", { name: "Adresse et repère" }).getByRole("heading", { level: 3 })).toHaveCount(
    0,
  );
  await noFullPhone(page);
  await shoot(page, "S03-dossier-une-boutique", ["1280", "390"]);
});

test("support reads the file and the documents' facts, with no document to open and no decision (spec §32)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioOverview: "example=web-support", getStudioVerification: "example=web-awa" });
  await page.goto(AWA);
  await expect(page.getByText("Seul un administrateur peut ouvrir les pièces.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Éléments à vérifier" })).toContainText(/Pièce d’identité\s*PDF/u);
  await expect(page.getByText("Consulter la pièce")).toHaveCount(0);
  await expect(decision(page)).toContainText("Seul un administrateur peut décider de ce dossier.");
  await expect(page.getByRole("main").locator("form, button, summary")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S03-dossier-support", ["1280", "390"]);
});

test("a file waiting for its shop, or already decided, says so in the actions' place", async ({ page, context }) => {
  await openFile(page, context, "web-awa-needs-information");
  await expect(decision(page)).toContainText(
    "La boutique doit d’abord compléter son dossier. Aucune décision n’est possible d’ici là.",
  );
  await expect(decision(page).locator(".facts > div")).toHaveText([
    /^Demande envoyée\s*2\s+décembre à 09:05$/u,
    /^Éléments demandés\s*Photo de la façade\s*Adresse de retrait$/u,
    /^Message lu par la boutique\s*Veuillez confirmer l’adresse de retrait\.$/u,
  ]);
  await expect(actions(page)).toHaveCount(0);
  await shoot(page, "S03-attente-de-la-boutique", ["1280", "390"]);
  await answers(context, "web-awa-approved");
  await page.reload();
  await expect(page.locator(".page-head .badge")).toHaveText("Vérifiée");
  await expect(decision(page).locator(".facts > div")).toHaveText([
    /^Décision\s*Boutique approuvée$/u,
    /^Décidée\s*2\s+décembre à 09:05$/u,
    /^Activités permises\s*Répondre aux recherches\s*Confirmer les Prix du Jour$/u,
  ]);
  await expect(page.getByRole("region", { name: "Informations de la boutique" })).toContainText(
    /Plans d’offre\s*En attente\s*À vérifier à part\s: activation du service\./u,
  );
  await expect(page.locator(".record-actions").locator("form, button, summary")).toHaveCount(0);
});

test("a file the API doesn't show answers as missing, with its list's place kept; one it can't read says so (T7)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioVerification: "code=404, example=NOT_FOUND" });
  await page.goto("/boutiques/ver_inconnu?statut=approved");
  await expect(title(page)).toHaveText("Dossier introuvable");
  await expect(page.getByText("Ce dossier n’existe pas ou n’est plus accessible.")).toBeVisible();
  await expect(wayBack(page)).toHaveAttribute("href", "/boutiques?statut=approved");
  await page.goto("/boutiques/..%2Foverview");
  await expect(title(page)).toHaveText("Dossier introuvable");
  await mock(context, { getStudioVerification: "code=502" });
  await page.goto(AWA);
  await expect(page.getByRole("alert").filter({ hasText: "Dossier indisponible" })).toContainText(
    "Le service ne répond pas. Aucune donnée n’est affichée.",
  );
});

// ---- The documents.

const documents = (page: Page) => page.getByRole("region", { name: "Éléments à vérifier" });
const pieceRow = (page: Page, name: string): Locator => documents(page).locator("summary").filter({ hasText: name });
const piece = (page: Page): Locator => documents(page).locator("details[open]");
const why = (page: Page) => piece(page).getByRole("textbox", { name: "Motif de la consultation" });
const prepare = (page: Page) => piece(page).getByRole("button", { name: "Préparer le lien" });
const linkOut = (page: Page) => page.getByRole("link", { name: "Ouvrir la pièce (nouvelle fenêtre)" });

test("a document opens only through a link asked with a reason, shown in that link alone, and closing it drops the link (F39, F40; T14)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await pieceRow(page, "Pièce d’identité").click();
  await expect(piece(page)).toContainText("Enregistré avec votre nom, la pièce et l’heure.");
  await prepare(page).click();
  await expect(piece(page).getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(why(page)).toBeFocused();
  expect(await sent("/v1/studio/documents/doc_awa_identite/read-urls")).toEqual([]);
  await accessible(page);
  await shoot(page, "S03-motif-d-ouverture");
  await why(page).fill("  Vérifier l’identité de la gérante.  ");
  await prepare(page).click();
  const ready = piece(page).getByRole("status");
  await expect(ready).toHaveText(/^Lien prêt\s: il fonctionne jusqu’au 2\s+décembre à 08:45\.$/u);
  await expect(ready).toBeFocused();
  await expect(linkOut(page)).toHaveAttribute("href", READ_URL);
  await expect(linkOut(page)).toHaveAttribute("target", "_blank");
  await expect(linkOut(page)).toHaveAttribute("rel", "noopener noreferrer");
  const [read] = await sent("/v1/studio/documents/doc_awa_identite/read-urls");
  expect(read?.method).toBe("POST");
  expect(read?.fields).toEqual({ reason: "Vérifier l’identité de la gérante." });
  expect(read?.idempotencyKey).toBeNull();
  expect(read?.bearer).toBe("mock-access-token-studio");
  // The URL is in its link alone: once in the page, never in the address bar or a cookie.
  const html = await page.content();
  expect(html.split(SIGNED).length - 1).toBe(1);
  expect(page.url()).not.toContain("storage.example");
  for (const cookie of await context.cookies()) {
    expect(decodeURIComponent(cookie.value)).not.toContain("storage.example");
  }
  await accessible(page);
  await shoot(page, "S03-document-protege");
  // Closed, or left for another document, the link is gone; asking again starts from the reason.
  await pieceRow(page, "Justificatif de la boutique").click();
  await expect(documents(page).locator("details[open]")).toHaveCount(1);
  await expect(page.locator(`a[href="${READ_URL}"]`)).toHaveCount(0);
  expect(await page.content()).not.toContain(SIGNED);
  await expect(why(page)).toHaveValue("");
  await pieceRow(page, "Pièce d’identité").click();
  await expect(linkOut(page)).toHaveCount(0);
  await expect(why(page)).toHaveValue("  Vérifier l’identité de la gérante.  ");
});

test("a link that runs out leaves the page, and a new one is asked with the reason kept (F41; T1)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await answers(context, "web-awa", { createDocumentReadUrl: "example=web-link-soon" });
  await pieceRow(page, "Pièce d’identité").click();
  await why(page).fill("Vérifier l’identité.");
  await prepare(page).click();
  await expect(linkOut(page)).toBeVisible();
  // Seven seconds on the API's clock, less the page's five-second margin, counted by the page itself.
  await expect(piece(page).getByRole("status")).toHaveText("Le lien a expiré.", { timeout: 5000 });
  await expect(linkOut(page)).toHaveCount(0);
  expect(await page.content()).not.toContain(SIGNED);
  await accessible(page);
  await shoot(page, "S03-lien-expire");
  await piece(page).getByRole("button", { name: "Demander un nouveau lien" }).click();
  await expect(why(page)).toHaveValue("Vérifier l’identité.");
  await expect(why(page)).toBeFocused();
});

test("a link that runs out beside a decision being written leaves the words and the focus where they are", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await answers(context, "web-awa", { createDocumentReadUrl: "example=web-link-soon" });
  await pieceRow(page, "Pièce d’identité").click();
  await why(page).fill("Vérifier l’identité.");
  await row(page, REJECT).click();
  await prepare(page).click();
  await expect(linkOut(page)).toBeVisible();
  await reason(page).fill("Adresse");
  await expect(piece(page).getByRole("status")).toHaveText("Le lien a expiré.", { timeout: 5000 });
  await expect(reason(page)).toBeFocused();
  await expect(reason(page)).toHaveValue("Adresse");
});

test("a document the API doesn't give shows no link: no answer, gone, refused, then a session that has ended", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await answers(context, "web-awa", { createDocumentReadUrl: "code=502" });
  await pieceRow(page, "Justificatif de la boutique").click();
  await why(page).fill("Contrôle de l’adresse.");
  await prepare(page).click();
  const problem = piece(page).getByRole("alert").filter({ hasText: "Lien non préparé" });
  await expect(problem).toContainText("Le service ne répond pas. Réessayez.");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(why(page)).toHaveValue("Contrôle de l’adresse.");
  await accessible(page);
  await answers(context, "web-awa", { createDocumentReadUrl: "code=403, example=FORBIDDEN" });
  await prepare(page).click();
  // An administrator holds the role, so the refusal isn't about roles: no link, only the reference.
  await expect(piece(page).getByRole("region", { name: "Le service a refusé cette action." })).toContainText(
    /Rôle actif · Administration\s*Référence req_/u,
  );
  // The decision beside it is still there to take.
  await expect(actions(page).locator("summary")).toHaveCount(4);
  await pieceRow(page, "Pièce d’identité").click();
  await answers(context, "web-awa", { createDocumentReadUrl: "code=404, example=NOT_FOUND" });
  await why(page).fill("Vérifier l’identité.");
  await prepare(page).click();
  await expect(piece(page).getByRole("alert")).toHaveText("Cette pièce n’est plus disponible.");
  expect(await page.content()).not.toContain(SIGNED);
  await pieceRow(page, "Justificatif de la boutique").click();
  await answers(context, "web-awa", { createDocumentReadUrl: "code=401, example=UNAUTHENTICATED" });
  await prepare(page).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
  await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toBeVisible();
  expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain("__Host-mb_session");
});

// ---- Studio's answers.

test("information is asked from its form: the items, and one message the shop reads (F53, F43)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await row(page, ASK).click();
  await expect(form(page)).toContainText("La boutique complète son dossier, puis le renvoie.");
  const items = form(page).getByRole("group", { name: "Éléments à compléter" }).getByRole("checkbox");
  await expect(items).toHaveCount(9);
  // What's missing is said at its field, and nothing is sent.
  await form(page).getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(form(page).getByText("Choisissez au moins un élément à compléter.")).toBeVisible();
  await expect(form(page).getByText("Écrivez le message, en 500 caractères au plus.")).toBeVisible();
  await expect(items.first()).toBeFocused();
  expect(await sent(DECISIONS)).toEqual([]);
  await box(page, "Photo de la façade").check();
  await box(page, "Adresse de retrait").check();
  await message(page).fill(ASKED);
  await accessible(page);
  await shoot(page, "S03-correction-demandee");
  await answers(context, "web-awa-after-asked", { decideVerification: "example=web-awa-decided-asked" });
  await press(page, "Envoyer la demande");
  await expect(result(page)).toHaveText("Demande envoyée");
  await expect(result(page)).toBeFocused();
  await expect(decision(page)).toContainText("La boutique peut compléter son dossier et le renvoyer.");
  await expect(page.locator(".page-head .badge")).toHaveText("Informations demandées");
  await expect(decision(page)).toContainText(`Message lu par la boutique${ASKED}`);
  const [request] = await sent(DECISIONS);
  expect(request?.fields).toEqual({
    decision: "request_information",
    requested_items: "branch_address,branch_photo",
    reason: ASKED,
  });
  expect(request?.ifMatch).toBe('"4"');
  expect(request?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S03-demande-envoyee", ["1280", "390"]);
});

test("an approval names its activities, says what it publishes and keeps its note for Studio (F54, F43)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await row(page, APPROVE).click();
  await expect(form(page).getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(note(page)).toHaveAccessibleDescription(/jamais lue par la boutique/u);
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(form(page).getByText("Choisissez au moins une activité à permettre.")).toBeVisible();
  await expect(form(page).getByText("Écrivez une note, en 500 caractères au plus.")).toBeVisible();
  await expect(box(page, "Répondre aux recherches")).toBeFocused();
  for (const activity of ["Répondre aux recherches", "Confirmer les Prix du Jour", "Proposer des Plans d’offre"]) {
    await box(page, activity).check();
  }
  await note(page).fill(`  ${NOTE} `);
  await accessible(page);
  await shoot(page, "S03-approuver", ["1280", "390"]);
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Approuver la boutique$/u,
    /^Concerne\s*Maison Awa, 2 boutiques\s: Maison Awa\s·\sGounghin et Boutique Awa\s·\sPissy$/u,
    /^Activités permises\s*Répondre aux recherches\s*Confirmer les Prix du Jour\s*Proposer des Plans d’offre$/u,
    /^Dès la confirmation\s*Les pages publiques de ces boutiques deviennent visibles\.$/u,
    /^Note interne\s*Pièces et adresse conformes\.$/u,
  ]);
  // The Plans d'offre aren't open by this alone (spec §18).
  await expect(form(page)).toContainText("Les Plans d’offre demandent en plus des vérifications à part.");
  expect(await sent(DECISIONS)).toEqual([]);
  await accessible(page);
  await shoot(page, "S03-decision");
  // "Modifier" gives the words back, with no request.
  await form(page).getByRole("button", { name: "Modifier" }).click();
  await expect(box(page, "Répondre aux recherches")).toBeFocused();
  await expect(form(page).getByRole("checkbox", { checked: true })).toHaveCount(3);
  await toCheck(page);
  await answers(context, "web-awa-after-approved", { decideVerification: "example=web-awa-decided-approved" });
  await press(page, "Confirmer et approuver");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(page.locator(".page-head .badge")).toHaveText("Vérifiée");
  await expect(decision(page)).toContainText(/Note interne\s*Pièces et adresse conformes\./u);
  await expect(decision(page)).not.toContainText(/informée|transmis|lu par la boutique/u);
  await expect(actions(page)).toHaveCount(0);
  const requests = await sent(DECISIONS);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.fields).toEqual({
    decision: "approve",
    permitted_activities: "answer_requests,confirm_daily_prices,offer_plans",
    reason: NOTE,
  });
  expect(requests[0]?.ifMatch).toBe('"4"');
  expect(requests[0]?.idempotencyKey).toMatch(UUID);
  expect(requests[0]?.bearer).toBe("mock-access-token-studio");
  await accessible(page);
  await shoot(page, "S03-decision-enregistree");
});

test("a restriction names what it keeps and what it takes away, and leaves out at least one activity (F54)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await row(page, RESTRICT).click();
  await expect(form(page).getByRole("group", { name: "Activités conservées" })).toContainText(
    "Les activités non cochées sont retirées à la boutique.",
  );
  for (const activity of ["Répondre aux recherches", "Confirmer les Prix du Jour", "Proposer des Plans d’offre"]) {
    await box(page, activity).check();
  }
  await reason(page).fill(RESTRICTED);
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  // The API refuses a restriction that keeps every activity: Studio says so before sending.
  await expect(form(page).getByRole("alert").first()).toHaveText(
    /^Une restriction retire au moins une activité\. Pour permettre les trois, choisissez «\sApprouver\s»\.$/u,
  );
  await expect(box(page, "Répondre aux recherches")).toBeFocused();
  await accessible(page);
  await shoot(page, "S03-restreindre", ["1280", "390"]);
  await box(page, "Confirmer les Prix du Jour").uncheck();
  await box(page, "Proposer des Plans d’offre").uncheck();
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Approuver avec une restriction$/u,
    /^Concerne\s*Maison Awa, 2 boutiques/u,
    /^Activités conservées\s*Répondre aux recherches$/u,
    /^Activités retirées\s*Confirmer les Prix du Jour\s*Proposer des Plans d’offre$/u,
    /^Dès la confirmation\s*Les pages publiques/u,
    /^Motif lu par la boutique\s*Stock à vérifier avant publication\.$/u,
  ]);
  await expect(form(page)).not.toContainText("Les Plans d’offre demandent");
  await answers(context, "web-awa-after-restricted", { decideVerification: "example=web-awa-decided-restricted" });
  await press(page, "Confirmer et restreindre");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(decision(page)).toContainText(/Boutique approuvée avec une restriction/u);
  await expect(decision(page)).toContainText(/Motif lu par la boutique\s*Stock à vérifier avant publication\./u);
  const [request] = await sent(DECISIONS);
  expect(request?.fields).toEqual({
    decision: "restrict",
    permitted_activities: "answer_requests",
    reason: RESTRICTED,
  });
});

test("a refusal says it closes the file, and its reason is what the shop reads (F42, F43)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await row(page, REJECT).click();
  await expect(form(page)).toContainText("Dites pourquoi la boutique ne peut pas être acceptée.");
  await accessible(page);
  await shoot(page, "S03-refuser");
  await reason(page).fill(REJECTED);
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Refuser la boutique$/u,
    /^Concerne\s*Maison Awa, 2 boutiques/u,
    /^Dès la confirmation\s*La boutique ne pourra pas renvoyer ce dossier\. S’il manque une information, demandez-la plutôt\.$/u,
    /^Motif lu par la boutique\s*L’adresse de retrait/u,
  ]);
  await answers(context, "web-awa-after-rejected", { decideVerification: "example=web-awa-decided-rejected" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(page.locator(".page-head .badge")).toHaveText("Refusée");
  await expect(decision(page)).toContainText(`Motif lu par la boutique${REJECTED}`);
  expect((await sent(DECISIONS))[0]?.fields).toEqual({ decision: "reject", reason: REJECTED });
  await shoot(page, "S03-refus-enregistre", ["1280", "390"]);
});

test("one form at a time, each keeping its own words: a note for Studio never lands where the shop reads", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await row(page, APPROVE).click();
  await box(page, "Répondre aux recherches").check();
  await note(page).fill("Note interne.");
  await row(page, RESTRICT).click();
  await expect(actions(page).locator("details[open]")).toHaveCount(1);
  await expect(form(page).getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(reason(page)).toHaveValue("");
  await row(page, ASK).click();
  await expect(message(page)).toHaveValue("");
  await row(page, REJECT).click();
  await expect(reason(page)).toHaveValue("");
  await row(page, APPROVE).click();
  await expect(note(page)).toHaveValue("Note interne.");
  await expect(box(page, "Répondre aux recherches")).toBeChecked();
});

test("a decision that got no answer keeps its check: confirming it again is the same decision, its words changed another (T54)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  await answers(context, "web-awa", { decideVerification: "code=502" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(actions(page).getByRole("alert").first()).toContainText(
    /Confirmez-la à nouveau sans rien modifier\s: elle ne le sera qu’une fois\./u,
  );
  await expect(check(page)).toBeVisible();
  await accessible(page);
  await shoot(page, "S03-decision-sans-reponse", ["1280", "390"]);
  await press(page, "Confirmer et refuser");
  await expect.poll(async () => (await sent(DECISIONS)).length).toBe(2);
  await form(page).getByRole("button", { name: "Modifier" }).click();
  await reason(page).fill("Adresse et façade introuvables.");
  await toCheck(page);
  await expect(page.getByText(EARLIER)).toBeVisible();
  // The service answers now, and refuses these words: the first send is still in doubt.
  await answers(context, "web-awa", { decideVerification: "code=422, example=INVALID_REQUEST" });
  await press(page, "Confirmer et refuser");
  await notTaken(page, EARLIER);
  const requests = await sent(DECISIONS);
  const keys = requests.map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(3);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
  await shoot(page, "S03-decision-refusee-apres-doute", ["1280", "390"]);
});

test("a file that changed meanwhile is read again with the words kept, and checked again before it's sent at its new version", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  await answers(context, "web-awa-moved", { decideVerification: "code=409, example=VERSION_CONFLICT" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(result(page)).toBeFocused();
  await expect(actions(page).getByRole("alert").first()).toContainText("Votre texte est conservé");
  // What changed is in view, and the words are back in their form, not the old check.
  await expect(page.getByRole("region", { name: "Informations de la boutique" })).toContainText(
    "Nouvelle photo de la façade ajoutée ce matin.",
  );
  await expect(check(page)).toHaveCount(0);
  await expect(reason(page)).toHaveValue("Adresse introuvable.");
  await accessible(page);
  await shoot(page, "S03-dossier-modifie", ["1280", "390"]);
  await toCheck(page);
  await answers(context, "web-awa-after-rejected", { decideVerification: "example=web-awa-decided-rejected" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision enregistrée");
  const requests = await sent(DECISIONS);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"4"', '"6"']);
  expect(requests[1]?.idempotencyKey).not.toBe(requests[0]?.idempotencyKey);
});

test("a file decided meanwhile shows the decision recorded and the words kept, never sent again (F44)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  // Meanwhile another operator approved it.
  await answers(context, "web-awa-approved", { decideVerification: "code=409, example=STATE_CONFLICT" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Une décision existe déjà");
  await expect(result(page)).toBeFocused();
  const conflict = decision(page).getByRole("alert");
  await expect(conflict).toContainText("Votre envoi n’a rien changé.");
  await expect(conflict).toContainText(/Votre texte, non enregistré\s*Adresse introuvable\./u);
  await expect(conflict).not.toContainText("peut-être");
  await expect(decision(page)).toContainText(/Décision\s*Boutique approuvée\s*Décidée\s*2\s+décembre à 09:05/u);
  await expect(actions(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S03-conflit-de-version");
  await page.reload();
  await expect(result(page)).toHaveCount(0);
  await expect(decision(page)).toContainText("Boutique approuvée");
  expect(await sent(DECISIONS)).toHaveLength(1);
});

test("after a decision that got no answer, the one recorded may be the operator's own; a file sent back to its shop says it changed", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  await answers(context, "web-awa", { decideVerification: "code=502" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await form(page).getByRole("button", { name: "Modifier" }).click();
  await reason(page).fill("Adresse et façade introuvables.");
  await toCheck(page);
  await answers(context, "web-awa-rejected", { decideVerification: "code=409, example=STATE_CONFLICT" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Une décision existe déjà");
  const conflict = decision(page).getByRole("alert");
  await expect(conflict).toContainText(
    "Votre envoi précédent, resté sans réponse, est peut-être celui qui a été enregistré.",
  );
  await expect(conflict).not.toContainText("n’a rien changé");
  // The words typed may be the ones recorded.
  await expect(conflict).toContainText(/Votre texte\s*Adresse et façade introuvables\./u);
  await accessible(page);
  await shoot(page, "S03-conflit-apres-doute", ["1280", "390"]);

  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  await answers(context, "web-awa-needs-information", { decideVerification: "code=409, example=STATE_CONFLICT" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(decision(page)).toContainText("La boutique doit d’abord compléter son dossier.");
  await expect(decision(page).getByRole("alert")).toContainText(/non enregistré\s*Adresse introuvable\./u);
});

test("a decision the API refuses takes the actions away without signing out; a file gone leaves nothing of the shop; an ended session signs in again", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  await answers(context, "web-awa", { decideVerification: "code=403, example=FORBIDDEN" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(page.locator(".record-actions").getByText(/^Référence req_/u)).toBeVisible();
  await expect(page.locator(".record-actions summary")).toHaveCount(0);
  await expect(title(page)).toHaveText("Maison Awa");
  await accessible(page);

  // Refused because the operator no longer decides: the documents leave the page with the decision,
  // and with them the link one of them had.
  await openFile(page, context);
  await pieceRow(page, "Pièce d’identité").click();
  await why(page).fill("Vérifier l’identité.");
  await prepare(page).click();
  await expect(linkOut(page)).toBeVisible();
  await refuse(page, "Adresse introuvable.");
  await answers(context, "web-awa", {
    getStudioOverview: "example=web-support",
    decideVerification: "code=403, example=FORBIDDEN",
  });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Cette action est réservée aux administrateurs.");
  await expect(page.getByText("Seul un administrateur peut ouvrir les pièces.")).toBeVisible();
  await expect(page.getByText("Consulter la pièce")).toHaveCount(0);
  await expect(page.locator(`a[href="${READ_URL}"]`)).toHaveCount(0);

  // Refused because the operator no longer reads shops at all: nothing of this one stays (T6).
  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  await mock(context, {
    getStudioOverview: "example=web-finance",
    getStudioVerification: "code=403, example=FORBIDDEN",
    decideVerification: "code=403, example=FORBIDDEN",
  });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Cette action est réservée aux administrateurs.");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Maison Awa")).toHaveCount(0);
  await accessible(page);

  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  await answers(context, "web-awa", { decideVerification: "code=404, example=NOT_FOUND" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Dossier introuvable");
  await expect(result(page)).toBeFocused();
  // Nothing of it stays on the page (T7).
  await expect(page.getByText("Maison Awa")).toHaveCount(0);
  await expect(wayBack(page)).toHaveAttribute("href", "/boutiques");
  await accessible(page);

  await openFile(page, context);
  await refuse(page, "Adresse introuvable.");
  await answers(context, "web-awa", { decideVerification: "code=401, example=UNAUTHENTICATED" });
  await form(page).getByRole("button", { name: "Confirmer et refuser" }).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
  await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toBeVisible();
});
