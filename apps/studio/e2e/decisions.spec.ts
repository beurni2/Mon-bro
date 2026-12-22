// S02's decisions on a shop's proposal against the contract's mock (slice 4b; cat §6.1, §6.2; FQ33,
// FQ54, FQ79; T9, T54): F30's "Poursuivre la revue" on the Télésahel 43TS (e2e/submission-fixtures.ts),
// an approval naming the published variant Studio prepared, a match among the close references (F32),
// a request for information (F28) and a rejection (F34), each recorded as decideCatalogSubmission
// answered it (F31), with what Studio's server sent the API: the body, If-Match the version the page
// read, and the Idempotency-Key kept across a retry. Then a proposal that changed meanwhile, one
// decided meanwhile (F33), a variant the API won't take, and the refused state (F47).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, box, confirmedBy, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

/** Who confirms, as handoff 3's F28 and F32 write it over a proposal's decision. */
const TAKES_EFFECT = "Ben · Administration · prise d’effet à la confirmation";
import { ASKED_AGAIN, ASKED_NOTE, PLANTED_BUYER, REJECTED_REASON } from "./submission-fixtures.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const PROPOSAL = "/catalogue/cpr_telesahel_43ts";
const READ = "/v1/studio/catalog-proposals/cpr_telesahel_43ts";
const REVIEWS = `${READ}/reviews`;
const TELESAHEL = "var_telesahel_43ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

async function openProposal(
  page: Page,
  context: BrowserContext,
  choices: Readonly<Record<string, string>> = {},
  example = "web-proposal-v2",
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, {
    getStudioCatalogProposal: `example=${example}`,
    listCategories: "example=web-categories-tv",
    ...choices,
  });
  await resetSeen();
  await page.goto(PROPOSAL);
  await expect(title(page)).toHaveText("Examiner la proposition");
}

/** The answer to the server action a click sends: the page's HTML after it lacks the action's
 * payload, so the payload itself is read for what may not reach the browser (T9, T13). It's read
 * through the route, as Studio's server sent it, since the browser may not keep a streamed answer's
 * body for the test to read once the page has moved on (support.spec.ts `actionAnswers`). */
