// S03's own check of an address, against the contract's mock (FQ146; spec §18, §19, §32; ux §19; T6, T7,
// T9, T13, T14, T54): the addresses shops added once their file was sent, in one list by state and page;
// one address's page, its shop named, its photos and documents closed until they're asked for; and Studio's
// three answers, checked before they're sent, with what Studio's server sent the API and what the page says
// they do: with the shop's file approved, and without. How a file's forms behave (a lost answer, a form at a
// time, a document's link) is verification.spec.ts's: these are the same forms.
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

const CHECKS = "/v1/studio/branch-checks";
const ADDRESS = "/boutiques/adresses/br_awa_dassasgho";
const DECISIONS = `${CHECKS}/br_awa_dassasgho/decisions`;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const rows = (page: Page) =>
  page.getByRole("table", { name: "Nouvelles adresses", exact: true }).locator("tbody").getByRole("row");
const state = (page: Page) =>
  page.getByRole("form", { name: "Filtrer la liste" }).getByRole("combobox", { name: "État" });
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const decision = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });
const row = (page: Page, name: RegExp) => actions(page).locator("summary").filter({ hasText: name });
const form = (page: Page) => actions(page).locator("details[open]");
const result = (page: Page) => page.locator("#result-title");
const checked = (page: Page) => form(page).locator(".facts > div");
const asked = async (path: string) =>
  (await seenByApi())
    .filter((r) => r.method === "GET" && r.path.split("?")[0] === path)
    .map((r) => Object.fromEntries(new URLSearchParams(r.path.split("?")[1] ?? "")));
const sent = async () => (await seenByApi()).filter((r) => r.path === DECISIONS);

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

async function openAddress(page: Page, context: BrowserContext, example = "web-branch-check"): Promise<void> {
  await signIn(context, { getStudioBranchCheck: `example=${example}` });
  await page.goto(ADDRESS);
  await expect(title(page)).toHaveText(/^Awa Dassasgho\s· Dassasgho$/u);
}

/** Has the open form checked, and waits for the check. */
async function toCheck(page: Page): Promise<void> {
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
}

/** Presses a button and waits for Studio's server to answer the step. */
async function press(page: Page, name: string): Promise<void> {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === ADDRESS,
  );
  await form(page).getByRole("button", { name, exact: true }).click();
  await answered;
}

test("Nouvelles adresses lists those that wait, the longest sent first, by state and page", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioBranchChecks: "example=web-branch-checks" });
  await page.goto("/boutiques/adresses");
  await expect(title(page)).toHaveText("Nouvelles adresses");
  await standsIn(page, "Boutiques", { tab: "Nouvelles adresses" });
  await expect(page.locator(".page-head")).toContainText(
    /Les acheteurs ne la voient qu’une fois l’adresse et le dossier approuvés\.\s*Dernière actualisation · 3\s+décembre à 10:20$/u,
  );
  expect(await asked(CHECKS)).toEqual([{ state: "submitted" }]);
  await expect(page.getByRole("columnheader")).toHaveText(["Adresse", "Boutique", "Envoyée", "Action"]);
  await expect(rows(page)).toHaveText([
    /^Faso Ménage 5\s· Pissy\s*Faso Ménage\s*2\s+décembre à 11\s+h\s*Examiner l’adresse Faso Ménage 5\s· Pissy, br_faso_menage_5$/u,
    /^Awa Dassasgho\s· Dassasgho\s*Maison Awa\s*3\s+décembre à 09:05\s*Examiner l’adresse/u,
  ]);
  await expect(state(page)).toHaveValue("");
  await expect(state(page).locator("option")).toHaveText([
    "À examiner",
    "Informations demandées",
    "Vérifiée",
    "Refusée",
  ]);
  await accessible(page);
  await shoot(page, "S03-nouvelles-adresses");
  await resetSeen();
  await page.getByRole("link", { name: "Page suivante" }).click();
  await expect(page).toHaveURL(`${BASE}/boutiques/adresses?curseur=page-2`);
  expect(await asked(CHECKS)).toEqual([{ state: "submitted", cursor: "page-2" }]);
  // Another state is another list: nothing there is left to examine, and an address's page leads back to it.
  await mock(context, {
    listStudioBranchChecks: "example=web-branch-checks-approved",
    getStudioBranchCheck: "example=web-branch-check-approved",
  });
  await resetSeen();
  await page.goto("/boutiques/adresses?statut=approved");
  expect(await asked(CHECKS)).toEqual([{ state: "approved" }]);
  await expect(state(page)).toHaveValue("approved");
  await rows(page)
    .getByRole("link", { name: /^Voir l’adresse Awa Dassasgho/u })
    .click();
  await expect(page).toHaveURL(`${BASE}${ADDRESS}?statut=approved`);
  await expect(page.locator(".page-head .badge")).toHaveText("Vérifiée");
  await expect(wayBack(page)).toHaveAttribute("href", "/boutiques/adresses?statut=approved");
});

