// S03's verification against the contract's mock (spec §18, §19; ux §19, §27; T13, T14, T54): the
// queue and its filters (handoff 2's F38), the dossier (handoff 1's F52), a document read with a
// reason (F39 to F41), a request for information (F53), a decision (F54), a rejection (F42), the
// decision recorded (F43), a dossier that changed meanwhile (F44) and the refused state (F47), with
// what Studio's server sent the API: the decision's body, its Idempotency-Key kept across a retry,
// If-Match with the version read, and the reason for a document. The document's short-lived URL is
// looked for in the page before the read, outside its link after it, and in the cookies; and the
// pages are searched for a full phone number.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, mock, plant, refusedInDoubt, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
/** The contract's example link (createDocumentReadUrl's `url`). */
const READ_URL = "https://storage.example.invalid/object/sign/private/doc_comptoir_issa_1?token=mock";
const DECISIONS = "/v1/studio/verifications/ver_maison_awa/decisions";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

async function openDossier(
  page: Page,
  context: BrowserContext,
  choices: Readonly<Record<string, string>> = {},
  path = "/boutiques/ver_maison_awa",
): Promise<void> {
  await signIn(context, { getStudioVerification: "example=web-awa", ...choices });
  await page.goto(path);
  await expect(title(page)).toHaveText("Dossier Maison Awa");
}

/** "Dernière actualisation · 8 décembre à 23:25": the mock's Date header is the real clock, so on
 * the hour it reads "9 décembre à 0 h" (FQ29). */
const REFRESHED = /^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u;

/** No run of eight digits or more, with or without spaces between them, anywhere in the page: the
 * business phone shows only its last two digits (T13). */
async function noFullPhone(page: Page): Promise<void> {
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/(?:\d[\s.\u00a0\u202f-]?){8,}/u);
}

test("the queue lists each dossier with its branches, status, documents, arrival and its button (F35)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto("/boutiques");
  await expect(title(page)).toHaveText("Vérification des boutiques");
  await expect(page.getByText("Founder Studio · Boutiques")).toBeVisible();
  await expect(page.getByText("Environnement dev", { exact: true })).toBeVisible();
  await expect(page.getByText(REFRESHED)).toBeVisible();
  const filters = page.getByRole("navigation", { name: "Filtrer par statut" });
  await expect(filters.getByRole("link")).toHaveText([
    "Tous les dossiers",
    "En examen",
    "Informations demandées",
    "Approuvée",
    "Restreinte",
    "Refusée",
    "Dossier incomplet",
  ]);
  await expect(filters.getByRole("link", { name: "Tous les dossiers" })).toHaveAttribute("aria-current", "page");
  const table = page.getByRole("table", { name: "Dossiers de vérification" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByRole("columnheader")).toHaveText([
    "Dossier et boutiques",
    "État et pièces",
    "Arrivée et action",
  ]);
  await expect(table.getByRole("row").nth(1)).toHaveText(
    /^Comptoir Issa\s*1\sboutique\s*En examen\s*1\spièce\s*1er\s+décembre à 10:05\s*Ouvrir le dossier · Comptoir Issa$/u,
  );
  await expect(table.getByRole("link", { name: "Ouvrir le dossier · Comptoir Issa" })).toHaveAttribute(
    "href",
    "/boutiques/ver_comptoir_issa",
  );
  await expect(
    page.getByText("L’examen de la boutique et l’éligibilité aux Plans d’offre restent deux états distincts.", {
      exact: true,
    }),
  ).toBeVisible();
  // The rail's Boutiques is built now, and marks the page.
  await expect(page.getByRole("link", { name: "Boutiques" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("list", { name: "Pas encore disponibles" }).getByRole("listitem")).toHaveCount(1);
  await accessible(page);
  await shoot(page, "S03-file");
});

test("a filter asks the API for its status, keeps itself in each dossier's link, and pages follow the cursor", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioVerifications: "example=web-queue" });
  await page.goto("/boutiques");
  await page.getByRole("link", { name: "En examen" }).click();
  await expect(page).toHaveURL(/\/boutiques\?statut=submitted$/u);
  await expect(page.getByRole("link", { name: "En examen" })).toHaveAttribute("aria-current", "page");
  const table = page.getByRole("table", { name: "Dossiers de vérification · En examen" });
  await expect(table.getByRole("row")).toHaveCount(5);
  await expect(table.getByRole("row").nth(4)).toHaveText(
    /^Wend Électronique\s*1\sboutique\s*Dossier incomplet\s*0\spièce\s*Pas encore envoyé\s*Ouvrir le dossier · Wend Électronique$/u,
  );
  await expect(table.getByRole("link", { name: "Ouvrir le dossier · Maison Awa" })).toHaveAttribute(
    "href",
    "/boutiques/ver_maison_awa?file=submitted",
  );
  const asked = await sent("/v1/studio/verifications");
  expect(asked.at(-1)?.path).toBe("/v1/studio/verifications?status=submitted");
  expect(asked.at(-1)?.bearer).toBe("mock-access-token-studio");
  await expect(page.getByRole("link", { name: "Dossiers suivants" })).toHaveAttribute(
    "href",
    "/boutiques?statut=submitted&curseur=page-2",
  );
  await page.getByRole("link", { name: "Dossiers suivants" }).click();
  await expect(page.getByRole("link", { name: "Revenir au début de la file" })).toHaveAttribute(
    "href",
    "/boutiques?statut=submitted",
  );
  expect((await sent("/v1/studio/verifications")).at(-1)?.path).toBe(
    "/v1/studio/verifications?status=submitted&cursor=page-2",
  );
  await shoot(page, "S03-file-en-examen", ["1280", "390", "320"]);
});

