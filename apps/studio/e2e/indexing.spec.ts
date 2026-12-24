// S02 / Indexation against the contract's mock (ai §17, §17.1; cat §3.2, §11.2, §13.2; ADR-048; T1, T6, T7,
// T9, T13, T54, T57, T69; docs/plans/studio-redesign.md, slice 5b): where indexing stands, as the API
// counts it, the oldest job's wait on the API's clock and the delay beside its 60 s target; the jobs by
// state as the page's address, the API's pages; a new model's progress while there's one; indexing
// stopped by the budget, by `ai_embeddings`, by both, or for a reason Studio can't read, the jobs kept; a
// job's page in each state with its model, a failure in Studio's words, and its retry with a reason under
// If-Match and one key, nothing sent without the reason, retried with the same key after no answer, with
// each refusal the contract allows; a product's status line; who may read them (the administration), the
// loading, the API not answering, and a provider's text or a field Studio doesn't read never reaching a
// page (T9, T57).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  fact,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";
import { PLANTED_INDEXING } from "./indexing-fixtures.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const LIST = "/catalogue/indexation";
const FAILED = `${LIST}/idx_telesahel_43ts_2`;
const RETRY = "/v1/studio/indexing-jobs/idx_telesahel_43ts_2/retry";
/** Indexing running: the budget under its limit, `ai_embeddings` on, and no reindex since the first
 * indexing. */
const RUNNING = {
  getStudioAiBudget: "example=under",
  listFeatureSwitches: "example=web-switches-ai-on",
  getStudioReindex: "example=none",
} as const;
/** A reindex under way beside the queue. */
const FIRST = {
  ...RUNNING,
  listStudioIndexingJobs: "example=web-indexing-first-page",
  getStudioReindex: "example=running",
} as const;
const REASON = "Relancer après l’indisponibilité du service.";
const FAILED_JOB = { getStudioIndexingJob: "example=web-indexing-job-failed" } as const;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const rows = (page: Page) => page.getByRole("table").getByRole("rowgroup").nth(1).getByRole("row");
const state = (page: Page) => page.locator(".head-line .badge");
const filter = (page: Page) => page.getByRole("combobox", { name: "État" });
const now = (page: Page) => page.getByRole("region", { name: "En ce moment" });
/** The retry, closed until it's chosen, then its button. */
const retry = (page: Page) => page.locator("summary").filter({ hasText: "Relancer" });
const retryButton = (page: Page) => page.getByRole("button", { name: "Relancer" });
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Motif" });

/** The retry opened, its reason, then "Relancer". */
async function retryWith(page: Page, reason = REASON): Promise<void> {
  if (!(await reasonField(page).isVisible())) await retry(page).click();
  await reasonField(page).fill(reason);
  await retryButton(page).click();
}
const result = (page: Page) => page.locator("#result-title");

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
  await page.goto(path);
}

/** The paths Studio's server asked the API, for one of its paths. */
async function asked(prefix: string, method = "GET"): Promise<string[]> {
  return (await seenByApi())
    .filter((seen) => seen.method === method && seen.path.startsWith(prefix))
    .map((seen) => seen.path);
}

async function sent(path: string) {
  return (await seenByApi()).filter((seen) => seen.method === "POST" && seen.path === path);
}

/** Nothing planted in the answers reaches the page's HTML or its server components' payload (T9, T57). */
async function nothingPlanted(page: Page): Promise<void> {
  const html = await page.content();
  for (const planted of Object.values(PLANTED_INDEXING)) expect(html).not.toContain(planted);
  expect(html).not.toContain("PLANTED");
}

