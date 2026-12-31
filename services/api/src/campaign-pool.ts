// The units a Plan d'offre sets aside (spec §9, §10.3; A09; T1, T22, T23, T24; docs/plans/stage-6-api.md sections 4
// and 6): one unit for each of its pieces, taken from the branch's free stock when the plan is published, so no reservation,
// sale or other plan can have them. Once it has ended, each buyer who counted has theirs moved to their reservation, and
// those nobody will collect are given back. The database keeps them to their plan, and says how many it still keeps
// (db/migrations/0079, 0091 and 0110 `app.units_kept`).
//
// A count or a discrepancy that finds fewer units than the line promises leaves the pool as it is and the missing
// units uncovered (./stock-ledger.ts); what a plan gives back covers those first, then is free, as a release does.

import type postgres from "postgres";
import { newId } from "./ids.ts";
import type { Refused } from "./pro.ts";
import { covering, move, type Line } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";

/**
 * Sets `units` of `line`'s free stock aside for the plan `campaignId`, published by `personId`, or says how many are
 * free when there are fewer (A09). The caller holds the line's lock, has released what lapsed on it
 * (./reservation-holds.ts `releaseLapsed`) and read `now` after its locks (T1).
 */
export async function fillPool(
  tx: postgres.TransactionSql,
  line: Line,
  plan: { readonly campaignId: string; readonly personId: string; readonly units: number },
  command: { readonly key: string; readonly requestId: string; readonly now: ServerNow },
): Promise<Line | Refused> {
  const { units } = plan;
  if (units > line.free) return { refusal: "STOCK_CONFLICT", facts: { available: line.free } };
  const moved = await move(tx, line, {
    reason: "pool",
    delta: { on_hand: 0, free: -units, reserved: 0, pooled: units, uncovered: 0 },
    recorder: { source: "campaign", personId: plan.personId, campaignId: plan.campaignId },
    ...command,
  });
  return moved.line;
}

/** The units the plan `campaignId` still holds, and who published it. */
async function poolOf(
  tx: postgres.TransactionSql,
  campaignId: string,
): Promise<{ readonly units: number; readonly personId: string }> {
  const [pool] = await tx<{ units: number; person_id: string }[]>`
    SELECT SUM(pooled_delta)::int AS units, MIN(recorder_id) FILTER (WHERE reason = 'pool') AS person_id
    FROM app.stock_move
    WHERE campaign_id = ${campaignId}
    HAVING COUNT(*) > 0
  `;
  if (pool === undefined) throw new Error("campaign-pool: a plan has no units set aside");
  return { units: pool.units, personId: pool.person_id };
}

/** Those the plan `campaignId`, which has ended, keeps for its buyers. */
async function keptBy(tx: postgres.TransactionSql, campaignId: string): Promise<number> {
  const [its] = await tx<{ kept: number | null }[]>`SELECT app.units_kept(${campaignId}) AS kept`;
  if (its === undefined || its.kept === null) throw new Error("campaign-pool: a plan that runs keeps its units");
  return its.kept;
}

/**
 * Gives back to `line`, the one they came from, the units the plan `campaignId` holds and nobody will collect. Nothing
 * when there are none, so a job that runs again moves nothing twice; it needs no key of its own, as a lapsed
 * reservation's release. The caller holds the plan, shared, so no place of it ends meanwhile, then the line, and read
 * `now` after its locks (T1).
 */
export async function drainPool(
  tx: postgres.TransactionSql,
  line: Line,
  campaignId: string,
  now: ServerNow,
): Promise<Line> {
  const { units: held, personId } = await poolOf(tx, campaignId);
  const units = held - (await keptBy(tx, campaignId));
  if (units <= 0) return line;
  const moved = await move(tx, line, {
    reason: "unpool",
    delta: { on_hand: 0, ...covering(line, units), reserved: 0, pooled: -units },
    recorder: { source: "campaign", personId, campaignId },
    key: null,
    requestId: newId("req"),
    now,
  });
  return moved.line;
}

/**
 * Holds `units` of the plan `campaignId`'s for the buyer whose reservation `reservationId` was just made
 * (./campaign-purchases.ts): from its pool to reserved, whatever the line is short of, since they were promised when the
 * plan was published (spec §9). Once each, by the reservation. Same locks as `drainPool`.
 */
export async function allotUnits(
  tx: postgres.TransactionSql,
  line: Line,
  campaignId: string,
  { reservationId, units }: { readonly reservationId: string; readonly units: number },
  command: { readonly requestId: string; readonly now: ServerNow },
): Promise<Line> {
  const { personId } = await poolOf(tx, campaignId);
  const moved = await move(tx, line, {
    reason: "allot",
    delta: { on_hand: 0, free: 0, reserved: units, pooled: -units, uncovered: 0 },
    recorder: { source: "campaign", personId, campaignId, reservationId },
    key: null,
    ...command,
  });
  return moved.line;
}
