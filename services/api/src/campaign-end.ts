// How a Plan d'offre ends (spec §12; F07; T1, T3, T22, T24, T36, T55; docs/plans/stage-6-end.md): once, by its close or by
// a cancellation, whichever takes its row's lock first (ADR-079). Its end is a row of its own that nothing changes
// (db/migrations/0081), written with the event that tells of it and the job that gives its units back.
//
// Neither end counts anyone yet. A plan in which someone has a place doesn't end (db/migrations/0084): « Annuler le plan »
// refuses it, and its close waits (docs/plans/stage-6-join.md section 4). So one that closes here had no buyer left: it's
// unsuccessful at once, with no payment to wait for (FQ142), and no money moves. The slices that give each buyer their
// money or their purchase replace that (`api/st6-leave`, `api/st6-close`).

import type postgres from "postgres";
import { drainPool } from "./campaign-pool.ts";
import { outbox } from "./command.ts";
import { newId } from "./ids.ts";
import { finishJob, jobAt, jobDue, waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { lockLine, lockVariants, type Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The version of spec §12's rules a plan is decided by, kept with its end. */
const CLOSING_RULES = 1;

/** The wait before a job that came early looks again: its hour then, at most an hour away. */
const MAX_WAIT_MS = 3_600_000;

/** Has the plan closed at `closes`: written with its publication, in the same transaction. */
export async function closeAt(tx: Tx, campaignId: string, closes: bigint, now: ServerNow): Promise<void> {
  await jobAt(tx, "campaign.close", campaignId, newId("job"), closes, now);
}

/** A plan under its lock, and whether it had ended by then. */
export interface LockedCampaign {
  readonly branchId: string;
  readonly closes: bigint;
  readonly ended: boolean;
}

/**
 * Takes the plan's lock, which every end of it and every « Payer » wait for (T24, ADR-079). Undefined when there's no such
 * plan. Never FOR UPDATE: a quote names the plan by its key, and would wait too (./staff.ts says it of a shop).
 */
export async function lockCampaign(tx: Tx, campaignId: string): Promise<LockedCampaign | undefined> {
  const [plan] = await tx<{ branch_id: string; closes_us: string }[]>`
    SELECT branch_id, (EXTRACT(EPOCH FROM closes_at) * 1000000)::int8::text AS closes_us
    FROM app.campaign WHERE id = ${campaignId} FOR NO KEY UPDATE
  `;
  if (plan === undefined) return undefined;
  // In a statement of its own, so it sees the end of whoever held the lock before.
  const [end] = await tx`SELECT 1 FROM app.campaign_end WHERE campaign_id = ${campaignId}`;
  return { branchId: plan.branch_id, closes: fromMicros(plan.closes_us) ?? 0n, ended: end !== undefined };
}

/**
 * Ends the plan at `now`: decided, or cancelled by `cancelledBy` of its shop. The caller holds its lock, found it
 * running, and read `now` after its locks (T1).
 */
export async function endCampaign(
  tx: Tx,
  plan: { readonly id: string; readonly branchId: string },
  end: { readonly outcome: "unsuccessful" } | { readonly outcome: "cancelled"; readonly cancelledBy: string },
  requestId: string,
  now: ServerNow,
): Promise<void> {
  await tx`
    INSERT INTO app.campaign_end (id, campaign_id, outcome, confirmed, rules, cancelled_by, ended_at)
    VALUES (${newId("cen")}, ${plan.id}, ${end.outcome}, 0, ${CLOSING_RULES},
            ${end.outcome === "cancelled" ? end.cancelledBy : null}, ${pgInstant(now.epochMicroseconds)})
  `;
  await outbox(tx, {
    type: end.outcome === "cancelled" ? "campaign.cancelled" : "campaign.decided",
    aggregateType: "campaign",
    aggregateId: plan.id,
    aggregateVersion: 2,
    requestId,
    now,
    payload: { branch_id: plan.branchId },
  });
  await jobDue(tx, "campaign.units", plan.id, newId("job"), now);
}

/**
 * Whether someone has a place in the plan, held or paid. Such a plan can't end yet, nor be cancelled: what each buyer is
 * then owed or collects comes with `api/st6-leave` and `api/st6-close`, before « Paid joins » is ever on
 * (docs/plans/stage-6-join.md). The database refuses it too (0084).
 */
export async function hasBuyers(tx: Tx, campaignId: string): Promise<boolean> {
  const [place] =
    await tx`SELECT 1 FROM app.participation WHERE campaign_id = ${campaignId} AND ended_at IS NULL LIMIT 1`;
  return place !== undefined;
}

/** What the close ended with, for its log line. `buyers`: it waits, someone being in it. */
export type CloseOutcome = "unsuccessful" | "ended" | "early" | "buyers" | "gone" | "superseded";

/**
 * The worker's `campaign.close` job, due at a plan's close: decides it, unless it was cancelled meanwhile. A page reads
 * the plan as closed from that instant whatever this job has done (T1), and nobody joins or leaves after it (T3).
 */
export async function closeCampaign(deps: WorkerDeps, job: ClaimedJob): Promise<CloseOutcome> {
  return deps.sql.begin(async (tx): Promise<CloseOutcome> => {
    const plan = await lockCampaign(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    if (plan === undefined) return (await finishJob(tx, job, now)) ? "gone" : "superseded";
    if (plan.ended) return (await finishJob(tx, job, now)) ? "ended" : "superseded";
    if (now.epochMicroseconds < plan.closes) {
      // Due before its close (a clock set back on dev): look again then.
      const wait = Math.min(MAX_WAIT_MS, Math.ceil(Number(plan.closes - now.epochMicroseconds) / 1000));
      return (await waitJob(tx, job, now, wait)) ? "early" : "superseded";
    }
    if (await hasBuyers(tx, job.subjectId)) return (await waitJob(tx, job, now, MAX_WAIT_MS)) ? "buyers" : "superseded";
    const ended = { id: job.subjectId, branchId: plan.branchId };
    await endCampaign(tx, ended, { outcome: "unsuccessful" }, newId("req"), now);
    return (await finishJob(tx, job, now)) ? "unsuccessful" : "superseded";
  });
}

/** What giving a plan's units back ended with, for its log line. */
export type UnitsOutcome = "returned" | "gone" | "superseded";

/**
 * The worker's `campaign.units` job, once a plan has ended: the units nobody will collect go back to its branch's free
 * stock, covering first what the line is short of (./campaign-pool.ts). It takes them once: a second run finds none.
 */
export async function returnUnits(deps: WorkerDeps, job: ClaimedJob): Promise<UnitsOutcome> {
  return deps.sql.begin(async (tx): Promise<UnitsOutcome> => {
    const [plan] = await tx<{ branch_id: string; variant_id: string; condition: Condition }[]>`
      SELECT branch_id, variant_id, condition FROM app.campaign WHERE id = ${job.subjectId} FOR SHARE
    `;
    if (plan === undefined) {
      const now = await deps.clock.sample(tx);
      return (await finishJob(tx, job, now)) ? "gone" : "superseded";
    }
    await lockVariants(tx, [plan.variant_id], "share");
    const line = await lockLine(tx, {
      branchId: plan.branch_id,
      variantId: plan.variant_id,
      condition: plan.condition,
    });
    const now = await deps.clock.sample(tx);
    await drainPool(tx, line, job.subjectId, now);
    return (await finishJob(tx, job, now)) ? "returned" : "superseded";
  });
}
