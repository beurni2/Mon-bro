// What a Plan d'offre that succeeded brings its shop, and where its purchases are (the contract's CampaignResult; M15; spec
// §12, §13, §18; T1, T9, T32, T36, T39; FQ135; docs/plans/stage-6-purchase-ends.md section 4). The price and the buyers are
// its end's, for good. The rest is counted at each read from what became of each place that counted: handed over; ended,
// its buyer's money gone back; or still to hand over, whether or not its purchase is made yet (./campaign-end.ts). So the
// three add up to the buyers from the first read after the decision.

import type postgres from "postgres";
import type { CampaignRow } from "./campaign-view.ts";
import { saleDisputed } from "./reservation-holds.ts";
import type { ServerNow } from "./time/clock.ts";

interface Counts {
  readonly handed_over: number;
  readonly ended: number;
  readonly on_hold: number;
}

/** The result of the plan `row` at `now`, for its shop's page; undefined for one that hasn't succeeded. */
export async function resultOf(
  tx: postgres.TransactionSql,
  { id, final_xof: final, upfront_xof: upfront, confirmed: buyers, pickup_until_us: until }: CampaignRow,
  now: ServerNow,
): Promise<Record<string, unknown> | undefined> {
  if (final === null) return undefined;
  const [counts] = await tx<Counts[]>`
    SELECT count(*) FILTER (WHERE r.state = 'collected')::int4 AS handed_over,
           count(*) FILTER (WHERE its.ended_at IS NOT NULL AND r.state IS DISTINCT FROM 'collected')::int4 AS ended,
           count(*) FILTER (WHERE ${saleDisputed(tx)} AND r.state IS DISTINCT FROM 'collected')::int4 AS on_hold
    FROM app.campaign_roll w
    JOIN app.participation its ON its.id = w.participation_id
    LEFT JOIN app.reservation r ON r.participation_id = its.id
    WHERE w.campaign_id = ${id} AND w.counted`;
  if (counts === undefined) throw new Error("campaign-result: a count with no row");
  const sold = buyers - counts.ended;
  const toHandOver = sold - counts.handed_over;
  // What each paid above the final price goes back (T39): it's nobody's sale.
  const online = Math.min(upfront, final);
  return {
    final_xof: final,
    buyers,
    online_xof: sold * online,
    counter_xof: sold * (final - online),
    left_to_collect_xof: toHandOver * (final - online),
    to_hand_over: toHandOver,
    handed_over: counts.handed_over,
    late: BigInt(until) <= now.epochMicroseconds ? toHandOver : 0,
    on_hold: counts.on_hold,
    ended: counts.ended,
  };
}
