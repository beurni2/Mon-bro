// S02's decisions on a buyer's suggestion against the contract's mock (studio §6.2, §12 FS-02, §14.1,
// §15; cat §6.3; FQ55; T9, T13, T54): the Télésahel 43 pouces the buyer suggested
// (e2e/submission-fixtures.ts) resolved to a published entry found in Studio's catalog, sent back
// with a question, or refused, as e2e/decisions.spec.ts does for a shop's proposal, with what Studio's
// server sent the API. A buyer registers nothing: no box says it's the product described, and the
// check says what the buyer does next. Every answer plants the buyer's details beside the suggestion:
// no page and no action's answer holds them (T9, T13).
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { accessible, mock, plant, resetSeen, seenByApi, shoot, studioSession, wayBack } from "./helpers.ts";
import { PLANTED_BUYER, SUGGESTION_ASKED, SUGGESTION_NOTE, SUGGESTION_REJECTED } from "./submission-fixtures.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const SUGGESTION = "/catalogue/suggestions/csg_telesahel_43ts";
const READ = "/v1/studio/catalog-suggestions/csg_telesahel_43ts";
const DECISIONS = `${READ}/decisions`;
const TELESAHEL = "var_telesahel_43ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const decision = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });
const row = (page: Page, name: string): Locator => actions(page).locator("summary").filter({ hasText: name });
const form = (page: Page): Locator => actions(page).locator("details[open]");
const result = (page: Page) => page.locator("#result-title");
const check = (page: Page) => page.getByRole("heading", { name: "Vérifiez avant de confirmer" });
const checked = (page: Page) => form(page).locator(".facts > div");
const note = (page: Page) => form(page).getByRole("textbox", { name: "Note interne", exact: true });
const reason = (page: Page) => form(page).getByRole("textbox", { name: "Motif lu par l’acheteur" });
const message = (page: Page) => form(page).getByRole("textbox", { name: "Message lu par l’acheteur" });

/** The mock's answers from now on: the suggestion as read, then a decision's. */
const answers = (context: BrowserContext, example: string, decideCatalogSuggestion?: string) =>
  mock(context, {
    getStudioCatalogSuggestion: `example=${example}`,
    listCategories: "example=web-categories-tv",
    ...(decideCatalogSuggestion === undefined ? {} : { decideCatalogSuggestion }),
  });

async function openSuggestion(page: Page, context: BrowserContext, example = "web-suggestion-answered"): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await answers(context, example);
  await resetSeen();
  await page.goto(SUGGESTION);
  await expect(title(page)).toHaveText("Suggestion de produit");
}

/** Looks for a published entry in the open form, and waits for what it found. */
async function search(page: Page, q: string): Promise<Locator> {
  const words = form(page).getByRole("searchbox", { name: "Nom, marque, référence ou code-barres" });
  await words.fill(q);
  const results = form(page).getByRole("group", { name: `Résultats pour «\u00a0${q}\u00a0»` });
  await expect(results).toBeVisible();
  // What it found is said, and the focus stays with the words.
  await expect(form(page).locator(".live-status")).toHaveText(`Résultats pour «\u00a0${q}\u00a0»`);
  await expect(words).toBeFocused();
  return results;
}

async function toCheck(page: Page): Promise<void> {
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(check(page)).toBeFocused();
}

/** Presses a button and waits for Studio's server to answer the step. */
async function press(page: Page, name: string): Promise<void> {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === SUGGESTION,
  );
  await form(page).getByRole("button", { name, exact: true }).click();
  await answered;
}

/** The answer to the server action a click sends, read through the route as Studio's server sent it
 * (e2e/decisions.spec.ts `actionAnswer`): the page's HTML after it lacks the action's payload. */
