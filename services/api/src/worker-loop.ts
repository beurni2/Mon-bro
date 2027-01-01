// The worker's loop (ADR-024; docs/TECH-DESIGN.md section 6; docs/plans/stage-1-uploads.md section 1):
// one job at a time, and beside it a few of those that follow a payment (`PAYERS_AT_ONCE`) and of the others that
// ask the partner something (`ASKERS_AT_ONCE`), one that opens a file and one that asks a model, each claimed under a lease (./jobs.ts), handled by its kind's handler
// with no transaction open (T24), and on a failure due again after a backoff, or dead after MAX_ATTEMPTS
// failures of its own in a row. Storage or the database out of reach is never the job's own failure:
// it waits and tries again, however long they take to answer.
// ./worker.ts runs it; the tests run `workOnce` and `runWorker` with a fake clock and a fake Storage.
//
// Its log lines are JSON, as the API's are (ADR-022): the job's kind and id, its attempt, the outcome
// or the failure's kind, and the time taken. Never a URL, a token, a key, a path, an upload's facts
// or an error's message, which can quote any of them (T13, T57): a failure is named by its class and
// code alone (./health.ts `errorKind`).

import {
  BranchPhotoFault,
  deriveBranchPhoto,
  ensureBranchPhotoCopies,
  withdrawBranchPhoto,
} from "./branch-photo-jobs.ts";
import { evaluateCases } from "./ai-evaluation.ts";
import { EmbeddingFailure } from "./ai/embedding.ts";
import { ensureAiPurge, purgeAi } from "./ai/purge.ts";
import { closeCampaign, endPurchase, finishPlace, returnUnits } from "./campaign-end.ts";
import { applyWaiting } from "./case-decisions.ts";
import { CatalogImageFault, deriveCatalogImage, withdrawCatalogImage } from "./catalog-image-jobs.ts";
import { embedCatalogVersion, ensureCatalogUpkeep, keepCatalogIndex } from "./catalog-index.ts";
import { databaseFailure, type DatabaseFailure } from "./db/failures.ts";
import { errorKind } from "./health.ts";
import { claimJob, failJob, type Claimable, type ClaimedJob, type JobKind, type WorkerDeps } from "./jobs.ts";
import { ensureSecondTries } from "./late-work.ts";
import { endRecovery } from "./money-recovery.ts";
import { checkAccount } from "./money/account-check.ts";
import { applyMessage } from "./money/partner-messages.ts";
import { followPayment } from "./money/payment-jobs.ts";
import { ensurePayouts, followPayout, preparePayouts } from "./money/payout-jobs.ts";
import { followRefund } from "./money/refund-jobs.ts";
import { compareStatement, ensureStatements, fetchStatements } from "./money/statements.ts";
import { matchBranchPrices, matchPriceAlert, matchStockMove } from "./price-alert-jobs.ts";
import { drawPriceChecks, ensurePriceChecks } from "./price-check-jobs.ts";
import { ensureRecordsSweep, sweepRecords } from "./records-sweep.ts";
import { lapseReservation } from "./reservation-lapse.ts";
import { endUncollected, openUncollected } from "./purchase-cases.ts";
import { StorageFault } from "./storage/supabase.ts";
import { checkUpload, UploadCheckFault } from "./upload-check.ts";
import { ensureRetention, retainUploads } from "./upload-retention.ts";
import { ensureVoiceSweep, sweepRecordings } from "./voice-sweep.ts";

export type { WorkerDeps } from "./jobs.ts";