async function actionAnswer(page: Page, click: () => Promise<void>): Promise<string> {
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

test("an approval names the published variant Studio prepared, ticked as described, and shows the registration the API answered (F31)", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "example=web-decided-approved" });
  await page.getByRole("button", { name: "Préparer une nouvelle variante" }).click();
  await expect(title(page)).toHaveText("Approuver comme nouvelle variante");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("cpr_telesahel_43ts · Maison Awa · Gounghin", { exact: true })).toBeVisible();
  // Part 7's F07: the proposal's status and version as badges, its description as on its page.
  await expect(page.locator(".page-head .badges .badge")).toHaveText(["En revue", "Version 3"]);
  await expect(page.getByRole("region", { name: "Description de la boutique" })).toContainText(
    /^Description de la boutique\s*Télésahel 43TS\s+· Smart TV 43 pouces\s*Écran 43 pouces\s+· Wi-Fi Oui\s*Catégorie/u,
  );
  const prepare = page.getByRole("region", { name: "Préparer la variante" });
  // The editor opens prefilled from the proposal and comes back with the variant (slice 4c,
  // e2e/proposal-editor.spec.ts), outlined the card's width (F07).
  const editor = prepare.getByRole("link", { name: "Préparer la variante dans l’éditeur" });
  await expect(editor).toHaveAttribute("href", "/catalogue/produits/nouvelle-variante?proposition=cpr_telesahel_43ts");
  await expect(editor).toHaveClass(/secondary-button/u);
  // F07's right column: the note's card, then the shop's consent.
  await expect(page.locator(".recordgrid > .stack").nth(1).getByRole("region", { name: "Consentement" })).toContainText(
    "Enregistrer dans cette boutique si le produit est approuvé tel que décrit",
  );
  // An approval names the variant made for it: the close references are no choice here.
  await expect(page.getByRole("group", { name: "Références proches" })).toHaveCount(0);
  const asDescribed = page.getByRole("checkbox", { name: "Même identité et même état que la proposition" });
  await expect(asDescribed).not.toBeChecked();
  const confirm = page.getByRole("button", { name: "Confirmer l’approbation" });
  await expect(confirm).toBeDisabled();
  const note = page.getByRole("textbox", { name: "Motif" });
  await expect(
    page.getByText(
      /^Consentement donné pour Maison Awa · Gounghin\s: la variante y sera inscrite une seule fois si vous la trouvez telle que décrite/u,
    ),
  ).toBeVisible();
  await expect(page.getByText(/État après confirmation\s*Ajoutée au catalogue/u)).toBeVisible();
  await page.getByRole("searchbox", { name: "Chercher une variante publiée" }).fill("tele 43");
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  const results = page.getByRole("group", { name: "Résultats pour « tele 43 »" });
  await expect(page.locator("#results-title")).toBeFocused();
  // Studio's catalog answers a family and a draft too (the contract's example): only the published
  // variants are offered, each with its stable id and its published version.
  await expect(results.getByRole("radio")).toHaveCount(2);
  // F07: each variant a box of its own, forest once chosen.
  await expect(results.locator(".choice-card")).toHaveCount(2);
  await expect(results).toContainText(
    /Télésahel 43TS · 43 pouces\s*Télésahel\s+· 43TS\s+· À l’unité\s+· Écran\s+: 43 pouces\s*Identifiant stable\s+: var_telesahel_43ts · version publiée 1/u,
  );
  expect((await sent("/v1/studio/catalog-entries")).at(-1)?.path).toBe(
    "/v1/studio/catalog-entries?q=tele+43&kind=variant&state=published",
  );
  await accessible(page);
  // F07 as drawn, before anything is said missing.
  await confirmedBy(page, page.getByRole("button", { name: "Confirmer l’approbation", exact: true }), TAKES_EFFECT);
  await shoot(page, "S02-approbation", ["1280", "390"]);
  await note.focus();
  await note.blur();
  await expect(page.getByText("Indiquez le motif pour le dossier, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByText("Choisissez la variante publiée.")).toBeVisible();
  // A variant merely missing is said at the field: the card's critical edge is F11's, for a refusal.
  await expect(page.getByRole("region", { name: "Variante préparée pour cette proposition" })).not.toHaveClass(
    /\binvalid\b/u,
  );
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  // The variant chosen, its box on forest (F07).
  const forest = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--mon_bro-forest)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await expect(results.locator(".choice-card").filter({ has: page.getByRole("radio", { checked: true }) })).toHaveCSS(
    "border-top-color",
    forest,
  );
  await expect(
    results.locator(".choice-card").filter({ has: page.getByRole("radio", { checked: false }) }),
  ).not.toHaveCSS("border-top-color", forest);
  await asDescribed.check();
  await note.fill("  Variante préparée depuis la proposition ; identité vérifiée. ");
  const answer = await actionAnswer(page, () => confirm.click());
  noBuyer(answer);
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Nouvelle variante approuvée et publiée" })).toContainText(
    "Télésahel 43TS · 43 pouces · var_telesahel_43ts",
  );
  const shop = page.getByRole("region", { name: "Boutique · Maison Awa · Gounghin" });
  await expect(shop).toContainText(/Identité et état\s*Conformes à la proposition/u);
  await expect(shop).toContainText(/Inscription\s*Inscription créée à la boutique/u);
  const action = page.getByRole("region", { name: "Action enregistrée" });
  await expect(action).toContainText(/Ben · 2\s+décembre à 08:40/u);
  // F09: the note a card of its own, under its name.
  await expect(page.getByRole("region", { name: "Motif", exact: true })).toContainText(
    "Variante préparée depuis la proposition",
  );
  await expect(page.getByRole("link", { name: "Ouvrir la variante publiée" })).toHaveAttribute(
    "href",
    `/catalogue/produits/${TELESAHEL}`,
  );
  const [request] = await sent(REVIEWS);
  expect(request?.body).toEqual({
    outcome: "approve",
    entry_id: TELESAHEL,
    as_described: true,
    reason: "Variante préparée depuis la proposition ; identité vérifiée.",
  });
  expect(request?.ifMatch).toBe('"3"');
  expect(request?.idempotencyKey).toMatch(UUID);
  expect(request?.bearer).toBe("mock-access-token-studio");
  await accessible(page);
  await shoot(page, "S02-decision-enregistree");
});

