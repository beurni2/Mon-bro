// Stage 2A, S02 / Indexation against the contract's mock (ai §17, §17.1; cat §3.2, §11.2, §13.2; ADR-048;
// T1, T6, T7, T9, T13, T54, T57, T69; the web lane's Stage 2A plan, slices 5 and 5b), rebuilt from handoff
// 4's part 2 F23 to F27 (slice 6.2c, docs/plans/stage-2a-web-frames.md): the jobs by state as the page's
// address, the queue's oldest job and its age on the API's clock, the latency beside its 60 s target, each
// job with its line (F23's rows, F24's cards), every count the API gives, a reindex's progress while it's
// under way; indexing suspended by the budget, by `ai_embeddings` or by both, the jobs and the reindex's
// progress kept; a job's page in each state with its model, a failure in Studio's words, and its retry with
// a reason under If-Match and one key, nothing sent without the reason, retried with the same key after no
// answer, with each refusal the contract allows; an entry's status line; who may read them (the
// administration), the loading, the API not answering, and a provider's text or a field Studio doesn't read
// never reaching a page (T9, T57).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  box,
  confirmedBy,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  studioSession,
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
/** F23: a reindex under way beside the queue. */
const FIRST = {
  ...RUNNING,
  listStudioIndexingJobs: "example=web-indexing-first-page",
  getStudioReindex: "example=running",
} as const;
const REASON = "Relancer après l’indisponibilité du service.";
const FAILED_JOB = { getStudioIndexingJob: "example=web-indexing-job-failed" } as const;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const rows = (page: Page) => page.getByRole("table").getByRole("rowgroup").nth(1).getByRole("row");
const chips = (page: Page) => page.getByRole("navigation", { name: "États des jobs" }).getByRole("link");
const retryButton = (page: Page) => page.getByRole("button", { name: "Relancer", exact: true });
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Motif" });
/** A job's model row, by its term ("Modèle", "Modèle configuré", "Modèle utilisé"), not "Appels au
 * modèle". */
const modelRow = (page: Page) =>
  page.locator(".rows .row").filter({ has: page.locator("dt").filter({ hasText: /^Modèle/u }) });
const tile = (page: Page, heading: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: heading }) });

