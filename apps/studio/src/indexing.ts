// S02 / Indexation (handoff 4's F23 to F27; ai §17, §17.1; cat §3.2, §11.2, §13.2; ADR-048; T9, T13,
// T54, T57, T69): the catalog's indexing jobs, one per published catalog version, that make a version
// findable by meaning; exact and keyword search find an entry whatever its job says (cat §3.3). What
// Studio reads (the contract's StudioIndexingJobPage and StudioIndexingJob) is picked field by field
// before it reaches a page: an answer with a field Studio wouldn't show as the contract writes it is
// refused whole, so the page shows its unavailable state rather than half a job. A failure is named
// from the contract's closed list, in Studio's own words, never the provider's text (T13, T57).
// Indexing is suspended while inference is stopped: by the month's budget (getStudioAiBudget, picked
// by src/ai.ts pickSpending) or by `ai_embeddings`'s switch (listFeatureSwitches); the jobs are kept
// until it resumes. The list's state filter and its cursor are the page's address. A reindex (when the
// embedding model changes, every entry's published version indexed again for the new one) is read
// apart (getStudioReindex, picked by pickReindex). A retry carries the operator's reason (F25's
// "Motif"), kept in the job's history (retryBody). src/indexing.test.ts tests this.
import { formatDateTime } from "@monbro/domain/format";

import { MODEL_NAME, type SpendingView } from "./ai.ts";
import type { CatalogEntryBody, IndexingJobBody, ReindexBody } from "./api.ts";
import { cleanReason } from "./command.ts";
import { isInstant } from "./instant.ts";
import { t, type StringKey } from "./strings.ts";

export type JobState = IndexingJobBody["state"];
export type JobFailure = NonNullable<IndexingJobBody["failure"]>;
export type EntryKind = IndexingJobBody["entry"]["kind"];
export type IndexStatus = NonNullable<CatalogEntryBody["index_status"]>;
export type ReindexState = ReindexBody["state"];

/** The states, in the order a job goes through them, then the two it ends in apart from done. */
export const STATES = ["pending", "running", "suspended", "failed", "stale", "done"] as const;
const FAILURES = ["provider_unavailable", "provider_refused", "invalid_output", "timed_out"] as const;
const KINDS = ["family", "variant"] as const;
export const INDEX_STATUSES = ["current", "pending", "failed", "suspended"] as const;
const REINDEX_STATES = ["none", "running", "suspended", "done"] as const;

type Assert<T extends true> = T;
/** A state, a failure or an index status the contract adds fails typecheck until Studio names it. */
export type EveryStateNamed = Assert<[JobState] extends [(typeof STATES)[number]] ? true : false>;
export type EveryFailureNamed = Assert<[JobFailure] extends [(typeof FAILURES)[number]] ? true : false>;
export type EveryKindNamed = Assert<[EntryKind] extends [(typeof KINDS)[number]] ? true : false>;
export type EveryStatusNamed = Assert<[IndexStatus] extends [(typeof INDEX_STATUSES)[number]] ? true : false>;
export type EveryReindexStateNamed = Assert<[ReindexState] extends [(typeof REINDEX_STATES)[number]] ? true : false>;

/** ai §17.1's target: a published version indexed within 60 s at P95. */
export const TARGET_P95_MS = 60_000;

/** A page of the API's at most 100 jobs (pageQuery): nothing beyond. */
const PAGE_MAX = 100;
const CURSOR_MAX = 512;
/** What a page shows of an entry's title. */
const TITLE_MAX = 500;
const ID = /^[A-Za-z0-9_-]{1,64}$/u;
// The contract's lines refuse these: control characters, and the marks that turn text around. A title
// carrying one is refused rather than shown.
// eslint-disable-next-line no-control-regex -- the control characters are what this refuses.
const NOT_IN_A_LINE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

const NBSP = "\u00A0";

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isLine = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= TITLE_MAX && !NOT_IN_A_LINE.test(value);
const isWhole = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isVersion = (value: unknown): value is number => isWhole(value) && value >= 1;
const isModel = (value: unknown): value is string => typeof value === "string" && MODEL_NAME.test(value);
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional instant: absent is null; present, it must be one, else the answer is refused. */
const optionalInstant = (value: unknown): string | null | undefined =>
  value === undefined ? null : isInstant(value) ? value : undefined;

