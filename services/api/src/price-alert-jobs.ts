// The worker's matching of prices and alerts (spec §6, §20, §31; T1, T2, T24, T46, T55; docs/plans/stage-3-alerts.md
// section 2): `price_alert.match`, for one alert made or changed; `branch_prices.match`, for a branch that confirmed
// prices or whose product is sold again; `stock_move.match`, for a movement that brought units back to a line sold out. Each reads after its own
// command was kept, so a price confirmed at the instant an alert is made is found by one job or the other; both may
// find it, and one row is written. No shop's command waits for the matching.
//
// A hit is one alert and one amount of one shop's price (0053). It's recorded for Stage 5's notifications, which
// check the price again before sending (spec §6). The log line names the job and nothing of what it found, since who
// waits for a price is the buyer's alone (T8).

import type postgres from "postgres";
import { pricesCounted, type Lines } from "./authz/prices.ts";
import { finishJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Fragment = postgres.PendingQuery<postgres.Row[]>;

/**
 * Records each amount that counts now at one of `branches` (SQL for an array of ids) and reaches one of `alerts` (SQL
 * for their ids), unless it's recorded already. The alerts are locked first, in the order of their ids, so none
 * changes meanwhile; then the clock; then their targets, their zones and the prices, read together (T1, T24). One that
 * changes before it's locked has its own job, queued by that change.
 */
async function match(deps: WorkerDeps, job: ClaimedJob, of: (tx: Tx) => { alerts: Fragment; branches: Fragment }) {
  return deps.sql.begin(async (tx) => {
    const { alerts, branches } = of(tx);
    const locked = await tx<{ id: string }[]>`
      SELECT a.id FROM app.price_alert a WHERE a.id IN (${alerts}) ORDER BY a.id COLLATE "C" FOR KEY SHARE
    `;
    const now = await deps.clock.sample(tx);
    if (locked.length > 0) {
      const watching = tx`
        app.price_alert a WHERE a.id = ANY(${locked.map((row) => row.id)}) AND NOT a.paused
                            AND a.expires_at > ${pgInstant(now.epochMicroseconds)}`;
      const lines: Lines = { branches, variants: tx`ARRAY(SELECT app.variant_now(a.variant_id) FROM ${watching})` };
      await tx`
        INSERT INTO app.price_alert_hit (alert_id, price_id, amount_version, found_at)
        SELECT w.id, p.id, p.amount_version, ${pgInstant(now.epochMicroseconds)}
        FROM (SELECT a.id, a.target_xof, app.variant_now(a.variant_id) AS pack FROM ${watching}) w
        JOIN ${pricesCounted(tx, lines, now)} p ON p.variant_id = w.pack AND p.amount_xof <= w.target_xof
        JOIN app.branch b ON b.id = p.branch_id
        JOIN app.price_alert_zone z ON z.alert_id = w.id AND z.zone_id = b.zone_id
        ORDER BY w.id COLLATE "C", p.id COLLATE "C"
        ON CONFLICT DO NOTHING
      `;
    }
    return (await finishJob(tx, job, now)) ? "matched" : "superseded";
  });
}

/** The alerts in the branch's zone that its prices in stock are low enough for, or its price of `only` alone, those on
 * a pack merged into one it prices included (T64). Whether each price counts is asked once they're locked. */
const alertsNear = (tx: Tx, branchId: Fragment, only?: Fragment) => tx`
  WITH RECURSIVE became (id, amount_xof) AS (
    SELECT q.variant_id::text, q.amount_xof FROM app.retail_quote q
    WHERE q.branch_id = ${branchId} AND q.availability = 'in_stock' ${only === undefined ? tx`` : tx`AND q.variant_id = ${only}`}
    UNION
    SELECT v.id::text, b.amount_xof FROM became b JOIN app.variant v ON v.merged_into = b.id
  )
  SELECT w.id FROM became b
  JOIN app.price_alert w ON w.variant_id = b.id AND w.target_xof >= b.amount_xof AND NOT w.paused
  JOIN app.price_alert_zone z ON z.alert_id = w.id
  JOIN app.branch s ON s.zone_id = z.zone_id AND s.id = ${branchId}`;

/** The prices that count now for the alert named. One deleted since has nothing to match. */
export const matchPriceAlert = (deps: WorkerDeps, job: ClaimedJob): Promise<string> =>
  match(deps, job, (tx) => ({
    alerts: tx`${job.subjectId}`,
    branches: tx`ARRAY(SELECT b.id FROM app.branch b JOIN app.price_alert_zone z ON z.zone_id = b.zone_id
                       WHERE z.alert_id = ${job.subjectId})`,
  }));

/** The alerts the branch's prices reach now. */
export const matchBranchPrices = (deps: WorkerDeps, job: ClaimedJob): Promise<string> =>
  match(deps, job, (tx) => ({
    alerts: alertsNear(tx, tx`${job.subjectId}`),
    branches: tx`ARRAY[${job.subjectId}]`,
  }));

/** The alerts reached by the price of the line a movement brought units back to. */
export const matchStockMove = (deps: WorkerDeps, job: ClaimedJob): Promise<string> =>
  match(deps, job, (tx) => {
    const of = (column: Fragment) => tx`(SELECT ${column} FROM app.stock_move m WHERE m.id = ${job.subjectId})`;
    return {
      alerts: alertsNear(tx, of(tx`m.branch_id`), of(tx`m.variant_id`)),
      branches: tx`ARRAY[${of(tx`m.branch_id`)}]`,
    };
  });