test("S02 / Indexation: where it stands, a new model's progress, and each job (ai §17.1)", async ({
  page,
  context,
}) => {
  await open(page, context, LIST, FIRST);
  await expect(title(page)).toHaveText("Indexation");
  await standsIn(page, "Catalogue", { back: "Recherche et indexation" });
  expect(await asked("/v1/studio/indexing-jobs")).toEqual(["/v1/studio/indexing-jobs"]);
  // The oldest job waits 16 h 15 min on the API's clock (T1).
  await expect(fact(now(page), "En attente")).toHaveText(/^12, le plus ancien depuis 16\sh\s15\smin$/u);
  await expect(fact(now(page), "En cours")).toHaveText("1");
  await expect(fact(now(page), "En échec")).toHaveText(/^2\s*Voir les échecs$/u);
  await expect(fact(now(page), "Délai")).toHaveText(
    /^42\ss au plus pour 95\s% des publications, sur 7 jours\s*Objectif\s: 60\ss$/u,
  );
  // 18 of 24 versions ready for the new model, which search reads only once it has them all.
  await expect(fact(now(page), "Nouveau modèle")).toHaveText(
    /^18 versions prêtes sur 24, depuis le 2\sdécembre à 0?8\sh\s*La recherche par sens garde l’ancien modèle jusqu’à la fin\.$/u,
  );
  expect(await asked("/v1/studio/ai/reindex")).toEqual(["/v1/studio/ai/reindex"]);
  // None suspended: not said.
  await expect(fact(now(page), "Suspendus")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Indexation suspendue" })).toHaveCount(0);
  await expect(rows(page)).toHaveText([
    /^Écranor 43EX1 · 43 pouces\s*Version 2\s*En cours\s*2\sdécembre à 08:39\s*Ouvrir/u,
    /^Télésahel 43TS · 43 pouces\s*Version 2\s*En échec\s*1er\sdécembre à 17:40\s*Ouvrir/u,
    /^Téléviseur 43 pouces\s*Version 2\s*En attente\s*1er\sdécembre à 16:25\s*Ouvrir/u,
    /^Télésahel 40TS · 40 pouces\s*Version 1\s*En échec\s*.*\s*Ouvrir/u,
    /^Téléviseur 43 pouces\s*Version 1\s*Terminé\s*.*\s*Ouvrir/u,
    /^Télésahel 43TS · 43 pouces\s*Version 1\s*Périmé\s*.*\s*Ouvrir/u,
  ]);
  await expect(page.getByRole("link", { name: "Ouvrir Télésahel 43TS · 43 pouces, version 2" })).toHaveAttribute(
    "href",
    FAILED,
  );
  await expect(page.getByRole("link", { name: "Page suivante" })).toHaveAttribute(
    "href",
    `${LIST}?curseur=c_indexing_2`,
  );
  await nothingPlanted(page);
  await accessible(page);
  await shoot(page, "S02-indexation");
});

test("S02 / Indexation: a state as the page's address, an empty state, the API's pages and an old cursor", async ({
  page,
  context,
}) => {
  await open(page, context, `${LIST}?etat=en-echec`, {
    ...RUNNING,
    listStudioIndexingJobs: "example=web-indexing-failed",
  });
  expect(await asked("/v1/studio/indexing-jobs")).toEqual(["/v1/studio/indexing-jobs?state=failed"]);
  await expect(filter(page)).toHaveValue("en-echec");
  await expect(rows(page)).toHaveCount(2);
  await accessible(page);
  await shoot(page, "S02-indexation-en-echec", ["1280"]);
  // A job opened from it leads back to the same place.
  await mock(context, { ...RUNNING, ...FAILED_JOB });
  await page.getByRole("link", { name: "Ouvrir Télésahel 43TS" }).click();
  await expect(page).toHaveURL(`${BASE}${FAILED}?etat=en-echec`);
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?etat=en-echec`);

  await open(page, context, `${LIST}?etat=perimes`, {
    ...RUNNING,
    listStudioIndexingJobs: "example=web-indexing-empty",
  });
  const none = page.getByRole("region", { name: "Aucun traitement trouvé" });
  await expect(none).toContainText("Aucun traitement n’est dans cet état.");
  await expect(none.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", LIST);
  await accessible(page);

  await open(page, context, `${LIST}?curseur=c_indexing_2`, {
    ...RUNNING,
    listStudioIndexingJobs: "example=web-indexing-second-page",
  });
  expect(await asked("/v1/studio/indexing-jobs")).toEqual(["/v1/studio/indexing-jobs?cursor=c_indexing_2"]);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Page suivante" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute("href", LIST);

  // A later page with none left: the first page, in the same state.
  await open(page, context, `${LIST}?etat=termines&curseur=c_indexing_2`, {
    ...RUNNING,
    listStudioIndexingJobs: "example=web-indexing-empty",
  });
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=termines`);

  // A cursor the API no longer takes reads the first page, in the same state.
  await open(page, context, `${LIST}?etat=termines&curseur=c_old`, {
    ...RUNNING,
    listStudioIndexingJobs: "example=web-indexing-cursor-refused",
  });
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=termines`);

  // Anything Studio wouldn't send is no filter.
  await open(page, context, `${LIST}?etat=failed`, FIRST);
  expect(await asked("/v1/studio/indexing-jobs")).toEqual(["/v1/studio/indexing-jobs"]);
  // A state chosen in the page.
  await mock(context, { ...RUNNING, listStudioIndexingJobs: "example=web-indexing-failed" });
  await filter(page).selectOption({ label: "En échec" });
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=en-echec`);
});