test("a match chooses a close reference, not ticked as described: nothing registered, the shop chooses (F32)", async ({
  page,
  context,
}) => {
  await openProposal(
    page,
    context,
    { decideCatalogSubmission: "example=web-decided-matched" },
    "web-proposal-v2-close",
  );
  await page.getByRole("button", { name: "Rattacher à une entrée" }).click();
  await expect(title(page)).toHaveText("Rattacher à une variante existante");
  const close = page.getByRole("group", { name: "Références proches" });
  await expect(close).toContainText(/Télésahel 43TS · 43 pouces\s*Identifiant stable\s+: var_telesahel_43ts$/u);
  await expect(
    page.getByText(
      "Les références, versions convenues et dossiers de litige sont conservés. Aucun engagement existant n’est réécrit.",
    ),
  ).toBeVisible();
  await expect(page.getByText(/État après confirmation\s*Rattachée à une référence existante/u)).toBeVisible();
  await close.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Même téléviseur ; la taille reste à vérifier.");
  await confirmedBy(page, page.getByRole("button", { name: "Confirmer le rattachement", exact: true }), TAKES_EFFECT);
  await accessible(page);
  await shoot(page, "S02-rattachement");
  await page.getByRole("button", { name: "Confirmer le rattachement" }).click();
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  await expect(page.getByRole("region", { name: "Proposition rattachée à une variante existante" })).toBeVisible();
  const shop = page.getByRole("region", { name: "Boutique · Maison Awa · Gounghin" });
  await expect(shop).toContainText(/Identité et état\s*Non conformes à la proposition/u);
  await expect(shop).toContainText(
    "Aucune inscription : Studio ne l’a pas trouvée telle que décrite. La boutique choisira dans Mes produits.",
  );
  const [request] = await sent(REVIEWS);
  expect(request?.body).toEqual({
    outcome: "match",
    entry_id: TELESAHEL,
    as_described: false,
    reason: "Même téléviseur ; la taille reste à vérifier.",
  });
  await shoot(page, "S02-decision-non-inscrite", ["1280", "390"]);
});