/** F25's reason, then "Relancer". */
async function retryWith(page: Page, reason = REASON): Promise<void> {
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

test("S02 / Indexation: the jobs by state, the queue's oldest, the latency and each job (F23; ai §17.1)", async ({
  page,
  context,
}) => {
  await open(page, context, LIST, FIRST);
  await expect(title(page)).toHaveText("Indexation du catalogue");
  await expect(page.getByText("Founder Studio · Catalogue")).toBeVisible();
  expect(await asked("/v1/studio/indexing-jobs")).toEqual(["/v1/studio/indexing-jobs"]);
  await expect(
    page.getByRole("navigation", { name: "Rubriques de Catalogue" }).getByRole("link", { name: "Indexation" }),
  ).toHaveAttribute("aria-current", "page");
  // Every state, the API's exact counts beside each it counts (F23).
  await expect(chips(page)).toHaveText([
    "Tous les jobs",
    "À indexer · 12",
    "En cours · 1",
    "Suspendus · 0",
    "En échec · 2",
    "Périmés · 3",
    "Terminés",
  ]);
  await expect(chips(page).first()).toHaveAttribute("aria-current", "page");
  // The oldest job waits 16 h 15 min on the API's clock (T1), and the API counts 12 in the queue.
  const queue = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Plus ancien à indexer" }) });
  await expect(queue).toContainText(/16\sh\s15\smin/u);
  await expect(queue).toContainText(/Depuis le 1er\sdécembre à 16:25/u);
  await expect(queue).toContainText("Jobs à indexer · 12");
  const latency = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Latence des jobs terminés" }) });
  await expect(latency).toContainText(/P95 · 42\ss/u);
  await expect(latency).toContainText(/Objectif P95 · 60\ss/u);
  await expect(latency).not.toContainText("Au-dessus de l’objectif");
  // F23's third card: 18 of 24 versions indexed for the new model, which retrieval reads only once
  // it has them all.
  const reindex = tile(page, "Réindexation en cours");
  await expect(reindex.getByRole("progressbar", { name: "Réindexation en cours" })).toHaveAttribute("value", "18");
  await expect(reindex.getByRole("progressbar")).toHaveAttribute("max", "24");
  await expect(reindex.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "18 versions indexées sur 24");
  await expect(reindex).toContainText(/18\s\/\s24/u);
  await expect(reindex).toContainText("Modèle · @cf/google/embeddinggemma-2");
  await expect(reindex).toContainText(/Depuis le 2\sdécembre à 0?8\sh/u);
  await expect(reindex).toContainText(
    "La recherche sémantique garde l’ancien modèle jusqu’à la fin de la réindexation.",
  );
  expect(await asked("/v1/studio/ai/reindex")).toEqual(["/v1/studio/ai/reindex"]);
  await expect(rows(page)).toHaveText([
    /^Écranor 43EX1 · 43 pouces\s*version 2\s*En cours\s*Depuis le 2\sdécembre à 08:39\s*Ouvrir/u,
    /^Télésahel 43TS · 43 pouces\s*version 2\s*En échec\s*Échec le 1er\sdécembre à 17:50\s*Ouvrir/u,
    /^Téléviseur 43 pouces\s*version 2\s*À indexer\s*Depuis le 1er\sdécembre à 16:25\s*Ouvrir/u,
    /^Télésahel 40TS · 40 pouces\s*version 1\s*En échec\s*Échec le 1er\sdécembre à 15\sh\s*Ouvrir/u,
    /^Téléviseur 43 pouces\s*version 1\s*Terminé\s*Indexé le 1er\sdécembre à 10\sh\s*Ouvrir/u,
    /^Télésahel 43TS · 43 pouces\s*version 1\s*Périmé\s*Version périmée · exclue de la recherche\s*Ouvrir/u,
  ]);
  await expect(page.getByRole("link", { name: /^Ouvrir\s: Télésahel 43TS · 43 pouces, version 2$/u })).toHaveAttribute(
    "href",
    FAILED,
  );
  await expect(page.getByText("Les versions périmées sont exclues de la recherche sémantique.")).toBeVisible();
  await expect(page.getByText("La recherche exacte et par mots-clés reste disponible.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Jobs suivants" })).toHaveAttribute(
    "href",
    `${LIST}?curseur=c_indexing_2`,
  );
  await nothingPlanted(page);
  await accessible(page);
  await shoot(page, "S02-indexation");
});