test("with none to examine the list says so; with none in a state, it leads back to those to examine", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioBranchChecks: "example=empty" });
  await page.goto("/boutiques/adresses");
  const empty = page.getByRole("region", { name: "Aucune adresse à examiner" });
  await expect(empty).toContainText("Une adresse apparaît ici dès qu’une boutique l’envoie.");
  await expect(empty.getByRole("link")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S03-nouvelles-adresses-aucune", ["1280", "390"]);
  await page.goto("/boutiques/adresses?statut=rejected");
  await expect(page.getByRole("region", { name: "Aucune adresse dans cet état" }).getByRole("link")).toHaveAttribute(
    "href",
    "/boutiques/adresses",
  );
  // A page that has emptied since opens the first.
  await page.goto("/boutiques/adresses?statut=approved&curseur=page-9");
  await expect(page).toHaveURL(`${BASE}/boutiques/adresses?statut=approved`);
  await mock(context, { listStudioBranchChecks: "code=502" });
  await page.goto("/boutiques/adresses?statut=approved");
  const unread = page.getByRole("alert").filter({ hasText: "Adresses indisponibles" });
  await expect(unread).toContainText("Le service ne répond pas.");
  await expect(unread.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/boutiques/adresses?statut=approved",
  );
});

test("an address's page: its shop, where it is, what was asked, what to check, its history and three answers", async ({
  page,
  context,
}) => {
  await openAddress(page, context);
  await standsIn(page, "Boutiques", { back: "Nouvelles adresses" });
  await expect(page.locator(".page-head")).toContainText(
    /À examiner\s*Envoyée le 3\s+décembre à 09:05\s*Dernière actualisation · 3\s+décembre à 10:20$/u,
  );
  const info = page.getByRole("region", { name: "Informations de l’adresse" });
  await expect(info.locator(".facts > div")).toHaveText([
    /^Boutique\s*Maison Awa$/u,
    /^Dossier de la boutique\s*Vérifiée$/u,
    /^Téléphone\s*\+226\s••\s••\s••\s27$/u,
    /^Localité\s*Ouagadougou$/u,
    /^Adresse\s*Adresse fictive, Dassasgho$/u,
    /^Repère\s*Face au repère fictif$/u,
    /^Horaires\s*Lundi et mardi\s·\s8\sh\s–\s18\sh\s*Mercredi au dimanche\s·\sFermé$/u,
    /^Éléments demandés\s*Justificatif de la boutique$/u,
    /^Note de la boutique\s*Voici le bail de la boutique\.$/u,
    /^Identifiant\s*br_awa_dassasgho$/u,
  ]);
  await expect(info.getByRole("link", { name: "Maison Awa" })).toHaveAttribute("href", "/boutiques/mer_maison_awa");
  const checks = page.getByRole("region", { name: "Éléments à vérifier" });
  await expect(checks.locator(".checks > li")).toHaveText([
    /^Photo de la façade\s*Ouvrir la photo 1 \(nouvelle fenêtre\)$/u,
    /^Justificatif de la boutique\s*PDF\s·\s214\sko\s·\senvoyée le 3\s+décembre à 9\s+h\s*Consulter la pièce/u,
  ]);
  await expect(page.getByRole("main").locator("img")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Historique" }).getByRole("listitem")).toHaveText([
    /^Adresse envoyée\s*La boutique\s·\s2\s+décembre à 16:10$/u,
    /^Informations demandées\s*Studio\s·\s2\s+décembre à 17:30\s*Message lu par la boutique\s*Envoyez un document/u,
    /^Adresse envoyée\s*La boutique\s·\s3\s+décembre à 09:05$/u,
  ]);
  await expect(actions(page).locator("summary")).toHaveText(["Demander des informations", "Approuver", "Refuser"]);
  // No whole number, whoever it belongs to (T13).
  expect(await page.locator("body").innerText()).not.toMatch(/(?:\d[\s.\u00a0\u202f-]?){8,}/u);
  await accessible(page);
  await shoot(page, "S03-adresse");
});