test("S02 / Indexation: nothing yet, one that only runs, and a delay over its target", async ({ page, context }) => {
  await open(page, context, LIST, { ...RUNNING, listStudioIndexingJobs: "example=web-indexing-empty" });
  await expect(page.getByRole("region", { name: "Aucun traitement pour l’instant" })).toContainText(
    "Chaque version publiée d’un produit en ajoute un.",
  );
  // Nothing to count or to filter.
  await expect(now(page)).toHaveCount(0);
  await expect(filter(page)).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-indexation-vide", ["390", "1280"]);

  await open(page, context, LIST, { ...RUNNING, listStudioIndexingJobs: "example=web-indexing-running" });
  await expect(fact(now(page), "En attente")).toHaveText("0");
  await expect(fact(now(page), "En cours")).toHaveText("1");
  await expect(fact(now(page), "Délai")).toHaveText(
    /^75,25\ss au plus pour 95\s% des publications, sur 7 jours\s*Au-dessus de l’objectif\s: 60\ss$/u,
  );
  await accessible(page);
  await shoot(page, "S02-indexation-lente", ["1280"]);
});

test("S02 / Indexation: no new model under way, or one Studio can't read: not said (ai §17)", async ({
  page,
  context,
}) => {
  // Said for a reindex under way only: one done, none since the first indexing, the first indexing
  // itself, one the contract wouldn't write, or none read are left out, the page whole.
  for (const answer of [
    "example=done",
    "example=none",
    "example=web-reindex-first",
    "example=web-reindex-over",
    "code=502",
    "code=403, example=FORBIDDEN",
  ]) {
    await open(page, context, LIST, { ...FIRST, getStudioReindex: answer });
    await expect(title(page)).toHaveText("Indexation");
    await expect(fact(now(page), "En attente")).toHaveCount(1);
    await expect(fact(now(page), "Nouveau modèle")).toHaveCount(0);
    await expect(rows(page)).toHaveCount(6);
  }
});