async function actionAnswer(page: Page, click: () => Promise<void>): Promise<string> {
  const path = (url: URL) => url.pathname === SUGGESTION;
  let answer: string | undefined;
  await page.route(path, async (route) => {
    if (route.request().method() !== "POST" || answer !== undefined) {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    answer = await response.text();
    await route.fulfill({ response });
  });
  await click();
  await expect.poll(() => answer).toBeDefined();
  await page.unroute(path);
  return answer ?? "";
}

function noBuyer(text: string): void {
  for (const planted of [PLANTED_BUYER.display_name, PLANTED_BUYER.phone, PLANTED_BUYER.phone.slice(1)]) {
    expect(text).not.toContain(planted);
  }
}

test("a published entry found in Studio's catalog is checked, then given to the buyer, who checks it and publishes their own request", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context);
  noBuyer(await page.content());
  await row(page, "Chercher un produit existant").click();
  const results = await search(page, "tele 43");
  // Studio's catalog answers a draft too (the contract's example): only the published entries are
  // offered, families and variants, each saying which it is.
  await expect(results.locator("label")).toHaveCount(3);
  await expect(results.locator("label").nth(1)).toHaveText(
    /^Smart TV 43 pouces\s*Produit général\s+· Écran\s+: 43 pouces$/u,
  );
  await expect(results.locator("label").nth(2)).toHaveText(
    /^Télésahel 43TS · 43 pouces\s*Produit exact\s+· Télésahel\s+· 43TS\s+· À l’unité\s+· Écran\s+: 43 pouces$/u,
  );
  expect((await sent("/v1/studio/catalog-entries")).at(-1)?.path).toBe(
    "/v1/studio/catalog-entries?q=tele+43&state=published",
  );
  await expect(form(page).getByRole("checkbox")).toHaveCount(0);
  await expect(form(page)).toContainText("Gardée par Studio, jamais lue par l’acheteur.");
  await accessible(page);
  await shoot(page, "S02-suggestion-resolution");
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await note(page).fill("  Même téléviseur que la variante publiée. ");
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Indiquer ce produit à l’acheteur$/u,
    /^Produit envoyé\s*Télévision Télésahel 43 pouces$/u,
    /^Produit choisi\s*Télésahel 43TS · 43 pouces/u,
    /^Note interne\s*Même téléviseur que la variante publiée\.$/u,
  ]);
  await expect(form(page)).toContainText(
    "L’acheteur vérifie ce produit avant de publier sa demande. Rien n’est envoyé aux boutiques.",
  );
  await accessible(page);
  await shoot(page, "S02-suggestion-verification", ["1280", "390"]);
  await answers(context, "web-suggestion-resolved", "example=web-suggestion-decided-resolved");
  noBuyer(await actionAnswer(page, () => press(page, "Confirmer et indiquer ce produit")));
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(decision(page).getByRole("link", { name: "Télésahel 43TS · 43 pouces" })).toHaveAttribute(
    "href",
    `/catalogue/produits/${TELESAHEL}`,
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  const [request] = await sent(DECISIONS);
  expect(request?.body).toEqual({
    outcome: "resolve",
    entry_id: TELESAHEL,
    reason: "Même téléviseur que la variante publiée.",
  });
  expect(request?.ifMatch).toBe('"3"');
  expect(request?.idempotencyKey).toMatch(UUID);
  expect(request?.bearer).toBe("mock-access-token-studio");
  noBuyer(await page.content());
  await accessible(page);
  await shoot(page, "S02-suggestion-decision-enregistree");
});

test("a question goes to the buyer from its form, with Studio's own note apart (F28)", async ({ page, context }) => {
  await openSuggestion(page, context);
  await row(page, "Demander des informations").click();
  await expect(form(page)).toContainText("Mon Bro tutoie les acheteurs.");
  await accessible(page);
  await shoot(page, "S02-suggestion-precision");
  await message(page).fill(SUGGESTION_ASKED);
  await form(page).getByRole("textbox", { name: "Note interne (optionnelle)" }).fill(SUGGESTION_NOTE);
  await answers(context, "web-suggestion-asked", "example=web-suggestion-decided-asked");
  noBuyer(await actionAnswer(page, () => press(page, "Envoyer la demande")));
  await expect(result(page)).toHaveText("Demande envoyée");
  await expect(result(page)).toBeFocused();
  await expect(decision(page)).toContainText("L’acheteur peut y répondre depuis sa suggestion.");
  await expect(decision(page)).toContainText("L’acheteur doit d’abord répondre.");
  const [request] = await sent(DECISIONS);
  expect(request?.body).toEqual({ outcome: "request_information", message: SUGGESTION_ASKED, reason: SUGGESTION_NOTE });
  await accessible(page);
  await shoot(page, "S02-suggestion-demande-envoyee", ["1280", "390"]);
});