test("a request for information sends the message the shop reads and Studio's own note (F28)", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "example=web-decided-asked" });
  await page.getByRole("button", { name: "Demander des informations" }).click();
  await expect(title(page)).toHaveText("Demander une précision");
  const proposal = page.getByRole("region", { name: "Proposition en attente de réponse" });
  await expect(proposal).toContainText(/Source\s*Boutique/u);
  await expect(proposal).toContainText(/État après envoi\s*Informations demandées/u);
  const send = page.getByRole("button", { name: "Envoyer la demande de précision" });
  await expect(send).toBeDisabled();
  const message = page.getByRole("textbox", { name: "Votre message" });
  await message.focus();
  await message.blur();
  await expect(page.getByText("Écrivez le message adressé à la boutique, en 500 caractères au plus.")).toBeVisible();
  // Studio's own note is optional.
  await expect(page.getByText("Indiquez le motif pour le dossier", { exact: false })).toHaveCount(0);
  await expect(page.getByText("La boutique conserve sa proposition et peut répondre dans son suivi.")).toBeVisible();
  await confirmedBy(
    page,
    page.getByRole("button", { name: "Envoyer la demande de précision", exact: true }),
    TAKES_EFFECT,
  );
  await accessible(page);
  await shoot(page, "S02-informations-demandees");
  await message.fill(ASKED_AGAIN);
  await page.getByRole("textbox", { name: "Motif" }).fill(ASKED_NOTE);
  await send.click();
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  await expect(page.getByRole("region", { name: "Demande de précision envoyée" })).toContainText(
    "La boutique lit votre message dans le suivi de sa proposition et peut y répondre.",
  );
  // F09: the message the shop reads and Studio's own note, each a card of its own; who sent it
  // and when.
  await expect(page.getByRole("region", { name: "Message adressé à la boutique" })).toContainText(ASKED_AGAIN);
  await expect(page.getByRole("region", { name: "Note interne · jamais lue par la boutique" })).toContainText(
    ASKED_NOTE,
  );
  await expect(page.getByRole("region", { name: "Action enregistrée" })).toContainText(/Ben · 2\s+décembre à 08:40/u);
  await expect(page.getByRole("region", { name: "Consentement" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir à la file" })).toHaveClass(/secondary-button/u);
  await expect(page.getByRole("link", { name: "Ouvrir la variante publiée" })).toHaveCount(0);
  const [request] = await sent(REVIEWS);
  expect(request?.body).toEqual({ outcome: "request_information", message: ASKED_AGAIN, reason: ASKED_NOTE });
  await accessible(page);
  await shoot(page, "S02-demande-envoyee", ["1280", "390"]);
});

test("a rejection's reason is what the shop reads, and says what's missing (F34; FQ33)", async ({ page, context }) => {
  await openProposal(page, context, { decideCatalogSubmission: "example=web-decided-rejected" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await expect(title(page)).toHaveText("Refuser la proposition");
  await expect(page.getByRole("region", { name: "La boutique recevra ce motif" })).toBeVisible();
  await expect(page.getByText(/Dites ce qui manque ou ce qui ne convient pas/u)).toBeVisible();
  await confirmedBy(page, page.getByRole("button", { name: "Confirmer le refus", exact: true }), TAKES_EFFECT);
  await accessible(page);
  await shoot(page, "S02-refus");
  await page.getByRole("textbox", { name: "Motif du refus" }).fill(REJECTED_REASON);
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  await expect(page.getByRole("region", { name: "Proposition refusée" })).toContainText(
    "La boutique pourra lire le motif dans le suivi de sa proposition.",
  );
  await expect(page.getByRole("region", { name: "Motif transmis à la boutique" })).toContainText(REJECTED_REASON);
  const [request] = await sent(REVIEWS);
  expect(request?.body).toEqual({ outcome: "reject", reason: REJECTED_REASON });
  await shoot(page, "S02-refus-enregistre", ["1280", "390"]);
});

test("a decision that got no answer may have been recorded: its retry sends the same key at the same version (T54)", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "code=502" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Photo illisible.");
  const confirm = page.getByRole("button", { name: "Confirmer le refus" });
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText(
    "Le service n’a pas répondu\u00a0: la décision a peut-être été enregistrée. Confirmez à nouveau sans rien modifier\u00a0: elle ne sera enregistrée qu’une fois.",
  );
  await expect(problem.getByRole("heading")).toBeFocused();
  // What went wrong over the step (part 7's F10), the rejection's too.
  expect((await box(problem)).y).toBeLessThan((await box(page.locator(".recordgrid"))).y);
  await confirm.click();
  await expect.poll(async () => (await sent(REVIEWS)).length).toBe(2);
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Photo de l’étiquette illisible.");
  await confirm.click();
  await expect.poll(async () => (await sent(REVIEWS)).length).toBe(3);
  const requests = await sent(REVIEWS);
  const keys = requests.map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"3"', '"3"', '"3"']);
  await shoot(page, "S02-decision-sans-reponse", ["1280", "390"]);
});

test("a proposal the shop answered meanwhile is read again with what was typed kept, and the decision goes at its new version", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Demander des informations" }).click();
  await page.getByRole("textbox", { name: "Votre message" }).fill(ASKED_AGAIN);
  await mock(context, {
    getStudioCatalogProposal: "example=web-proposal-v2-moved",
    listCategories: "example=web-categories-tv",
    decideCatalogSubmission: "code=409, example=VERSION_CONFLICT",
  });
  const readBefore = (await sent(READ)).length;
  await page.getByRole("button", { name: "Envoyer la demande de précision" }).click();
  const problem = page.getByRole("alert", { name: "Décision non enregistrée" });
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(problem).toContainText(
    "La proposition a changé depuis votre lecture\u00a0: la boutique a répondu ou l’a corrigée. Elle a été rechargée\u00a0; vérifiez-la, puis confirmez à nouveau.",
  );
  await expect(problem).toContainText("Rien n’a été enregistré.");
  await expect(problem).not.toContainText("décoché");
  // Over the step (part 7's F10), the request's too.
  expect((await box(problem)).y).toBeLessThan((await box(page.locator(".recordgrid"))).y);
  expect((await sent(READ)).length).toBeGreaterThan(readBefore);
  await expect(title(page)).toHaveText("Demander une précision");
  await expect(page.getByRole("textbox", { name: "Votre message" })).toHaveValue(ASKED_AGAIN);
  await accessible(page);
  await shoot(page, "S02-version-modifiee-demande", ["1280", "390"]);
  await mock(context, {
    getStudioCatalogProposal: "example=web-proposal-v2-moved",
    listCategories: "example=web-categories-tv",
    decideCatalogSubmission: "example=web-decided-asked",
  });
  await page.getByRole("button", { name: "Envoyer la demande de précision" }).click();
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  const requests = await sent(REVIEWS);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"3"', '"5"']);
  expect(requests[1]?.idempotencyKey).not.toBe(requests[0]?.idempotencyKey);
});

test("a proposal decided meanwhile shows the decision recorded first and the note kept, never sent again (F33)", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await mock(context, {
    getStudioCatalogProposal: "example=web-proposal-registered",
    listCategories: "example=web-categories-tv",
    decideCatalogSubmission: "code=409, example=VERSION_CONFLICT",
  });
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Une décision existe déjà");
  await expect(title(page)).toBeFocused();
  const conflict = page.getByRole("region", { name: "Une autre décision a été enregistrée" });
  await expect(conflict).toContainText(
    "La proposition a été rechargée. Ce que vous avez saisi n’a pas été enregistré.",
  );
  await expect(conflict).toContainText("Proposition · Ajoutée au catalogue");
  await expect(conflict).not.toContainText("peut-être");
  const first = page.getByRole("region", { name: "Décision enregistrée en premier" });
  await expect(first).toContainText(/Résultat\s*Ajoutée au catalogue/u);
  await expect(first).toContainText(/Par\s*Ben/u);
  await expect(first).toContainText(/Motif\s*Identité et Wi-Fi vérifiés/u);
  const kept = page.getByRole("region", { name: "Votre note conservée" });
  await expect(kept).toContainText("Le modèle n’est pas précisé.");
  await expect(kept).toContainText("Gardé ici pour mémoire\u00a0; cela ne remplace pas la décision déjà enregistrée.");
  await accessible(page);
  await shoot(page, "S02-deja-decidee");
  await page.getByRole("button", { name: "Recharger la proposition" }).click();
  await expect(title(page)).toHaveText("Examiner la proposition");
  await expect(page.getByRole("region", { name: "Poursuivre la revue" }).getByRole("button")).toHaveCount(0);
  expect(await sent(REVIEWS)).toHaveLength(1);
});