test("S02 / Indexation suspendue: by the budget, by the switch, by both, and for a reason Studio can't read (T69)", async ({
  page,
  context,
}) => {
  const suspended = {
    listStudioIndexingJobs: "example=web-indexing-suspended",
    getStudioReindex: "example=none",
  } as const;
  await open(page, context, LIST, {
    ...suspended,
    getStudioAiBudget: "example=stopped",
    listFeatureSwitches: "example=web-switches-ai-on",
    getStudioReindex: "example=suspended",
  });
  await expect(title(page)).toHaveText("Indexation");
  const stopped = page.getByRole("region", { name: "Indexation suspendue" });
  await expect(stopped).toContainText(
    /Le budget IA de décembre\s2026 est atteint\. Il se renouvelle le 1er\sjanvier\s2027 à 0\sh\./u,
  );
  await expect(stopped).toContainText("Les traitements sont gardés jusqu’à la reprise.");
  await expect(stopped).not.toContainText("La fonction");
  await expect(stopped.getByRole("link")).toHaveCount(0);
  // The jobs kept, those running, and the new model's progress kept.
  await expect(fact(now(page), "En attente")).toHaveText("0");
  await expect(fact(now(page), "En cours")).toHaveText("0");
  await expect(fact(now(page), "Suspendus")).toHaveText("12");
  await expect(fact(now(page), "Nouveau modèle")).toContainText("18 versions prêtes sur 24, en pause");
  await expect(rows(page)).toHaveText([
    /^Téléviseur 43 pouces\s*Version 2\s*Suspendu\s*2\sdécembre à 08:35/u,
    /^Écranor 43EX1 · 43 pouces\s*Version 2\s*Suspendu\s*2\sdécembre à 08:31/u,
  ]);
  await accessible(page);
  await shoot(page, "S02-indexation-suspendue");

  await open(page, context, LIST, {
    ...suspended,
    getStudioAiBudget: "example=under",
    listFeatureSwitches: "example=web-switches-embeddings-off",
  });
  await expect(stopped).toContainText(
    /La fonction «\sIndexation sémantique du catalogue\s» est désactivée depuis le 1er\sdécembre à 18\sh\./u,
  );
  await expect(stopped.getByRole("link", { name: "Voir les fonctions" })).toHaveAttribute(
    "href",
    "/reglages/fonctions",
  );
  await expect(stopped).not.toContainText("Le budget");
  await expect(fact(now(page), "Nouveau modèle")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-indexation-suspendue-interrupteur", ["390", "1280"]);

  // No switch set yet for the catalog's indexing (dev before it's turned on): off since always. And
  // both stops at once.
  await open(page, context, LIST, { ...suspended, getStudioAiBudget: "example=stopped" });
  await expect(stopped).toContainText("Le budget IA de décembre");
  await expect(stopped).toContainText("n’a jamais été activée.");

  // The budget and the switches unread: the jobs' count still says they wait.
  await open(page, context, LIST, { ...suspended, getStudioAiBudget: "code=502", listFeatureSwitches: "code=502" });
  await expect(stopped).toContainText("Studio n’a pas pu lire pourquoi.");
  await expect(stopped).toContainText("Les traitements sont gardés jusqu’à la reprise.");
  await accessible(page);

  // Both read and nothing stopped any more: the jobs still suspended go back in the queue.
  await open(page, context, LIST, { ...suspended, ...RUNNING });
  await expect(page.getByRole("region", { name: "L’indexation reprend" })).toContainText(
    "Les traitements suspendus repartent peu à peu.",
  );
  await expect(stopped).toHaveCount(0);
  await expect(fact(now(page), "Suspendus")).toHaveText("12");
  await accessible(page);
  await shoot(page, "S02-indexation-reprise", ["390", "1280"]);

  // Stopped before any job was suspended: still said, with the jobs still waiting and the one running.
  await open(page, context, LIST, { ...FIRST, getStudioAiBudget: "example=stopped" });
  await expect(stopped).toBeVisible();
  await expect(fact(now(page), "Suspendus")).toHaveCount(0);
  await expect(fact(now(page), "En attente")).toContainText("12");
  await expect(fact(now(page), "En cours")).toHaveText("1");
  await expect(fact(now(page), "Nouveau modèle")).toContainText("18 versions prêtes sur 24");
});

test("S02 / Indexation / Job: a failed job, its reason in Studio's words, and nothing planted (T13, T57)", async ({
  page,
  context,
}) => {
  await open(page, context, FAILED, FAILED_JOB);
  await expect(title(page)).toHaveText("Télésahel 43TS · 43 pouces");
  await standsIn(page, "Catalogue", { back: "Indexation" });
  await expect(state(page)).toHaveText("En échec");
  await expect(page.getByText("Indexation de la version 2")).toBeVisible();
  const what = page.getByRole("region", { name: "Ce traitement" });
  await expect(what).toContainText("Le service de calcul n’a pas répondu à temps.");
  await expect(what).toContainText("Le produit se trouve déjà par son nom et ses mots.");
  await expect(fact(what, "Mis en file")).toHaveText(/^1er\sdécembre à 17:40$/u);
  await expect(fact(what, "Échec")).toHaveText(/^1er\sdécembre à 17:50$/u);
  await expect(fact(what, "Appels au modèle")).toHaveText("3");
  await expect(fact(what, "Modèle")).toHaveText("@cf/google/embeddinggemma-2");
  await expect(fact(what, "Référence")).toHaveText("idx_telesahel_43ts_2");
  await expect(page.getByRole("link", { name: "Voir le produit" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_43ts",
  );
  await accessible(page);
  await shoot(page, "S02-indexation-echec");
  // The retry's form opens on selection.
  await expect(reasonField(page)).toBeHidden();
  await retry(page).click();
  await expect(reasonField(page)).toHaveValue("");
  await expect(retryButton(page)).toBeEnabled();
  await nothingPlanted(page);
  await confirmedBy(page, retryButton(page));
  await accessible(page);
  await shoot(page, "S02-indexation-echec-a-relancer", ["390", "1280"]);

  // The test adapter's model: named as such, never as a model.
  await open(page, context, FAILED, { getStudioIndexingJob: "example=web-indexing-job-failed-fake" });
  await expect(fact(page, "Modèle")).toHaveText("Adaptateur de test");
});

test("S02 / Indexation / Job: retried with its reason under If-Match and one key, and read again (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, FAILED, {
    getStudioIndexingJob: "example=web-indexing-job-failed-then-pending",
    retryStudioIndexingJob: "example=web-indexing-retry-pending",
  });
  // No reason: said at its field, focused, and nothing sent.
  await retry(page).click();
  await retryButton(page).click();
  await expect(reasonField(page)).toBeFocused();
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  expect(await sent(RETRY)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-indexation-relance-sans-motif", ["390"]);
  // Said until a reason is typed.
  await reasonField(page).fill(REASON);
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toHaveCount(0);

  await retryWith(page, `  ${REASON} `);
  await expect(result(page)).toHaveText("Traitement relancé");
  await expect(result(page)).toBeFocused();
  const done = page.getByRole("status").filter({ has: result(page) });
  await expect(done).toContainText("Il attend son tour.");
  const [retried] = await sent(RETRY);
  expect(retried?.ifMatch).toBe('"1"');
  expect(retried?.idempotencyKey).toMatch(UUID);
  expect(retried?.body).toEqual({ reason: REASON });
  // The page read again: the job pending, and the result kept.
  await expect(state(page)).toHaveText("En attente");
  await expect(page.getByRole("region", { name: "Ce traitement" })).toContainText("Il attend son tour.");
  await expect(retry(page)).toHaveCount(0);
  await expect(done).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-indexation-relance", ["390", "1280"]);
});

test("S02 / Indexation / Job: a retry with no answer is retried with the same key", async ({ page, context }) => {
  const suspendedLater = { getStudioIndexingJob: "example=web-indexing-job-failed-then-suspended" } as const;
  await open(page, context, FAILED, { ...suspendedLater, retryStudioIndexingJob: "code=502" });
  await retryWith(page);
  await expect(result(page)).toHaveText("Traitement peut-être relancé");
  await expect(result(page)).toBeFocused();
  // What was typed is kept, for the retry to send the same.
  await expect(reasonField(page)).toHaveValue(REASON);
  await accessible(page);
  await shoot(page, "S02-indexation-relance-sans-reponse", ["390"]);

  // The same key's answer: the retry made, the job suspended while inference is stopped, and the page
  // read again shows it so.
  await mock(context, { ...suspendedLater, retryStudioIndexingJob: "example=web-indexing-retry-suspended" });
  await retryButton(page).click();
  await expect(result(page)).toHaveText("Traitement relancé");
  await expect(page.getByRole("status").filter({ has: result(page) })).toContainText(
    /L’indexation est suspendue\s: il attend sa reprise\./u,
  );
  const tries = await sent(RETRY);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries[1]?.body).toEqual(tries[0]?.body);
  await expect(state(page)).toHaveText("Suspendu");
  await expect(page.getByText("Il est gardé et reprendra avec l’indexation.")).toBeVisible();
});