/** The entry a job indexes, by id, kind and title. */
export interface JobEntry {
  readonly id: string;
  readonly kind: EntryKind;
  readonly title: string;
}

/** A job as a page shows it (T9). */
export interface PickedJob {
  readonly id: string;
  /** The job's own version, for `If-Match` on its retry (T54). */
  readonly version: number;
  readonly entry: JobEntry;
  /** The catalog version it indexes. */
  readonly catalogVersion: number;
  /** The embedding model the job is for, whose vector a done job made; null when the API doesn't
   * give it. */
  readonly model: string | null;
  readonly state: JobState;
  /** Why it failed: only on a failed job, which always has one. */
  readonly failure: JobFailure | null;
  readonly attempts: number;
  /** When the job was queued: its version's publication, or a reindex's start. */
  readonly queuedAt: string;
  /** When it was done, failed or went stale: only in those states. */
  readonly finishedAt: string | null;
}

export interface PickedJobPage {
  readonly items: readonly PickedJob[];
  readonly next: string | null;
  /** Jobs waiting their turn, not yet running, as the API counts them. */
  readonly pending: number;
  /** Jobs running; null when the API doesn't give the count, which is never read as 0. */
  readonly running: number | null;
  readonly suspended: number;
  readonly failed: number;
  /** Jobs gone stale; null when the API doesn't give the count, which is never read as 0. */
  readonly stale: number | null;
  /** When the oldest pending job was queued, while one is pending. */
  readonly oldestPendingAt: string | null;
  /** Queued to done, 95th percentile over the last 7 days; null with nothing done. */
  readonly latencyP95Ms: number | null;
  readonly serverTime: string;
}

const ENDED: readonly JobState[] = ["failed", "stale", "done"];

function pickEntry(value: unknown): JobEntry | null {
  if (!isRecord(value) || !isId(value["id"]) || !isLine(value["title"])) return null;
  const kind = oneOf(KINDS, value["kind"]);
  return kind === null ? null : { id: value["id"], kind, title: value["title"] };
}

/** A job the contract allows, picked; null for anything else, which shows the page unavailable: a
 * failed job without its reason among them. A reason on a job that isn't failed (one retried since)
 * and an end on one still in the queue aren't shown. */
export function pickJob(value: unknown): PickedJob | null {
  if (!isRecord(value)) return null;
  const state = oneOf(STATES, value["state"]);
  const entry = pickEntry(value["entry"]);
  const failure = value["failure"] === undefined ? null : oneOf(FAILURES, value["failure"]);
  const finishedAt = optionalInstant(value["finished_at"]);
  const model = value["model"];
  if (
    (model !== undefined && !isModel(model)) ||
    state === null ||
    entry === null ||
    finishedAt === undefined ||
    (value["failure"] !== undefined && failure === null) ||
    (state === "failed" && failure === null) ||
    !isId(value["id"]) ||
    !isVersion(value["version"]) ||
    !isVersion(value["catalog_version"]) ||
    !isWhole(value["attempts"]) ||
    !isInstant(value["queued_at"])
  ) {
    return null;
  }
  return {
    id: value["id"],
    version: value["version"],
    entry,
    catalogVersion: value["catalog_version"],
    model: model === undefined ? null : model,
    state,
    failure: state === "failed" ? failure : null,
    attempts: value["attempts"],
    queuedAt: value["queued_at"],
    finishedAt: ENDED.includes(state) ? finishedAt : null,
  };
}

/** A page of jobs, newest first as the API orders them, with the index's health; null when any job,
 * a count or the page isn't what the contract allows, a job is listed twice, or the page holds a job
 * in another state than the one asked for (an answer for another filter). */
