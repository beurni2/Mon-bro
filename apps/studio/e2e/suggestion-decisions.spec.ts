// S02's decisions on a buyer's suggestion against the contract's mock (slice 4d, laid out as handoff
// 4's part 7 F15 to F22 draw them since slice 6.3b; cat §6.3; FQ55; T9,
// T13, T54): F30's "Poursuivre la revue" on the Télésahel 43 pouces the buyer suggested
// (e2e/submission-fixtures.ts), a resolution naming a published entry found in Studio's catalog, a
// request for information (F28) and a rejection (F34), each recorded as decideCatalogSuggestion
// answered it (F31, with its "Suggestion acheteur" card), with what Studio's server sent the API: the
// body, If-Match the version the page read, and the Idempotency-Key kept across a retry. Then a
// suggestion the buyer answered meanwhile, one decided or asked meanwhile (F33), an entry and a
// message the API won't take, and the refused state (F47). Every answer plants the buyer's details
// beside the suggestion: no page and no action's answer holds them (T9, T13).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, box, confirmedBy, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";
import { PLANTED_BUYER, SUGGESTION_ASKED, SUGGESTION_NOTE, SUGGESTION_REJECTED } from "./submission-fixtures.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const SUGGESTION = "/catalogue/suggestions/csg_telesahel_43ts";
const READ = "/v1/studio/catalog-suggestions/csg_telesahel_43ts";
const DECISIONS = `${READ}/decisions`;
const TELESAHEL = "var_telesahel_43ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

async function openSuggestion(
  page: Page,
  context: BrowserContext,
  choices: Readonly<Record<string, string>> = {},
  example = "web-suggestion-answered",
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, {
    getStudioCatalogSuggestion: `example=${example}`,
    listCategories: "example=web-categories-tv",
    ...choices,
  });
  await resetSeen();
  await page.goto(SUGGESTION);
  await expect(title(page)).toHaveText("Examiner la suggestion");
}