test("S02 / Indexation / Job: a version changed meanwhile and the job no longer failed: said, and no form", async ({
  page,
  context,
}) => {
  await open(page, context, FAILED, {
    getStudioIndexingJob: "example=web-indexing-job-failed-then-pending",
    retryStudioIndexingJob: "code=409, example=VERSION_CONFLICT",
  });
  await retryWith(page);
  await expect(result(page)).toHaveText("Ce traitement n’est plus en échec");
  await expect(result(page)).toBeFocused();
  await expect(state(page)).toHaveText("En attente");
  await expect(retry(page)).toHaveCount(0);
  await accessible(page);
});

test("S02 / Indexation / Job: a version changed meanwhile reads the job again, and the retry sends it under a new key (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, FAILED, {
    getStudioIndexingJob: "example=web-indexing-job-failed-then-changed",
    retryStudioIndexingJob: "code=409, example=VERSION_CONFLICT",
  });
  await retryWith(page);
  await expect(result(page)).toHaveText("Le traitement a changé");
  await expect(reasonField(page)).toHaveValue(REASON);
  // Read again: four calls now, and a later failure.
  await expect(fact(page, "Appels au modèle")).toHaveText("4");
  expect(await asked("/v1/studio/indexing-jobs/idx_telesahel_43ts_2")).toHaveLength(2);

  await mock(context, {
    getStudioIndexingJob: "example=web-indexing-job-failed-then-changed",
    retryStudioIndexingJob: "example=web-indexing-retry-pending",
  });
  await retryButton(page).click();
  await expect(result(page)).toHaveText("Traitement relancé");
  await expect(result(page)).toBeFocused();
  const [first, second] = await sent(RETRY);
  expect(second?.body).toEqual({ reason: REASON });
  expect(first?.ifMatch).toBe('"1"');
  expect(second?.ifMatch).toBe('"2"');
  expect(second?.idempotencyKey).toMatch(UUID);
  expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
});