test("S02 / Indexation's layout: F23's figures and rows from 960 points, F24's cards below", async ({
  page,
  context,
}) => {
  await open(page, context, LIST, FIRST);
  await expect(rows(page)).toHaveCount(6);
  const figures = page.locator(".tiles.health > li");
  await expect(figures).toHaveCount(3);
  for (const width of [960, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    // F23's figures: each card's lines from its top, whatever the card beside it holds; the first
    // line under the title as close as F23 draws it.
    const tops = [];
    for (const figure of await figures.all()) {
      const [card, heading, first] = await Promise.all([
        box(figure),
        box(figure.getByRole("heading")),
        box(figure.locator("h2 + *")),
      ]);
      // The title on one line, the first line 8 points under it, at the same height in every card:
      // stretched to its neighbour's height, a card's lines would spread apart.
      expect(heading.height).toBeLessThan(24 * 1.5);
      expect(first.y - (heading.y + heading.height)).toBeLessThanOrEqual(8.5);
      tops.push(first.y - card.y);
    }
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
    // Each row's "Ouvrir" fills the detail's column.
    for (const cell of await rows(page).locator("td.change").all()) {
      const [inside, link] = await Promise.all([box(cell), box(cell.getByRole("link"))]);
      expect(link.width).toBeGreaterThan(inside.width - 2 * 12 - 1);
    }
  }

  // F24: each job its own card, apart from the next, its name a heading's size, its button the whole
  // width.
  await page.setViewportSize({ width: 390, height: 844 });
  const cards = await rows(page).all();
  expect(cards.length).toBeGreaterThan(1);
  for (const [index, card] of cards.entries()) {
    const [outside, link] = await Promise.all([box(card), box(card.getByRole("link"))]);
    expect(link.width).toBeGreaterThan(outside.width - 2 * (16 + 1) - 1);
    const next = cards[index + 1];
    if (next !== undefined) expect((await box(next)).y).toBeGreaterThan(outside.y + outside.height);
    await expect(card.getByRole("rowheader").locator(".strong")).toHaveCSS("font-size", "20px");
  }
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
  await expect(page.getByRole("link", { name: "En échec · 2" })).toHaveAttribute("aria-current", "page");
  await expect(chips(page)).toHaveText([
    "Tous les jobs",
    "À indexer · 12",
    "En cours · 1",
    "Suspendus · 0",
    "En échec · 2",
    "Périmés · 3",
    "Terminés",
  ]);
  await expect(rows(page)).toHaveCount(2);
  await accessible(page);
  await shoot(page, "S02-indexation-en-echec", ["1280"]);

  await open(page, context, `${LIST}?etat=perimes`, {
    ...RUNNING,
    listStudioIndexingJobs: "example=web-indexing-empty",
  });
  await expect(page.getByRole("heading", { name: "Aucun job dans cet état" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Voir tous les jobs" })).toHaveAttribute("href", LIST);
  await accessible(page);

  await open(page, context, `${LIST}?curseur=c_indexing_2`, {
    ...RUNNING,
    listStudioIndexingJobs: "example=web-indexing-second-page",
  });
  expect(await asked("/v1/studio/indexing-jobs")).toEqual(["/v1/studio/indexing-jobs?cursor=c_indexing_2"]);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Jobs suivants" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir au début" })).toHaveAttribute("href", LIST);

  // A cursor the API no longer takes reads the first page, in the same state.
  await open(page, context, `${LIST}?etat=termines&curseur=c_old`, {
    ...RUNNING,
    listStudioIndexingJobs: "example=web-indexing-cursor-refused",
  });
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=termines`);

  // Anything Studio wouldn't send is no filter.
  await open(page, context, `${LIST}?etat=failed`, FIRST);
  expect(await asked("/v1/studio/indexing-jobs")).toEqual(["/v1/studio/indexing-jobs"]);
});

test("S02 / Indexation: nothing yet, a queue that only runs, and a latency over its target", async ({
  page,
  context,
}) => {
  await open(page, context, LIST, { ...RUNNING, listStudioIndexingJobs: "example=web-indexing-empty" });
  const empty = page.getByRole("listitem").filter({ hasText: "Plus ancien à indexer" });
  await expect(empty).toContainText("Aucun job à indexer");
  await expect(empty).toContainText("Chaque version publiée est indexée, périmée, en échec ou suspendue.");
  // No reindex since the first indexing, every version indexed: no third card.
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Latence des jobs terminés" })).toContainText(
    "Aucun job terminé ces 7 derniers jours",
  );
  await expect(page.getByRole("heading", { name: "Aucun job d’indexation" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-indexation-vide", ["390", "1280"]);

  await open(page, context, LIST, { ...RUNNING, listStudioIndexingJobs: "example=web-indexing-running" });
  // None waiting, one running: the queue says so, and not that every version is indexed.
  const queue = page.getByRole("listitem").filter({ hasText: "Plus ancien à indexer" });
  await expect(queue).toContainText("Aucun job à indexer");
  await expect(queue).toContainText("Jobs en cours · 1");
  await expect(queue).not.toContainText("Chaque version publiée");
  await expect(chips(page).filter({ hasText: "En cours" })).toHaveText("En cours · 1");
  const latency = page.getByRole("listitem").filter({ hasText: "Latence des jobs terminés" });
  await expect(latency).toContainText(/P95 · 75,25\ss/u);
  await expect(latency).toContainText("Au-dessus de l’objectif");
  await accessible(page);
  await shoot(page, "S02-indexation-lente", ["1280"]);
});

test("S02 / Indexation: no reindex under way, and a reindex Studio can't read: no third card (F23; ai §17)", async ({
  page,
  context,
}) => {
  // F23 draws the card for a reindex under way only: one done, none since the first indexing, the
  // first indexing itself, one the contract wouldn't write, or none read: the card left out, the
  // page whole.
  for (const answer of [
    "example=done",
    "example=none",
    "example=web-reindex-first",
    "example=web-reindex-over",
    "code=502",
    "code=403, example=FORBIDDEN",
  ]) {
    await open(page, context, LIST, { ...FIRST, getStudioReindex: answer });
    await expect(title(page)).toHaveText("Indexation du catalogue");
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /^Réindexation/u })).toHaveCount(0);
    await expect(rows(page)).toHaveCount(6);
  }
});

test("S02 / Indexation suspendue: by the budget, by the switch, by both, and for a reason Studio can't read (F26; T69)", async ({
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
  await expect(title(page)).toHaveText("Indexation suspendue");
  const budget = page.getByRole("region", { name: "Arrêt par budget" });
  await expect(budget).toContainText(
    "Le budget de décembre 2026 est atteint. Les nouveaux calculs d’embedding sont arrêtés.",
  );
  await expect(budget).toContainText(/Reprise le 1er\sjanvier\s2027 à 0\sh/u);
  await expect(page.getByRole("region", { name: "Interrupteur désactivé" })).toHaveCount(0);
  const kept = page.locator(".rows .row");
  // F26: the jobs kept, those running, and the reindex's progress kept.
  await expect(kept).toHaveText([
    /^Jobs à indexer conservés\s*12$/u,
    /^Jobs en cours\s*0$/u,
    /^Réindexation\s*18\s\/\s24 · progression conservée$/u,
  ]);
  await expect(page.getByRole("region", { name: "Ce qui reste disponible" })).toContainText(
    "Formulaires manuels · recherche exacte et par mots-clés · toutes les transactions.",
  );
  await expect(page.getByText("Un interrupteur d’indexation désactivé garde aussi les jobs en file.")).toBeVisible();
  // F26 replaces the queue's cards; the jobs kept are listed under it.
  await expect(page.getByRole("heading", { name: "Plus ancien à indexer" })).toHaveCount(0);
  await expect(rows(page)).toHaveText([
    /^Téléviseur 43 pouces\s*version 2\s*Suspendu\s*Depuis le 2\sdécembre à 08:35/u,
    /^Écranor 43EX1 · 43 pouces\s*version 2\s*Suspendu\s*Depuis le 2\sdécembre à 08:31/u,
  ]);
  await accessible(page);
  await shoot(page, "S02-indexation-suspendue");

  await open(page, context, LIST, {
    ...suspended,
    getStudioAiBudget: "example=under",
    listFeatureSwitches: "example=web-switches-embeddings-off",
  });
  const off = page.getByRole("region", { name: "Interrupteur désactivé" });
  await expect(off).toContainText("L’interrupteur « Indexation sémantique du catalogue » est désactivé.");
  await expect(off).toContainText(/Désactivée depuis le 1er\sdécembre à 18\sh/u);
  await expect(off.getByRole("link", { name: "Voir les interrupteurs" })).toHaveAttribute(
    "href",
    "/parametres/interrupteurs",
  );
  await expect(page.getByRole("region", { name: "Arrêt par budget" })).toHaveCount(0);
  // No reindex under way: no row for it.
  await expect(page.locator(".rows .row")).toHaveText([/^Jobs à indexer conservés\s*12$/u, /^Jobs en cours\s*0$/u]);
  // The switch's own card says it: F26's note isn't repeated.
  await expect(page.getByText("Un interrupteur d’indexation désactivé garde aussi les jobs en file.")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-indexation-suspendue-interrupteur", ["390", "1280"]);

  // No switch set yet for the catalog's indexing (dev before it's turned on): off since always. And
  // both stops at once.
  await open(page, context, LIST, { ...suspended, getStudioAiBudget: "example=stopped" });
  await expect(page.getByRole("region", { name: "Arrêt par budget" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Interrupteur désactivé" })).toContainText("Jamais activée");

  // The budget and the switches unread: the jobs' count still says they wait.
  await open(page, context, LIST, { ...suspended, getStudioAiBudget: "code=502", listFeatureSwitches: "code=502" });
  await expect(title(page)).toHaveText("Indexation suspendue");
  await expect(page.getByRole("region", { name: "Inférence arrêtée" })).toContainText(
    "Les jobs sont conservés jusqu’à la reprise.",
  );
  await accessible(page);

  // Inference stopped before any job was suspended: still suspended, with the jobs still waiting, the
  // one running and the reindex under way said, so the rows and the chips agree.
  await open(page, context, LIST, {
    ...FIRST,
    getStudioAiBudget: "example=stopped",
  });
  await expect(title(page)).toHaveText("Indexation suspendue");
  await expect(page.locator(".rows .row")).toHaveText([
    /^Jobs à indexer conservés\s*0$/u,
    /^Jobs à indexer en attente\s*12$/u,
    /^Jobs en cours\s*1$/u,
    /^Réindexation\s*18\s\/\s24$/u,
  ]);
});

test("S02 / Indexation / Job: a failed job, its reason in Studio's words, and nothing planted (F25; T13, T57)", async ({
  page,
  context,
}) => {
  await open(page, context, FAILED, FAILED_JOB);
  await expect(title(page)).toHaveText("Job d’indexation en échec");
  await expect(page.getByText("Télésahel 43TS · 43 pouces · version 2")).toBeVisible();
  const failure = page.getByRole("region", { name: "Le service de calcul n’a pas répondu à temps." });
  await expect(failure).toContainText(
    "Le job est conservé. L’entrée reste accessible par recherche exacte et par mots-clés.",
  );
  await expect(failure).toContainText(/Échec enregistré le 1er\sdécembre à 17:50/u);
  await expect(page.locator(".rows .row")).toHaveText([
    /^Entrée\s*Télésahel 43TS · 43 pouces$/u,
    /^Version du catalogue\s*2$/u,
    /^État\s*En échec$/u,
    /^Appels au modèle\s*3$/u,
    /^Mis en file le\s*1er\sdécembre à 17:40$/u,
    /^Fin\s*1er\sdécembre à 17:50$/u,
    /^Modèle\s*@cf\/google\/embeddinggemma-2$/u,
    /^Effet d’une relance\s*Remettre ce job dans la file$/u,
    /^Référence du job\s*idx_telesahel_43ts_2$/u,
  ]);
  await expect(page.getByRole("link", { name: "Télésahel 43TS · 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_43ts",
  );
  await expect(page.getByRole("heading", { name: "Relancer le job" })).toBeVisible();
  // F25's "Motif", kept in the job's history.
  await expect(reasonField(page)).toHaveValue("");
  await expect(page.getByText("Le motif reste dans l’historique du job.")).toBeVisible();
  await expect(retryButton(page)).toBeEnabled();
  await nothingPlanted(page);
  await confirmedBy(page, page.getByRole("button", { name: "Relancer", exact: true }));
  await accessible(page);
  await shoot(page, "S02-indexation-echec");

  const row = modelRow(page);
  // The job's own model, whatever the models read says, or whether it's read at all.
  for (const models of ["example=fake", "code=502"]) {
    await open(page, context, FAILED, { ...FAILED_JOB, getStudioAiModels: models });
    await expect(title(page)).toHaveText("Job d’indexation en échec");
    await expect(row).toHaveText(/^Modèle\s*@cf\/google\/embeddinggemma-2$/u);
  }
  // The test adapter's model: named as such, never as a model.
  await open(page, context, FAILED, {
    getStudioIndexingJob: "example=web-indexing-job-failed-fake",
    getStudioAiModels: "example=fake",
  });
  await expect(row).toHaveText(/^Modèle\s*Adaptateur de test$/u);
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
  await retryButton(page).click();
  await expect(reasonField(page)).toBeFocused();
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Indiquez le motif de la relance, en 500 caractères au plus.")).toBeVisible();
  expect(await sent(RETRY)).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S02-indexation-relance-sans-motif", ["390"]);
  // Said until a reason is typed.
  await reasonField(page).fill(REASON);
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByText("Indiquez le motif de la relance, en 500 caractères au plus.")).toHaveCount(0);

  await retryWith(page, `  ${REASON} `);
  const done = page.getByRole("status").filter({ has: page.getByRole("heading", { name: "Job remis dans la file" }) });
  await expect(done).toContainText("Le job repasse « À indexer » et attend son tour.");
  await expect(page.getByRole("heading", { name: "Job remis dans la file" })).toBeFocused();
  const [retried] = await sent(RETRY);
  expect(retried?.ifMatch).toBe('"1"');
  expect(retried?.idempotencyKey).toMatch(UUID);
  expect(retried?.body).toEqual({ reason: REASON });
  // The page read again: the job pending, and the result kept where the form was.
  await expect(title(page)).toHaveText("Job d’indexation");
  await expect(page.locator(".page-head .badges .badge")).toHaveText("À indexer");
  await expect(page.getByRole("region", { name: "Job en file" })).toBeVisible();
  await expect(retryButton(page)).toHaveCount(0);
  await expect(done).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-indexation-relance", ["390", "1280"]);
});

test("S02 / Indexation / Job: a retry with no answer is retried with the same key", async ({ page, context }) => {
  const suspendedLater = { getStudioIndexingJob: "example=web-indexing-job-failed-then-suspended" } as const;
  await open(page, context, FAILED, { ...suspendedLater, retryStudioIndexingJob: "code=502" });
  await retryWith(page);
  await expect(result(page)).toHaveText("Relance sans réponse");
  await expect(result(page)).toBeFocused();
  // What was typed is kept, for the retry to send the same.
  await expect(reasonField(page)).toHaveValue(REASON);
  await accessible(page);
  await shoot(page, "S02-indexation-relance-sans-reponse", ["390"]);

  // The same key's answer: the retry made, the job suspended while inference is stopped, and the page
  // read again shows it so.
  await mock(context, { ...suspendedLater, retryStudioIndexingJob: "example=web-indexing-retry-suspended" });
  await retryButton(page).click();
  const done = page.getByRole("status").filter({ has: page.getByRole("heading", { name: "Job remis dans la file" }) });
  await expect(done).toContainText("L’inférence est arrêtée : le job attend en file, suspendu, sans appel au modèle");
  const tries = await sent(RETRY);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries[1]?.body).toEqual(tries[0]?.body);
  await expect(page.locator(".page-head .badges .badge")).toHaveText("Suspendu");
  await expect(page.getByRole("region", { name: "Job suspendu" })).toBeVisible();
  await expect(page.getByText("Si l’inférence est arrêtée, le job relancé attend en file")).toHaveCount(0);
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
  await expect(result(page)).toHaveText("Ce job n’est plus en échec");
  await expect(result(page)).toBeFocused();
  await expect(page.locator(".page-head .badges .badge")).toHaveText("À indexer");
  await expect(retryButton(page)).toHaveCount(0);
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
  await expect(result(page)).toHaveText("Le job a changé");
  await expect(reasonField(page)).toHaveValue(REASON);
  // Read again: four calls now, and a later failure.
  await expect(page.locator(".rows .row").filter({ hasText: "Appels au modèle" })).toHaveText(
    /^Appels au modèle\s*4$/u,
  );
  expect(await asked("/v1/studio/indexing-jobs/idx_telesahel_43ts_2")).toHaveLength(2);

  await mock(context, {
    getStudioIndexingJob: "example=web-indexing-job-failed-then-changed",
    retryStudioIndexingJob: "example=web-indexing-retry-pending",
  });
  await retryButton(page).click();
  await expect(page.getByRole("heading", { name: "Job remis dans la file" })).toBeFocused();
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
        await expect(page.getByRole("heading", { name: "Ce job n’est plus en échec" })).toBeFocused();
        await expect(retryButton(page)).toHaveCount(0);
      },
    ],
    [
      "code=404, example=NOT_FOUND",
      async () => {
        await expect(result(page)).toHaveText("Job introuvable");
        await expect(retryButton(page)).toBeDisabled();
      },
    ],
    [
      "code=403, example=FORBIDDEN",
      async () => {
        await expect(page.getByRole("heading", { name: "Le service a refusé cette action." })).toBeFocused();
        await expect(retryButton(page)).toHaveCount(0);
      },
    ],
    [
      "code=422, example=INVALID_REQUEST",
      async () => {
        await expect(result(page)).toHaveText("Relance non enregistrée");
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
  await expect(result(page)).toHaveText("Relance non enregistrée");
  await expect(page.getByText("Référence req_web_indexing_reason")).toBeVisible();
  await expect(reasonField(page)).toBeFocused();
  await expect(reasonField(page)).toHaveValue(REASON);
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Le service a refusé ce motif. Modifiez-le, puis relancez.")).toBeVisible();
  await accessible(page);
  await reasonField(page).fill(`${REASON} Deuxième essai.`);
  await expect(reasonField(page)).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByText("Le service a refusé ce motif. Modifiez-le, puis relancez.")).toHaveCount(0);
});

test("S02 / Indexation / Job in each other state: what it means for the entry, and no retry", async ({
  page,
  context,
}) => {
  for (const [fixture, id, heading, body, shot] of [
    ["pending", "idx_televiseur_43_2", "Job en file", "La version attend son tour.", null],
    ["running", "idx_ecranor_43ex1_2", "Job en cours", "La version est en cours d’indexation.", null],
    [
      "suspended",
      "idx_televiseur_43_2",
      "Job suspendu",
      "Le job est conservé jusqu’à la reprise de l’inférence.",
      "S02-indexation-job-suspendu",
    ],
    [
      "stale",
      "idx_telesahel_43ts_1",
      "Version périmée",
      "La version a été remplacée, ou l’entrée archivée ou fusionnée, avant son indexation.",
      "S02-indexation-job-perime",
    ],
    [
      "done",
      "idx_televiseur_43_1",
      "Version indexée",
      "La recherche sémantique trouve cette version de l’entrée.",
      null,
    ],
  ] as const) {
    await open(page, context, `${LIST}/${id}`, { getStudioIndexingJob: `example=web-indexing-job-${fixture}` });
    await expect(title(page)).toHaveText("Job d’indexation");
    await expect(page.getByRole("region", { name: heading })).toContainText(body);
    await expect(page.getByRole("heading", { name: "Relancer le job" })).toHaveCount(0);
    await expect(page.locator(".rows .row").filter({ hasText: "Effet d’une relance" })).toHaveCount(0);
    await accessible(page);
    if (shot !== null) await shoot(page, shot, ["390", "1280"]);
  }
  // A done job's model is the one its vector was made with.
  const row = modelRow(page);
  await expect(row).toHaveText(/^Modèle utilisé\s*@cf\/google\/embeddinggemma-2$/u);
  // A stale job's, the one it was queued for.
  await open(page, context, `${LIST}/idx_telesahel_43ts_1`, { getStudioIndexingJob: "example=web-indexing-job-stale" });
  await expect(row).toHaveText(/^Modèle\s*@cf\/google\/embeddinggemma-2$/u);
});

test("S02 / Entrée: the published version's index status, and the way to its jobs (F27; cat §3.2)", async ({
  page,
  context,
}) => {
  const ENTRY = "/catalogue/produits/var_telesahel_43ts";
  for (const [fixture, status, line, href] of [
    [
      "suspended",
      "suspendue",
      "Le job de la version 1 est conservé ; aucun ancien vecteur ne remplace cette version.",
      `${LIST}?etat=suspendus`,
    ],
    [
      "failed",
      "en échec",
      "Le job de la version 1 a échoué. Il reste en échec jusqu’à sa relance.",
      `${LIST}?etat=en-echec`,
    ],
    // Waiting or running: no one state lists both, so every job.
    ["pending", "à indexer", "Le job de la version 1 attend son tour ou est en cours.", LIST],
  ] as const) {
    await open(page, context, ENTRY, { getStudioCatalogEntry: `example=web-entry-telesahel-index-${fixture}` });
    const card = page.getByRole("region", { name: new RegExp(`^Recherche sémantique\\s:\\s${status}$`, "u") });
    await expect(card).toContainText(line.replaceAll(" ;", "\u00A0;"));
    // F27 writes what still works in the body's ink, as the line above it.
    const ink = await card
      .locator("p")
      .first()
      .evaluate((element) => getComputedStyle(element).color);
    await expect(card.getByText("La recherche exacte et par mots-clés fonctionne pendant ce délai.")).toHaveCSS(
      "color",
      ink,
    );
    await expect(card.getByRole("link", { name: "Voir l’indexation" })).toHaveAttribute("href", href);
    await accessible(page);
    if (fixture === "suspended") await shoot(page, "S02-entree-indexation", ["390", "1280"]);
  }
  // Indexed: no delay to speak of.
  await open(page, context, "/catalogue/produits/var_ecranor_43ex1", { getStudioCatalogEntry: "example=indexed" });
  const current = page.getByRole("region", { name: /^Recherche sémantique\s:\sà jour$/u });
  await expect(current).toContainText("est indexée : la recherche la trouve aussi par sens.".replace(" :", "\u00A0:"));
  await expect(current).not.toContainText("pendant ce délai");
  await expect(current.getByRole("link", { name: "Voir l’indexation" })).toHaveAttribute("href", LIST);
  // An entry the API gives no status: no line.
  await open(page, context, ENTRY, { getStudioCatalogEntry: "example=web-entry-telesahel" });
  await expect(page.getByRole("heading", { name: /^Recherche sémantique/u })).toHaveCount(0);
});

test("S02 / Indexation: a job not found, an answer Studio can't read, the API not answering, and a role the pages lack", async ({
  page,
  context,
}) => {
  await open(page, context, `${LIST}/idx_nulle_part`, { getStudioIndexingJob: "code=404, example=NOT_FOUND" });
  await expect(title(page)).toHaveText("Job introuvable");
  await expect(page.getByRole("link", { name: "Retour à l’indexation" })).toHaveAttribute("href", LIST);
  await accessible(page);
  // An address no job can have: the same page, and the API not asked (T7).
  await resetSeen();
  await page.goto(`${LIST}/idx.1`);
  await expect(title(page)).toHaveText("Job introuvable");
  expect(await asked("/v1/studio/indexing-jobs")).toEqual([]);
  // Another job than the one asked for isn't shown.
  await open(page, context, FAILED, { getStudioIndexingJob: "example=web-indexing-job-other" });
  await expect(page.getByRole("alert", { name: "Job indisponible" })).toBeVisible();

  await open(page, context, FAILED, { getStudioIndexingJob: "code=502" });
  await expect(page.getByRole("alert", { name: "Job indisponible" })).toContainText(/Le\sservice\sne\srépond\spas/u);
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
  await expect(page.getByRole("alert").getByRole("link", { name: "Voir tous les jobs" })).toHaveAttribute("href", LIST);
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${LIST}?etat=en-echec`);
  await accessible(page);
  await shoot(page, "S02-indexation-indisponible", ["390", "1280"]);

  // Support: no indexing among the catalog's pages, and the API's refusal if asked anyway.
  await open(page, context, "/catalogue", { getStudioOverview: "example=web-support" });
  await expect(
    page.getByRole("navigation", { name: "Rubriques de Catalogue" }).getByRole("link", { name: "Indexation" }),
  ).toHaveCount(0);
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
    [FAILED, "getStudioIndexingJob", "Chargement du job…"],
  ] as const) {
    await open(page, context, "/", { [operation]: "wait=5" });
    const going = page.goto(path);
    await expect(page.getByRole("status").filter({ hasText: loading })).toBeAttached();
    await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
    if (path === LIST) await shoot(page, "S02-indexation-chargement", ["390", "1280"]);
    await going;
  }
});

