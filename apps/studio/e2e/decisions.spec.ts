// S02's decisions on a shop's proposal against the contract's mock (studio §6.2, §12 FS-02, §14.1,
// §15; cat §6.1, §6.2; FQ33, FQ54, FQ79; T9, T54): the Télésahel 43TS (e2e/submission-fixtures.ts)
// matched to a published product found by a search or listed as close, approved with the variant
// prepared for it, sent back with a question, or refused, each on its own row of "Actions", a product
// chosen and a refusal checked before they're sent, with what Studio's server sent the API: the body,
// If-Match the version the page read, and the Idempotency-Key kept across a retry. Then a proposal
// that changed meanwhile, one decided meanwhile, a product the API won't take, and a refusal.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { accessible, mock, notTaken, plant, resetSeen, seenByApi, shoot, studioSession, wayBack } from "./helpers.ts";
import { ASKED_AGAIN, ASKED_NOTE, PLANTED_BUYER, REJECTED_REASON } from "./submission-fixtures.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const PROPOSAL = "/catalogue/cpr_telesahel_43ts";
const READ = "/v1/studio/catalog-proposals/cpr_telesahel_43ts";
const REVIEWS = `${READ}/reviews`;
const TELESAHEL = "var_telesahel_43ts";
const EARLIER = "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.";
const NOTE = "Même téléviseur ; la taille reste à vérifier.";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const decision = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });
/** The line that opens an action's form, and the form it opens. */
const row = (page: Page, name: string): Locator => actions(page).locator("summary").filter({ hasText: name });
const form = (page: Page): Locator => actions(page).locator("details[open]");
const result = (page: Page) => page.locator("#result-title");
const check = (page: Page) => page.getByRole("heading", { name: "Vérifiez avant de confirmer" });
/** What the check says: each fact, its label and its value. */
const checked = (page: Page) => form(page).locator(".facts > div");
const described = (page: Page) =>
  form(page).getByRole("checkbox", { name: "Même identité et même état que la proposition" });
const note = (page: Page) => form(page).getByRole("textbox", { name: "Note interne", exact: true });
const reason = (page: Page) => form(page).getByRole("textbox", { name: "Motif lu par la boutique" });

/** The mock's answers from now on: the proposal as read, then a decision's. */
const answers = (context: BrowserContext, example: string, decideCatalogSubmission?: string) =>
  mock(context, {
    getStudioCatalogProposal: `example=${example}`,
    listCategories: "example=web-categories-tv",
    ...(decideCatalogSubmission === undefined ? {} : { decideCatalogSubmission }),
  });

async function openProposal(page: Page, context: BrowserContext, example = "web-proposal-v2"): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await answers(context, example);
  await resetSeen();
  await page.goto(PROPOSAL);
  await expect(title(page)).toHaveText("Proposition de produit");
}

/** Looks for a published product in the open form, and waits for what it found. */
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

/** Asks to check the open form, and waits for the check. */
async function toCheck(page: Page): Promise<void> {
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(check(page)).toBeFocused();
}

/** Presses a button and waits for Studio's server to answer the step. */
async function press(page: Page, name: string): Promise<string> {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === PROPOSAL,
  );
  await form(page).getByRole("button", { name, exact: true }).click();
  await answered;
  return name;
}

/** The answer to the server action a click sends: the page's HTML after it lacks the action's
 * payload, so the payload itself is read for what may not reach the browser (T9, T13). It's read
 * through the route, as Studio's server sent it, since the browser may not keep a streamed answer's
 * body for the test to read once the page has moved on (support.spec.ts `actionAnswers`). */