test("S02 / Indexation / Job: the API's refusals of a retry, each said", async ({ page, context }) => {
  for (const [answer, check] of [
    [
      "code=409, example=STATE_CONFLICT",
      async () => {
        await expect(result(page)).toHaveText("Ce traitement n’est plus en échec");
        await expect(result(page)).toBeFocused();
      },
    ],
    [
      "code=404, example=NOT_FOUND",
      async () => {
        await expect(result(page)).toHaveText("Traitement introuvable");
        await expect(retry(page)).toHaveCount(0);
      },
    ],
    [
      "code=403, example=FORBIDDEN",
      async () => {
        await expect(page.getByRole("heading", { name: "Le service a refusé cette action." })).toBeFocused();
        await expect(retry(page)).toHaveCount(0);
      },
    ],
    [
      "code=422, example=INVALID_REQUEST",
      async () => {
        await expect(result(page)).toHaveText("Traitement non relancé");
        await expect(page.getByText(/Rien\sn’a\sété\smodifié/u)).toBeVisible();
        await expect(reasonField(page)).toHaveValue(REASON);
      },
    ],
  ] as const) {
    await open(page, context, FAILED, { ...FAILED_JOB, retryStudioIndexingJob: answer });
    await retryWith(page);
    await check();
    await accessible(page);
  }

  // The reason itself refused: said at its field, kept there, and said until it's changed.
  await open(page, context, FAILED, {
    ...FAILED_JOB,
    retryStudioIndexingJob: "example=web-indexing-retry-reason-refused",
  });
  await retryWith(page);
  await expect(result(page)).toHaveText("Traitement non relancé");
  await expect(page.getByText("Référence req_web_indexing_reason")).toBeVisible();
  await expect(reasonField(page)).toBeFocused();
  await expect(reasonField(page)).toHaveValue(REASON);
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Le service n’a pas accepté ce motif. Modifiez-le, puis réessayez.")).toBeVisible();
  await accessible(page);
  await reasonField(page).fill(`${REASON} Deuxième essai.`);
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByText("Le service n’a pas accepté ce motif. Modifiez-le, puis réessayez.")).toHaveCount(0);
});

