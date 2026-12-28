// S03's verification against the contract's mock (studio §7.2, §12 FS-03, §14.1, §15; spec §18, §19,
// §32; T6, T7, T13, T14, T54), on a shop's page (the list, and the page once a shop is approved, are
// shops.spec.ts's): the shop as Studio reads it, its phones masked, its photos and documents closed
// until they're asked for; a document read with a reason, through a short-lived link that is in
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
const FILES = "/v1/studio/verifications";
const AWA = "/boutiques/mer_maison_awa";
const READ = `${FILES}/ver_maison_awa`;
const DECISIONS = `${READ}/decisions`;
const OWNER_NAME = `${READ}/owner-name`;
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
const owner = (within: Locator) => within.getByRole("textbox", { name: /^Nom du propriétaire/u });
const reason = (page: Page) => form(page).getByRole("textbox", { name: "Motif lu par la boutique" });
const message = (page: Page) => form(page).getByRole("textbox", { name: "Message lu par la boutique" });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

/** The shop's own page as it stands beside each reading of its verification. */
const SHOP: Readonly<Record<string, string>> = {
  "web-awa-added": "web-shop-awa-added",
  "web-awa-needs-information": "web-shop-awa-asked",
  "web-awa-after-asked": "web-shop-awa-asked",
  "web-awa-moved": "web-shop-awa-again",
  "web-awa-approved": "web-shop-awa-let-in",
  "web-awa-after-approved": "web-shop-awa-let-in",
  "web-awa-plans-ready": "web-shop-awa-let-in",
  "web-awa-plans-off": "web-shop-awa-let-in",
  "web-awa-after-restricted": "web-shop-awa-restricted",
  "web-awa-after-restricted-plans": "web-shop-awa-restricted-plans",
  "web-awa-named": "web-shop-awa-restricted",
  "web-awa-renamed": "web-shop-awa-restricted",
  "web-awa-named-support": "web-shop-awa-restricted",
  "web-awa-rejected": "web-shop-awa-rejected",
  "web-awa-after-rejected": "web-shop-awa-rejected",
};

/** The mock's answers from now on: the shop, its verification as read, then a decision's or a
 * document's. */
const answers = (context: BrowserContext, example: string, others: Readonly<Record<string, string>> = {}) =>
  mock(context, {
    getStudioShop: `example=${SHOP[example] ?? "web-shop-awa"}`,
    getStudioVerification: `example=${example}`,
    ...others,
  });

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