/** Each kind's handler: what it did, as a word for the log line. */
const HANDLERS: Record<JobKind, (deps: WorkerDeps, job: ClaimedJob) => Promise<string>> = {
  "upload.check": checkUpload,
  "upload.retention": (deps, job) => retainUploads(deps, job),
  "catalog_image.derive": deriveCatalogImage,
  "catalog_image.withdraw": withdrawCatalogImage,
  "reservation.lapse": lapseReservation,
  "branch_photo.derive": deriveBranchPhoto,
  "branch_photo.withdraw": withdrawBranchPhoto,
  "ai.purge": (deps, job) => purgeAi(deps, job),
  "catalog.embed": embedCatalogVersion,
  "catalog.reindex": (deps, job) => keepCatalogIndex(deps, job),
  "voice.sweep": (deps, job) => sweepRecordings(deps, job),
  "ai.evaluate": (deps, job) => evaluateCases(deps, job),
  "price_alert.match": matchPriceAlert,
  "branch_prices.match": matchBranchPrices,
  "stock_move.match": matchStockMove,
  "price_checks.draw": drawPriceChecks,
  "payment.follow": followPayment,
  "partner.message": applyMessage,
  "refund.follow": followRefund,
  "money_recovery.end": endRecovery,
  "payout_account.check": checkAccount,
  "payouts.prepare": preparePayouts,
  "payout.follow": followPayout,
  "case_decision.apply": applyWaiting,
  "statements.fetch": fetchStatements,
  "statement.compare": compareStatement,
  "campaign.close": closeCampaign,
  "campaign.units": returnUnits,
  "campaign.place": finishPlace,
  "campaign.purchase": endPurchase,
  "purchase.uncollected": openUncollected,
  "purchase_case.end": endUncollected,
  "records.sweep": (deps, job) => sweepRecords(deps, job),
};

/** The wait between looks when no job is due. */
export const IDLE_MS = 1_000;
/** The wait after a claim failed (the database unreachable), before claiming again. */
export const CLAIM_RETRY_MS = 5_000;
/**
 * How often the worker makes sure the recurring jobs exist (./upload-retention.ts `ensureRetention`,
 * ./ai/purge.ts `ensureAiPurge`, ./catalog-index.ts `ensureCatalogUpkeep`, ./voice-sweep.ts
 * `ensureVoiceSweep`, ./price-check-jobs.ts `ensurePriceChecks`, ./money/payout-jobs.ts `ensurePayouts`, ./money/statements.ts
 * `ensureStatements`, ./records-sweep.ts `ensureRecordsSweep`), gives those that gave up a day ago another round of tries
 * (./late-work.ts `ensureSecondTries`) and
 * looks for storefront photos whose public copy is missing or no longer shown
 * (./branch-photo-jobs.ts `ensureBranchPhotoCopies`), in the process's own time: at its start, then
 * hourly, so one that died comes back.
 */
export const ENSURE_EVERY_MS = 3_600_000;

type Level = "info" | "warn" | "error";
const LEVELS: Record<Level, number> = { info: 30, warn: 40, error: 50 };

/** Where the log lines go, one JSON object each. */
export interface LogSink {
  write(line: string): void;
}

export interface WorkerOptions {
  readonly log?: LogSink;
  /** The jitter of the backoff, for the tests. */
  readonly random?: () => number;
}

/** One log line, shaped like the API's pino lines: a level, the time, a message and its fields. */
function logLine(sink: LogSink, level: Level, msg: string, fields: Record<string, string | number>): void {
  // The time of the line is the process's: a log's time decides nothing (T1 is about decisions).
  sink.write(`${JSON.stringify({ level: LEVELS[level], time: Date.now(), msg, ...fields })}\n`);
}

/** What a job's failure is called when it's the database's (./db/failures.ts). */
const DATABASE_KINDS: Record<DatabaseFailure, string> = {
  unavailable: "database_unavailable",
  too_slow: "database_too_slow",
  refused: "database",
};

/**
 * A failure's kind, for `app.job.last_error` (`[a-z_]{1,40}`) and the log line: Storage's operation
 * and fault, the job's own fault, an embedding call's, `database_unavailable` for a database out of reach or busy with
 * others, `database_too_slow` for a statement stopped at its limit, `database` for any other of its refusals, or `unexpected`.
 */
export function failureKind(error: unknown): string {
  if (error instanceof StorageFault) return `storage_${error.operation}_${error.kind}`;
  if (error instanceof UploadCheckFault || error instanceof CatalogImageFault || error instanceof BranchPhotoFault) {
    return error.kind;
  }
  if (error instanceof EmbeddingFailure) return `embedding_${error.kind}`;
  const database = databaseFailure(error);
  return database === undefined ? "unexpected" : DATABASE_KINDS[database];
}