export function pickJobPage(value: unknown, asked: JobState | null): PickedJobPage | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > PAGE_MAX) return null;
  const items = (value["items"] as readonly unknown[]).map(pickJob);
  if (!items.every((item) => item !== null)) return null;
  if (new Set(items.map((item) => item.id)).size !== items.length) return null;
  if (asked !== null && items.some((item) => item.state !== asked)) return null;
  const { pending, running, suspended, failed, stale, next_cursor: next, server_time: serverTime } = value;
  const oldest = optionalInstant(value["oldest_pending_at"]);
  const latency = value["latency_p95_ms"];
  if (!isWhole(pending) || !isWhole(suspended) || !isWhole(failed) || oldest === undefined) return null;
  // Two counts the API may leave out until it serves them: absent is "not given", never 0.
  if ((running !== undefined && !isWhole(running)) || (stale !== undefined && !isWhole(stale))) return null;
  if (latency !== undefined && !isWhole(latency)) return null;
  if (next !== undefined && cursorOf(next) === null) return null;
  if (!isInstant(serverTime)) return null;
  return {
    items,
    next: next === undefined ? null : (next as string),
    pending,
    running: running === undefined ? null : running,
    suspended,
    failed,
    stale: stale === undefined ? null : stale,
    // The oldest pending job's age, only while one is pending.
    oldestPendingAt: pending === 0 ? null : oldest,
    latencyP95Ms: latency === undefined ? null : latency,
    serverTime,
  };
}

/** The catalog's reindex as a page shows it (T9): the model indexed for, `done` of `total` versions
 * indexed for it, and since when. */
export interface PickedReindex {
  readonly state: ReindexState;
  /** The model indexed for; null when the API doesn't give it. */
  readonly model: string | null;
  readonly done: number;
  readonly total: number;
  /** When the model changed: only for a reindex, never for `none`. */
  readonly startedAt: string | null;
}

/** The reindex the contract allows, picked; null for anything else, which the page leaves out: more
 * versions indexed than to index, or a field Studio wouldn't show as the contract writes it. */
export function pickReindex(value: unknown): PickedReindex | null {
  if (!isRecord(value)) return null;
  const state = oneOf(REINDEX_STATES, value["state"]);
  const { model, done, total } = value;
  const startedAt = optionalInstant(value["started_at"]);
  const finishedAt = optionalInstant(value["finished_at"]);
  if (
    state === null ||
    (model !== undefined && !isModel(model)) ||
    !isWhole(done) ||
    !isWhole(total) ||
    done > total ||
    startedAt === undefined ||
    finishedAt === undefined ||
    !isInstant(value["server_time"])
  ) {
    return null;
  }
  return {
    state,
    model: model === undefined ? null : model,
    done,
    total,
    startedAt: state === "none" ? null : startedAt,
  };
}

/** A reindex under way, as F23 and F26 show it: running, or suspended with its progress kept; null
 * for none (`done` below `total` there may be the first indexing or any version published since,
 * which the contract doesn't tell apart), for one done (after which `done` and `total` follow new
 * publications), and for one with no version to index. */
export type ProgressKind = "running" | "suspended";

export function progressOf(reindex: PickedReindex | null): ProgressKind | null {
  if (reindex === null || reindex.total === 0) return null;
  return reindex.state === "running" || reindex.state === "suspended" ? reindex.state : null;
}

/** "18 / 24": versions indexed for the model, of those to index (F23), never broken. */
export const progressWords = (reindex: PickedReindex): string =>
  t("indexing.reindex.count", { done: String(reindex.done), total: String(reindex.total) });

/** The same, as the progress bar says it: "18 versions indexées sur 24", "1 version indexée sur 24". */
export const progressLabel = (reindex: PickedReindex): string =>
  t(reindex.done <= 1 ? "indexing.reindex.progressLabelOne" : "indexing.reindex.progressLabel", {
    done: String(reindex.done),
    total: String(reindex.total),
  });

/** A model by its name, the test adapter's by its words (src/ai.ts: its model is "fake"). */
export const modelWords = (model: string): string => (model === "fake" ? t("indexing.job.modelTest") : model);

// ─── A retry's reason ───────────────────────────────────────────────────────────────────────────────

/** What the retry's form held. */
export interface RetryTyped {
  readonly reason: string;
}