test("a refusal's reason is what the buyer reads: checked, then recorded (F34)", async ({ page, context }) => {
  await openSuggestion(page, context);
  await row(page, "Refuser la suggestion").click();
  await expect(form(page)).toContainText("Dites ce qui manque, ou comment trouver le produit.");
  await accessible(page);
  await shoot(page, "S02-suggestion-refus");
  await reason(page).fill(SUGGESTION_REJECTED);
  await toCheck(page);
  await expect(checked(page).last()).toHaveText(
    /^Motif lu par l’acheteur\s*Ce modèle n’est pas vendu au Burkina Faso/u,
  );
  await answers(context, "web-suggestion-rejected", "example=web-suggestion-decided-rejected");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(decision(page)).toContainText(/Refusée.+Motif lu par l’acheteur\s*Ce modèle n’est pas vendu/su);
  const [request] = await sent(DECISIONS);
  expect(request?.body).toEqual({ outcome: "reject", reason: SUGGESTION_REJECTED });
  await accessible(page);
  await shoot(page, "S02-suggestion-refus-enregistre", ["1280", "390"]);
});

test("a decision that got no answer may have been recorded: confirmed again as it is, it carries the same key at the same version (T54)", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context);
  await row(page, "Refuser la suggestion").click();
  await reason(page).fill("Produit introuvable.");
  await toCheck(page);
  await answers(context, "web-suggestion-answered", "code=502");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await press(page, "Confirmer et refuser");
  await expect.poll(async () => (await sent(DECISIONS)).length).toBe(2);
  await form(page).getByRole("button", { name: "Modifier" }).click();
  await reason(page).fill("Produit introuvable au catalogue.");
  await toCheck(page);
  // The suggestion was refused by the first send after all: this one meets it, and says so.
  await answers(context, "web-suggestion-rejected", "code=409, example=VERSION_CONFLICT");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Une décision existe déjà");
  await expect(decision(page).getByRole("alert")).toContainText(
    "Votre envoi précédent, resté sans réponse, est peut-être celui qui a été enregistré.",
  );
  await expect(decision(page)).toContainText(/Motif lu par l’acheteur\s*Ce modèle n’est pas vendu au Burkina Faso/u);
  const requests = await sent(DECISIONS);
  const keys = requests.map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(3);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"3"', '"3"', '"3"']);
});

test("a suggestion the buyer answered meanwhile is read again with the words kept, and the decision goes at its new version", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context);
  await row(page, "Chercher un produit existant").click();
  const results = await search(page, "tele 43");
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await note(page).fill("Même téléviseur.");
  await toCheck(page);
  await answers(context, "web-suggestion-moved", "code=409, example=VERSION_CONFLICT");
  const readBefore = (await sent(READ)).length;
  await press(page, "Confirmer et indiquer ce produit");
  await expect(result(page)).toHaveText("La suggestion a changé");
  await expect(result(page)).toBeFocused();
  await expect(actions(page).getByRole("alert").first()).not.toContainText("décoché");
  expect((await sent(READ)).length).toBeGreaterThan(readBefore);
  await expect(results.getByRole("radio", { name: /^Télésahel 43TS/u })).toBeChecked();
  await expect(note(page)).toHaveValue("Même téléviseur.");
  // What changed is in view: the buyer's newest answer.
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" })).toContainText("Oui, avec le Wi-Fi.");
  await accessible(page);
  await shoot(page, "S02-suggestion-modifiee", ["1280", "390"]);
  await toCheck(page);
  await answers(context, "web-suggestion-resolved", "example=web-suggestion-decided-resolved");
  await press(page, "Confirmer et indiquer ce produit");
  await expect(result(page)).toHaveText("Décision enregistrée");
  const requests = await sent(DECISIONS);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"3"', '"5"']);
  expect(requests[1]?.idempotencyKey).not.toBe(requests[0]?.idempotencyKey);
});