test("an empty queue says there's nothing to handle; a filtered one, that nothing matches (ux §19)", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioVerifications: "example=empty" });
  await page.goto("/boutiques");
  const empty = page.getByRole("region", { name: "Aucun dossier à traiter" });
  await expect(empty).toContainText("Les dossiers envoyés par les boutiques apparaîtront ici.");
  await expect(empty.getByText(/^Dernière actualisation · /u)).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await page.goto("/boutiques?statut=needs_information");
  const filtered = page.getByRole("region", { name: "Aucun résultat pour ces filtres" });
  await expect(filtered).toContainText("Modifiez les critères pour retrouver un dossier.");
  await expect(filtered.getByText(REFRESHED)).toBeVisible();
  await expect(filtered.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/boutiques");
  await accessible(page);
  await shoot(page, "S03-file-filtree");
});

test("finance sees no Boutiques; a queue the API refuses shows the refused state", async ({ page, context }) => {
  await signIn(context, {
    getStudioOverview: "example=web-finance",
    listStudioVerifications: "code=403, example=FORBIDDEN",
  });
  await page.goto("/boutiques");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Cet écran demande le rôle Administration ou Support.")).toBeVisible();
  await expect(page.getByText("Votre rôle Finances ne permet pas d’ouvrir cet écran.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Boutiques" })).toHaveCount(0);
});

test("a queue the API doesn't answer says so, with a way to try again", async ({ page, context }) => {
  await signIn(context, { listStudioVerifications: "code=502" });
  await page.goto("/boutiques?statut=submitted");
  const panel = page.getByRole("alert").filter({ hasText: "File de vérification indisponible" });
  await expect(panel).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  await expect(panel.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/boutiques?statut=submitted");
});

test("the dossier shows the shop, its branches, the documents' facts and the history, eligibility apart (F52)", async ({
  page,
  context,
}) => {
  await openDossier(page, context, {}, "/boutiques/ver_maison_awa?file=submitted");
  await expect(page.getByText(/^2 boutiques\s·\sreçu le 2\s+décembre à 08:05$/u)).toBeVisible();
  const info = page.getByRole("region", { name: "Informations de la boutique" });
  await expect(info).toContainText(/Téléphone\s*\+226\s••\s••\s••\s27/u);
  // A category the catalog no longer lists is named as unknown, never by its id.
  await expect(info).toContainText("Alimentation, Vêtements, Catégorie inconnue");
  await expect(info).not.toContainText("cat_");
  await expect(page.getByRole("region", { name: "Note de la boutique" })).toContainText("La façade a été repeinte");
  const awa = page.getByRole("region", { name: "Maison Awa · Gounghin" });
  await expect(awa).toContainText(/Adresse\s*Adresse fictive, Gounghin/u);
  await expect(awa).toContainText(/Vendredi\s*8\sh\s–\s12:30, 15\sh\s–\s19\sh/u);
  await expect(awa).toContainText(/Dimanche\s*Fermé/u);
  const photoLink = awa.getByRole("link", { name: "Ouvrir la photo 1 (nouvelle fenêtre)" });
  await expect(photoLink).toHaveAttribute("target", "_blank");
  await expect(photoLink).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByRole("main").locator("img")).toHaveCount(0);
  const pissy = page.getByRole("region", { name: "Boutique Awa · Pissy" });
  await expect(pissy).toContainText("Aucun horaire indiqué");
  await expect(pissy).toContainText(/Photo de la façade\s*Aucune photo envoyée/u);
  const documents = page.getByRole("region", { name: "Pièces du dossier" });
  await expect(documents.getByRole("region", { name: "Pièce d’identité" })).toContainText(
    /PDF\s·\s482\sko\s·\senvoyée le 1er\s+décembre à 09:50/u,
  );
  await expect(documents.getByRole("region", { name: "Justificatif de la boutique" })).toContainText(
    /Maison Awa\s·\sGounghin[\s\S]*Photo JPEG\s·\s1,5\sMo/u,
  );
  const history = page.getByRole("region", { name: "Historique du dossier" }).getByRole("listitem");
  await expect(history).toHaveCount(4);
  await expect(history.nth(2)).toContainText(
    /Informations demandées\s·\s1er\s+décembre à 15\s+h\s*Par Studio\s*Motif\s·\sVeuillez remplacer la photo de façade illisible\./u,
  );
  await expect(page.getByRole("region", { name: "Vérification de la boutique · En examen" })).toContainText(
    "Le dossier attend une décision.",
  );
  await expect(page.getByRole("region", { name: "Plans d’offre · Non évalués" })).toContainText(
    "Identité de règlement, préparation opérationnelle et activation du service à vérifier séparément.",
  );
  const actions = page.getByRole("region", { name: "Actions du dossier" });
  await expect(actions.getByRole("button")).toHaveText([
    "Demander une correction",
    "Préparer la décision",
    "Refuser le dossier",
  ]);
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/boutiques?statut=submitted",
  );
  await expect(page.getByRole("link", { name: "Boutiques" })).toHaveAttribute("aria-current", "true");
  await noFullPhone(page);
  await accessible(page);
  await shoot(page, "S03-dossier");
});