/** Whether a failure of that kind passes on its own (Storage or the database out of reach or busy), never the job's. */
export function isTransient(kind: string): boolean {
  return kind === "database_unavailable" || /^storage_[a-z_]+_unavailable$/u.test(kind);
}

/**
 * The jobs that never die, whatever fails: a revoked photograph's withdrawal (ADR-046, T71) and a
 * storefront photo's no longer shown (ADR-056), whose death would leave it public, the voice sweep
 * (ADR-060), whose death would leave a recording past its day (T70), what follows a payment or a refund (T35, T41,
 * T56), whose death would leave a buyer's money unheard of, what ends the case of a payment taken back, which nobody
 * can end by hand, and what checks a shop's account, prepares its payouts and follows each one, since it waits to be
 * paid (FQ124, FQ129), what applies a decision that waited for a payout, since its buyer waits (FQ128), what fetches
 * and compares the partner's statements, which nobody can upload (F13), what ends a plan and gives back its units, or the
 * one of a buyer whose money went back, whose death would keep them set aside for good (T22, T36), and what follows it for each of its buyers, whose death would
 * leave them without their purchase, or their money owed to nobody (T39), and what follows a purchase nobody collected, since
 * nobody else would (FQ135). Each failure waits the longest backoff and tries again,
 * logged each time, until it's done.
 */
export const NEVER_DEAD: ReadonlySet<string> = new Set([
  "catalog_image.withdraw",
  "branch_photo.withdraw",
  "voice.sweep",
  "payment.follow",
  "partner.message",
  "refund.follow",
  "money_recovery.end",
  "payout_account.check",
  "payouts.prepare",
  "payout.follow",
  "case_decision.apply",
  "statements.fetch",
  "statement.compare",
  "campaign.close",
  "campaign.units",
  "campaign.place",
  "campaign.purchase",
  "purchase.uncollected",
  "purchase_case.end",
]);

/**
 * Claims one due job and handles it: "idle" when none was due. A claim that fails throws (the
 * database unreachable); a handler's failure is recorded on the job and logged, never thrown.
 */
export async function workOnce(deps: WorkerDeps, options: WorkerOptions = {}): Promise<"idle" | "worked"> {
  const job = await claimJob(deps);
  if (!job) return "idle";
  await handle(deps, job, options);
  return "worked";
}

/** Does a claimed job, by its kind's handler, and logs what became of it. It never throws. */
async function handle(deps: WorkerDeps, job: ClaimedJob, options: WorkerOptions): Promise<void> {
  const sink = options.log ?? process.stdout;
  const started = performance.now();
  const fields = { kind: job.kind, job: job.id, attempt: job.attempt, crashes: job.crashes };
  try {
    const outcome = await HANDLERS[job.kind](deps, job);
    // What the partner said and nobody here understood is for a person (T56): Studio counts it, and its line says so.
    logLine(sink, outcome === "unread" ? "warn" : "info", "done", {
      ...fields,
      outcome,
      ms: Math.round(performance.now() - started),
    });
  } catch (error) {
    const failure = failureKind(error);
    let state: string;
    try {
      state =
        (await failJob(
          deps,
          job,
          { error: failure, transient: isTransient(failure) || NEVER_DEAD.has(job.kind) },
          options.random,
        )) ?? "superseded";
    } catch (recording) {
      // The database is gone too: the lease runs out and another claim takes the job again.
      state = "unrecorded";
      logLine(sink, "error", "unrecorded", { ...fields, error: errorKind(recording) });
    }
    logLine(sink, state === "dead" ? "error" : "warn", "failed", {
      ...fields,
      failure,
      ...(failure === "unexpected" ? { error: errorKind(error) } : {}),
      state,
      ms: Math.round(performance.now() - started),
    });
  }
}