test("after a decision that got no answer, a conflict says the decision recorded may be the operator's own; one withdrawn meanwhile says it changed", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "code=502" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  const reason = page.getByRole("textbox", { name: "Motif du refus" });
  await reason.fill("Le modèle n’est pas précisé.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  await mock(context, {
    getStudioCatalogProposal: "example=web-proposal-registered",
    listCategories: "example=web-categories-tv",
    decideCatalogSubmission: "code=409, example=VERSION_CONFLICT",
  });
  await reason.fill("Le modèle exact n’est pas précisé.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Une décision existe déjà");
  const recorded = page.getByRole("region", { name: "Une décision a été enregistrée" });
  await expect(recorded).toContainText(
    "Un envoi précédent est resté sans réponse\u00a0: la décision enregistrée est peut-être la vôtre. Vérifiez-la ci-dessous.",
  );
  await expect(recorded).not.toContainText("n’a pas été enregistré");
  await expect(page.getByRole("region", { name: "Votre note conservée" })).toContainText(
    "Gardé ici pour mémoire. Un envoi précédent a peut-être été enregistré\u00a0; rien n’a été envoyé à nouveau.",
  );
  const keys = (await sent(REVIEWS)).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);

  await openProposal(page, context, { decideCatalogSubmission: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await mock(context, {
    getStudioCatalogProposal: "example=web-proposal-v2-withdrawn",
    listCategories: "example=web-categories-tv",
    decideCatalogSubmission: "code=409, example=VERSION_CONFLICT",
  });
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Proposition modifiée");
  await expect(page.getByRole("region", { name: "La proposition a changé" })).toContainText("Proposition · Retirée");
  await expect(page.getByRole("region", { name: "Votre note conservée" })).toContainText(
    "Gardé ici pour mémoire\u00a0: rien n’a été enregistré.",
  );
});