async function actionAnswer(page: Page, click: () => Promise<unknown>): Promise<string> {
  const path = (url: URL) => url.pathname === PROPOSAL;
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

test("a published product found by its name is checked, then matched: Studio says whether it's the product described (FQ79)", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Chercher un produit existant").click();
  // Nothing to choose from yet: the search alone.
  await expect(form(page).getByRole("radio")).toHaveCount(0);
  await expect(form(page).getByRole("button")).toHaveCount(0);
  const results = await search(page, "tele 43");
  // Studio's catalog answers a family and a draft too (the contract's example): only the published
  // variants are offered.
  await expect(results.getByRole("radio")).toHaveCount(2);
  await expect(results.locator("label").filter({ hasText: "Télésahel" })).toHaveText(
    /^Télésahel 43TS · 43 pouces\s*Télésahel\s+· 43TS\s+· À l’unité\s+· Écran\s+: 43 pouces$/u,
  );
  expect((await sent("/v1/studio/catalog-entries")).at(-1)?.path).toBe(
    "/v1/studio/catalog-entries?q=tele+43&kind=variant&state=published",
  );
  await accessible(page);
  await shoot(page, "S02-rattachement");

  // What's missing is said at its field, and nothing is sent.
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(form(page).getByText("Choisissez un produit publié.")).toBeVisible();
  await expect(form(page).getByText("Écrivez une note, en 500 caractères au plus.")).toBeVisible();
  await expect(results.getByRole("radio").first()).toBeFocused();
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await expect(described(page)).not.toBeChecked();
  await described(page).check();
  await note(page).fill("  Identité vérifiée sur la fiche du fabricant. ");
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Rattacher à un produit existant$/u,
    /^Produit envoyé\s*Smart TV 43 pouces$/u,
    /^Produit choisi\s*Télésahel 43TS · 43 pouces\s*Télésahel\s+· 43TS/u,
    /^Même identité et même état\s*Oui$/u,
    /^Ajout aux produits de la boutique\s*Le produit exact sera ajouté une seule fois aux produits de Maison Awa · Gounghin, s’il autorise l’état vendu et si la boutique peut encore l’ajouter\.$/u,
    /^Note interne\s*Identité vérifiée sur la fiche du fabricant\.$/u,
  ]);
  expect(await sent(REVIEWS)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-proposition-verification");

  await answers(context, "web-proposal-registered", "example=web-decided-approved");
  noBuyer(await actionAnswer(page, () => press(page, "Confirmer et rattacher")));
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(result(page)).toBeFocused();
  // The page read again: the decision as the API recorded it, and nothing left to do.
  await expect(decision(page)).toContainText(/Produit choisi\s*Télésahel 43TS · 43 pouces/u);
  await expect(decision(page)).toContainText(/Ajout aux produits de la boutique\s*Fait/u);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  const [request] = await sent(REVIEWS);
  expect(request?.body).toEqual({
    outcome: "match",
    entry_id: TELESAHEL,
    as_described: true,
    reason: "Identité vérifiée sur la fiche du fabricant.",
  });
  expect(request?.ifMatch).toBe('"3"');
  expect(request?.idempotencyKey).toMatch(UUID);
  expect(request?.bearer).toBe("mock-access-token-studio");
  await accessible(page);
  await shoot(page, "S02-decision-enregistree");
});

test("a close product is listed at once; not ticked as described, nothing is registered and the shop chooses", async ({
  page,
  context,
}) => {
  await openProposal(page, context, "web-proposal-v2-close");
  await expect(page.getByRole("region", { name: "Produits proches du catalogue" }).getByRole("link")).toHaveAttribute(
    "href",
    `/catalogue/produits/${TELESAHEL}`,
  );
  await row(page, "Chercher un produit existant").click();
  await form(page)
    .getByRole("group", { name: "Produits proches" })
    .getByRole("radio", { name: /^Télésahel 43TS/u })
    .check();
  await note(page).fill(NOTE);
  await toCheck(page);
  await expect(checked(page).filter({ hasText: "Même identité" })).toHaveText(/Non$/u);
  await expect(checked(page).filter({ hasText: "Ajout aux produits" })).toHaveText(
    /Non\s: ce n’est pas exactement le produit décrit\. La boutique choisira dans Produits, dans Espace Pro\.$/u,
  );
  // "Modifier" gives the words back, with no request.
  await form(page).getByRole("button", { name: "Modifier" }).click();
  await expect(form(page).getByRole("radio", { name: /^Télésahel 43TS/u })).toBeFocused();
  await expect(note(page)).toHaveValue(NOTE);
  await toCheck(page);
  await answers(context, "web-proposal-not-registered", "example=web-decided-matched");
  await press(page, "Confirmer et rattacher");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(decision(page)).toContainText(/Même identité et même état\s*Non/u);
  const reviews = await sent(REVIEWS);
  expect(reviews.map((r) => r.body)).toEqual([
    { outcome: "match", entry_id: TELESAHEL, as_described: false, reason: NOTE },
  ]);
});