test("a suggestion decided meanwhile shows the decision recorded and the words kept, never sent again (F33); one asked meanwhile says it changed", async ({
  page,
  context,
}) => {
  const refuse = async () => {
    await openSuggestion(page, context);
    await row(page, "Refuser la suggestion").click();
    await reason(page).fill("Le modèle n’est pas précisé.");
    await toCheck(page);
  };
  await refuse();
  await answers(context, "web-suggestion-resolved", "code=409, example=STATE_CONFLICT");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Une décision existe déjà");
  await expect(result(page)).toBeFocused();
  const conflict = decision(page).getByRole("alert");
  await expect(conflict).toContainText("Votre envoi n’a rien changé.");
  await expect(conflict).toContainText(/Votre texte, non enregistré\s*Le modèle n’est pas précisé\./u);
  await expect(decision(page)).toContainText(/Résolue\s*Produit choisi\s*Télésahel 43TS · 43 pouces/u);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  noBuyer(await page.content());
  await accessible(page);
  await shoot(page, "S02-suggestion-deja-decidee");
  expect(await sent(DECISIONS)).toHaveLength(1);

  await refuse();
  await answers(context, "web-suggestion-asked", "code=409, example=STATE_CONFLICT");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("La suggestion a changé");
  await expect(decision(page)).toContainText("L’acheteur doit d’abord répondre.");
  await expect(decision(page).getByRole("alert")).toContainText("Le modèle n’est pas précisé.");
  await accessible(page);
});

test("an entry the API won't take is said over the choices and dropped, the note kept; a message it won't take, at its field", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context);
  await row(page, "Chercher un produit existant").click();
  const results = await search(page, "tele 43");
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await note(page).fill("Même téléviseur.");
  await toCheck(page);
  await answers(context, "web-suggestion-answered", "example=web-suggestion-entry-refused");
  await press(page, "Confirmer et indiquer ce produit");
  await expect(form(page).locator("#error-resolve-entry")).toContainText("Ce produit ne peut pas être choisi");
  await expect(results.getByRole("radio")).toHaveCount(2);
  await expect(results.getByRole("radio", { name: /^Télésahel 43TS/u })).toHaveCount(0);
  await expect(results.getByRole("radio").first()).toBeFocused();
  await expect(note(page)).toHaveValue("Même téléviseur.");
  await accessible(page);
  await shoot(page, "S02-suggestion-entree-refusee", ["1280", "390"]);

  await row(page, "Demander des informations").click();
  await message(page).fill(SUGGESTION_ASKED);
  await answers(context, "web-suggestion-answered", "example=web-suggestion-message-refused");
  await press(page, "Envoyer la demande");
  await expect(message(page)).toBeFocused();
  await expect(message(page)).toHaveAttribute("aria-invalid", "true");
  await expect(form(page).getByText("Le service n’a pas accepté ce texte. Modifiez-le, puis réessayez.")).toBeVisible();
  await expect(actions(page).getByRole("alert").first()).toContainText("Référence req_web_suggestion_message_refused");
});

test("a decision the API refuses takes the actions away without signing out; an ended session signs in again; a suggestion gone says so", async ({
  page,
  context,
}) => {
  const refuse = async () => {
    await openSuggestion(page, context);
    await row(page, "Refuser la suggestion").click();
    await reason(page).fill("Le modèle n’est pas précisé.");
    await toCheck(page);
  };
  await refuse();
  await answers(context, "web-suggestion-answered", "code=403, example=FORBIDDEN");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(page.getByText(/^Référence req_/u)).toBeVisible();
  await expect(page.locator(".record-actions summary")).toHaveCount(0);
  // The refusal alone: nothing waits for the buyer.
  await expect(page.locator(".record-actions")).not.toContainText("doit d’abord répondre");

  // Refused because the operator no longer reads suggestions: nothing of this one stays (T6).
  await refuse();
  await mock(context, {
    getStudioOverview: "example=web-support",
    getStudioCatalogSuggestion: "code=403, example=FORBIDDEN",
    decideCatalogSuggestion: "code=403, example=FORBIDDEN",
    listCategories: "example=web-categories-tv",
  });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Cette action est réservée aux administrateurs.");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Télévision Télésahel 43 pouces")).toHaveCount(0);

  await refuse();
  await answers(context, "web-suggestion-answered", "code=404, example=NOT_FOUND");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Suggestion introuvable");
  await expect(page.getByText("Télévision Télésahel 43 pouces")).toHaveCount(0);
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue");
  await accessible(page);

  await refuse();
  await answers(context, "web-suggestion-answered", "code=401, example=UNAUTHENTICATED");
  await form(page).getByRole("button", { name: "Confirmer et refuser" }).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
});