test("an approval ticked as described is unticked when the shop changed the proposal meanwhile, and goes unticked unless ticked again (FQ79)", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Préparer une nouvelle variante" }).click();
  await page.getByRole("searchbox", { name: "Chercher une variante publiée" }).fill("tele 43");
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  const results = page.getByRole("group", { name: "Résultats pour « tele 43 »" });
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  const asDescribed = page.getByRole("checkbox", { name: "Même identité et même état que la proposition" });
  await asDescribed.check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Variante préparée.");
  await mock(context, {
    getStudioCatalogProposal: "example=web-proposal-v2-moved",
    listCategories: "example=web-categories-tv",
    decideCatalogSubmission: "code=409, example=VERSION_CONFLICT",
  });
  await page.getByRole("button", { name: "Confirmer l’approbation" }).click();
  const problem = page.getByRole("alert", { name: "Décision non enregistrée" });
  await expect(problem).toContainText("La proposition a changé depuis votre lecture");
  await expect(problem.getByRole("heading")).toBeFocused();
  // Part 7's F10: what went wrong over the step, the whole width; the box unticked said beside it,
  // until it's ticked again.
  expect((await box(problem)).y).toBeLessThan((await box(page.locator(".recordgrid"))).y);
  const unticked = page.getByRole("region", { name: "Variante préparée pour cette proposition" }).getByRole("status");
  await expect(unticked).toHaveText(
    "«\u00a0Même identité et même état que la proposition\u00a0» a été décoché\u00a0: vérifiez la description à nouveau avant de le cocher.",
  );
  await expect(asDescribed).not.toBeChecked();
  // The box says why it's unticked, as its description.
  await expect(asDescribed).toHaveAccessibleDescription(
    /^Cochez seulement .+«\u00a0Même identité et même état que la proposition\u00a0» a été décoché/u,
  );
  await expect(results.getByRole("radio", { name: /^Télésahel 43TS/u })).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Variante préparée.");
  await accessible(page);
  await shoot(page, "S02-version-modifiee", ["1280", "390"]);
  await asDescribed.check();
  await expect(unticked).toHaveCount(0);
  // Unticked again, it's the operator's own choice: the note doesn't come back.
  await asDescribed.uncheck();
  await expect(unticked).toHaveCount(0);
  await expect(asDescribed).not.toHaveAccessibleDescription(/décoché/u);
  await mock(context, {
    getStudioCatalogProposal: "example=web-proposal-v2-moved",
    listCategories: "example=web-categories-tv",
    decideCatalogSubmission: "example=web-decided-approved",
  });
  await page.getByRole("button", { name: "Confirmer l’approbation" }).click();
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  const requests = await sent(REVIEWS);
  expect(requests.map((r) => [r.ifMatch, (r.body as { as_described?: boolean }).as_described])).toEqual([
    ['"3"', true],
    ['"5"', false],
  ]);
});