test("a question goes to the shop from its form, with Studio's own note apart (F28)", async ({ page, context }) => {
  await openProposal(page, context);
  await row(page, "Demander des informations").click();
  const message = form(page).getByRole("textbox", { name: "Message lu par la boutique" });
  await expect(form(page)).toContainText("La boutique y répond depuis sa proposition.");
  await expect(form(page)).toContainText("Gardée dans le dossier, jamais lue par la boutique.");
  await form(page).getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(form(page).getByText("Écrivez le message, en 500 caractères au plus.")).toBeVisible();
  await expect(message).toBeFocused();
  expect(await sent(REVIEWS)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-informations-demandees");
  await message.fill(ASKED_AGAIN);
  await form(page).getByRole("textbox", { name: "Note interne (optionnelle)" }).fill(ASKED_NOTE);
  await answers(context, "web-proposal-v2-asked", "example=web-decided-asked");
  noBuyer(await actionAnswer(page, () => press(page, "Envoyer la demande")));
  await expect(result(page)).toHaveText("Demande envoyée");
  await expect(result(page)).toBeFocused();
  await expect(decision(page)).toContainText("La boutique peut y répondre depuis sa proposition.");
  await expect(decision(page)).toContainText("La boutique doit d’abord répondre.");
  const asked = page.getByRole("region", { name: "Échanges avec la boutique" }).getByRole("listitem").last();
  await expect(asked).toContainText(ASKED_AGAIN);
  await expect(asked).toContainText(new RegExp(`Note interne · jamais lue par la boutique\\s*${ASKED_NOTE}`, "u"));
  const [request] = await sent(REVIEWS);
  expect(request?.body).toEqual({ outcome: "request_information", message: ASKED_AGAIN, reason: ASKED_NOTE });
  expect(request?.ifMatch).toBe('"3"');
  await accessible(page);
  await shoot(page, "S02-demande-envoyee", ["1280", "390"]);
});

test("a refusal's reason is what the shop reads: checked, then recorded (F34; FQ33)", async ({ page, context }) => {
  await openProposal(page, context);
  await row(page, "Refuser la proposition").click();
  await expect(form(page)).toContainText(
    "Dites ce qui manque ou ne convient pas, pour que la boutique puisse proposer à nouveau.",
  );
  await accessible(page);
  await shoot(page, "S02-refus");
  await reason(page).fill(REJECTED_REASON);
  await toCheck(page);
  await expect(checked(page)).toHaveText([
    /^Décision\s*Refuser la proposition$/u,
    /^Produit envoyé\s*Smart TV 43 pouces$/u,
    /^Motif lu par la boutique\s*Ce modèle existe déjà au catalogue/u,
  ]);
  await answers(context, "web-proposal-v2-rejected", "example=web-decided-rejected");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(decision(page)).toContainText(`Motif lu par la boutique${REJECTED_REASON}`);
  const [request] = await sent(REVIEWS);
  expect(request?.body).toEqual({ outcome: "reject", reason: REJECTED_REASON });
  await accessible(page);
  await shoot(page, "S02-refus-enregistre", ["1280", "390"]);
});

test("a decision that got no answer keeps its check: confirming it again is the same decision, its words changed another (T54)", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Refuser la proposition").click();
  await reason(page).fill("Photo illisible.");
  await toCheck(page);
  await answers(context, "web-proposal-v2", "code=502");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(actions(page).getByRole("alert").first()).toContainText(
    /Confirmez-la à nouveau sans rien modifier\s: elle ne le sera qu’une fois\./u,
  );
  await expect(check(page)).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-decision-sans-reponse", ["1280", "390"]);
  await press(page, "Confirmer et refuser");
  await expect.poll(async () => (await sent(REVIEWS)).length).toBe(2);
  await form(page).getByRole("button", { name: "Modifier" }).click();
  await expect(page.getByText(EARLIER)).toBeVisible();
  await reason(page).fill("Photo de l’étiquette illisible.");
  await toCheck(page);
  await expect(page.getByText(EARLIER)).toBeVisible();
  // The service answers now, and refuses these words: the first send is still in doubt.
  await answers(context, "web-proposal-v2", "code=422, example=INVALID_REQUEST");
  await press(page, "Confirmer et refuser");
  await notTaken(page, EARLIER);
  const requests = await sent(REVIEWS);
  const keys = requests.map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(3);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"3"', '"3"', '"3"']);
});

