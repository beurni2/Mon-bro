// The worker's `records.sweep` job (spec §32, "Data handling and account lifecycle"; FQ151; T1, T13, T21, T54, T55, T68;
// db/migrations/0102; docs/plans/stage-6-records-sweep.md). What was kept to serve a moment goes once the moment has
// passed:
// 1. a code sent by SMS, a sign-in's or a payout account's, as soon as it has expired. Whoever asked for it reads
//    CODE_EXPIRED, whether it's still there or not (./auth/code-limits.ts `checkCode`);
// 2. the counters of those codes, which are named by a number or an installation, once their hour has passed: from then
//    on they count nothing;
// 3. the answer kept with a command's key, ANSWER_KEEP_MS after the command, or GUIDED_KEEP_MS after a guided session's:
//    it's kept so that a phone that never read it can ask again (T54), and it holds whatever its person reads, a budget
//    included (T8). A phone that asks later still does something new: what keeps that from counting twice, for each note
//    a phone keeps, is in the plan;
// 4. the number an invitation to a shop's staff names, INVITATION_KEEP_MS after it was revoked or ended: until then its
//    invitee reads STATE_CONFLICT, then what anyone else does (./staff.ts). The invitation itself stays.
//
// Hourly, in short transactions, each with SKIP LOCKED: a row that a sign-in or a command holds is left for the next
// run. One open job (subject `records`), made by the worker at its start and every hour (`ensureRecordsSweep`), due
// again after each run. Nothing is decided by this job (T55): an expired code, a window that has passed and a key past
// its time are read as such wherever they matter.

import { OPERATIONS } from "@monbro/contracts";
import type postgres from "postgres";
import { LIMITS } from "./auth/limits.ts";
import { SESSION_LIFE_US } from "./guidance-messages.ts";
import { newId } from "./ids.ts";
import { waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/** How long a command's answer is kept (FQ151's default): as long as a phone stays signed in without being used. */
export const ANSWER_KEEP_MS = LIMITS.appRefreshLife;
/** How long a guided session's is: as long as the session is, since what it says is kept no longer (T68; FQ98). */
export const GUIDED_KEEP_MS = Number(SESSION_LIFE_US / 1000n);
/** The commands of a guided session, whatever it guides. */
export const GUIDED_COMMANDS: readonly string[] = OPERATIONS.filter(
  (one) => one.idempotent === true && /-guidance(?:\/|$)/u.test(one.path),
).map((one) => one.id);
/** How long an invitation that was revoked or has ended still names its number. */
export const INVITATION_KEEP_MS = 30 * 24 * 3_600_000;
/** The most rows one run deletes of each kind; more, and it runs again at once. */
export const RECORDS_BATCH = 500;
/** The wait between runs when there was less than a batch to do. */
export const RECORDS_EVERY_MS = 3_600_000;
/** The one open job's subject. */
export const RECORDS_SUBJECT = "records";

/** What a run did, for its log line: a word, never a number or a count (T13). */
export type SweepOutcome = "swept" | "more" | "superseded";

type Tx = postgres.TransactionSql;
type Deletion = (tx: Tx, now: ServerNow, batch: number) => Promise<{ readonly count: number }>;

const before = (now: ServerNow, ms: number) => pgInstant(now.epochMicroseconds - BigInt(ms) * 1000n);

// Each names its rows first, in a list of its own: a subquery with a limit can be read again for each row, and take more.

const expiredCodes =
  (table: "sign_in_code" | "payout_account_code"): Deletion =>
  (tx, now, batch) => tx`
    WITH old AS MATERIALIZED (
      SELECT id FROM app.${tx(table)} WHERE expires_at <= ${before(now, 0)}
      ORDER BY expires_at, id LIMIT ${batch} FOR UPDATE SKIP LOCKED)
    DELETE FROM app.${tx(table)} WHERE id IN (SELECT id FROM old)`;

const pastCounters: Deletion = (tx, now, batch) => tx`
    WITH old AS MATERIALIZED (
      SELECT limit_key FROM app.sign_in_limit
      WHERE window_started_at <= ${before(now, LIMITS.window)}
        AND (last_code_at IS NULL OR last_code_at <= ${before(now, LIMITS.window)})
      ORDER BY limit_key LIMIT ${batch} FOR UPDATE SKIP LOCKED)
    DELETE FROM app.sign_in_limit WHERE limit_key IN (SELECT limit_key FROM old)`;

const oldAnswers =
  (keptMs: number, commands?: readonly string[]): Deletion =>
  (tx, now, batch) => tx`
    WITH old AS MATERIALIZED (
      SELECT caller_id, operation_id, idempotency_key FROM app.idempotency_record
      WHERE stored_at <= ${before(now, keptMs)}
        ${commands === undefined ? tx`` : tx`AND operation_id = ANY (${[...commands]}::text[])`}
      ORDER BY stored_at LIMIT ${batch} FOR UPDATE SKIP LOCKED)
    DELETE FROM app.idempotency_record
    WHERE (caller_id, operation_id, idempotency_key) IN (SELECT caller_id, operation_id, idempotency_key FROM old)`;

// Past its end by the database's own clock too, which is what lets its number go (db/migrations/0012).
const pastInvitations: Deletion = (tx, now, batch) => tx`
    WITH old AS MATERIALIZED (
      SELECT id FROM app.staff_invitation
      WHERE phone_e164 IS NOT NULL AND accepted_at IS NULL
        AND (revoked_at <= ${before(now, INVITATION_KEEP_MS)}
             OR (ends_at <= ${before(now, INVITATION_KEEP_MS)} AND ends_at <= pg_catalog.clock_timestamp()))
      ORDER BY id LIMIT ${batch} FOR UPDATE SKIP LOCKED)
    UPDATE app.staff_invitation SET phone_e164 = NULL WHERE id IN (SELECT id FROM old)`;

const DELETIONS: readonly Deletion[] = [
  expiredCodes("sign_in_code"),
  expiredCodes("payout_account_code"),
  pastCounters,
  oldAnswers(ANSWER_KEEP_MS),
  oldAnswers(GUIDED_KEEP_MS, GUIDED_COMMANDS),
  pastInvitations,
];

/** One run of the sweep, then its next. */
export async function sweepRecords(
  deps: WorkerDeps,
  job: ClaimedJob,
  batch: number = RECORDS_BATCH,
): Promise<SweepOutcome> {
  let more = false;
  for (const deletion of DELETIONS) {
    const deleted = await deps.sql.begin(async (tx) => deletion(tx, await deps.clock.sample(tx), batch));
    if (deleted.count >= batch) more = true;
  }
  return deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    if (!(await waitJob(tx, job, now, more ? 0 : RECORDS_EVERY_MS))) return "superseded";
    return more ? "more" : "swept";
  });
}

/**
 * Makes the one open sweep, due now, unless it's there: the worker asks at its start and every hour after, so one that
 * died, or that a restore lost, comes back.
 */
export async function ensureRecordsSweep(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${newId("job")}, 'records.sweep', ${RECORDS_SUBJECT}, 'queued', 0, 0, 0, ${now}, ${now}, ${now})
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING`;
  });
}