test("S02 / Indexation / Job in each other state: what it means for the product, and no retry", async ({
  page,
  context,
}) => {
  const words = "Le produit se trouve déjà par son nom et ses mots.";
  for (const [fixture, id, badge, body, findable, shot] of [
    ["pending", "idx_televiseur_43_2", "En attente", "Il attend son tour.", true, null],
    ["running", "idx_ecranor_43ex1_2", "En cours", "Il est en cours.", true, null],
    [
      "suspended",
      "idx_televiseur_43_2",
      "Suspendu",
      "Il est gardé et reprendra avec l’indexation.",
      true,
      "S02-indexation-job-suspendu",
    ],
    [
      "stale",
      "idx_telesahel_43ts_1",
      "Périmé",
      "la version a été remplacée, le produit archivé ou fusionné, ou le modèle a changé.",
      false,
      "S02-indexation-job-perime",
    ],
    ["done", "idx_televiseur_43_1", "Terminé", "Cette version a été préparée pour la recherche par sens.", false, null],
  ] as const) {
    await open(page, context, `${LIST}/${id}`, { getStudioIndexingJob: `example=web-indexing-job-${fixture}` });
    await expect(state(page)).toHaveText(badge);
    const what = page.getByRole("region", { name: "Ce traitement" });
    await expect(what).toContainText(body);
    await expect(what.getByText(words)).toHaveCount(findable ? 1 : 0);
    await expect(retry(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Voir le produit" })).toBeVisible();
    // The job's own model: the one it was queued for, or a done one's vector was made with.
    await expect(fact(what, "Modèle")).toHaveText("@cf/google/embeddinggemma-2");
    await accessible(page);
    if (shot !== null) await shoot(page, shot, ["390", "1280"]);
  }
});

test("S02 / Variante: whether search finds the published version by its meaning, and the way to its jobs (cat §3.2)", async ({
  page,
  context,
}) => {
  const ENTRY = "/catalogue/produits/var_telesahel_43ts";
  const search = (at: Page) => fact(at.getByRole("region", { name: "Versions et utilisation" }), "Recherche par sens");
  for (const [fixture, status, line, href] of [
    [
      "suspended",
      "Suspendue",
      /Le traitement de la version 1 est gardé jusqu’à la reprise\./u,
      `${LIST}?etat=suspendus`,
    ],
    [
      "failed",
      "En échec",
      /Le traitement de la version 1 a échoué, et le reste jusqu’à sa relance\./u,
      `${LIST}?etat=en-echec`,
    ],
    // Waiting or running: no one state lists both, so every job.
    ["pending", "En attente", /Le traitement de la version 1 attend son tour ou est en cours\./u, LIST],
  ] as const) {
    await open(page, context, ENTRY, { getStudioCatalogEntry: `example=web-entry-telesahel-index-${fixture}` });
    await expect(search(page).locator(".block").first()).toHaveText(status);
    await expect(search(page)).toContainText(line);
    // What still works meanwhile.
    await expect(search(page)).toContainText("La recherche par mots n’attend pas.");
    await expect(search(page).getByRole("link", { name: "Voir l’indexation" })).toHaveAttribute("href", href);
    await accessible(page);
    if (fixture === "suspended") await shoot(page, "S02-entree-indexation", ["390", "1280"]);
  }
  // Indexed: said in a word, with nothing to do about it.
  await open(page, context, "/catalogue/produits/var_ecranor_43ex1", { getStudioCatalogEntry: "example=indexed" });
  await expect(search(page)).toHaveText("À jour");
  // A product the API gives no status: no line.
  await open(page, context, ENTRY, { getStudioCatalogEntry: "example=web-entry-telesahel" });
  await expect(search(page)).toHaveCount(0);
});

test("S02 / Indexation: a job not found, an answer Studio can't read, the API not answering, and a role the pages lack", async ({
  page,
  context,
}) => {
  await open(page, context, `${LIST}/idx_nulle_part`, { getStudioIndexingJob: "code=404, example=NOT_FOUND" });
  await expect(title(page)).toHaveText("Traitement introuvable");
  await expect(page.getByRole("link", { name: "Voir l’indexation" })).toHaveAttribute("href", LIST);
  await accessible(page);
  // An address no job can have: the same page, and the API not asked (T7).
  await resetSeen();
  await page.goto(`${LIST}/idx.1`);
  await expect(title(page)).toHaveText("Traitement introuvable");
  expect(await asked("/v1/studio/indexing-jobs")).toEqual([]);
  // Another job than the one asked for isn't shown.
  await open(page, context, FAILED, { getStudioIndexingJob: "example=web-indexing-job-other" });
  await expect(page.getByRole("alert", { name: "Traitement indisponible" })).toBeVisible();

  await open(page, context, FAILED, { getStudioIndexingJob: "code=502" });
  await expect(page.getByRole("alert", { name: "Traitement indisponible" })).toContainText(
    /Le\sservice\sne\srépond\spas/u,
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", FAILED);

  // A page for another state than the one asked, and a title with a mark that turns text around.
  for (const [path, fixture] of [
    [`${LIST}?etat=en-echec`, "web-indexing-wrong-state"],
    [LIST, "web-indexing-bidi"],
  ] as const) {
    await open(page, context, path, { ...RUNNING, listStudioIndexingJobs: `example=${fixture}` });
    await expect(page.getByRole("alert", { name: "Indexation indisponible" })).toContainText(
      /Le\sservice\sne\srépond\spas/u,
    );
    await expect(page.getByRole("table")).toHaveCount(0);
  }
  await expect(page.getByText("Télésahel\u202e 43TS")).toHaveCount(0);

  await open(page, context, `${LIST}?etat=en-echec`, {
    ...RUNNING,
    listStudioIndexingJobs: "code=422, example=INVALID_REQUEST",
  });
  await expect(page.getByRole("alert", { name: "Indexation indisponible" })).toContainText(/Référence\sreq_/u);
  await expect(page.getByRole("alert").getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute(
    "href",
    LIST,
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${LIST}?etat=en-echec`);
  await accessible(page);
  await shoot(page, "S02-indexation-indisponible", ["390", "1280"]);

  // Support: no indexing among the catalog's pages, and the API's refusal if asked anyway.
  await open(page, context, "/catalogue/recherche", { getStudioOverview: "example=web-support" });
  await expect(title(page)).toHaveText("Recherches sans résultat");
  await expect(page.getByRole("link", { name: "Indexation" })).toHaveCount(0);
  await mock(context, {
    getStudioOverview: "example=web-support",
    listStudioIndexingJobs: "code=403, example=FORBIDDEN",
  });
  await page.goto(LIST);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-indexation-refusee", ["390", "1280"]);
  await mock(context, {
    getStudioOverview: "example=web-support",
    getStudioIndexingJob: "code=403, example=FORBIDDEN",
  });
  await page.goto(FAILED);
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toBeVisible();
});

test("S02 / Indexation's pages while they load", async ({ page, context }) => {
  for (const [path, operation, loading] of [
    [LIST, "listStudioIndexingJobs", "Chargement de l’indexation…"],
    [FAILED, "getStudioIndexingJob", "Chargement du traitement…"],
  ] as const) {
    await open(page, context, "/a-traiter", { [operation]: "wait=5" });
    const going = page.goto(path);
    await expect(page.getByRole("status").filter({ hasText: loading })).toBeAttached();
    await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
    if (path === LIST) await shoot(page, "S02-indexation-chargement", ["390", "1280"]);
    await going;
  }
});

test("S02 / Indexation from the keyboard alone: a state, a job and its retry", async ({ page, context }) => {
  await open(page, context, LIST, FIRST);
  await expect(title(page)).toHaveText("Indexation");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Voir les échecs" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(filter(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Afficher" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /^Ouvrir Écranor/u })).toBeFocused();

  await open(page, context, FAILED, { ...FAILED_JOB, retryStudioIndexingJob: "example=web-indexing-retry-pending" });
  // Shown first: a page still arriving holds its content hidden, where nothing takes the focus.
  await expect(retry(page)).toBeVisible();
  await retry(page).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(reasonField(page)).toBeFocused();
  await page.keyboard.type(REASON);
  // Enter in the reason makes a new line: only the button retries.
  await page.keyboard.press("Enter");
  expect(await sent(RETRY)).toHaveLength(0);
  await page.keyboard.press("Tab");
  await expect(retryButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(result(page)).toHaveText("Traitement relancé");
  await expect(result(page)).toBeFocused();
});
