// The worker's jobs (docs/TECH-DESIGN.md section 6, "The outbox and jobs"; spec §31; T1, T24, T55;
// db/migrations/0007). A job is claimed under a lease in a short transaction, with
// `FOR UPDATE SKIP LOCKED` so two workers never take the same one, and the clock read after the lock
// (T1). It's handled with no transaction open, since its calls go outside the database (T24), and
// finished in another short transaction.
//
// Every claim takes the job's next claim number (`claims`, never reset), and that number fences its
// finish: a worker whose lease ran out and whose job another worker then took, or whose job a replay
// made due again, finds its finish refused, whatever the job's other counts did meanwhile.

import type postgres from "postgres";
import type { EmbeddingAdapter } from "./ai/embedding.ts";
import type { EvaluatedAdapters } from "./ai/eval/run.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import type { PartnerAdapter } from "./money/partner.ts";
import type { PayoutKeys } from "./money/payout-number.ts";
import type { PickupKeys } from "./pickup-codes.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

export type JobKind =
  | "upload.check"
  | "upload.retention"
  | "catalog_image.derive"
  | "catalog_image.withdraw"
  | "reservation.lapse"
  | "branch_photo.derive"
  | "branch_photo.withdraw"
  | "ai.purge"
  | "catalog.embed"
  | "catalog.reindex"
  | "voice.sweep"
  | "ai.evaluate"
  | "price_alert.match"
  | "branch_prices.match"
  | "stock_move.match"
  | "price_checks.draw"
  | "payment.follow"
  | "partner.message"
  | "refund.follow"
  | "money_recovery.end"
  | "payout_account.check"
  | "payouts.prepare"
  | "payout.follow"
  | "case_decision.apply"
  | "statements.fetch"
  | "statement.compare"
  | "campaign.close"
  | "campaign.units"
  | "campaign.place"
  | "campaign.purchase"
  | "purchase.uncollected"
  | "purchase_case.end"
  | "records.sweep";

/** What the worker's handlers use: the database, the clock, Storage and the models' adapters. */
export type WorkerDeps = Pick<Deps, "sql" | "clock" | "storage"> & {
  /** The evaluation's models (./ai-evaluation.ts; FQ93), when the worker holds the provider's keys. */
  readonly evaluated?: EvaluatedAdapters | undefined;
  /** The commit the worker's image was built from, when it knows it: an evaluation's report names it. */
  readonly commit?: string | undefined;
  /** The payment partner, where this environment has one (./money/payment-jobs.ts; T44). */
  readonly partner?: PartnerAdapter | undefined;
  /** What opens a payout account's number, to ask that partner about it (./money/account-check.ts; T13). */
  readonly payoutKeys?: PayoutKeys | undefined;
  /** What seals the code of a purchase a plan gives its buyer (./campaign-end.ts `finishPlace`; T13): where there's a partner. */
  readonly pickupKeys?: PickupKeys | undefined;
  /** The active embedding model's adapter (./ai/embedding.ts): the test adapter, `fake` (FQ93). */
  readonly embedding: EmbeddingAdapter;
};

export interface ClaimedJob {
  readonly id: string;
  readonly kind: JobKind;
  readonly subjectId: string;
  /** This claim's number: the fence of its finish. */
  readonly claim: number;
  /** Claims since the job last waited with nothing failed, this one included: the backoff's count. */
  readonly attempt: number;
  /**
   * Claims in a row that took the job from a lease run out, this one included: a worker that
   * stopped mid-job, perhaps killed by what it was handling. 0 when this claim took it queued.
   */
  readonly crashes: number;
}

/**
 * How long a claim holds a job before another worker may take it: well past the longest a job takes
 * (a file's read, its check under sharp's 30-second limit, its copy's put, each call under a
 * 30-second limit), so a slow job is never taken twice.
 */
export const LEASE_MS = 300_000;
/** Attempts that end in a failure before a job is dead, unless its failure may pass (`transient`). */
export const MAX_ATTEMPTS = 10;
/** The first wait after a failure, doubled each time, to at most MAX_BACKOFF_MS, with jitter. */
export const FIRST_BACKOFF_MS = 5_000;
export const MAX_BACKOFF_MS = 600_000;

const US_PER_MS = 1000n;
const at = (now: ServerNow, ms = 0) => pgInstant(now.epochMicroseconds + BigInt(ms) * US_PER_MS);

/** The wait before attempt `attempt + 1` after a failure: doubling from 5 seconds, then a jitter of up to a fifth. */
export function backoffMs(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(MAX_BACKOFF_MS, FIRST_BACKOFF_MS * 2 ** Math.max(0, attempt - 1));
  return Math.round(base * (1 - 0.2 * random()));
}

/**
 * The jobs of someone who's paying: the question that opens the partner's page, within the five minutes a place is held,
 * and those that ask what became of the money or hear it (T35, F15), and the close of a plan, which waits for those
 * answers and has everyone wait for its price (FQ142). The worker takes them apart from the others (./worker-loop.ts), so
 * none waits behind a plan given back to its thousand buyers, or a night's upkeep.
 */