test("a shop's file: what it says of itself, each branch, what to check, then its history, with four answers (studio §7.2)", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await standsIn(page, "Boutiques", { back: "Boutiques" });
  await expect(page.locator(".page-head")).toContainText(
    /À examiner\s*2 boutiques\s*Dossier reçu le 2\s+décembre à 08:05\s*Dernière actualisation · 2\s+décembre à 08:40$/u,
  );
  const info = page.getByRole("region", { name: "Informations de la boutique" }).locator(".facts > div");
  await expect(info).toHaveText([
    /^Téléphone\s*\+226\s••\s••\s••\s27$/u,
    /^Compte du propriétaire\s*\+226\s••\s••\s••\s14$/u,
    // A category the catalog no longer lists is named as unknown, never by its id.
    /^Catégories\s*Alimentation, Vêtements, Catégorie inconnue$/u,
    // The Plans d'offre are checked apart from the shop (spec §18): what it lacks, in plain words (ADR-073).
    /^Plans d’offre\s*La boutique ne peut pas encore en publier\.\s*Il manque\s: un compte de versement vérifié, l’approbation de la boutique et l’ouverture des Plans d’offre pour cette boutique\.$/u,
    /^Note de la boutique\s*La façade a été repeinte/u,
    /^Inscription\s*28\s+novembre à 9\s+h$/u,
    /^Dernière modification\s*2\s+décembre à 08:30$/u,
    /^Identifiant\s*mer_maison_awa$/u,
  ]);
  const address = page.getByRole("region", { name: "Adresse et repère" });
  await expect(address.getByRole("heading", { level: 3 })).toHaveText([
    /^Boutique Awa\s·\sPissy$/u,
    /^Maison Awa\s·\sGounghin$/u,
  ]);
  // Each branch under its own name; nobody but the owner and no product yet, so nothing is said of them.
  await expect(address.locator(".facts > div")).toHaveText([
    /^Localité\s*Ouagadougou$/u,
    /^Adresse\s*Adresse fictive, Pissy$/u,
    /^Horaires\s*Aucun horaire indiqué$/u,
    /^Page publique\s*Pas en ligne$/u,
    /^Localité\s*Ouagadougou$/u,
    /^Adresse\s*Adresse fictive, Gounghin$/u,
    /^Repère\s*Repère fictif$/u,
    // Days in a row with the same hours are said once.
    /^Horaires\s*Lundi au jeudi\s·\s8\sh\s–\s19\sh\s*Vendredi\s·\s8\sh\s–\s12:30, 15\sh\s–\s19\sh\s*Samedi\s·\s8\sh\s–\s19\sh\s*Dimanche\s·\sFermé$/u,
    /^Page publique\s*Pas en ligne$/u,
  ]);
  await expect(address.getByRole("link")).toHaveCount(0);
  const checks = page.getByRole("region", { name: "Éléments à vérifier" });
  await expect(checks.locator(".checks > li")).toHaveText([
    /^Photo de la façade\s*Boutique Awa\s·\sPissy\s*Aucune photo envoyée$/u,
    /^Photo de la façade\s*Maison Awa\s·\sGounghin\s*Ouvrir la photo 1, Maison Awa\s·\sGounghin \(nouvelle fenêtre\)\s*Ouvrir la photo 2/u,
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
  await signIn(context, { getStudioShop: "example=comptoir_issa" });
  await page.goto("/boutiques/mer_comptoir_issa");
  await expect(title(page)).toHaveText(/^Comptoir Issa\s· Patte d’Oie$/u);
  await expect(page.locator(".page-head")).not.toContainText("boutiques");
  await expect(page.getByRole("region", { name: "Adresse et repère" }).getByRole("heading", { level: 3 })).toHaveCount(
    0,
  );
  await noFullPhone(page);
  await shoot(page, "S03-dossier-une-boutique", ["1280", "390"]);
  await expect(page.locator(".facts").getByText("Nom commercial", { exact: true })).toHaveCount(0);
  // Its boutique bears another name: the title says that one, and the shop's is said once. What it has
  // registered and whom it has invited don't wait for Studio's answer.
  await mock(context, {
    getStudioShop: "example=web-shop-awa-one-branch",
    getStudioVerification: "example=web-awa-one-branch",
  });
  await page.goto(AWA);
  await expect(title(page)).toHaveText(/^Boutique Awa\s· Pissy$/u);
  await expect(page.getByRole("region", { name: "Informations de la boutique" })).toContainText(
    /Nom commercial\s*Maison Awa/u,
  );
  const activity = page.getByRole("region", { name: "Adresse, produits et équipe" });
  await expect(activity).toContainText(/Produits\s*3 actifs\s*Équipe\s*Vente\s· \+226\s••\s••\s••\s52/u);
  await expect(activity.getByRole("link")).toHaveText(["Voir les produits"]);
});

test("support reads the file and the documents' facts, with no document to open and no decision (spec §32)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await answers(context, "web-awa", { getStudioOverview: "example=web-support" });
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
    /^Éléments demandés\s*Photo de la façade\s*Adresse de retrait\s*Zone$/u,
    /^Message lu par la boutique\s*Veuillez confirmer l’adresse de retrait\.$/u,
  ]);
  await expect(actions(page)).toHaveCount(0);
  await shoot(page, "S03-attente-de-la-boutique", ["1280", "390"]);
  await answers(context, "web-awa-approved");
  await page.reload();
  await expect(page.locator(".page-head .badge")).toHaveText("Vérifiée");
  // No decision is left to take: only the owner's name to write down, which the approval didn't carry.
  await expect(decision(page).locator(".strong, .facts > div, summary")).toHaveText([
    /^Boutique approuvée$/u,
    /^Décidée\s*2\s+décembre à 09:05$/u,
    /^Enregistrer le nom du propriétaire$/u,
  ]);
  // Decided, it waits for nobody: when it was sent stays in the history.
  await expect(page.locator(".page-head")).not.toContainText("Dossier reçu");
  const info = page.getByRole("region", { name: "Informations de la boutique" });
  await expect(info).toContainText(/Activités permises\s*Répondre aux recherches\s*Confirmer les Prix du Jour/u);
  await expect(info).toContainText(
    /Plans d’offre\s*La boutique ne peut pas en publier\s: son approbation ne le permet pas, et Studio ne permet pas encore de le changer\.\s*(?:Note|Inscription)/u,
  );
  // The name the shop had when Studio let it in, once it has another: its account must bear that one.
  await expect(info).toContainText(
    /Nom vérifié du propriétaire\s*Pas encore enregistré\s*Nom vérifié de la boutique\s*Chez Awa/u,
  );
});