/** The suggestion's next read and decision, as the mock will answer them. */
async function next(context: BrowserContext, example: string, decision: string): Promise<void> {
  await mock(context, {
    getStudioCatalogSuggestion: `example=${example}`,
    listCategories: "example=web-categories-tv",
    decideCatalogSuggestion: decision,
  });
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

test("a resolution names a published entry found in Studio's catalog, and the buyer then checks it and publishes their own request (F31)", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "example=web-suggestion-decided-resolved" });
  noBuyer(await page.content());
  const review = page.getByRole("region", { name: "Poursuivre la revue" });
  // The page as part 7's F15 shows it is e2e/submissions.spec.ts's S02-suggestion.
  await review.getByRole("button", { name: "Résoudre vers une entrée publiée" }).click();
  await expect(title(page)).toHaveText("Résoudre la suggestion");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("csg_telesahel_43ts · Suggestion acheteur", { exact: true })).toBeVisible();
  await expect(page.locator(".page-head .badges .badge")).toHaveText("En revue");
  // Part 7's F17: the description and the buyer's card over the choice; no exchanges.
  await expect(page.getByRole("region", { name: "Description de l’acheteur" })).toContainText(
    /Télévision Télésahel 43 pouces\s*Marque\s*Télésahel\s*Catégorie\s*Téléviseurs/u,
  );
  await expect(page.getByRole("region", { name: "Suggestion acheteur" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" })).toHaveCount(0);
  const confirm = page.getByRole("button", { name: "Confirmer la résolution" });
  await expect(confirm).toBeDisabled();
  const note = page.getByRole("textbox", { name: "Motif" });
  await note.focus();
  await note.blur();
  await expect(page.getByText("Indiquez le motif pour le dossier, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByText("Choisissez l’entrée publiée.")).toBeVisible();
  // What the buyer does next, beside its padlock (F17's "Publication par l'acheteur", untitled).
  await expect(
    page
      .locator(".panel.status.neutral.with-icon")
      .getByText("L’acheteur vérifie l’entrée avant de publier sa demande. Rien n’est envoyé aux boutiques."),
  ).toBeVisible();
  await expect(page.getByText(/État après confirmation\s*Résolue/u)).toBeVisible();
  await page.getByRole("searchbox", { name: "Chercher une entrée publiée" }).fill("tele 43");
  await expect(page.getByRole("button", { name: "Chercher", exact: true })).toHaveClass(/\bsecondary-button wide\b/u);
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  const results = page.getByRole("group", { name: "Résultats pour « tele 43 »" });
  await expect(page.locator("#results-title")).toBeFocused();
  // Studio's catalog answers a draft too (the contract's example): only the published entries are
  // offered, families and variants, each a box with its kind as a badge (F17), its stable id and its
  // published version.
  await expect(results.getByRole("radio")).toHaveCount(3);
  await expect(results.locator("label.choice-card")).toHaveCount(3);
  await expect(results.locator("label").nth(1)).toHaveText(
    /^Famille\s*Smart TV 43 pouces\s*Écran\s+: 43 pouces\s*Identifiant stable\s+: prd_smart_tv_43 · version publiée 2$/u,
  );
  await expect(results.locator("label").nth(2)).toHaveText(
    /^Variante exacte\s*Télésahel 43TS · 43 pouces\s*Télésahel\s+· 43TS\s+· À l’unité\s+· Écran\s+: 43 pouces\s*Identifiant stable\s+: var_telesahel_43ts · version publiée 1$/u,
  );
  await expect(results.locator("label").nth(2).locator(".badge")).toHaveText("Variante exacte");
  expect((await sent("/v1/studio/catalog-entries")).at(-1)?.path).toBe(
    "/v1/studio/catalog-entries?q=tele+43&state=published",
  );
  await confirmedBy(page, page.getByRole("button", { name: "Confirmer la résolution", exact: true }));
  await accessible(page);
  await shoot(page, "S02-suggestion-resolution");
  await results.getByRole("radio", { name: /Télésahel 43TS · 43 pouces/u }).check();
  await note.fill("  Même téléviseur que la variante publiée. ");
  const answer = await actionAnswer(page, () => confirm.click());
  noBuyer(answer);
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Suggestion résolue" })).toContainText(
    "Télésahel 43TS · 43 pouces · Variante · var_telesahel_43ts",
  );
  await expect(page.getByRole("region", { name: "Suggestion acheteur · csg_telesahel_43ts" })).toContainText(
    "L’acheteur doit vérifier l’identité résolue puis publier lui-même. Son brouillon reste privé. Rien n’est envoyé aux boutiques.",
  );
  // Part 7's F20: the entry in a box of its own under the buyer's card.
  await expect(page.locator(".entry-card")).toHaveText(
    /^Variante\s*Télésahel 43TS · 43 pouces\s*Identifiant stable\s+: var_telesahel_43ts$/u,
  );
  await expect(page.getByRole("region", { name: "Action enregistrée" })).toHaveText(
    /^Action enregistrée\s*Ben · 2\s+décembre à 08:40$/u,
  );
  const open = page.getByRole("link", { name: "Ouvrir l’entrée" });
  await expect(open).toHaveAttribute("href", `/catalogue/produits/${TELESAHEL}`);
  await expect(open).toHaveClass(/\bsecondary-button wide\b/u);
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

test("a request for information sends the message the buyer reads and Studio's own note (F28)", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "example=web-suggestion-decided-asked" });
  await page.getByRole("button", { name: "Demander des informations" }).click();
  await expect(title(page)).toHaveText("Demander une précision");
  // Part 7's F18: what the request does, a card of its own over the description and the exchanges.
  const suggestion = page.getByRole("region", { name: "Suggestion en attente de réponse" });
  await expect(suggestion).toHaveText(
    /^Suggestion en attente de réponse\s*Source\s*Acheteur\s*État après envoi\s*Informations demandées$/u,
  );
  const described = page.getByRole("region", { name: "Description de l’acheteur" });
  expect((await box(suggestion)).y).toBeLessThan((await box(described)).y);
  expect((await box(described)).y).toBeLessThan(
    (await box(page.getByRole("region", { name: "Échanges avec l’acheteur" }))).y,
  );
  const send = page.getByRole("button", { name: "Envoyer la demande de précision" });
  await expect(send).toBeDisabled();
  const message = page.getByRole("textbox", { name: "Votre message" });
  await message.focus();
  await message.blur();
  await expect(page.getByText("Écrivez le message adressé à l’acheteur, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByText(/Mon Bro tutoie les acheteurs\./u)).toBeVisible();
  // Studio's own note is optional.
  await expect(page.getByText("Indiquez le motif pour le dossier", { exact: false })).toHaveCount(0);
  await expect(page.getByText("L’acheteur garde sa suggestion et peut répondre dans son suivi.")).toBeVisible();
  await confirmedBy(page, page.getByRole("button", { name: "Envoyer la demande de précision", exact: true }));
  await accessible(page);
  await shoot(page, "S02-suggestion-precision");
  await message.fill(SUGGESTION_ASKED);
  await page.getByRole("textbox", { name: "Motif" }).fill(SUGGESTION_NOTE);
  const answer = await actionAnswer(page, () => send.click());
  noBuyer(answer);
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  await expect(page.getByRole("region", { name: "Demande de précision envoyée" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Suggestion acheteur · csg_telesahel_43ts" })).toContainText(
    "L’acheteur lit votre message dans le suivi de sa suggestion et peut y répondre.",
  );
  const action = page.getByRole("region", { name: "Action enregistrée" });
  await expect(action).toContainText(/Ben · 2\s+décembre à 08:40/u);
  // Exact text, not a pattern: the message holds a question mark.
  await expect(action).toContainText(`Message adressé à l’acheteur${SUGGESTION_ASKED}`);
  await expect(action).toContainText(new RegExp(`Note interne · jamais lue par l’acheteur\\s*${SUGGESTION_NOTE}`, "u"));
  await expect(page.getByRole("link", { name: "Ouvrir l’entrée" })).toHaveCount(0);
  const [request] = await sent(DECISIONS);
  expect(request?.body).toEqual({ outcome: "request_information", message: SUGGESTION_ASKED, reason: SUGGESTION_NOTE });
  await accessible(page);
  await shoot(page, "S02-suggestion-demande-envoyee", ["1280", "390"]);
});

test("a rejection's reason is what the buyer reads (F34)", async ({ page, context }) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "example=web-suggestion-decided-rejected" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await expect(title(page)).toHaveText("Refuser la suggestion");
  await expect(page.getByRole("region", { name: "L’acheteur recevra ce motif" })).toBeVisible();
  // Part 7's F19: the description beside the reason; no exchanges.
  await expect(page.getByRole("region", { name: "Description de l’acheteur" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" })).toHaveCount(0);
  await expect(page.getByText(/ou comment trouver le produit au catalogue\./u)).toBeVisible();
  await expect(page.getByText(/État après confirmation\s*Refusée/u)).toBeVisible();
  await confirmedBy(page, page.getByRole("button", { name: "Confirmer le refus", exact: true }));
  await accessible(page);
  await shoot(page, "S02-suggestion-refus");
  await page.getByRole("textbox", { name: "Motif du refus" }).fill(SUGGESTION_REJECTED);
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  await expect(page.getByRole("region", { name: "Suggestion refusée" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Suggestion acheteur · csg_telesahel_43ts" })).toContainText(
    "L’acheteur pourra lire le motif dans le suivi de sa suggestion.",
  );
  await expect(page.getByRole("region", { name: "Action enregistrée" })).toContainText(
    /Motif transmis à l’acheteur\s+·\s+Ce modèle n’est pas vendu au Burkina Faso/u,
  );
  await expect(page.locator(".entry-card")).toHaveCount(0);
  const [request] = await sent(DECISIONS);
  expect(request?.body).toEqual({ outcome: "reject", reason: SUGGESTION_REJECTED });
  await accessible(page);
  await shoot(page, "S02-suggestion-refus-enregistre", ["1280", "390"]);
});

test("a decision that got no answer may have been recorded: its retry sends the same key at the same version (T54)", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "code=502" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Produit introuvable.");
  const confirm = page.getByRole("button", { name: "Confirmer le refus" });
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText(
    "Le service n’a pas répondu\u00a0: la décision a peut-être été enregistrée. Confirmez à nouveau sans rien modifier\u00a0: elle ne sera enregistrée qu’une fois.",
  );
  await expect(problem.getByRole("heading")).toBeFocused();
  await confirm.click();
  await expect.poll(async () => (await sent(DECISIONS)).length).toBe(2);
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Produit introuvable au catalogue.");
  await confirm.click();
  await expect.poll(async () => (await sent(DECISIONS)).length).toBe(3);
  const requests = await sent(DECISIONS);
  const keys = requests.map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toMatch(UUID);
  expect(keys[2]).not.toBe(keys[0]);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"3"', '"3"', '"3"']);
});

test("a suggestion the buyer answered meanwhile is read again with what was typed kept, and the decision goes at its new version", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Demander des informations" }).click();
  await page.getByRole("textbox", { name: "Votre message" }).fill(SUGGESTION_ASKED);
  await next(context, "web-suggestion-moved", "code=409, example=VERSION_CONFLICT");
  const readBefore = (await sent(READ)).length;
  await page.getByRole("button", { name: "Envoyer la demande de précision" }).click();
  const problem = page.getByRole("alert", { name: "Décision non enregistrée" });
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(problem).toContainText(
    "La suggestion a changé depuis votre lecture\u00a0: l’acheteur a répondu ou l’a corrigée. Elle a été rechargée\u00a0; vérifiez-la, puis confirmez à nouveau.",
  );
  await expect(problem).toContainText("Rien n’a été enregistré.");
  // Part 7's F21: over the step, the whole width.
  expect((await box(problem)).y).toBeLessThan((await box(page.locator(".recordgrid"))).y);
  expect((await sent(READ)).length).toBeGreaterThan(readBefore);
  await expect(title(page)).toHaveText("Demander une précision");
  await expect(page.getByRole("textbox", { name: "Votre message" })).toHaveValue(SUGGESTION_ASKED);
  // What changed is in view beside the form: the buyer's newest answer.
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" })).toContainText("Oui, avec le Wi-Fi.");
  await accessible(page);
  await shoot(page, "S02-suggestion-modifiee", ["1280", "390"]);
  await next(context, "web-suggestion-moved", "example=web-suggestion-decided-asked");
  await page.getByRole("button", { name: "Envoyer la demande de précision" }).click();
  await expect(title(page)).toHaveText("Décision catalogue enregistrée");
  const requests = await sent(DECISIONS);
  expect(requests.map((r) => r.ifMatch)).toEqual(['"3"', '"5"']);
  expect(requests[1]?.idempotencyKey).not.toBe(requests[0]?.idempotencyKey);
});

test("on the resolution and the refusal, which show no exchanges, the buyer's answer meanwhile comes into view with what changed (F21)", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Résoudre vers une entrée publiée" }).click();
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Chercher une entrée publiée" }).fill("tele 43");
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  await page
    .getByRole("group", { name: "Résultats pour « tele 43 »" })
    .getByRole("radio", { name: /Télésahel 43TS · 43 pouces/u })
    .check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Même téléviseur.");
  await next(context, "web-suggestion-moved", "code=409, example=VERSION_CONFLICT");
  await page.getByRole("button", { name: "Confirmer la résolution" }).click();
  const problem = page.getByRole("alert", { name: "Décision non enregistrée" });
  await expect(problem).toContainText("La suggestion a changé depuis votre lecture");
  expect((await box(problem)).y).toBeLessThan((await box(page.locator(".recordgrid"))).y);
  await expect(title(page)).toHaveText("Résoudre la suggestion");
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" })).toContainText("Oui, avec le Wi-Fi.");
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Même téléviseur.");
  await accessible(page);

  await openSuggestion(page, context, { decideCatalogSuggestion: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await next(context, "web-suggestion-moved", "code=409, example=VERSION_CONFLICT");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(page.getByRole("alert", { name: "Décision non enregistrée" })).toBeVisible();
  await expect(title(page)).toHaveText("Refuser la suggestion");
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" })).toContainText("Oui, avec le Wi-Fi.");
});

test("a suggestion decided meanwhile shows the decision recorded first and the note kept, never sent again (F33); one asked meanwhile says it changed", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await next(context, "web-suggestion-resolved", "code=409, example=STATE_CONFLICT");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Une décision existe déjà");
  await expect(title(page)).toBeFocused();
  const conflict = page.getByRole("region", { name: "Une autre décision a été enregistrée" });
  await expect(conflict).toContainText("La suggestion a été rechargée. Ce que vous avez saisi n’a pas été enregistré.");
  await expect(conflict).toContainText("Suggestion · Résolue");
  await expect(conflict).not.toContainText("peut-être");
  // Part 7's F22: the conflict beside its pictogram, neutral; the decision recorded first by its rows,
  // the entry's stable id under its title; what the buyer does next beside its padlock.
  await expect(conflict).toHaveClass(/\bneutral\b/u);
  const first = page.getByRole("region", { name: "Décision enregistrée en premier" });
  await expect(first.locator(".row dt")).toHaveText(["Résultat", "Entrée retenue", "Décidée", "Par"]);
  await expect(first).toContainText(/Résultat\s*Résolue/u);
  await expect(first.getByRole("link", { name: "Télésahel 43TS · 43 pouces" })).toHaveAttribute(
    "href",
    `/catalogue/produits/${TELESAHEL}`,
  );
  await expect(first).toContainText("Identifiant stable\u00a0: var_telesahel_43ts");
  await expect(first).toContainText(/Par\s*Ben/u);
  await expect(
    page
      .locator(".panel.status.neutral.with-icon")
      .getByText("L’acheteur vérifie l’entrée avant de publier sa demande. Rien n’est envoyé aux boutiques."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Recharger la suggestion" })).toHaveClass(/\bsecondary-button wide\b/u);
  const kept = page.getByRole("region", { name: "Votre note conservée" });
  await expect(kept).toContainText("Le modèle n’est pas précisé.");
  await expect(kept).toContainText("Gardé ici pour mémoire\u00a0; cela ne remplace pas la décision déjà enregistrée.");
  noBuyer(await page.content());
  await accessible(page);
  await shoot(page, "S02-suggestion-deja-decidee");
  await page.getByRole("button", { name: "Recharger la suggestion" }).click();
  await expect(title(page)).toHaveText("Examiner la suggestion");
  const review = page.getByRole("region", { name: "Poursuivre la revue" });
  await expect(review).toContainText("Cette suggestion est déjà décidée\u00a0: aucune autre décision n’est possible.");
  await expect(review.getByRole("button")).toHaveCount(0);
  expect(await sent(DECISIONS)).toHaveLength(1);

  await openSuggestion(page, context, { decideCatalogSuggestion: "code=409, example=VERSION_CONFLICT" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await next(context, "web-suggestion-asked", "code=409, example=STATE_CONFLICT");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Suggestion modifiée");
  const changed = page.getByRole("region", { name: "La suggestion a changé" });
  await expect(changed).toContainText("Suggestion · Informations demandées");
  await expect(page.getByRole("region", { name: "Échanges avec l’acheteur" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Votre note conservée" })).toContainText(
    "Gardé ici pour mémoire\u00a0: rien n’a été enregistré.",
  );
  await accessible(page);
});

test("after a decision that got no answer, a conflict says the decision recorded may be the operator's own", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "code=502" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  const reason = page.getByRole("textbox", { name: "Motif du refus" });
  await reason.fill("Le modèle n’est pas précisé.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  await next(context, "web-suggestion-rejected", "code=409, example=VERSION_CONFLICT");
  await reason.fill("Le modèle exact n’est pas précisé.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Une décision existe déjà");
  const recorded = page.getByRole("region", { name: "Une décision a été enregistrée" });
  await expect(recorded).toContainText(
    "Un envoi précédent est resté sans réponse\u00a0: la décision enregistrée est peut-être la vôtre. Vérifiez-la ci-dessous.",
  );
  await expect(recorded).not.toContainText("n’a pas été enregistré");
  await expect(page.getByRole("region", { name: "Décision enregistrée en premier" })).toContainText(
    /Motif transmis à l’acheteur\s+·\s+Ce modèle n’est pas vendu au Burkina Faso/u,
  );
  await expect(page.getByRole("region", { name: "Votre note conservée" })).toContainText(
    "Gardé ici pour mémoire. Un envoi précédent a peut-être été enregistré\u00a0; rien n’a été envoyé à nouveau.",
  );
  const keys = (await sent(DECISIONS)).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});

test("an entry the API won't take is said at its field and dropped, the form kept; a message it won't take, at its field", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "example=web-suggestion-entry-refused" });
  await page.getByRole("button", { name: "Résoudre vers une entrée publiée" }).click();
  await page.getByRole("searchbox", { name: "Chercher une entrée publiée" }).fill("tele 43");
  await page.getByRole("button", { name: "Chercher", exact: true }).click();
  const results = page.getByRole("group", { name: "Résultats pour « tele 43 »" });
  await results.getByRole("radio", { name: /Télésahel 43TS · 43 pouces/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Même téléviseur.");
  await page.getByRole("button", { name: "Confirmer la résolution" }).click();
  const error = page.locator("#entry-error");
  await expect(error).toHaveText(
    "Cette entrée ne peut pas être choisie\u00a0: elle n’est pas publiée, ou elle a été archivée. Choisissez-en une autre. Rien n’a été enregistré.",
  );
  await expect(error).toBeFocused();
  await expect(results.getByRole("radio")).toHaveCount(2);
  await expect(results.getByRole("radio", { name: /Télésahel 43TS · 43 pouces/u })).toHaveCount(0);
  // Part 7's F17: the choice's card on a critical edge while the entry chosen is refused.
  await expect(page.getByRole("region", { name: "Entrée à retenir" })).toHaveClass(/\binvalid\b/u);
  await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Même téléviseur.");
  await accessible(page);
  await shoot(page, "S02-suggestion-entree-refusee", ["1280", "390"]);
  await results.getByRole("radio", { name: /Smart TV 43 pouces/u }).check();
  await expect(error).toHaveText("");
  await expect(page.getByRole("region", { name: "Entrée à retenir" })).not.toHaveClass(/\binvalid\b/u);

  await openSuggestion(page, context, { decideCatalogSuggestion: "example=web-suggestion-message-refused" });
  await page.getByRole("button", { name: "Demander des informations" }).click();
  const message = page.getByRole("textbox", { name: "Votre message" });
  await message.fill(SUGGESTION_ASKED);
  await page.getByRole("button", { name: "Envoyer la demande de précision" }).click();
  await expect(message).toBeFocused();
  await expect(message).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#message-error")).toHaveText(
    "Le service n’a pas accepté ce texte\u00a0: modifiez-le, puis envoyez à nouveau.",
  );
  await expect(page.getByRole("alert", { name: "Décision non enregistrée" })).toContainText(
    "Référence req_web_suggestion_message_refused",
  );
});

test("a decision the API refuses shows the refused state without signing out; an ended session signs in again", async ({
  page,
  context,
}) => {
  await openSuggestion(page, context, { decideCatalogSuggestion: "code=403, example=FORBIDDEN" });
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText(/^Référence /u)).toBeVisible();
  await page.getByRole("button", { name: "Revenir à la suggestion" }).click();
  await expect(title(page)).toHaveText("Examiner la suggestion");
  await next(context, "web-suggestion-answered", "code=401, example=UNAUTHENTICATED");
  await page.getByRole("button", { name: "Refuser avec un motif" }).click();
  await page.getByRole("textbox", { name: "Motif du refus" }).fill("Le modèle n’est pas précisé.");
  await page.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
});