test("support reads the dossier and the documents' facts without the actions (spec §32)", async ({ page, context }) => {
  await openDossier(page, context, { getStudioOverview: "example=web-support" });
  await expect(page.getByText("Lecture seule · les décisions sont réservées aux administrateurs.")).toBeVisible();
  await expect(page.getByText("La consultation des pièces est réservée aux administrateurs.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Consulter la pièce/u })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Actions du dossier" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Pièce d’identité" })).toContainText("PDF");
  await accessible(page);
  await shoot(page, "S03-dossier-support", ["1280", "390"]);
});

test("a dossier waiting for the shop, or already decided, offers no decision", async ({ page, context }) => {
  await openDossier(page, context, { getStudioVerification: "example=web-awa-needs-information" });
  await expect(
    page.getByRole("region", { name: "Vérification de la boutique · Informations demandées" }),
  ).toContainText(
    /Demandé à la boutique\s·\sPhoto de la façade, Adresse de retrait[\s\S]*Motif\s·\sVeuillez confirmer l’adresse de retrait\./u,
  );
  const actions = page.getByRole("region", { name: "Actions du dossier" });
  await expect(actions).toContainText(
    "Aucune décision possible\u00a0: la boutique doit d’abord envoyer les informations demandées.",
  );
  await expect(actions.getByRole("button")).toHaveCount(0);
  await mock(context, { getStudioVerification: "example=web-awa-approved" });
  await page.reload();
  await expect(page.getByRole("region", { name: "Vérification de la boutique · Approuvée" })).toContainText(
    "Activités permises · Répondre aux recherches, Confirmer les Prix du Jour",
  );
  await expect(page.getByRole("region", { name: "Plans d’offre · En attente" })).toContainText(
    "Activation du service à vérifier séparément.",
  );
  await expect(page.getByRole("region", { name: "Actions du dossier" })).toContainText("Le dossier est déjà décidé.");
});

test("a dossier the API doesn't show answers as missing; one it can't read says so", async ({ page, context }) => {
  await signIn(context, { getStudioVerification: "code=404, example=NOT_FOUND" });
  await page.goto("/boutiques/ver_inconnu?file=approved");
  await expect(title(page)).toHaveText("Dossier introuvable");
  await expect(page.getByText("Ce dossier n’existe pas ou n’est plus accessible.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute(
    "href",
    "/boutiques?statut=approved",
  );
  await page.goto("/boutiques/..%2Foverview");
  await expect(title(page)).toHaveText("Dossier introuvable");
  await mock(context, { getStudioVerification: "code=502" });
  await page.goto("/boutiques/ver_maison_awa");
  await expect(page.getByRole("alert").filter({ hasText: "Dossier indisponible" })).toContainText(
    "Le service ne répond pas. Aucune donnée n’est affichée.",
  );
});

test("a document opens only through a link asked with a reason, shown in that link alone (F39, F40; T14)", async ({
  page,
  context,
}) => {
  await openDossier(page, context);
  expect(await page.content()).not.toContain("storage.example.invalid/object/sign");
  await page.getByRole("button", { name: "Consulter la pièce Pièce d’identité" }).click();
  await expect(title(page)).toHaveText("Consulter un document protégé");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText(/^Dossier Maison Awa$/u)).toBeVisible();
  const reason = page.getByRole("textbox", { name: "Motif de la consultation" });
  const prepare = page.getByRole("button", { name: "Préparer le lien du document" });
  await expect(prepare).toBeDisabled();
  await reason.focus();
  await reason.blur();
  await expect(page.getByText("Indiquez le motif de la consultation, en 500 caractères au plus.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S03-motif-d-ouverture");
  await reason.fill("  Vérifier l’identité de la gérante.  ");
  await prepare.click();
  await expect(title(page)).toHaveText("Document protégé");
  const link = page.getByRole("link", { name: "Ouvrir hors de Studio (nouvelle fenêtre)" });
  await expect(link).toHaveAttribute("href", READ_URL);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByText("Valide jusqu’au 2\u00a0décembre à 08:45.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Consultation autorisée pour ce dossier" })).toContainText(
    /Motif\s·\sVérifier l’identité de la gérante\.\s*Demande enregistrée\s·\s2\s+décembre à 08:40/u,
  );
  const [read] = await sent("/v1/studio/documents/doc_awa_identite/read-urls");
  expect(read?.method).toBe("POST");
  expect(read?.fields).toEqual({ reason: "Vérifier l’identité de la gérante." });
  expect(read?.idempotencyKey).toBeNull();
  expect(read?.bearer).toBe("mock-access-token-studio");
  // The URL is in its link alone: once in the page, never in the address bar or a cookie.
  const html = await page.content();
  expect(html.split("storage.example.invalid/object/sign").length - 1).toBe(1);
  expect(await page.locator(`a[href="${READ_URL}"]`).count()).toBe(1);
  expect(page.url()).not.toContain("storage.example");
  for (const cookie of await context.cookies()) {
    expect(decodeURIComponent(cookie.value)).not.toContain("storage.example");
  }
  await accessible(page);
  await shoot(page, "S03-document-protege");
  await page.getByRole("button", { name: "Revenir au dossier" }).click();
  await expect(title(page)).toHaveText("Dossier Maison Awa");
  // Focus goes back to the button that opened the document (T51).
  await expect(page.getByRole("button", { name: "Consulter la pièce Pièce d’identité" })).toBeFocused();
  expect(await page.content()).not.toContain("storage.example.invalid/object/sign");
});

test("a read whose session has ended goes to the sign-in, which says why, with no error on the way", async ({
  page,
  context,
}) => {
  await openDossier(page, context, { createDocumentReadUrl: "code=401, example=UNAUTHENTICATED" });
  await page.getByRole("button", { name: "Consulter la pièce Pièce d’identité" }).click();
  await page.getByRole("textbox", { name: "Motif de la consultation" }).fill("Vérifier l’identité.");
  await page.getByRole("button", { name: "Préparer le lien du document" }).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
  await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toBeVisible();
  await expect(page.getByText("Lien non préparé")).toHaveCount(0);
  expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain("__Host-mb_session");
});

test("an expired link leaves the page, and a new one asks the reason again, kept (F41; T1)", async ({
  page,
  context,
}) => {
  await openDossier(page, context, { createDocumentReadUrl: "example=web-link-soon" });
  await page.getByRole("button", { name: "Consulter la pièce Pièce d’identité" }).click();
  await page.getByRole("textbox", { name: "Motif de la consultation" }).fill("Vérifier l’identité.");
  await page.getByRole("button", { name: "Préparer le lien du document" }).click();
  await expect(title(page)).toHaveText("Document protégé");
  // Seven seconds on the API's clock, less the page's five-second margin, counted by the page itself.
  await expect(title(page)).toHaveText("Lien du document expiré", { timeout: 5000 });
  await expect(page.getByRole("link", { name: /Ouvrir hors de Studio/u })).toHaveCount(0);
  expect(await page.content()).not.toContain("storage.example.invalid/object/sign");
  await expect(page.getByRole("region", { name: "Lien expiré" })).toContainText(
    /Demandez un nouveau lien pour consulter la pièce\.\s*Expiration\s·\s2\s+décembre à 08:40/u,
  );
  await accessible(page);
  await shoot(page, "S03-lien-expire");
  await page.getByRole("button", { name: "Demander un nouveau lien" }).click();
  await expect(title(page)).toHaveText("Consulter un document protégé");
  await expect(page.getByRole("textbox", { name: "Motif de la consultation" })).toHaveValue("Vérifier l’identité.");
});

test("a read the API refuses or doesn't answer shows no link", async ({ page, context }) => {
  await openDossier(page, context, { createDocumentReadUrl: "code=502" });
  await page.getByRole("button", { name: "Consulter la pièce Justificatif de la boutique" }).click();
  await expect(page.getByText(/^Dossier Maison Awa\s·\sGounghin$/u)).toBeVisible();
  await page.getByRole("textbox", { name: "Motif de la consultation" }).fill("Contrôle de l’adresse.");
  await page.getByRole("button", { name: "Préparer le lien du document" }).click();
  const problem = page.getByRole("alert").filter({ hasText: "Lien non préparé" });
  await expect(problem).toContainText("Le service ne répond pas. Aucun lien n’est affiché.");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Motif de la consultation" })).toHaveValue("Contrôle de l’adresse.");
  await mock(context, {
    getStudioVerification: "example=web-awa",
    createDocumentReadUrl: "code=403, example=FORBIDDEN",
  });
  await page.getByRole("button", { name: "Préparer le lien du document" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  // An administrator holds the role, so the refusal isn't about roles: no link, only the reference.
  await expect(page.getByRole("region", { name: "Le service a refusé cette action." })).toContainText(
    /Rôle actif · Administration\s*Référence req_/u,
  );
  expect(await page.content()).not.toContain("storage.example.invalid/object/sign");
  await page.getByRole("button", { name: "Revenir au dossier" }).click();
  await expect(title(page)).toHaveText("Dossier Maison Awa");
});

test("a request for information names the items and one message for the shop, then is recorded (F53, F43)", async ({
  page,
  context,
}) => {
  await openDossier(page, context, { decideVerification: "example=web-awa-decided-asked" });
  await page.getByRole("button", { name: "Demander une correction" }).click();
  await expect(title(page)).toHaveText("Demander une correction");
  await expect(title(page)).toBeFocused();
  const send = page.getByRole("button", { name: "Envoyer la demande" });
  await expect(send).toBeDisabled();
  const items = page.getByRole("group", { name: "Éléments à compléter" });
  await expect(items.getByRole("checkbox")).toHaveCount(9);
  await items.getByRole("checkbox", { name: "Photo de la façade" }).check();
  await items.getByRole("checkbox", { name: "Adresse de retrait" }).check();
  await expect(send).toBeDisabled();
  await page
    .getByRole("textbox", { name: "Message à la boutique" })
    .fill("Veuillez remplacer la photo de façade illisible et confirmer l’adresse de retrait.");
  await expect(page.getByRole("region", { name: "Accès à la décision" })).toContainText(
    "Administration · autorisation accordée",
  );
  await accessible(page);
  await shoot(page, "S03-correction-demandee");
  await send.click();
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(page.getByText(/^Maison Awa\s·\s2 boutiques\s·\s2\s+décembre à 09:05$/u)).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Vérification de la boutique · Informations demandées" }),
  ).toContainText("Demandé à la boutique · Adresse de retrait, Photo de la façade");
  const [decision] = await sent(DECISIONS);
  expect(decision?.fields).toEqual({
    decision: "request_information",
    requested_items: "branch_address,branch_photo",
    reason: "Veuillez remplacer la photo de façade illisible et confirmer l’adresse de retrait.",
  });
  expect(decision?.ifMatch).toBe('"4"');
  expect(decision?.idempotencyKey).toMatch(UUID);
  await expect(page.getByRole("link", { name: "Revenir à la file de vérification" })).toHaveAttribute(
    "href",
    "/boutiques",
  );
});

test("a decision approves with the activities chosen, or restricts to those kept, with the reason (F54, F43)", async ({
  page,
  context,
}) => {
  await openDossier(page, context, { decideVerification: "example=web-awa-decided-restricted" });
  await page.getByRole("button", { name: "Préparer la décision" }).click();
  await expect(title(page)).toHaveText("Décision de vérification");
  await expect(page.getByText(/^Maison Awa\s·\s2 boutiques\s·\saperçu avant validation$/u)).toBeVisible();
  const choice = page.getByRole("group", { name: "Décision concernant la boutique" });
  await expect(choice.getByRole("radio", { name: "Approuver la boutique" })).toBeChecked();
  const confirm = page.getByRole("button", { name: "Confirmer la décision" });
  // Approving needs an activity and a note for the dossier, which the shop never reads.
  await expect(confirm).toBeDisabled();
  await page
    .getByRole("group", { name: "Activités permises" })
    .getByRole("checkbox", { name: "Répondre aux recherches" })
    .check();
  await expect(confirm).toBeDisabled();
  const note = page.getByRole("textbox", { name: "Note pour le dossier" });
  await expect(note).toHaveAccessibleDescription(/la boutique ne la lit pas/u);
  await note.fill("Note interne.");
  await expect(confirm).toBeEnabled();
  await expect(page.getByRole("region", { name: "Aperçu de l’effet" })).toContainText(/Boutique\s*Approuvée/u);
  // Restricting names the activities kept, and needs a reason the shop will read: the internal
  // note doesn't follow into it, and comes back with the approval.
  await choice.getByRole("radio", { name: "Approuver avec une restriction" }).check();
  await expect(page.getByRole("textbox", { name: "Motif de restriction" })).toHaveValue("");
  await choice.getByRole("radio", { name: "Approuver la boutique" }).check();
  await expect(note).toHaveValue("Note interne.");
  await choice.getByRole("radio", { name: "Approuver avec une restriction" }).check();
  await expect(page.getByRole("group", { name: "Activités conservées" })).toContainText(
    "Les activités non cochées sont retirées à la boutique.",
  );
  await expect(page.getByRole("region", { name: "Aperçu de l’effet" })).toContainText(/Boutique\s*Restreinte/u);
  await expect(confirm).toBeDisabled();
  await page.getByRole("textbox", { name: "Motif de restriction" }).fill("Stock à vérifier avant publication.");
  await expect(page.getByRole("region", { name: "Plans d’offre · Éligibilité séparée" })).toContainText(
    "Cette décision ne valide pas les vérifications du partenaire ni l’activation des participations payantes.",
  );
  await expect(page.getByText(/réexamen/u)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S03-decision");
  await confirm.click();
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(title(page)).toBeFocused();
  const recorded = page.getByRole("region", { name: "Vérification de la boutique · Restreinte" });
  await expect(recorded).toContainText("Activités permises · Répondre aux recherches");
  await expect(recorded).toContainText("Motif · Stock à vérifier avant publication.");
  await expect(page.getByRole("region", { name: "Suivi de la décision" })).toContainText(
    "Le motif est enregistré et transmis à la boutique.",
  );
  await expect(page.getByRole("region", { name: "Plans d’offre · Non évalués" })).toContainText(
    "Les vérifications des Plans d’offre restent distinctes de la décision de la boutique.",
  );
  const [decision] = await sent(DECISIONS);
  expect(decision?.fields).toEqual({
    decision: "restrict",
    permitted_activities: "answer_requests",
    reason: "Stock à vérifier avant publication.",
  });
  expect(decision?.ifMatch).toBe('"4"');
  await accessible(page);
  await shoot(page, "S03-decision-enregistree");
});

test("a restriction leaves out at least one activity: keeping all three says to approve instead", async ({
  page,
  context,
}) => {
  // The API refuses a restriction keeping every activity (422 INVALID_REQUEST naming
  // `permitted_activities`), so Studio says so before sending.
  await openDossier(page, context, { decideVerification: "example=web-awa-decided-restricted" });
  await page.getByRole("button", { name: "Préparer la décision" }).click();
  const choice = page.getByRole("group", { name: "Décision concernant la boutique" });
  await choice.getByRole("radio", { name: "Approuver avec une restriction" }).check();
  await page.getByRole("textbox", { name: "Motif de restriction" }).fill("Stock à vérifier avant publication.");
  const kept = page.getByRole("group", { name: "Activités conservées" });
  for (const activity of ["Répondre aux recherches", "Confirmer les Prix du Jour", "Proposer des Plans d’offre"]) {
    await kept.getByRole("checkbox", { name: activity }).check();
  }
  const confirm = page.getByRole("button", { name: "Confirmer la décision" });
  await expect(kept.getByRole("alert")).toHaveText(
    "Une restriction retire au moins une activité. Pour permettre les trois, choisissez «\u00a0Approuver la boutique\u00a0».",
  );
  await expect(kept.getByRole("checkbox", { name: "Répondre aux recherches" })).toHaveAttribute("aria-invalid", "true");
  await expect(confirm).toBeDisabled();
  await accessible(page);
  await shoot(page, "S03-decision-restriction-complete", ["1280", "390"]);
  await kept.getByRole("checkbox", { name: "Proposer des Plans d’offre" }).uncheck();
  await expect(kept.getByText(/^Une restriction retire/u)).toHaveCount(0);
  await expect(confirm).toBeEnabled();
  expect(await sent(DECISIONS)).toEqual([]);
});

test("a rejection needs the reason the shop will read, and is recorded (F42, F43)", async ({ page, context }) => {
  await openDossier(page, context, { decideVerification: "example=web-awa-decided-rejected" });
  await page.getByRole("button", { name: "Refuser le dossier" }).click();
  await expect(title(page)).toHaveText("Refuser le dossier");
  await expect(page.getByRole("region", { name: "Dossier Maison Awa" })).toContainText(
    /Vérification\s*En examen\s*Plans d’offre\s*Non évalués/u,
  );
  await expect(page.getByRole("region", { name: "Motif visible par la boutique" })).toContainText(
    "La boutique recevra le motif du refus.",
  );
  const confirm = page.getByRole("button", { name: "Confirmer le refus" });
  await expect(confirm).toBeDisabled();
  await page
    .getByRole("textbox", { name: "Motif du refus" })
    .fill("L’adresse de retrait et la façade n’ont pas pu être vérifiées.");
  await accessible(page);
  await shoot(page, "S03-refuser");
  await confirm.click();
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(page.getByRole("region", { name: "Vérification de la boutique · Refusée" })).toContainText(
    "Motif · L’adresse de retrait et la façade n’ont pas pu être vérifiées.",
  );
  expect((await sent(DECISIONS))[0]?.fields).toEqual({
    decision: "reject",
    reason: "L’adresse de retrait et la façade n’ont pas pu être vérifiées.",
  });
  await shoot(page, "S03-refus-enregistre", ["1280", "390"]);
});

test("a decision that got no answer may have been recorded: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await openDossier(page, context, { decideVerification: "code=502" });
  await page.getByRole("button", { name: "Refuser le dossier" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Adresse introuvable.");
  const confirm = page.getByRole("button", { name: "Confirmer le refus" });
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText(
    "Le service n’a pas répondu\u00a0: la décision a peut-être été enregistrée. Confirmez à nouveau sans rien modifier\u00a0: elle ne sera enregistrée qu’une fois.",
  );
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Motif du refus" })).toHaveValue("Adresse introuvable.");
  await confirm.click();
  await expect.poll(async () => (await sent(DECISIONS)).length).toBe(2);
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Adresse et façade introuvables.");
  await confirm.click();
  await expect.poll(async () => (await sent(DECISIONS)).length).toBe(3);
  const keys = (await sent(DECISIONS)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
  await shoot(page, "S03-decision-sans-reponse", ["1280", "390"]);
  // A decision may have gone through meanwhile (here, another operator's approval): the way back
  // reads the dossier again rather than showing the one read before.
  await mock(context, { getStudioVerification: "example=web-awa-approved" });
  await page.getByRole("button", { name: "Revenir au dossier" }).click();
  await expect(page.getByRole("region", { name: "Vérification de la boutique · Approuvée" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refuser le dossier" })).toHaveCount(0);
});

test("a refusal after a decision that got no answer says it may have been recorded, never that nothing changed", async ({
  page,
  context,
}) => {
  await openDossier(page, context, { decideVerification: "code=502" });
  await page.getByRole("button", { name: "Refuser le dossier" }).click();
  const reason = page.getByRole("textbox", { name: "Motif du refus" });
  await reason.fill("Adresse introuvable.");
  const confirm = page.getByRole("button", { name: "Confirmer le refus" });
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, {
    getStudioVerification: "example=web-awa",
    decideVerification: "code=422, example=INVALID_REQUEST",
  });
  await reason.fill("Adresse et façade introuvables.");
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Décision non enregistrée" });
  await expect(problem.getByRole("heading")).toBeFocused();
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const keys = (await sent(DECISIONS)).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
  await shoot(page, "S03-decision-refusee-apres-doute", ["1280", "390"]);
});

for (const [found, card, maybe] of [
  ["web-awa-rejected", "Une décision a été enregistrée", true],
  ["web-awa-approved", "Une autre décision a été enregistrée", false],
] as const) {
  test(`a decision found after one that got no answer is called another's only when this form couldn't have made it (${found}, F44)`, async ({
    page,
    context,
  }) => {
    await openDossier(page, context, { decideVerification: "code=502" });
    await page.getByRole("button", { name: "Refuser le dossier" }).click();
    const reason = page.getByRole("textbox", { name: "Motif du refus" });
    await reason.fill("Adresse introuvable.");
    await page.getByRole("button", { name: "Confirmer le refus" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
    // The edited refusal, under a new key, meets a decision recorded meanwhile: the first refusal's,
    // if it's a refusal; another operator's, if not.
    await mock(context, {
      getStudioVerification: `example=${found}`,
      decideVerification: "code=409, example=STATE_CONFLICT",
    });
    await reason.fill("Adresse et façade introuvables.");
    await page.getByRole("button", { name: "Confirmer le refus" }).click();
    await expect(title(page)).toHaveText("Le dossier a changé");
    const conflict = page.getByRole("region", { name: card });
    await expect(conflict).toBeVisible();
    const yours = page.getByText(
      "Un envoi précédent est resté sans réponse\u00a0: la décision enregistrée est peut-être la vôtre.",
    );
    await expect(yours).toHaveCount(maybe ? 1 : 0);
    // Not this refusal's status: the first may still have been recorded before it, and the card says so.
    await expect(
      conflict.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
    ).toHaveCount(maybe ? 0 : 1);
    await expect(page.getByRole("region", { name: "Votre motif saisi" })).toContainText(
      "Adresse et façade introuvables.",
    );
    if (maybe) {
      await expect(page.getByText("Une autre décision a été enregistrée")).toHaveCount(0);
      await accessible(page);
      await shoot(page, "S03-conflit-apres-doute", ["1280", "390"]);
    }
  });
}

test("a decision whose session has ended goes to the sign-in, which says why", async ({ page, context }) => {
  await openDossier(page, context, { decideVerification: "code=401, example=UNAUTHENTICATED" });
  await page.getByRole("button", { name: "Refuser le dossier" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Adresse introuvable.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
  await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toBeVisible();
});

test("an approval is recorded with its note, which stays in the dossier's history (F43)", async ({ page, context }) => {
  await openDossier(page, context, { decideVerification: "example=web-awa-decided-approved" });
  await page.getByRole("button", { name: "Préparer la décision" }).click();
  for (const activity of ["Répondre aux recherches", "Confirmer les Prix du Jour", "Proposer des Plans d’offre"]) {
    await page.getByRole("group", { name: "Activités permises" }).getByRole("checkbox", { name: activity }).check();
  }
  await page.getByRole("textbox", { name: "Note pour le dossier" }).fill("Pièces et adresse conformes.");
  await page.getByRole("button", { name: "Confirmer la décision" }).click();
  await expect(title(page)).toHaveText("Décision enregistrée");
  await expect(page.getByRole("region", { name: "Vérification de la boutique · Approuvée" })).toContainText(
    "Note · Pièces et adresse conformes.",
  );
  await expect(page.getByRole("region", { name: "Suivi de la décision" })).toContainText(
    "La décision est enregistrée et la boutique en est informée. La note reste dans l’historique du dossier.",
  );
  await expect(page.getByText(/transmis à la boutique/u)).toHaveCount(0);
  const [decision] = await sent(DECISIONS);
  expect(decision?.fields).toEqual({
    decision: "approve",
    permitted_activities: "answer_requests,confirm_daily_prices,offer_plans",
    reason: "Pièces et adresse conformes.",
  });
});

for (const [code, card] of [
  ["VERSION_CONFLICT", "Le dossier a été modifié"],
  ["STATE_CONFLICT", "Une autre décision a été enregistrée"],
] as const) {
  test(`a dossier that changed meanwhile (${code}) reloads before any decision, the reason kept (F44)`, async ({
    page,
    context,
  }) => {
    await openDossier(page, context, { decideVerification: `code=409, example=${code}` });
    await page.getByRole("button", { name: "Refuser le dossier" }).click();
    await page.getByRole("textbox", { name: "Motif du refus" }).fill("Adresse introuvable.");
    // Meanwhile another operator approved it: the page reads the dossier again behind the conflict.
    await mock(context, {
      getStudioVerification: "example=web-awa-approved",
      decideVerification: `code=409, example=${code}`,
    });
    await page.getByRole("button", { name: "Confirmer le refus" }).click();
    await expect(title(page)).toHaveText("Le dossier a changé");
    const conflict = page.getByRole("region", { name: card });
    await expect(conflict).toContainText(
      "Votre aperçu du dossier est périmé. Rechargez le dossier avant toute nouvelle décision.",
    );
    await expect(conflict).toContainText(/Vérification\s·\sApprouvée\s·\s2\s+décembre à 09:05/u);
    await expect(page.getByRole("region", { name: "Votre motif saisi" })).toContainText("Adresse introuvable.");
    await expect(page.getByRole("button", { name: "Confirmer la décision" })).toBeDisabled();
    await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveAttribute("href", "/boutiques");
    if (code === "STATE_CONFLICT") {
      await accessible(page);
      await shoot(page, "S03-conflit-de-version");
    }
    await page.getByRole("button", { name: "Recharger le dossier" }).click();
    await expect(title(page)).toHaveText("Dossier Maison Awa");
    await expect(page.getByRole("region", { name: "Vérification de la boutique · Approuvée" })).toBeVisible();
  });
}

test("the reason kept from a conflict starts the next decision", async ({ page, context }) => {
  await openDossier(page, context, { decideVerification: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Refuser le dossier" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Adresse introuvable.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await page.getByRole("button", { name: "Recharger le dossier" }).click();
  await page.getByRole("button", { name: "Refuser le dossier" }).click();
  await expect(page.getByRole("textbox", { name: "Motif du refus" })).toHaveValue("Adresse introuvable.");
  // Back from a form forgets what it held.
  await page.getByRole("button", { name: "Revenir au dossier" }).click();
  await page.getByRole("button", { name: "Refuser le dossier" }).click();
  await expect(page.getByRole("textbox", { name: "Motif du refus" })).toHaveValue("");
});

test("an approval's note kept from a conflict never lands in a field the shop reads", async ({ page, context }) => {
  await openDossier(page, context, { decideVerification: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Préparer la décision" }).click();
  await page
    .getByRole("group", { name: "Activités permises" })
    .getByRole("checkbox", { name: "Répondre aux recherches" })
    .check();
  await page.getByRole("textbox", { name: "Note pour le dossier" }).fill("Note interne.");
  await page.getByRole("button", { name: "Confirmer la décision" }).click();
  await expect(page.getByRole("region", { name: "Votre motif saisi" })).toContainText("Note interne.");
  await page.getByRole("button", { name: "Recharger le dossier" }).click();
  await page.getByRole("button", { name: "Demander une correction" }).click();
  await expect(page.getByRole("textbox", { name: "Message à la boutique" })).toHaveValue("");
});

test("a decision the API refuses for want of a role shows the refused state and keeps the session", async ({
  page,
  context,
}) => {
  await openDossier(page, context, { decideVerification: "code=403, example=FORBIDDEN" });
  await page.getByRole("button", { name: "Préparer la décision" }).click();
  await page
    .getByRole("group", { name: "Activités permises" })
    .getByRole("checkbox", { name: "Proposer des Plans d’offre" })
    .check();
  await page.getByRole("textbox", { name: "Note pour le dossier" }).fill("Pièces conformes.");
  await page.getByRole("button", { name: "Confirmer la décision" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Le service a refusé cette action.")).toBeVisible();
  await page.getByRole("button", { name: "Revenir au dossier" }).click();
  await expect(title(page)).toHaveText("Dossier Maison Awa");
});