test("information is asked for the address alone: what the shop can send again, never its identity", async ({
  page,
  context,
}) => {
  await openAddress(page, context);
  await row(page, /^Demander des informations$/u).click();
  await expect(form(page)).toContainText("La boutique complète l’adresse, puis la renvoie.");
  const items = form(page).getByRole("group", { name: "Éléments à compléter" });
  await expect(items.locator("label")).toHaveText([
    "Adresse de retrait",
    "Zone",
    "Horaires",
    "Photo de la façade",
    "Justificatif de la boutique",
  ]);
  await items.getByRole("checkbox", { name: "Photo de la façade" }).check();
  await items.getByRole("checkbox", { name: "Horaires" }).check();
  await form(page)
    .getByRole("textbox", { name: "Message lu par la boutique" })
    .fill("La façade ne se voit pas en entier. Quels sont vos horaires le samedi ?");
  await accessible(page);
  await shoot(page, "S03-adresse-demande", ["1280", "390"]);
  await mock(context, {
    getStudioBranchCheck: "example=web-branch-check-asked",
    decideBranchCheck: "example=web-branch-check-decided-asked",
  });
  await press(page, "Envoyer la demande");
  await expect(result(page)).toHaveText("Demande envoyée");
  await expect(result(page)).toBeFocused();
  await expect(decision(page)).toContainText("La boutique peut compléter l’adresse et la renvoyer.");
  await expect(decision(page)).toContainText(
    /La boutique doit d’abord compléter l’adresse\. .*Éléments demandés\s*Horaires\s*Photo de la façade/u,
  );
  // Said beside the actions, and nowhere else.
  await expect(page.getByText("Éléments demandés")).toHaveCount(1);
  const [request] = await sent();
  expect(request?.fields).toEqual({
    decision: "request_information",
    requested_items: "branch_hours,branch_photo",
    reason: "La façade ne se voit pas en entier. Quels sont vos horaires le samedi ?",
  });
  expect(request?.ifMatch).toBe('"3"');
});

