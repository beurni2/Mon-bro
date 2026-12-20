// The mock's answers S02 / Indexation's smoke tests need beyond the contract's examples
// (e2e/indexing.spec.ts; ai §17, §17.1; cat §3.2, §11.2; ADR-048; T9, T13, T54, T57): a page of jobs in
// every state but suspended, with the next one's cursor, the queue's oldest job 16 h 15 min before the
// API's clock and a P95 of 42 s, every count the contract gives, a provider's text and a field Studio
// doesn't read planted in it; the next page; the failed jobs alone, without the running and stale
// counts (the API may leave them out until it serves them); the jobs while inference is stopped; a
// queue whose one job runs, none waiting, and a P95 over ai §17.1's target; no job at all; an answer
// for another state than the one asked; a title carrying a mark that turns text around, which Studio
// refuses; a cursor the API no longer takes; one job in each state as its page reads it, its model
// given or not, read again after a retry and after a version changed meanwhile; the retry's answers;
// `ai_embeddings` switched off; a reindex with versions left but none under way, and one whose figures
// don't hold together; a page without the running and stale counts; a reason the API refuses; and the
// entry's index statuses. Each is checked against the contract by e2e/geography.spec.ts.
import type { WebFixture } from "./fixtures.ts";

const SERVER_TIME = "2026-12-02T08:40:00Z";
const LIST = "/v1/studio/indexing-jobs";
/** The embedding model the contract's examples name. */
const GEMMA = "@cf/google/embeddinggemma-2";

/** Planted in the answers: none may reach a page (T9, T13, T57). */
export const PLANTED_INDEXING = {
  provider: "PLANTED upstream 503: Workers AI capacity exceeded",
  note: "PLANTED indexing note",
} as const;

const telesahel = { id: "var_telesahel_43ts", kind: "variant", title: "Télésahel 43TS · 43 pouces" };
const ecranor = { id: "var_ecranor_43ex1", kind: "variant", title: "Écranor 43EX1 · 43 pouces" };
const televiseurs = { id: "fam_televiseur_43", kind: "family", title: "Téléviseur 43 pouces" };
const telesahel40 = { id: "var_telesahel_40ts", kind: "variant", title: "Télésahel 40TS · 40 pouces" };

const job = <T extends object>(fields: T) => ({
  version: 1,
  entry: telesahel,
  catalog_version: 1,
  state: "pending",
  attempts: 0,
  queued_at: "2026-12-01T16:25:00Z",
  ...fields,
});

// The queue's oldest job: the family's version 2, published 16 h 15 min before the API's clock.
const pending = job({ id: "idx_televiseur_43_2", entry: televiseurs, catalog_version: 2 });
const running = job({
  id: "idx_ecranor_43ex1_2",
  entry: ecranor,
  catalog_version: 2,
  model: GEMMA,
  state: "running",
  attempts: 1,
  queued_at: "2026-12-02T08:39:30Z",
});
// F25's job: the provider didn't answer in time, after its retries.
const failed = job({
  id: "idx_telesahel_43ts_2",
  catalog_version: 2,
  model: GEMMA,
  state: "failed",
  failure: "timed_out",
  attempts: 3,
  queued_at: "2026-12-01T17:40:00Z",
  finished_at: "2026-12-01T17:50:00Z",
});
const refused = job({
  id: "idx_telesahel_40ts_1",
  entry: telesahel40,
  state: "failed",
  failure: "provider_refused",
  attempts: 1,
  queued_at: "2026-12-01T15:00:00Z",
  finished_at: "2026-12-01T15:00:04Z",
});
// Superseded by version 2's publication before it was indexed.
const stale = job({
  id: "idx_telesahel_43ts_1",
  model: GEMMA,
  state: "stale",
  queued_at: "2026-12-01T09:00:00Z",
  finished_at: "2026-12-01T17:40:00Z",
});
const done = job({
  id: "idx_televiseur_43_1",
  entry: televiseurs,
  model: GEMMA,
  state: "done",
  attempts: 1,
  queued_at: "2026-12-01T10:00:00Z",
  finished_at: "2026-12-01T10:00:42Z",
});
const suspended = (id: string, entry: object, version: number, queued: string) =>
  job({ id, entry, catalog_version: version, state: "suspended", queued_at: queued });