test("S02 / Indexation from the keyboard alone: a state, a job and its retry", async ({ page, context }) => {
  await open(page, context, LIST, FIRST);
  await expect(title(page)).toHaveText("Indexation du catalogue");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await page.keyboard.press("Enter");
  for (const name of [
    "Propositions",
    "Familles et variantes",
    "Schémas de catégorie",
    "Types de boutique",
    "Photothèque",
    "Vocabulaire",
    "Indexation",
  ]) {
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("navigation", { name: "Rubriques de Catalogue" }).getByRole("link", { name, exact: true }),
    ).toBeFocused();
  }
  for (const name of ["Tous les jobs", "À indexer · 12", "En cours · 1", "Suspendus · 0", "En échec · 2"]) {
    await page.keyboard.press("Tab");
    await expect(chips(page).filter({ hasText: name })).toBeFocused();
  }
  await mock(context, { ...RUNNING, listStudioIndexingJobs: "example=web-indexing-failed" });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=en-echec`);

  await open(page, context, FAILED, { ...FAILED_JOB, retryStudioIndexingJob: "example=web-indexing-retry-pending" });
  await reasonField(page).focus();
  await page.keyboard.type(REASON);
  // Enter in the reason makes a new line: only the button retries.
  await page.keyboard.press("Enter");
  expect(await sent(RETRY)).toHaveLength(0);
  await page.keyboard.press("Tab");
  await expect(retryButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Job remis dans la file" })).toBeFocused();
});