test("a proposal the shop answered meanwhile is read again with the words kept, and the question goes at its new version", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Demander des informations").click();
  const message = form(page).getByRole("textbox", { name: "Message lu par la boutique" });
  await message.fill(ASKED_AGAIN);
  await answers(context, "web-proposal-v2-moved", "code=409, example=VERSION_CONFLICT");
  const readBefore = (await sent(READ)).length;
  await press(page, "Envoyer la demande");
  await expect(result(page)).toHaveText("La proposition a changé");
  await expect(result(page)).toBeFocused();
  await expect(actions(page).getByRole("alert").first()).toContainText(
    /Votre texte est conservé\s: vérifiez-la avant d’envoyer votre demande\.$/u,
  );
  await expect(actions(page).getByRole("alert").first()).not.toContainText("décoché");
  expect((await sent(READ)).length).toBeGreaterThan(readBefore);
  await expect(message).toHaveValue(ASKED_AGAIN);
  // What changed is in view: the shop's newest answer.
  await expect(page.getByRole("region", { name: "Échanges avec la boutique" })).toContainText(
    "Oui, 43 pouces de diagonale.",
  );
  await accessible(page);
  await shoot(page, "S02-version-modifiee-demande", ["1280", "390"]);
  await answers(context, "web-proposal-v2-asked", "example=web-decided-asked");
  await press(page, "Envoyer la demande");
  await expect(result(page)).toHaveText("Demande envoyée");
  const requests = await sent(REVIEWS);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"3"', '"5"']);
  expect(requests[1]?.idempotencyKey).not.toBe(requests[0]?.idempotencyKey);
});

test("a decision checked before the proposal changed is checked again, and the box that says it's as described is unticked (FQ79)", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Chercher un produit existant").click();
  const results = await search(page, "tele 43");
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await described(page).check();
  await note(page).fill("Même téléviseur.");
  await toCheck(page);
  await answers(context, "web-proposal-v2-moved", "code=409, example=VERSION_CONFLICT");
  await press(page, "Confirmer et rattacher");
  await expect(result(page)).toHaveText("La proposition a changé");
  await expect(actions(page).getByRole("alert").first()).toContainText(
    /«\sMême identité et même état que la proposition\s» a été décoché/u,
  );
  // The words again, not the check: the choice and the note as they were, the box to tick again.
  await expect(check(page)).toHaveCount(0);
  await expect(results.getByRole("radio", { name: /^Télésahel 43TS/u })).toBeChecked();
  await expect(note(page)).toHaveValue("Même téléviseur.");
  await expect(described(page)).not.toBeChecked();
  await accessible(page);
  await shoot(page, "S02-version-modifiee", ["1280", "390"]);
  await toCheck(page);
  await expect(checked(page).filter({ hasText: "Même identité" })).toHaveText(/Non$/u);
  await answers(context, "web-proposal-not-registered", "example=web-decided-matched");
  await press(page, "Confirmer et rattacher");
  await expect(result(page)).toHaveText("Décision enregistrée");
  const requests = await sent(REVIEWS);
  expect(requests.map((r) => [r.ifMatch, (r.body as { as_described?: boolean }).as_described])).toEqual([
    ['"3"', true],
    ['"5"', false],
  ]);
});

test("a proposal decided meanwhile shows the decision recorded and the words kept, never sent again (F33)", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Refuser la proposition").click();
  await reason(page).fill("Le modèle n’est pas précisé.");
  await toCheck(page);
  await answers(context, "web-proposal-registered", "code=409, example=VERSION_CONFLICT");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Une décision existe déjà");
  await expect(result(page)).toBeFocused();
  const conflict = decision(page).getByRole("alert");
  await expect(conflict).toContainText("Votre envoi n’a rien changé.");
  await expect(conflict).toContainText(/Votre texte, non enregistré\s*Le modèle n’est pas précisé\./u);
  await expect(conflict).not.toContainText("peut-être");
  await expect(decision(page)).toContainText(/Ajoutée au catalogue\s*Produit choisi/u);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-deja-decidee");
  await page.reload();
  await expect(result(page)).toHaveCount(0);
  await expect(decision(page)).toContainText("Ajoutée au catalogue");
  expect(await sent(REVIEWS)).toHaveLength(1);
});