const health = {
  pending: 12,
  running: 1,
  suspended: 0,
  failed: 2,
  stale: 3,
  oldest_pending_at: "2026-12-01T16:25:00Z",
  latency_p95_ms: 42_000,
  server_time: SERVER_TIME,
};

const listed = { operation: "listStudioIndexingJobs", method: "GET", path: LIST, status: 200 } as const;
const read = { operation: "getStudioIndexingJob", method: "GET", path: `${LIST}/{job_id}`, status: 200 } as const;
const reindexed = { operation: "getStudioReindex", method: "GET", path: "/v1/studio/ai/reindex", status: 200 } as const;
const retried = {
  operation: "retryStudioIndexingJob",
  method: "POST",
  path: `${LIST}/{job_id}/retry`,
  status: 201,
} as const;
// F25's job as its page reads it, the provider's own text planted beside the contract's reason.
const failedRead = { ...failed, provider_message: PLANTED_INDEXING.provider, note: PLANTED_INDEXING.note };
// The same job once retried: pending again, its version moved on.
const retriedRead = {
  ...job({ id: failed.id, catalog_version: 2, model: GEMMA, attempts: 3, queued_at: failed.queued_at }),
  version: 2,
};
/** `fields` without `left`: a field the API may leave out, left out. */
const omit = (fields: object, ...left: readonly string[]) =>
  Object.fromEntries(Object.entries(fields).filter(([key]) => !left.includes(key)));