test("an approval says what buyers see of the address at once, and that it isn't taken back; its note stays in Studio", async ({
  page,
  context,
}) => {
  await openAddress(page, context);
  await row(page, /^Approuver$/u).click();
  // The shop's activities and its owner's name are its file's.
  await expect(form(page).getByRole("checkbox")).toHaveCount(0);
  await expect(form(page).getByRole("textbox")).toHaveCount(1);
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(form(page).getByText("Écrivez une note, en 500 caractères au plus.")).toBeVisible();
  const note = form(page).getByRole("textbox", { name: "Note interne", exact: true });
  await expect(note).toHaveAccessibleDescription(/jamais lue par la boutique\./u);
  await note.fill("Bail et façade conformes.");
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Approuver l’adresse$/u,
    /^Concerne\s*Awa Dassasgho\s· Dassasgho$/u,
    /^Dès la confirmation\s*La page publique de l’adresse devient visible\. La boutique y reçoit des demandes si ses activités le permettent\.\s*Studio ne permet pas de revenir sur cette décision\.$/u,
    /^Note interne\s*Bail et façade conformes\.$/u,
  ]);
  expect(await sent()).toEqual([]);
  await accessible(page);
  await shoot(page, "S03-adresse-approbation");
  await mock(context, {
    getStudioBranchCheck: "example=web-branch-check-approved",
    decideBranchCheck: "example=web-branch-check-decided-approved",
  });
  await press(page, "Confirmer et approuver");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(page.locator(".page-head .badge")).toHaveText("Vérifiée");
  await expect(page.locator(".page-head")).not.toContainText("Envoyée le");
  await expect(decision(page)).toContainText(
    /Adresse approuvée\s*Décidée\s*3\s+décembre à 10:25\s*Note interne\s*Bail et façade conformes\./u,
  );
  await expect(actions(page)).toHaveCount(0);
  const requests = await sent();
  expect(requests).toHaveLength(1);
  expect(requests[0]?.fields).toEqual({ decision: "approve", reason: "Bail et façade conformes." });
  expect(requests[0]?.ifMatch).toBe('"3"');
  await accessible(page);
  await shoot(page, "S03-adresse-approuvee", ["1280", "390"]);
});

test("approved while its shop waits or was refused, the address opens to nobody, and Studio says which", async ({
  page,
  context,
}) => {
  const said = [
    [
      "web-branch-check-shop-waiting",
      /Dossier de la boutique\s*À examiner/u,
      /^Dès la confirmation\s*Rien ne change pour les acheteurs tant que le dossier de la boutique n’est pas approuvé\./u,
    ],
    [
      "web-branch-check-shop-refused",
      /Dossier de la boutique\s*Refusée/u,
      /^Dès la confirmation\s*La boutique a été refusée\s: approuver cette adresse ne change rien pour les acheteurs\./u,
    ],
  ] as const;
  for (const [example, file, effect] of said) {
    await openAddress(page, context, example);
    await expect(page.getByRole("region", { name: "Informations de l’adresse" })).toContainText(file);
    // A refused shop can send nothing more: nothing is asked of it, and a refusal doesn't suggest it.
    const refused = example === "web-branch-check-shop-refused";
    await expect(row(page, /^Demander des informations$/u)).toHaveCount(refused ? 0 : 1);
    await row(page, /^Approuver$/u).click();
    const note = form(page).getByRole("textbox", { name: "Note interne", exact: true });
    await note.fill("Bail conforme.");
    await toCheck(page);
    await expect(checked(page).nth(2)).toHaveText(effect);
    // The words are taken up again where they were left: an address's form begins with its text.
    await form(page).getByRole("button", { name: "Modifier", exact: true }).click();
    await expect(note).toBeFocused();
    await expect(note).toHaveValue("Bail conforme.");
  }
  // The last one, refused: its refusal suggests neither another try nor asking for more.
  await row(page, /^Refuser$/u).click();
  await form(page).getByRole("textbox", { name: "Motif lu par la boutique" }).fill("Boutique refusée.");
  await toCheck(page);
  await expect(checked(page).nth(2)).toHaveText(
    /^Dès la confirmation\s*Les acheteurs ne verront pas cette adresse, et la boutique ne pourra pas la renvoyer\.$/u,
  );
});

