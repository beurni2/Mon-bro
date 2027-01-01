// What a Plan d'offre that succeeded brings its shop, and where its purchases are (the contract's CampaignResult; M15; spec
// §12, §13, §18; T1, T9, T32, T36, T39; FQ135; docs/plans/stage-6-purchase-ends.md section 4). The price, the buyers and
// their pieces are its end's, for good. The rest is counted at each read from what became of each place that counted: handed over; ended,
// its buyer's money gone back; or still to hand over, whether or not its purchase is made yet (./campaign-end.ts). So the
// three add up to the buyers from the first read after the decision. A purchase is one buyer's, whatever its pieces; what
// it brings is theirs (ADR-095).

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

/**
 * Those of a plan which succeeded, and how many bought it, with the pieces of those handed over and of those that ended; and
 * what its shop keeps of what the buyers of those handed over paid online.
 */
interface Purchases {
  readonly pickups: Pickups;
  readonly buyers: number;
  readonly pieces: { readonly handed_over: number; readonly ended: number };
  readonly keptXof: number;
}

/**
 * What the shop keeps of the online part of the sale the debit `debit` paid, by our journal (T34, T40): its share, already
 * paid out or not, less what a decision gave back to the buyer since, what the shop was made to bear, and what the partner
 * took back while nobody has said who bears it. What Mon Bro bears is the shop's again.
 */
export const shareKept = (tx: postgres.TransactionSql, debit: postgres.PendingQuery<postgres.Row[]>) => tx`(
  SELECT greatest(0, COALESCE(sum(CASE
           WHEN l.account IN ('conditional_merchant_payable', 'merchant_eligible') AND j.kind <> 'payout_confirmed'
             THEN app.journal_change(l.account, l.side, l.amount_xof)
           WHEN l.account = 'merchant_receivable' AND l.side = 'debit' THEN -l.amount_xof
           WHEN l.account = 'reversals_to_allocate' THEN -app.journal_change(l.account, l.side, l.amount_xof)
           ELSE 0 END), 0))
  FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id WHERE j.debit_id = ${debit})`;

/** Those of the plan `row`, which succeeded, at `now`. */
export async function purchasesOf(
  tx: postgres.TransactionSql,
  { id, pickup_until_us: until }: CampaignRow,
  now: ServerNow,
): Promise<Purchases> {
  const [found] = await tx<
    (Omit<Pickups, "to_hand_over" | "late"> & {
      buyers: number;
      pieces_handed: number;
      pieces_ended: number;
      kept_xof: number;
    })[]
  >`
    SELECT count(*)::int4 AS buyers,
           COALESCE(sum(its.quantity) FILTER (WHERE r.state = 'collected'), 0)::int4 AS pieces_handed,
           COALESCE(sum(its.quantity) FILTER (WHERE its.ended_because IS NOT NULL AND r.state IS DISTINCT FROM 'collected'), 0)::int4
             AS pieces_ended,
           COALESCE(sum(${shareKept(tx, tx`o.paid_by`)}) FILTER (WHERE r.state = 'collected'), 0)::float8 AS kept_xof,
           count(*) FILTER (WHERE r.state = 'collected')::int4 AS handed_over,
           count(*) FILTER (WHERE its.ended_because = 'not_supplied' AND r.state IS DISTINCT FROM 'collected')::int4
             AS not_supplied,
           count(*) FILTER (WHERE its.ended_because <> 'not_supplied' AND r.state IS DISTINCT FROM 'collected')::int4
             AS ended,
           count(*) FILTER (WHERE ${saleDisputed(tx)} AND r.state IS DISTINCT FROM 'collected')::int4 AS on_hold
    FROM app.campaign_roll w
    JOIN app.participation its ON its.id = w.participation_id
    JOIN app.paid_order o ON o.id = its.order_id
    LEFT JOIN app.reservation r ON r.participation_id = its.id
    WHERE w.campaign_id = ${id} AND w.counted`;
  if (found === undefined) throw new Error("campaign-result: a count with no row");
  const { buyers, pieces_handed: handedOver, pieces_ended: ended, kept_xof: keptXof, ...counts } = found;
  const toHandOver = buyers - counts.handed_over - counts.not_supplied - counts.ended;
  return {
    pickups: { to_hand_over: toHandOver, late: BigInt(until) <= now.epochMicroseconds ? toHandOver : 0, ...counts },
    buyers,
    pieces: { handed_over: handedOver, ended },
    keptXof,
  };
}

/** The result of the plan `row` at `now`, for its shop's page; undefined for one that hasn't succeeded. */
export async function resultOf(
  tx: postgres.TransactionSql,
  row: CampaignRow,
  now: ServerNow,
): Promise<Record<string, unknown> | undefined> {
  const { final_xof: final, upfront_xof: upfront, confirmed: pieces } = row;
  if (final === null) return undefined;
  const { pickups, buyers, pieces: became, keptXof } = await purchasesOf(tx, row, now);
  const { not_supplied: notSupplied, ended, ...its } = pickups;
  const sold = pieces - became.ended;
  // What each paid above the final price goes back (T39): it's nobody's sale.
  const online = Math.min(upfront, final);
  return {
    final_xof: final,
    buyers,
    pieces,
    online_xof: (sold - became.handed_over) * online + keptXof,
    counter_xof: sold * (final - online),
    left_to_collect_xof: (sold - became.handed_over) * (final - online),
    ...its,
    ended: ended + notSupplied,
  };
}