export const INDEXING_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // F23: a job in each state but suspended, newest first as the API orders them, and a next page.
  "web-indexing-first-page": {
    ...listed,
    body: {
      items: [running, { ...failed, provider_message: PLANTED_INDEXING.provider }, pending, refused, done, stale],
      next_cursor: "c_indexing_2",
      ...health,
      note: PLANTED_INDEXING.note,
    },
  },
  "web-indexing-second-page": {
    ...listed,
    body: {
      items: [
        job({
          id: "idx_televiseur_43_0",
          entry: televiseurs,
          state: "done",
          attempts: 1,
          queued_at: "2026-11-30T10:00:00Z",
          finished_at: "2026-11-30T10:00:12Z",
        }),
      ],
      ...health,
    },
  },
  // `?etat=en-echec`: the failed jobs alone, without the running and stale counts.
  "web-indexing-failed": { ...listed, body: { items: [failed, refused], ...omit(health, "running", "stale") } },
  // F26: inference stopped; the jobs wait, kept.
  "web-indexing-suspended": {
    ...listed,
    body: {
      items: [
        suspended("idx_televiseur_43_2", televiseurs, 2, "2026-12-02T08:35:00Z"),
        suspended("idx_ecranor_43ex1_2", ecranor, 2, "2026-12-02T08:31:00Z"),
      ],
      pending: 0,
      running: 0,
      suspended: 12,
      failed: 2,
      stale: 3,
      server_time: SERVER_TIME,
    },
  },
  // The queue's one job running, none waiting; the P95 over ai §17.1's 60 s.
  "web-indexing-running": {
    ...listed,
    body: {
      items: [running],
      pending: 0,
      running: 1,
      suspended: 0,
      failed: 0,
      stale: 0,
      latency_p95_ms: 75_250,
      server_time: SERVER_TIME,
    },
  },
  // Nothing waiting, and the running and stale counts left out: none is read as 0.
  "web-indexing-uncounted": {
    ...listed,
    body: { items: [], pending: 0, suspended: 0, failed: 0, server_time: SERVER_TIME },
  },
  // No job yet: nothing published since indexing began.
  "web-indexing-empty": {
    ...listed,
    body: { items: [], pending: 0, running: 0, suspended: 0, failed: 0, stale: 0, server_time: SERVER_TIME },
  },
  // An answer for another state than the one asked: a done job among failed ones.
  "web-indexing-wrong-state": { ...listed, body: { items: [failed, done], ...health } },
  // A title carrying a mark that turns text around: refused, never shown.
  "web-indexing-bidi": {
    ...listed,
    body: { items: [job({ id: "idx_x_1", entry: { ...telesahel, title: "Télésahel\u202e 43TS" } })], ...health },
  },
  // A page's cursor the API no longer takes.
  "web-indexing-cursor-refused": {
    ...listed,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_indexing_cursor",
      param: "cursor",
    },
  },
  "web-indexing-job-failed": { ...read, body: failedRead },
  // F25's job without its model, as the API may give it until it serves it: the model configured
  // stands in.
  "web-indexing-job-failed-unmodelled": { ...read, body: omit(failedRead, "model") },
  // F25's job for the test adapter's model.
  "web-indexing-job-failed-fake": { ...read, body: { ...failedRead, model: "fake" } },
  // F25's job read, then read again after the form retried it.
  "web-indexing-job-failed-then-pending": { ...read, body: failedRead, inTurn: [failedRead, retriedRead] },
  // F25's job read, then read again after a retry refused for a version changed meanwhile.
  "web-indexing-job-failed-then-changed": {
    ...read,
    body: failedRead,
    inTurn: [failedRead, { ...failed, version: 2, attempts: 4, finished_at: "2026-12-02T08:38:00Z" }],
  },
  // F25's job read, then read again after a retry made while inference is stopped: suspended.
  "web-indexing-job-failed-then-suspended": {
    ...read,
    body: failedRead,
    inTurn: [failedRead, { ...retriedRead, state: "suspended" }],
  },
  "web-indexing-job-pending": { ...read, body: pending },
  "web-indexing-job-running": { ...read, body: running },
  "web-indexing-job-suspended": {
    ...read,
    body: suspended("idx_televiseur_43_2", televiseurs, 2, "2026-12-02T08:35:00Z"),
  },
  "web-indexing-job-stale": { ...read, body: stale },
  "web-indexing-job-done": { ...read, body: done },
  // Another job than the one asked for: not shown.
  "web-indexing-job-other": { ...read, body: refused },
  "web-indexing-retry-pending": { ...retried, body: retriedRead },
  "web-indexing-retry-suspended": {
    ...retried,
    body: { ...retriedRead, state: "suspended" },
  },
  // A reason the API refuses (a reason Studio took).
  "web-indexing-retry-reason-refused": {
    ...retried,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_indexing_reason",
      param: "reason",
    },
  },
  // No reindex since the first indexing, 9 of 24 versions indexed: the first indexing under way, or
  // versions published since, which the contract doesn't tell apart.
  "web-reindex-first": {
    ...reindexed,
    body: { state: "none", model: GEMMA, done: 9, total: 24, server_time: SERVER_TIME },
  },
  // More versions indexed than to index: Studio leaves the card out.
  "web-reindex-over": {
    ...reindexed,
    body: { state: "running", model: GEMMA, done: 25, total: 24, server_time: SERVER_TIME },
  },
  // `ai_embeddings` switched off for Mon Bro (the market features as the pilot has them).
  "web-switches-embeddings-off": {
    operation: "listFeatureSwitches",
    method: "GET",
    path: "/v1/studio/feature-switches",
    status: 200,
    body: {
      items: [
        {
          key: "ai_embeddings",
          scope: "platform",
          scope_id: "platform",
          scope_name: "Mon Bro",
          enabled: false,
          version: 3,
          changed_at: "2026-12-01T18:00:00Z",
        },
      ],
    },
  },
};