const PAYERS: readonly JobKind[] = ["payment.follow", "partner.message", "campaign.close"];
/**
 * The other jobs that ask the partner something, and may wait twenty seconds for each answer: money going back or to a
 * shop, a shop's account, the statements. They're apart too, so a silent partner holds neither who's paying nor what has
 * nothing to ask it (a reservation past its time, a photo, a price).
 */
const ASKERS: readonly JobKind[] = ["refund.follow", "payout.follow", "payout_account.check", "statements.fetch"];

/**
 * What opens a file somebody sent: its check, and the public copies made from it. Apart from the others, so many files, or
 * heavy ones, hold up neither a purchase, a code nor a picture to take down; and together, since the Machine's memory holds
 * one picture at a time (infra/api/fly.toml).
 */
const FILES: readonly JobKind[] = ["upload.check", "catalog_image.derive", "branch_photo.derive"];
/** What asks a model, which may take its thirty seconds for each answer (./ai/embedding.ts). */
const MODELS: readonly JobKind[] = ["catalog.embed", "ai.evaluate"];

/** Which jobs a claim takes: any, or only those of one of the worker's places (./worker-loop.ts). */
export type Claimable = "any" | "payers" | "askers" | "files" | "models" | "others";
/** The kinds a claim takes, or none of. */
const CLAIMED: Record<Claimable, { readonly kinds: readonly JobKind[]; readonly taken: boolean }> = {
  any: { kinds: [], taken: false },
  payers: { kinds: PAYERS, taken: true },
  askers: { kinds: ASKERS, taken: true },
  files: { kinds: FILES, taken: true },
  models: { kinds: MODELS, taken: true },
  others: { kinds: [...PAYERS, ...ASKERS, ...FILES, ...MODELS], taken: false },
};