test("after a decision that got no answer, a conflict says the one recorded may be the operator's own; one withdrawn meanwhile says it changed", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Refuser la proposition").click();
  await reason(page).fill("Le modèle n’est pas précisé.");
  await toCheck(page);
  await answers(context, "web-proposal-v2", "code=502");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await form(page).getByRole("button", { name: "Modifier" }).click();
  await reason(page).fill("Le modèle exact n’est pas précisé.");
  await toCheck(page);
  await answers(context, "web-proposal-v2-rejected", "code=409, example=VERSION_CONFLICT");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Une décision existe déjà");
  await expect(decision(page).getByRole("alert")).toContainText(
    "Votre envoi précédent, resté sans réponse, est peut-être celui qui a été enregistré.",
  );
  await expect(decision(page).getByRole("alert")).not.toContainText("n’a rien changé");
  // The words typed may be the ones recorded.
  await expect(decision(page).getByRole("alert")).toContainText("Votre texte");
  await expect(decision(page).getByRole("alert")).not.toContainText("non enregistré");

  await openProposal(page, context);
  await row(page, "Refuser la proposition").click();
  await reason(page).fill("Le modèle n’est pas précisé.");
  await toCheck(page);
  await answers(context, "web-proposal-v2-withdrawn", "code=409, example=VERSION_CONFLICT");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("La proposition a changé");
  await expect(decision(page)).toContainText("La boutique a retiré sa proposition. Aucune décision n’est possible.");
  // Its photos were there to decide it: withdrawn, none is linked (T71).
  await expect(page.getByRole("region", { name: /^Photo fournie par la boutique/u })).toHaveCount(0);
  await expect(decision(page).getByRole("alert")).toContainText(/non enregistré\s*Le modèle n’est pas précisé\./u);
});

test("a product the API won't take is said over the choices and dropped, the note kept", async ({ page, context }) => {
  await openProposal(page, context);
  await row(page, "Chercher un produit existant").click();
  const results = await search(page, "tele 43");
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await note(page).fill("Même téléviseur.");
  await toCheck(page);
  await answers(context, "web-proposal-v2", "example=web-entry-refused");
  await press(page, "Confirmer et rattacher");
  const error = form(page).locator("#error-match-entry");
  await expect(error).toHaveText(
    /^Ce produit ne peut pas être choisi\s: il n’est pas publié, ou il a été archivé ou fusionné\. Choisissez-en un autre\.$/u,
  );
  await expect(results.getByRole("radio")).toHaveCount(1);
  await expect(results.getByRole("radio", { name: /^Écranor 43EX1/u })).toBeFocused();
  await expect(note(page)).toHaveValue("Même téléviseur.");
  await accessible(page);
  await shoot(page, "S02-variante-refusee", ["1280", "390"]);
  // Another search never offers it again.
  await search(page, "43 pouces");
  await expect(form(page).getByRole("radio", { name: /^Télésahel 43TS/u })).toHaveCount(0);
  await form(page)
    .getByRole("radio", { name: /^Écranor 43EX1/u })
    .check();
  await expect(error).toHaveText("");
});

test("a text the API refuses though Studio let it through is said at its field, with the refusal's reference", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Demander des informations").click();
  const message = form(page).getByRole("textbox", { name: "Message lu par la boutique" });
  await message.fill(ASKED_AGAIN);
  await answers(context, "web-proposal-v2", "example=web-message-refused");
  await press(page, "Envoyer la demande");
  await expect(message).toBeFocused();
  await expect(message).toHaveAttribute("aria-invalid", "true");
  await expect(form(page).getByText("Le service n’a pas accepté ce texte. Modifiez-le, puis réessayez.")).toBeVisible();
  await expect(result(page)).toHaveText("Demande non envoyée");
  await expect(actions(page).getByRole("alert").first()).toContainText("Rien n’a été modifié.");
  await expect(actions(page).getByRole("alert").first()).toContainText("Référence req_web_message_refused");
});