/** The form's fields, as the browser sent them: anything that isn't text is empty. */
export function retryTypedOf(form: Readonly<Record<string, unknown>>): RetryTyped {
  const reason = form["reason"];
  return { reason: typeof reason === "string" ? reason : "" };
}

/** The contract's StudioIndexingRetry from what was typed, or null when it lacks a reason
 * (src/command.ts cleanReason: trimmed, 1 to 500 characters). */
export function retryBody(typed: RetryTyped): { readonly reason: string } | null {
  const reason = cleanReason(typed.reason);
  return reason === null ? null : { reason };
}

/** An entry's index status, as getStudioCatalogEntry gives it; null when it gives none (an entry
 * never published) or one Studio doesn't know, and then the entry's page shows no status line. */
export const indexStatusOf = (value: unknown): IndexStatus | null => oneOf(INDEX_STATUSES, value);

// ─── The page's address ────────────────────────────────────────────────────────────────────────────

/** The states as the page's address names them (`?etat=`), in French. */
const STATE_PARAMS: Readonly<Record<JobState, string>> = {
  pending: "a-indexer",
  running: "en-cours",
  suspended: "suspendus",
  failed: "en-echec",
  stale: "perimes",
  done: "termines",
};

/** The state the address filters on, or null for all: anything Studio wouldn't send is no filter. */
export function stateFilterOf(value: unknown): JobState | null {
  return STATES.find((state) => STATE_PARAMS[state] === value) ?? null;
}

/** The API's cursor as the address carries it (`?curseur=`), opaque to Studio, or null. */
export function cursorOf(value: unknown): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= CURSOR_MAX ? value : null;
}

/** The list's address, with its state and a page's cursor. */
export function indexingHref(state: JobState | null, cursor: string | null = null): string {
  const params = new URLSearchParams();
  if (state !== null) params.set("etat", STATE_PARAMS[state]);
  if (cursor !== null) params.set("curseur", cursor);
  const query = params.toString();
  return query === "" ? "/catalogue/indexation" : `/catalogue/indexation?${query}`;
}

/** The API's path for the list, with the same state. */
export function indexingPath(state: JobState | null, cursor: string | null = null): string {
  const params = new URLSearchParams();
  if (state !== null) params.set("state", state);
  if (cursor !== null) params.set("cursor", cursor);
  const query = params.toString();
  return query === "" ? "/v1/studio/indexing-jobs" : `/v1/studio/indexing-jobs?${query}`;
}

/** A job's id as an address names it, or null. */
export const jobIdOf = (value: unknown): string | null => (isId(value) ? value : null);
export const jobHref = (id: string): string => `/catalogue/indexation/${encodeURIComponent(id)}`;
export const jobPath = (id: string): string => `/v1/studio/indexing-jobs/${encodeURIComponent(id)}`;

/** Where an entry's status line leads: the jobs in the state it names; every job when up to date, or
 * when its job waits or runs, which no one state lists. */
export function statusHref(status: IndexStatus): string {
  const states: Readonly<Record<IndexStatus, JobState | null>> = {
    current: null,
    pending: null,
    failed: "failed",
    suspended: "suspended",
  };
  return indexingHref(states[status]);
}

// ─── Words ─────────────────────────────────────────────────────────────────────────────────────────

/** A job's state on its badge: "À indexer", "En échec", "Périmé"… */
export const stateWords = (state: JobState): string => t(`indexing.state.${state}`);
/** A state as the filter names the jobs in it: "Suspendus", "Périmés"…; "Tous les jobs" for none. */
export const filterWords = (state: JobState | null): string => t(`indexing.filter.${state ?? "all"}`);
/** A failure in Studio's words (T13, T57): "Le service de calcul n’a pas répondu à temps." */
export const failureWords = (failure: JobFailure): string => t(`indexing.failure.${failure}`);
/** An entry's status in its line: "à jour", "à indexer", "en échec", "suspendue". */
export const indexStatusWords = (status: IndexStatus): string => t(`indexing.status.${status}`);

/** How long a job has waited, from when it was queued to the server's now, in whole units, the larger
 * two: "45 s", "12 min", "16 h 15 min", "2 j 4 h". A publication after now (clocks apart) is "0 s". */