test("a text the API refuses though Studio let it through is said at its field, with the refusal's reference", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "example=web-message-refused" });
  await page.getByRole("button", { name: "Demander des informations" }).click();
  const message = page.getByRole("textbox", { name: "Votre message" });
  await message.fill(ASKED_AGAIN);
  await page.getByRole("button", { name: "Envoyer la demande de précision" }).click();
  await expect(message).toBeFocused();
  await expect(message).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#message-error")).toHaveText(
    "Le service n’a pas accepté ce texte\u00a0: modifiez-le, puis envoyez à nouveau.",
  );
  const problem = page.getByRole("alert", { name: "Décision non enregistrée" });
  await expect(problem).toContainText("Référence req_web_message_refused");
  await message.fill(`${ASKED_AGAIN} Merci.`);
  await expect(page.locator("#message-error")).toHaveText("");
});

test("a variant the API won't take is said at its field and dropped, the form kept", async ({ page, context }) => {
  await openProposal(page, context, { decideCatalogSubmission: "example=web-entry-refused" });
  await page.getByRole("button", { name: "Préparer une nouvelle variante" }).click();
  await page.getByRole("searchbox", { name: "Chercher une variante publiée" }).fill("tele 43");
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  const results = page.getByRole("group", { name: "Résultats pour « tele 43 »" });
  await results.getByRole("radio", { name: /^Télésahel 43TS/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Variante préparée.");
  await page.getByRole("button", { name: "Confirmer l’approbation" }).click();
  const error = page.locator("#variant-error");
  await expect(error).toHaveText(
    "Cette variante ne peut pas être choisie\u00a0: elle n’est pas publiée, ou elle a été archivée ou fusionnée. Choisissez-en une autre. Rien n’a été enregistré.",
  );
  await expect(error).toBeFocused();
  // Part 7's F11: the card on a critical edge, the refusal under the search and above the choices.
  const choose = page.getByRole("region", { name: "Variante préparée pour cette proposition" });
  await expect(choose).toHaveClass(/\binvalid\b/u);
  const searchButton = page.getByRole("button", { name: "Chercher", exact: true });
  expect((await box(error)).y).toBeGreaterThan((await box(searchButton)).y);
  expect((await box(error)).y).toBeLessThan((await box(results)).y);
  await expect(results.getByRole("radio")).toHaveCount(1);
  await expect(results.getByRole("radio", { name: /^Télésahel 43TS/u })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Variante préparée.");
  await accessible(page);
  await shoot(page, "S02-variante-refusee", ["1280", "390"]);
  await results.getByRole("radio", { name: /^Écranor 43EX1/u }).check();
  await expect(error).toHaveText("");
  await expect(choose).not.toHaveClass(/\binvalid\b/u);
});

test("a decision the API refuses shows the refused state without signing out; an ended session signs in again", async ({
  page,
  context,
}) => {
  await openProposal(page, context, { decideCatalogSubmission: "code=403, example=FORBIDDEN" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText(/^Référence /u)).toBeVisible();
  await page.getByRole("button", { name: "Revenir à la proposition" }).click();
  await expect(title(page)).toHaveText("Examiner la proposition");
  await mock(context, {
    getStudioCatalogProposal: "example=web-proposal-v2",
    listCategories: "example=web-categories-tv",
    decideCatalogSubmission: "code=401, example=UNAUTHENTICATED",
  });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
});