test("a decision the API refuses takes the actions away without signing out; an ended session signs in again; a proposal gone says so", async ({
  page,
  context,
}) => {
  const refuse = async () => {
    await openProposal(page, context);
    await row(page, "Refuser la proposition").click();
    await reason(page).fill("Le modèle n’est pas précisé.");
    await toCheck(page);
  };
  await refuse();
  await answers(context, "web-proposal-v2", "code=403, example=FORBIDDEN");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Le service a refusé cette action.");
  await expect(page.getByText(/^Référence req_/u)).toBeVisible();
  await expect(page.locator(".record-actions summary")).toHaveCount(0);
  // The refusal alone: the proposal still waits, and was read whole.
  await expect(page.locator(".record-actions")).not.toContainText("lue en entier");
  await expect(title(page)).toHaveText("Proposition de produit");
  await accessible(page);

  await refuse();
  await answers(context, "web-proposal-v2", "code=404, example=NOT_FOUND");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Proposition introuvable");
  await expect(result(page)).toBeFocused();
  // Nothing of it stays on the page (T7).
  await expect(page.getByText("Smart TV 43 pouces")).toHaveCount(0);
  await expect(page.getByText("Maison Awa")).toHaveCount(0);
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue");
  await accessible(page);

  await refuse();
  await answers(context, "web-proposal-v2", "code=401, example=UNAUTHENTICATED");
  await form(page).getByRole("button", { name: "Confirmer et refuser" }).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
});

test("a question refused while a decision is in doubt says only that the question didn't go", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Refuser la proposition").click();
  await reason(page).fill("Photo illisible.");
  await toCheck(page);
  await answers(context, "web-proposal-v2", "code=502");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await row(page, "Demander des informations").click();
  await form(page).getByRole("textbox", { name: "Message lu par la boutique" }).fill(ASKED_AGAIN);
  await answers(context, "web-proposal-v2", "code=422, example=INVALID_REQUEST");
  await press(page, "Envoyer la demande");
  await notTaken(page, EARLIER);
  await accessible(page);
});

test("an operator who loses the role while deciding is told so, with nothing of the proposal left and an earlier send still said", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Refuser la proposition").click();
  await reason(page).fill("Photo illisible.");
  await toCheck(page);
  await answers(context, "web-proposal-v2", "code=502");
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await mock(context, {
    getStudioOverview: "example=web-support",
    getStudioCatalogProposal: "code=403, example=FORBIDDEN",
    decideCatalogSubmission: "code=403, example=FORBIDDEN",
    listCategories: "example=web-categories-tv",
  });
  await press(page, "Confirmer et refuser");
  await expect(result(page)).toHaveText("Cette action est réservée aux administrateurs.");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText(EARLIER, { exact: true })).toBeVisible();
  await expect(page.getByText(/^Référence req_/u)).toBeVisible();
  await expect(page.getByText("Smart TV 43 pouces")).toHaveCount(0);
  await expect(page.getByText("Maison Awa")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await accessible(page);
});

test("one form at a time, each keeping its own words; what a search found stays when another form is sent", async ({
  page,
  context,
}) => {
  await openProposal(page, context);
  await row(page, "Chercher un produit existant").click();
  const results = await search(page, "tele 43");
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await note(page).fill("Même téléviseur.");
  await row(page, "Demander des informations").click();
  await expect(actions(page).locator("details[open]")).toHaveCount(1);
  await form(page).getByRole("textbox", { name: "Message lu par la boutique" }).fill(ASKED_AGAIN);
  await answers(context, "web-proposal-v2", "code=502");
  await press(page, "Envoyer la demande");
  await expect(result(page)).toHaveText("Demande peut-être envoyée");
  await row(page, "Chercher un produit existant").click();
  await expect(results.getByRole("radio", { name: /^Télésahel 43TS/u })).toBeChecked();
  await expect(note(page)).toHaveValue("Même téléviseur.");
  await toCheck(page);
  await expect(page.getByText(EARLIER)).toBeVisible();
  // Back to the question, its words as they were: it's the same one, under the same key (T54).
  await row(page, "Demander des informations").click();
  await press(page, "Envoyer la demande");
  await expect.poll(async () => (await sent(REVIEWS)).length).toBe(2);
  const [first, again] = await sent(REVIEWS);
  expect(again?.idempotencyKey).toBe(first?.idempotencyKey);
  expect(again?.body).toEqual(first?.body);
});