/** Claims the next due job among those `which` names, or nothing when none is due. */
export async function claimJob(
  deps: Pick<Deps, "sql" | "clock">,
  which: Claimable = "any",
): Promise<ClaimedJob | undefined> {
  const { kinds, taken } = CLAIMED[which];
  return deps.sql.begin(async (tx) => {
    // Due now: queued and its time come, or running with its lease run out (a worker that stopped).
    const before = await deps.clock.sample(tx);
    const [row] = await tx<{ id: string; kind: JobKind; subject_id: string }[]>`
      SELECT id, kind, subject_id FROM app.job
      WHERE state IN ('queued', 'running') AND run_at <= ${at(before)}
        AND (lease_until IS NULL OR lease_until <= ${at(before)})
        AND (kind = ANY (${kinds as JobKind[]})) = ${taken}
      ORDER BY run_at, id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    if (!row) return undefined;
    const now = await deps.clock.sample(tx);
    // A job still running here is one whose worker stopped before finishing it: a crash in a row.
    const [claimed] = await tx<{ claims: number; attempts: number; crashes: number }[]>`
      UPDATE app.job
      SET claims = claims + 1, attempts = attempts + 1,
          crashes = CASE WHEN state = 'running' THEN crashes + 1 ELSE 0 END,
          failing_since = CASE WHEN state = 'running' THEN COALESCE(failing_since, ${at(now)}) ELSE failing_since END,
          state = 'running', lease_until = ${at(now, LEASE_MS)}, updated_at = ${at(now)}
      WHERE id = ${row.id}
      RETURNING claims, attempts, crashes
    `;
    if (!claimed) throw new Error("jobs: a locked job vanished");
    return {
      id: row.id,
      kind: row.kind,
      subjectId: row.subject_id,
      claim: claimed.claims,
      attempt: claimed.attempts,
      crashes: claimed.crashes,
    };
  });
}

/** Finishes the job: nothing left to do. False when the claim no longer holds it. */
export async function finishJob(tx: postgres.TransactionSql, job: ClaimedJob, now: ServerNow): Promise<boolean> {
  const rows = await tx`
    UPDATE app.job
    SET state = 'done', lease_until = NULL, last_error = NULL, failing_since = NULL, crashes = 0, updated_at = ${at(now)}
    WHERE id = ${job.id} AND state = 'running' AND claims = ${job.claim}
    RETURNING 1
  `;
  return rows.length > 0;
}

/**
 * What a job that waits heard from what it asks: all is well; nothing, from someone who should have answered, so that it
 * fails until they do (./late-work.ts), though it's asked again in its time; or it didn't ask, and says nothing of either.
 */
export type HeardFrom = "well" | "silence" | "not_asked";

/**
 * Due again in `afterMs`, with nothing having failed (a file not arrived yet, or a sweep to come), unless it met
 * silence: its attempts start over, since they count failures in a row. False when the claim no longer holds it.
 */
export async function waitJob(
  tx: postgres.TransactionSql,
  job: ClaimedJob,
  now: ServerNow,
  afterMs: number,
  heard: HeardFrom = "well",
): Promise<boolean> {
  const failure =
    heard === "not_asked"
      ? tx``
      : heard === "silence"
        ? tx`last_error = 'partner_silent', failing_since = COALESCE(failing_since, ${at(now)}),`
        : tx`last_error = NULL, failing_since = NULL,`;
  const rows = await tx`
    UPDATE app.job
    SET state = 'queued', attempts = 0, crashes = 0, lease_until = NULL, ${failure}
        run_at = ${at(now, afterMs)}, updated_at = ${at(now)}
    WHERE id = ${job.id} AND state = 'running' AND claims = ${job.claim}
    RETURNING 1
  `;
  return rows.length > 0;
}

/**
 * Makes the open job of `kind` for `subjectId` due at `now`, or adds one (a replay of createUpload).
 * A running one is taken from its claim, whose finish is then refused, and queued afresh: the replay
 * says something changed (a new URL, perhaps a file put), so the worker looks again at once instead
 * of waiting for what the old claim decided.
 */
export async function jobDue(
  tx: postgres.TransactionSql,
  kind: JobKind,
  subjectId: string,
  newJobId: string,
  now: ServerNow,
): Promise<void> {
  await jobAt(tx, kind, subjectId, newJobId, now.epochMicroseconds, now);
}

/**
 * Makes the open job of `kind` for `subjectId` due at `runAt` (epoch microseconds), or adds one, as
 * `jobDue` does at `now`: a held reservation's lapse, due again at the deadline its hold's lift gives it
 * (./studio-support.ts).
 */
export async function jobAt(
  tx: postgres.TransactionSql,
  kind: JobKind,
  subjectId: string,
  newJobId: string,
  runAt: bigint,
  now: ServerNow,
): Promise<void> {
  const due = pgInstant(runAt);
  // One statement, so when two commands queue the same job at once, the second waits for the first and neither fails.
  await tx`
    INSERT INTO app.job AS j (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
    VALUES (${newJobId}, ${kind}, ${subjectId}, 'queued', 0, 0, 0, ${due}, ${at(now)}, ${at(now)})
    ${dueAgain(tx)}
  `;
}

/** What becomes of the open job `j` a new one meets: taken from its claim, if it has one, and queued afresh at the new time. */
const dueAgain = (tx: postgres.TransactionSql) => tx`
    ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO UPDATE
    SET claims = j.claims + CASE WHEN j.state = 'running' THEN 1 ELSE 0 END,
        state = 'queued', attempts = 0, crashes = 0, lease_until = NULL, run_at = EXCLUDED.run_at,
        updated_at = GREATEST(j.updated_at, EXCLUDED.updated_at)`;

/** Makes the open job of `kind` for each of `subjectIds` due at `now`, or adds one, as `jobDue` does for one. */
export async function jobsDue(
  tx: postgres.TransactionSql,
  kind: JobKind,
  subjectIds: readonly string[],
  now: ServerNow,
): Promise<void> {
  if (subjectIds.length === 0) return;
  // In one order, so two transactions that share some never wait for each other (T24).
  const sorted = [...subjectIds].sort();
  await tx`
    INSERT INTO app.job AS j (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
    SELECT one.id, ${kind}, one.subject_id, 'queued', 0, 0, 0, due.at, due.at, due.at
    FROM (SELECT ${at(now)}::timestamptz AS at) due,
         unnest(${sorted.map(() => newId("job"))}::text[], ${sorted}::text[]) AS one (id, subject_id)
    ${dueAgain(tx)}
  `;
}

/**
 * After a failure (`error`, a kind such as `storage_read_unavailable`): due again after its backoff,
 * or dead once it has failed MAX_ATTEMPTS times in a row. A `transient` failure (Storage or the
 * database out of reach) is never the job's own, so it never makes it dead: it waits the longest
 * backoff until they answer again. Answers the state it's left in, or undefined when the claim no
 * longer holds it.
 */
export async function failJob(
  deps: Pick<Deps, "sql" | "clock">,
  job: ClaimedJob,
  failure: { readonly error: string; readonly transient: boolean },
  random: () => number = Math.random,
): Promise<"queued" | "dead" | undefined> {
  return deps.sql.begin(async (tx) => {
    // The job's row locked first, so the clock is read after the lock (T1).
    const [held] = await tx`
      SELECT 1 FROM app.job WHERE id = ${job.id} AND state = 'running' AND claims = ${job.claim} FOR UPDATE
    `;
    if (!held) return undefined;
    const now = await deps.clock.sample(tx);
    const dead = !failure.transient && job.attempt >= MAX_ATTEMPTS;
    await tx`
      UPDATE app.job
      SET state = ${dead ? "dead" : "queued"}, lease_until = NULL, last_error = ${failure.error}, crashes = 0,
          failing_since = COALESCE(failing_since, ${at(now)}),
          run_at = ${at(now, dead ? 0 : backoffMs(job.attempt, random))}, updated_at = ${at(now)}
      WHERE id = ${job.id}
    `;
    return dead ? "dead" : "queued";
  });
}