export function ageWords(from: string, now: string): string {
  const seconds = Math.max(0, Math.floor((Date.parse(now) - Date.parse(from)) / 1000));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const unit = (count: number, word: string) => `${String(count)}${NBSP}${word}`;
  // One figure: "16 h 15 min" never breaks between its parts.
  const both = (a: string, b: string, count: number) => (count === 0 ? a : `${a}${NBSP}${b}`);
  if (days > 0) return both(unit(days, "j"), unit(hours, "h"), hours);
  if (hours > 0) return both(unit(hours, "h"), unit(minutes, "min"), minutes);
  if (minutes > 0) return unit(minutes, "min");
  return unit(seconds, "s");
}

/** A job's line in the list (F23's "Détail"): since when it waits, when it failed or was done, or
 * that its version was replaced. */
export function detailWords(job: PickedJob, now: string): string {
  const when = (at: string) => formatDateTime(at, { now });
  switch (job.state) {
    case "pending":
    case "running":
    case "suspended":
      return t("indexing.detail.waiting", { when: when(job.queuedAt) });
    case "failed":
      return job.finishedAt === null
        ? stateWords("failed")
        : t("indexing.detail.failed", { when: when(job.finishedAt) });
    case "stale":
      return t("indexing.detail.stale");
    case "done":
      return job.finishedAt === null ? stateWords("done") : t("indexing.detail.done", { when: when(job.finishedAt) });
  }
}

/** "version 2", as the entry's own page names its versions. */
export const versionWords = (catalogVersion: number): string =>
  t("indexing.version", { number: String(catalogVersion) });

// ─── Why indexing is suspended ─────────────────────────────────────────────────────────────────────

/** `ai_embeddings`'s switch for Mon Bro, from listFeatureSwitches: off until set on (the api lane's
 * PR #212), with when it last changed; null for an answer Studio can't read. */
export function embeddingsSwitch(value: unknown): { readonly enabled: boolean; readonly since: string | null } | null {
  if (!isRecord(value) || !Array.isArray(value["items"])) return null;
  const items = value["items"] as readonly unknown[];
  const found = items.filter(
    (item) =>
      isRecord(item) &&
      item["key"] === "ai_embeddings" &&
      item["scope"] === "platform" &&
      item["scope_id"] === "platform",
  );
  if (found.length === 0) return { enabled: false, since: null };
  const [item] = found;
  if (found.length > 1 || !isRecord(item)) return null;
  const { enabled, changed_at: since } = item;
  return typeof enabled === "boolean" && isInstant(since) ? { enabled, since } : null;
}

/** What stops indexing, as Studio could read it: the month's budget, `ai_embeddings` off, or both;
 * neither when the jobs are suspended and Studio couldn't read why. */
export interface Suspension {
  readonly budget: { readonly month: string; readonly stoppedAt: string | null; readonly resumesAt: string } | null;
  readonly switchOff: { readonly since: string | null } | null;
  /** The jobs kept, suspended. */
  readonly kept: number;
}

/** Indexing's suspension, from the jobs' page, the month's spending and the switch (each null when
 * it couldn't be read); null while indexing runs: no job suspended, the budget not reached and the
 * switch on, as far as Studio can read them. */
export function suspensionOf(
  page: PickedJobPage,
  spending: SpendingView | null,
  embeddings: ReturnType<typeof embeddingsSwitch>,
): Suspension | null {
  const budget =
    spending?.stopped === true
      ? { month: spending.month, stoppedAt: spending.stoppedAt, resumesAt: spending.resumesAt }
      : null;
  const switchOff = embeddings?.enabled === false ? { since: embeddings.since } : null;
  if (page.suspended === 0 && budget === null && switchOff === null) return null;
  return { budget, switchOff, kept: page.suspended };
}

/** What a product's page says of its indexing while search can't find it by its meaning, by its status. */
export const STATUS_BODY: Readonly<Record<Exclude<IndexStatus, "current">, StringKey>> = {
  pending: "indexing.entry.pending",
  failed: "indexing.entry.failed",
  suspended: "indexing.entry.suspended",
};