/**
 * How many payments the worker follows side by side (spec §12; FQ25). The partner may take twenty seconds to answer for
 * each, and a plan that closed gives the last ones ten minutes in all: one after the other, thirty silent ones would fill
 * them, and nobody else could open a page to pay meanwhile. None keeps a connection while the partner thinks (T24).
 */
export const PAYERS_AT_ONCE = 8;
/**
 * How many of the other questions to the partner go side by side: refunds, payouts, accounts and statements, none of which
 * someone waits for within the minute. As for payments, none keeps a connection while it thinks.
 */
export const ASKERS_AT_ONCE = 4;

/** Waits `ms`, or less if `signal` aborts first. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

/**
 * Makes sure the recurring jobs exist (at the start, then every ENSURE_EVERY_MS), and works until
 * `signal` aborts, the jobs of those who pay, those that ask the partner, those that open a file and those that ask a
 * model beside the others: what's in hand is
 * finished first (SIGTERM, ./worker.ts), within Fly's `kill_timeout` (infra/api/fly.toml); a job cut short anyway (the Machine killed, or out of
 * memory) is taken again when its lease runs out, counted as a crash (./jobs.ts), and its handler's
 * steps are safe to run again.
 */
export async function runWorker(
  deps: WorkerDeps,
  signal: AbortSignal,
  options: WorkerOptions & {
    readonly idleMs?: number;
    readonly claimRetryMs?: number;
    readonly ensureEveryMs?: number;
  } = {},
): Promise<void> {
  const sink = options.log ?? process.stdout;
  logLine(sink, "info", "started", {});
  // The process's own time decides only when to look again, never anything about a job (T1). Each look
  // has its own time, so one that fails is tried again soon without the other, which still runs hourly.
  const looks = [
    { name: "retention", run: ensureRetention, at: performance.now() },
    { name: "branch_photos", run: ensureBranchPhotoCopies, at: performance.now() },
    { name: "ai_purge", run: ensureAiPurge, at: performance.now() },
    { name: "catalog_upkeep", run: ensureCatalogUpkeep, at: performance.now() },
    { name: "voice_sweep", run: ensureVoiceSweep, at: performance.now() },
    { name: "price_checks", run: ensurePriceChecks, at: performance.now() },
    { name: "payouts", run: ensurePayouts, at: performance.now() },
    { name: "statements", run: ensureStatements, at: performance.now() },
    { name: "records_sweep", run: ensureRecordsSweep, at: performance.now() },
    { name: "second_tries", run: ensureSecondTries, at: performance.now() },
  ];
  const ensure = async () => {
    for (const look of looks) {
      if (performance.now() < look.at) continue;
      try {
        await look.run(deps);
        look.at = performance.now() + (options.ensureEveryMs ?? ENSURE_EVERY_MS);
      } catch (error) {
        logLine(sink, "error", "ensure_failed", { look: look.name, error: errorKind(error) });
        look.at = performance.now() + (options.claimRetryMs ?? CLAIM_RETRY_MS);
      }
    }
  };
  /** Takes the due jobs among `which`, `atOnce` in hand at most, and finishes those once told to stop. */
  const works = async (which: Claimable, atOnce: number, before?: () => Promise<void>) => {
    const inHand = new Set<Promise<void>>();
    while (!signal.aborted) {
      await before?.();
      let job: ClaimedJob | undefined;
      try {
        job = await claimJob(deps, which);
      } catch (error) {
        logLine(sink, "error", "claim_failed", { error: errorKind(error) });
        await pause(options.claimRetryMs ?? CLAIM_RETRY_MS, signal);
        continue;
      }
      if (job === undefined) {
        await pause(options.idleMs ?? IDLE_MS, signal);
        continue;
      }
      const one: Promise<void> = handle(deps, job, options).finally(() => inHand.delete(one));
      inHand.add(one);
      if (inHand.size >= atOnce) await Promise.race(inHand);
    }
    await Promise.all(inHand);
  };
  await Promise.all([
    works("others", 1, ensure),
    works("payers", PAYERS_AT_ONCE),
    works("askers", ASKERS_AT_ONCE),
    works("files", 1),
    works("models", 1),
  ]);
  logLine(sink, "info", "stopped", {});
}