test("a refusal says it's for good, and what the shop can do; an address changed meanwhile is read again first", async ({
  page,
  context,
}) => {
  await openAddress(page, context);
  await row(page, /^Refuser$/u).click();
  const reason = form(page).getByRole("textbox", { name: "Motif lu par la boutique" });
  await expect(reason).toHaveAccessibleDescription(/^Dites pourquoi l’adresse ne peut pas être acceptée\./u);
  await reason.fill("Le bail est au nom d’une autre boutique.");
  await toCheck(page);
  await expect(checked(page).nth(0)).toHaveText(/^Décision\s*Refuser l’adresse$/u);
  await expect(checked(page).nth(2)).toHaveText(
    /^Dès la confirmation\s*Les acheteurs ne verront pas cette adresse, et la boutique ne pourra pas la renvoyer\.\s*Elle pourra l’ajouter à nouveau, pour une autre vérification\. Si un élément est à corriger, demandez-le plutôt\.$/u,
  );
  await shoot(page, "S03-adresse-refus", ["1280", "390"]);
  await mock(context, {
    getStudioBranchCheck: "example=web-branch-check-moved",
    decideBranchCheck: "code=409, example=VERSION_CONFLICT",
  });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("L’adresse a changé");
  await expect(result(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Informations de l’adresse" })).toContainText(
    "À côté du repère fictif",
  );
  await expect(reason).toHaveValue("Le bail est au nom d’une autre boutique.");
  await toCheck(page);
  await mock(context, {
    getStudioBranchCheck: "example=web-branch-check-rejected",
    decideBranchCheck: "example=web-branch-check-decided-rejected",
  });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(decision(page)).toContainText(/Adresse refusée\s*Décidée/u);
  expect((await sent()).map((r) => r.ifMatch)).toEqual(['"3"', '"4"']);
  expect((await sent()).at(-1)?.fields).toEqual({
    decision: "reject",
    reason: "Le bail est au nom d’une autre boutique.",
  });
});

test("support reads the address without its documents or an answer; a role with no part in it, neither page (spec §32)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioOverview: "example=web-support",
    getStudioBranchCheck: "example=web-branch-check",
    listStudioBranchChecks: "example=web-branch-checks",
  });
  await page.goto(ADDRESS);
  await expect(page.getByText("Seul un administrateur peut ouvrir les pièces.")).toBeVisible();
  await expect(decision(page)).toContainText("Seul un administrateur peut décider de cette adresse.");
  await expect(page.getByRole("main").locator("form, button, summary")).toHaveCount(0);
  await accessible(page);
  await page.goto("/boutiques/adresses");
  await expect(rows(page).getByRole("link").first()).toHaveText(/^Voir l’adresse Faso Ménage 5/u);
  const refused = "code=403, example=FORBIDDEN";
  await mock(context, { listStudioBranchChecks: refused, getStudioBranchCheck: refused });
  for (const path of ["/boutiques/adresses", ADDRESS]) {
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
    await expect(page.getByText("Awa Dassasgho")).toHaveCount(0);
  }
});

test("an address judged with its shop's file, or that the API doesn't show, is missing; one it can't read says so (T7)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioBranchCheck: "code=404, example=NOT_FOUND" });
  await page.goto("/boutiques/adresses/br_maison_awa_gounghin?statut=approved");
  await expect(title(page)).toHaveText("Adresse introuvable");
  await expect(page.getByText("la boutique ne l’a pas envoyée pour une vérification à part.")).toBeVisible();
  await expect(wayBack(page)).toHaveAttribute("href", "/boutiques/adresses?statut=approved");
  // Nothing at all is asked for no id.
  await resetSeen();
  await page.goto("/boutiques/adresses/..%2Foverview");
  await expect(title(page)).toHaveText("Adresse introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith(CHECKS))).toEqual([]);
  await mock(context, { getStudioBranchCheck: "code=502" });
  await page.goto(ADDRESS);
  const unread = page.getByRole("alert").filter({ hasText: "Page de l’adresse indisponible" });
  await expect(unread).toContainText("Le service ne répond pas. Aucune donnée n’est affichée.");
  // Gone while it was being answered: nothing of the shop stays on the page.
  await openAddress(page, context);
  await row(page, /^Refuser$/u).click();
  await form(page).getByRole("textbox", { name: "Motif lu par la boutique" }).fill("Adresse introuvable.");
  await toCheck(page);
  await mock(context, { decideBranchCheck: "code=404, example=NOT_FOUND" });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Adresse introuvable");
  await expect(page.getByRole("main")).not.toContainText("Maison Awa");
});