test("a file the API doesn't show answers as missing, with its list's place kept; one it can't read says so (T7)", async ({
  page,
  context,
}) => {
  const none = "code=404, example=NOT_FOUND";
  await signIn(context, { getStudioShop: none, getStudioVerification: none });
  await page.goto("/boutiques/mer_inconnue?statut=approved&zone=zone_pissy");
  await expect(title(page)).toHaveText("Boutique introuvable");
  await expect(page).toHaveURL(`${BASE}/boutiques/mer_inconnue?statut=approved&zone=zone_pissy`);
  await expect(page.getByText("Cette boutique n’existe pas ou n’est plus accessible.")).toBeVisible();
  await expect(wayBack(page)).toHaveAttribute("href", "/boutiques?statut=approved&zone=zone_pissy");
  // Nothing at all is asked for no id.
  await resetSeen();
  await page.goto("/boutiques/..%2Foverview");
  await expect(title(page)).toHaveText("Boutique introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/shops"))).toEqual([]);
  expect((await seenByApi()).filter((r) => r.path.startsWith(FILES))).toEqual([]);
  const unread = page.getByRole("alert").filter({ hasText: "Page de la boutique indisponible" });
  await mock(context, { getStudioShop: "code=502" });
  await page.goto(AWA);
  await expect(unread).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  // No shop there, and no answer on whether it is an old address: not known, never missing.
  await mock(context, { getStudioShop: none, getStudioVerification: "code=502" });
  await page.goto("/boutiques/ver_maison_awa");
  await expect(unread).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  // A shop whose verification doesn't answer isn't shown in part.
  await mock(context, { getStudioShop: "example=web-shop-awa", getStudioVerification: "code=502" });
  await page.goto(`${AWA}?q=awa`);
  await expect(unread).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(unread.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${AWA}?q=awa`);
  await expect(page.getByText("Maison Awa")).toHaveCount(0);
});

test("an address from before a shop had its own page, which named its verification, opens the shop's (studio §3.3)", async ({
  page,
  context,
}) => {
  // The mock answers alike for every id: the shop stays missing, the file is always Maison Awa's.
  await signIn(context, { getStudioShop: "code=404, example=NOT_FOUND", getStudioVerification: "example=web-awa" });
  await page.goto("/boutiques/ver_maison_awa?statut=submitted&zone=zone_pissy");
  await expect(page).toHaveURL(`${BASE}${AWA}?statut=submitted&zone=zone_pissy`);
  const paths = (await seenByApi()).map((r) => r.path);
  expect(paths).toContain("/v1/studio/shops/ver_maison_awa");
  expect(paths).toContain(`${FILES}/ver_maison_awa`);
  expect(paths).toContain("/v1/studio/shops/mer_maison_awa");
  // Its own page, missing: said once, never another way round.
  await expect(title(page)).toHaveText("Boutique introuvable");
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
    /Si le refus continue, donnez cette référence à un administrateur\.\s*Référence req_/u,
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
  // The file has two addresses, and what's asked names neither.
  await expect(form(page)).toContainText(
    /La boutique complète son dossier, puis le renvoie\. Elle a plusieurs adresses\s: si l’une est à corriger, dites laquelle\./u,
  );
  const items = form(page).getByRole("group", { name: "Éléments à compléter" }).getByRole("checkbox");
  // Everything the shop can send again from the app (T53).
  const names = [
    "Nom commercial",
    "Téléphone de la boutique",
    "Catégories",
    "Adresse de retrait",
    "Zone",
    "Horaires",
    "Photo de la façade",
    "Pièce d’identité",
    "Justificatif de la boutique",
  ];
  await expect(items).toHaveCount(names.length);
  for (const [index, name] of names.entries()) await expect(items.nth(index)).toHaveAccessibleName(name);
  // What's missing is said at its field, and nothing is sent.
  await form(page).getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(form(page).getByText("Choisissez au moins un élément à compléter.")).toBeVisible();
  await expect(form(page).getByText("Écrivez le message, en 500 caractères au plus.")).toBeVisible();
  await expect(items.first()).toBeFocused();
  expect(await sent(DECISIONS)).toEqual([]);
  await box(page, "Photo de la façade").check();
  await box(page, "Adresse de retrait").check();
  await box(page, "Zone").check();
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
    requested_items: "branch_address,branch_zone,branch_photo",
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
  await expect(note(page)).toHaveAccessibleDescription(
    /jamais lue par la boutique\. N’y écrivez pas le nom du propriétaire\./u,
  );
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(form(page).getByText("Choisissez au moins une activité à permettre.")).toBeVisible();
  await expect(form(page).getByText("Écrivez une note, en 500 caractères au plus.")).toBeVisible();
  await expect(box(page, "Répondre aux recherches")).toBeFocused();
  for (const activity of ["Répondre aux recherches", "Confirmer les Prix du Jour", "Proposer des Plans d’offre"]) {
    await box(page, activity).check();
  }
  await note(page).fill(`  ${NOTE} `);
  // The owner's name is optional here: without it, the shop is paid on an account in its own name alone.
  await expect(owner(form(page))).toHaveAccessibleDescription(/seul un compte au nom de la boutique convient\.$/u);
  await accessible(page);
  await shoot(page, "S03-approuver", ["1280", "390"]);
  await owner(form(page)).fill(" Awa  Exemple ");
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Approuver la boutique$/u,
    /^Concerne\s*Maison Awa, 2 boutiques\s: Boutique Awa\s·\sPissy et Maison Awa\s·\sGounghin$/u,
    /^Activités permises\s*Répondre aux recherches\s*Confirmer les Prix du Jour\s*Proposer des Plans d’offre$/u,
    /^Nom du propriétaire\s*Awa Exemple$/u,
    /^Dès la confirmation\s*Les pages publiques de ces boutiques deviennent visibles\.$/u,
    /^Note interne\s*Pièces et adresse conformes\.$/u,
  ]);
  // The Plans d'offre aren't open by this alone (spec §18): what the shop still needs, but not the permission given here.
  await expect(form(page)).toContainText(
    "Pour publier un Plan d’offre, il lui faudra aussi un compte de versement vérifié et l’ouverture des Plans d’offre pour cette boutique.",
  );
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
  await expect(page.getByRole("region", { name: "Informations de la boutique" })).toContainText(
    /Nom vérifié du propriétaire\s*Awa Exemple\s*Catégories/u,
  );
  await expect(page.getByRole("region", { name: "Informations de la boutique" })).toContainText(
    /Plans d’offre\s*La boutique ne peut pas encore en publier\.\s*Il manque\s: un compte de versement vérifié et l’ouverture des Plans d’offre pour cette boutique\./u,
  );
  const requests = await sent(DECISIONS);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.fields).toEqual({
    decision: "approve",
    permitted_activities: "answer_requests,confirm_daily_prices,offer_plans",
    owner_name: "Awa Exemple",
    reason: NOTE,
  });
  expect(requests[0]?.ifMatch).toBe('"4"');
  expect(requests[0]?.idempotencyKey).toMatch(UUID);
  expect(requests[0]?.bearer).toBe("mock-access-token-studio");
  await accessible(page);
  await shoot(page, "S03-decision-enregistree");
});

test("an approval that leaves an activity out says it can't be added later, and nothing of plans it doesn't permit", async ({
  page,
  context,
}) => {
  await openFile(page, context);
  await row(page, APPROVE).click();
  await box(page, "Répondre aux recherches").check();
  await note(page).fill(NOTE);
  await toCheck(page);
  await expect(checked(page).filter({ hasText: "Dès la confirmation" })).toHaveText(
    /^Dès la confirmation\s*Les pages publiques de ces boutiques deviennent visibles\.\s*Studio ne permet pas encore d’ajouter une activité plus tard\.$/u,
  );
  await expect(form(page)).not.toContainText("Pour publier un Plan d’offre");
});

test("a shop with nothing left to give may publish at one of its addresses at least; one switched off can't, whatever it lacks", async ({
  page,
  context,
}) => {
  const info = page.getByRole("region", { name: "Informations de la boutique" });
  await openFile(page, context, "web-awa-plans-ready");
  await expect(info).toContainText(
    /Plans d’offre\s*La boutique peut en publier, à une de ses adresses au moins\.\s*(?:Note|Inscription)/u,
  );
  await openFile(page, context, "web-awa-plans-off");
  await expect(info).toContainText(
    /Plans d’offre\s*La boutique ne peut pas en publier tant qu’elle est suspendue\.\s*(?:Note|Inscription)/u,
  );
});

test("an address added since the file was sent is told apart in what's checked, and in what a decision covers and opens (FQ146)", async ({
  page,
  context,
}) => {
  await openFile(page, context, "web-awa-added");
  // Two addresses added since are on the page: what was sent with the file says whose it is.
  await expect(page.locator(".checks > li").filter({ hasText: "Photo de la façade" })).toHaveText([
    /^Photo de la façade\s*Boutique Awa\s· Pissy/u,
  ]);
  const branches = page.locator(".branch");
  await expect(branches).toHaveCount(3);
  for (const [name, state] of [
    ["Awa Dassasgho", "À examiner"],
    ["Awa Marché", "Vérifiée"],
  ] as const) {
    await expect(branches.filter({ hasText: name })).toContainText(
      new RegExp(`Page publique\\s*Pas en ligne\\s*Vérification de l’adresse\\s*${state}`, "u"),
    );
  }
  await expect(branches.filter({ hasText: "Boutique Awa" })).not.toContainText("Vérification de l’adresse");
  await row(page, APPROVE).click();
  await box(page, "Répondre aux recherches").check();
  await note(page).fill(NOTE);
  await toCheck(page);
  await expect(checked(page)).toContainText([
    /^Concerne\s*Boutique Awa\s· Pissy$/u,
    /La page publique de la boutique devient visible\.\s*Une autre adresse, déjà approuvée, le devient aussi\s: Awa Marché\s· Pissy\.\s*Studio ne permet pas encore d’ajouter une activité plus tard\.$/u,
  ]);
  await shoot(page, "S03-approuver-adresse-ajoutee", ["1280", "390"]);
  // A refusal opens nothing, whichever address.
  await refuse(page, "Adresse introuvable.");
  await expect(form(page)).not.toContainText("Awa Marché");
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
  // With campaigns kept, that activity is closed as long as the shop is restricted.
  await box(page, "Confirmer les Prix du Jour").uncheck();
  await toCheck(page);
  await expect(checked(page).filter({ hasText: "Dès la confirmation" })).toHaveText(
    /^Dès la confirmation\s*Les pages publiques de ces boutiques deviennent visibles\.\s*La boutique ne pourra pas publier de Plan d’offre tant qu’elle est restreinte\.\s*Studio ne permet pas encore de lever une restriction\.$/u,
  );
  await expect(form(page)).not.toContainText("Pour publier un Plan d’offre");
  await accessible(page);
  await shoot(page, "S03-restreindre-verifier");
  await form(page).getByRole("button", { name: "Modifier" }).click();
  await box(page, "Proposer des Plans d’offre").uncheck();
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Approuver avec une restriction$/u,
    /^Concerne\s*Maison Awa, 2 boutiques/u,
    /^Activités conservées\s*Répondre aux recherches$/u,
    /^Activités retirées\s*Confirmer les Prix du Jour\s*Proposer des Plans d’offre$/u,
    /^Dès la confirmation\s*Les pages publiques de ces boutiques deviennent visibles\.\s*Studio ne permet pas encore de lever une restriction\.$/u,
    /^Motif lu par la boutique\s*Stock à vérifier avant publication\.$/u,
  ]);
  await expect(form(page)).not.toContainText("Pour publier un Plan d’offre");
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
    /^Dès la confirmation\s*La boutique ne pourra pas renvoyer ce dossier\. Si un élément est à corriger, demandez-le plutôt\.$/u,
    /^Motif lu par la boutique\s*L’adresse de retrait/u,
  ]);
  await answers(context, "web-awa-after-rejected", { decideVerification: "example=web-awa-decided-rejected" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(page.locator(".page-head .badge")).toHaveText("Refusée");
  await expect(decision(page)).toContainText(`Motif lu par la boutique${REJECTED}`);
  // Refused, it has nothing to publish: its Plans d'offre aren't spoken of.
  await expect(page.getByRole("region", { name: "Informations de la boutique" })).not.toContainText("Plans d’offre");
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
  await expect(decision(page)).toContainText(/Boutique approuvée\s*Décidée\s*2\s+décembre à 09:05/u);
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
  await expect(result(page)).toHaveText("Boutique introuvable");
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

test("the owner's verified name is written down once the shop is let in, then corrected, and decides nothing (spec §18; T54)", async ({
  page,
  context,
}) => {
  await openFile(page, context, "web-awa-after-restricted");
  const info = page.getByRole("region", { name: "Informations de la boutique" });
  // What closes the Plans d'offre to it, and not what it would lack besides.
  await expect(info).toContainText(
    /Plans d’offre\s*La boutique ne peut pas en publier tant qu’elle est restreinte\.\s*(?:Note|Inscription)/u,
  );
  const naming = decision(page).locator("details[open]");
  const confirm = async (example: string, choice: string) => {
    await answers(context, example, { recordVerifiedOwnerName: choice });
    const answered = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === AWA);
    await naming.getByRole("button", { name: "Confirmer et enregistrer", exact: true }).click();
    await answered;
  };
  await expect(info).toContainText(/Nom vérifié du propriétaire\s*Pas encore enregistré/u);
  await decision(page).locator("summary").filter({ hasText: "Enregistrer le nom du propriétaire" }).click();
  await naming.getByRole("button", { name: "Vérifier le nom" }).click();
  await expect(naming.getByRole("alert").filter({ hasText: /./u })).toHaveText([
    "Écrivez le nom, en 120 caractères au plus.",
    "Écrivez une note, en 500 caractères au plus.",
  ]);
  await expect(owner(naming)).toBeFocused();
  await expect(naming.getByRole("textbox", { name: "Note interne" })).toHaveAccessibleDescription(
    /sans écrire le nom\. La boutique ne lit pas cette note\./u,
  );
  await accessible(page);
  await shoot(page, "S03-nom-du-proprietaire");
  await owner(naming).fill("Awa Exmple");
  await naming.getByRole("textbox", { name: "Note interne" }).fill("Lu sur la carte d’identité.");
  await naming.getByRole("button", { name: "Vérifier le nom" }).click();
  await expect(check(page)).toBeFocused();
  await expect(naming.locator(".facts > div")).toHaveText([
    /^Nom du propriétaire\s*Awa Exmple$/u,
    /^Dès la confirmation\s*La boutique peut donner un compte à ce nom pour être payée\.$/u,
    /^Note interne\s*Lu sur la carte d’identité\.$/u,
  ]);
  // No answer: confirmed again as it is, it's the same command.
  await confirm("web-awa-after-restricted", "code=502");
  await expect(result(page)).toHaveText("Nom peut-être enregistré");
  await expect(result(page)).toBeFocused();
  await accessible(page);
  await shoot(page, "S03-nom-sans-reponse", ["1280", "390"]);
  await confirm("web-awa-named", "example=web-awa-name-recorded");
  await expect(result(page)).toHaveText("Nom enregistré");
  await expect(result(page)).toBeFocused();
  await expect(info).toContainText(/Nom vérifié du propriétaire\s*Awa Exmple/u);
  const requests = await sent(OWNER_NAME);
  expect(requests.map(({ fields, ifMatch }) => ({ fields, ifMatch }))).toEqual(
    [1, 2].map(() => ({
      fields: { owner_name: "Awa Exmple", reason: "Lu sur la carte d’identité." },
      ifMatch: '"5"',
    })),
  );
  expect(requests[0]?.idempotencyKey).toMatch(UUID);
  expect(requests[1]?.idempotencyKey).toBe(requests[0]?.idempotencyKey);
  // What was decided stands as it was: when, and the reason the shop read.
  await expect(decision(page)).toContainText(/Décidée\s*2\s+décembre à 09:05/u);
  await expect(decision(page)).toContainText(/Motif lu par la boutique\s*Stock à vérifier avant publication\./u);
  // The name's own step says so, with the team's note.
  await expect(page.getByRole("region", { name: "Historique" }).getByRole("listitem").last()).toHaveText(
    /^Nom du propriétaire enregistré\s*Studio\s·\s2\s+décembre à 09:06\s*Note interne\s*Lu sur la carte d’identité\.$/u,
  );
  await shoot(page, "S03-nom-enregistre", ["1280", "390"]);
  // Corrected: the check says which name it replaces. Another operator's came first: it's read again, the words kept.
  await decision(page).locator("summary").filter({ hasText: "Corriger le nom du propriétaire" }).click();
  await owner(naming).fill("Awa Exemple");
  await naming.getByRole("textbox", { name: "Note interne" }).fill("Une lettre manquait.");
  await naming.getByRole("button", { name: "Vérifier le nom" }).click();
  await expect(naming.locator(".facts > div")).toHaveText([
    /^Nom du propriétaire\s*Awa Exemple$/u,
    /^Remplace\s*Awa Exmple$/u,
    /^Dès la confirmation\s*La boutique peut donner un compte à ce nom pour être payée\. Un compte donné sous le nom remplacé est refusé\s: les versements attendent qu’elle en donne un à nouveau\.$/u,
    /^Note interne\s*Une lettre manquait\.$/u,
  ]);
  await accessible(page);
  await shoot(page, "S03-nom-corrige", ["1280", "390"]);
  // A name the API refuses is said at its field, the words kept.
  await confirm("web-awa-named", "code=422, example=web-awa-name-refused");
  await expect(naming.getByRole("alert").filter({ hasText: /./u })).toHaveText([
    "Le service n’a pas accepté ce nom. Modifiez-le, puis réessayez.",
  ]);
  await expect(owner(naming)).toBeFocused();
  await expect(owner(naming)).toHaveValue("Awa Exemple");
  await naming.getByRole("button", { name: "Vérifier le nom" }).click();
  await confirm("web-awa-renamed", "code=409, example=VERSION_CONFLICT");
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(owner(naming)).toHaveValue("Awa Exemple");
  await expect(info).toContainText(/Nom vérifié du propriétaire\s*Awa Exemple/u);
  await accessible(page);
  // Restricted with campaigns kept: an account in that name isn't enough for the shop to be paid (T42).
  await openFile(page, context, "web-awa-after-restricted-plans");
  await decision(page).locator("summary").filter({ hasText: "Enregistrer le nom du propriétaire" }).click();
  await owner(naming).fill("Awa Exemple");
  await naming.getByRole("textbox", { name: "Note interne" }).fill("Lu sur la carte d’identité.");
  await naming.getByRole("button", { name: "Vérifier le nom" }).click();
  await expect(naming.locator(".facts > div").nth(1)).toHaveText(
    /^Dès la confirmation\s*La boutique peut donner un compte à ce nom pour être payée\.\s*L’argent des ventes en ligne attend tant que la boutique est restreinte\s: aucun versement ne part\.$/u,
  );
});

test("while the viewer's roles can't be read, a name that came can be corrected, and nothing is said of one that didn't (spec §32)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await answers(context, "web-awa-named", { getStudioOverview: "code=502" });
  await page.goto(AWA);
  await expect(page.getByText("Nom vérifié du propriétaire")).toHaveCount(1);
  await expect(decision(page).locator("summary")).toHaveText(["Corriger le nom du propriétaire"]);
  await answers(context, "web-awa-after-restricted", { getStudioOverview: "code=502" });
  await page.goto(AWA);
  await expect(page.getByRole("region", { name: "Historique" })).toBeVisible();
  await expect(page.getByText("Nom vérifié du propriétaire")).toHaveCount(0);
  await expect(decision(page).locator("summary")).toHaveCount(0);
});

test("support reads that a name was written down, never the name nor whether one is missing (spec §32)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await answers(context, "web-awa-named-support", { getStudioOverview: "example=web-support" });
  await page.goto(AWA);
  await expect(page.getByRole("region", { name: "Historique" }).getByRole("listitem").last()).toHaveText(
    /^Nom du propriétaire enregistré\s*Studio\s·\s2\s+décembre à 09:06$/u,
  );
  await expect(page.getByText("Nom vérifié du propriétaire")).toHaveCount(0);
  await expect(page.locator(".record-actions").locator("form, button, summary")).toHaveCount(0);
});
