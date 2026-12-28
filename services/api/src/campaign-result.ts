// What a Plan d'offre that succeeded brings its shop, and where its purchases are (the contract's CampaignResult; M15; spec
// §12, §13, §18; T1, T9, T32, T36, T39; FQ135; docs/plans/stage-6-purchase-ends.md section 4). The price and the buyers are
// its end's, for good. The rest is counted at each read from what became of each place that counted: handed over; ended,
// its buyer's money gone back; or still to hand over, whether or not its purchase is made yet (./campaign-end.ts). So the
// three add up to the buyers from the first read after the decision.

import type postgres from "postgres";
import type { CampaignRow } from "./campaign-view.ts";
import { saleDisputed } from "./reservation-holds.ts";
import type { ServerNow } from "./time/clock.ts";

/** Where the purchases of a plan's buyers are (the contract's StudioCampaignPickups): the four but `late` and `on_hold` add up to them. */
export interface Pickups {
  readonly to_hand_over: number;
  readonly handed_over: number;
  readonly late: number;
  readonly on_hold: number;
  readonly not_supplied: number;
  readonly ended: number;
}

/** Those of the plan `row`, which succeeded, at `now`. */
export async function pickupsOf(
  tx: postgres.TransactionSql,
  { id, confirmed: buyers, pickup_until_us: until }: CampaignRow,
  now: ServerNow,
): Promise<Pickups> {
  const [counts] = await tx<Omit<Pickups, "to_hand_over" | "late">[]>`
    SELECT count(*) FILTER (WHERE r.state = 'collected')::int4 AS handed_over,
           count(*) FILTER (WHERE its.ended_because = 'not_supplied' AND r.state IS DISTINCT FROM 'collected')::int4
             AS not_supplied,
           count(*) FILTER (WHERE its.ended_because <> 'not_supplied' AND r.state IS DISTINCT FROM 'collected')::int4
             AS ended,
           count(*) FILTER (WHERE ${saleDisputed(tx)} AND r.state IS DISTINCT FROM 'collected')::int4 AS on_hold
    FROM app.campaign_roll w
    JOIN app.participation its ON its.id = w.participation_id
    LEFT JOIN app.reservation r ON r.participation_id = its.id
    WHERE w.campaign_id = ${id} AND w.counted`;
  if (counts === undefined) throw new Error("campaign-result: a count with no row");
  const toHandOver = buyers - counts.handed_over - counts.not_supplied - counts.ended;
  return { to_hand_over: toHandOver, late: BigInt(until) <= now.epochMicroseconds ? toHandOver : 0, ...counts };
}

/** The result of the plan `row` at `now`, for its shop's page; undefined for one that hasn't succeeded. */
export async function resultOf(
  tx: postgres.TransactionSql,
  row: CampaignRow,
  now: ServerNow,
): Promise<Record<string, unknown> | undefined> {
  const { final_xof: final, upfront_xof: upfront, confirmed: buyers } = row;
  if (final === null) return undefined;
  const { not_supplied: notSupplied, ended, ...its } = await pickupsOf(tx, row, now);
  const sold = its.to_hand_over + its.handed_over;
  // What each paid above the final price goes back (T39): it's nobody's sale.
  const online = Math.min(upfront, final);
  return {
    final_xof: final,
    buyers,
    online_xof: sold * online,
    counter_xof: sold * (final - online),
    left_to_collect_xof: its.to_hand_over * (final - online),
    ...its,
    ended: ended + notSupplied,
  };
}
