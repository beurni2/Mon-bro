// The shop's share of an order (the contract's ShopShare; spec §13, §16; T36, T40, T42, T43; F14; FQ125;
// docs/plans/stage-4-settlements.md section 2): what the partner holds for the shop, and everything that keeps it from
// being paid out now. It's worked out at each read, from the order, its payment, its payout and the journal; nothing
// releases it by hand. Asked in SQL, of one sale or of many, so a page, the daily preparation and a sending all hear the
// same answer.

import type postgres from "postgres";
import { sideHolds } from "../side-state.ts";
import type { ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { heldOf } from "./journal.ts";
import { accountHold } from "./payout-accounts.ts";
import { paidAfterAll } from "./payouts.ts";
import { instantOf, us, type Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** How long a share waits after the handover, for the buyer to say what's wrong: a term of each order made now (FQ125). */
export const SHARE_WAITS_HOURS = 48;

/** The contract's HoldReason, in the order a page that dates none of them says them. */
const REASONS = [
  "dispute",
  "payment_reversed",
  "partner_difference",
  "refund_open",
  "account_not_verified",
  "shop_restricted",
] as const;
export type HoldReason = (typeof REASONS)[number];

/** The contract's ShareState. */
export type ShareState = "undecided" | "none" | "waiting" | "held" | "payable" | "in_payout" | "paid";

/** One reason a sale's money is held, and where it's followed. */
export interface Hold {
  readonly reason: HoldReason;
  readonly since_us: string;
  /** With an account the partner has verified: when its 72 hours end. */
  readonly until_us: string | null;
  /** The case or the refund it's followed in; null for a difference before slice 9, and for the two of the whole shop. */
  readonly id: string | null;
  readonly reference: string | null;
}

/**
 * Where the money of each order that `which` chooses (a condition on `o`, of `app.paid_order`) is at `now`: one row for
 * each, whose columns are `SaleMoney`'s. To be read in parentheses, as a table.
 *
 * A sale's own reasons hold it from the start. Those of its whole shop count once its own time has come (FQ125), and are
 * said before too. Nothing is held once a payout has left with it (F14).
 */
export const salesMoney = (tx: Tx, which: Sql, now: ServerNow) => {
  const at = tx`${pgInstant(now.epochMicroseconds)}::timestamptz`;
  /** The reasons `rows` gives, the oldest first; none before the final price, when nothing was the shop's yet. */
  const holds = (rows: Sql) => tx`
    SELECT json_agg(json_build_object(
             'reason', h.reason, 'since_us', ${us(tx, tx`h.since`)}, 'until_us', ${us(tx, tx`h.until`)},
             'id', h.id, 'reference', h.reference) ORDER BY h.since, h.reason) AS holds, min(h.since) AS since
    FROM (SELECT each.reason, greatest(each.since, o.priced_at) AS since, each.until, each.id, each.reference
          FROM (${rows}) each (reason, since, until, id, reference)) h`;
  return tx`
    SELECT o.id AS order_id, o.reference, o.branch_id, b.merchant_id, o.paid_by, d.provider, d.environment, d.simulated,
           o.priced_at, o.handed_over_at, waits.until AS payable_from, sent.payout_id,
           coalesce(sent.amount_xof, held.share)::float8 AS amount_xof, held.taken_back::float8 AS taken_back_xof,
           coalesce(own.holds, '[]'::json) AS own_holds, coalesce(shops.holds, '[]'::json) AS shop_holds,
           least(own.since, shops.since) AS held_since,
           CASE WHEN o.state = 'open' THEN 'undecided'
                WHEN sent.payout_id IS NOT NULL THEN CASE WHEN sent.state = 'confirmed' THEN 'paid' ELSE 'in_payout' END
                WHEN held.share = 0 THEN 'none'
                WHEN own.holds IS NOT NULL THEN 'held'
                WHEN waits.until IS NULL OR ${at} < waits.until THEN 'waiting'
                WHEN shops.holds IS NOT NULL THEN 'held'
                ELSE 'payable' END AS state
    FROM app.paid_order o
    JOIN app.branch b ON b.id = o.branch_id
    LEFT JOIN app.debit d ON d.id = o.paid_by
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(l.change) FILTER (WHERE l.account IN ('conditional_merchant_payable', 'merchant_eligible')), 0) AS share,
             coalesce(sum(l.change) FILTER (WHERE l.account = 'reversals_to_allocate'), 0) AS taken_back
      FROM (SELECT l.account, app.journal_change(l.account, l.side, l.amount_xof) AS change
            FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
            WHERE j.debit_id = o.paid_by AND o.priced_at IS NOT NULL) l
    ) held
    LEFT JOIN LATERAL (
      SELECT p.id AS payout_id, p.state, l.amount_xof FROM app.payout_line l JOIN app.payout p ON p.id = l.payout_id
      WHERE l.order_id = o.id AND l.pays AND p.state IN ('submitted', 'exception', 'confirmed')
    ) sent ON true
    -- From the pickup, or from the day a dispute was found supplied as agreed when it's later (FQ125, FQ128).
    CROSS JOIN LATERAL (
      SELECT CASE WHEN o.handed_over_at IS NOT NULL THEN
               greatest(o.handed_over_at, (SELECT max(s.decided_at) FROM app.branch_case s
                                           WHERE s.order_id = o.id AND s.outcome = 'supplied_as_agreed'))
               + pg_catalog.make_interval(hours => o.share_waits_hours) END AS until
    ) waits
    LEFT JOIN LATERAL (${holds(ownHolds(tx))}) own ON held.share > 0 AND sent.payout_id IS NULL
    LEFT JOIN LATERAL (${holds(shopHolds(tx, at))}) shops ON held.share > 0 AND sent.payout_id IS NULL
    WHERE ${which}`;
};

/** What holds the sale of `o` alone, each once: a reason, since when, until when, and what it's followed in. */
const ownHolds = (tx: Tx) => tx`
  -- A buyer's dispute does while it isn't decided, or is looked at again (T42).
  SELECT 'dispute', CASE WHEN b.decided_at IS NULL THEN b.opened_at ELSE c.appealed_at END, NULL::timestamptz, c.id::text,
         c.reference
  FROM app.branch_case b JOIN app.support_case c ON c.id = b.case_id WHERE b.order_id = o.id AND ${sideHolds(tx)}
  UNION ALL
  -- Until it's settled who bears what the partner took back (slice 9).
  SELECT 'payment_reversed',
         (SELECT max(j.posted_at) FROM app.journal_entry j WHERE j.debit_id = o.paid_by AND j.kind = 'payment_taken_back'),
         NULL, c.id, c.reference
  FROM (SELECT) one LEFT JOIN LATERAL (
    SELECT c.id, c.reference FROM app.payment p JOIN app.support_case c ON c.payment_id = p.id AND c.kind = 'money_recovery'
    WHERE p.debit_id = o.paid_by ORDER BY c.opened_at DESC, c.id LIMIT 1) c ON true
  WHERE held.taken_back > 0
  UNION ALL
  -- The partner's word and ours differ, or may until its record is asked: about its payment, a refund of it, or a payout
  -- it had refused.
  SELECT 'partner_difference', min(differs.since), NULL, NULL, NULL FROM (
    SELECT coalesce(p.trouble_since, p.ask_since) FROM app.payment p
    WHERE p.order_id = o.id AND (p.trouble = 'answers_disagree' OR p.ask_since IS NOT NULL)
    UNION ALL
    SELECT coalesce(r.trouble_since, r.ask_since) FROM app.debit x JOIN app.refund r ON r.debit_id = x.id
    WHERE x.order_id = o.id AND (r.trouble = 'mismatch' OR r.ask_since IS NOT NULL)
    UNION ALL
    SELECT coalesce(p.trouble_since, p.ask_since) FROM ${paidAfterAll(tx, tx`o.id`)}
  ) differs (since) HAVING count(*) > 0
  UNION ALL
  (SELECT 'refund_open', r.owed_since, NULL, r.id, r.reference FROM app.debit x JOIN app.refund r ON r.debit_id = x.id
   WHERE x.order_id = o.id AND r.state IN ('due', 'submitted', 'exception') ORDER BY r.owed_since, r.id LIMIT 1)`;

/**
 * What holds every sale of the shop of `o`. An account is the partner's that holds the money: another's word on it, a
 * simulated one's above all, is worth nothing here (T44).
 */
const shopHolds = (tx: Tx, at: Sql) => tx`
  ${accountHold(tx, { merchant: tx`b.merchant_id`, provider: tx`d.provider`, environment: tx`d.environment` }, at)}
  UNION ALL
  SELECT 'shop_restricted', CASE WHEN v.status = 'restricted' THEN v.decided_at ELSE v.updated_at END, NULL, NULL, NULL
  FROM (SELECT) one LEFT JOIN app.verification v ON v.merchant_id = b.merchant_id
  WHERE v.status IS DISTINCT FROM 'approved'`;

/** A row of `salesMoney`, with its instants as they're read. */
export interface SaleMoney {
  readonly order_id: string;
  readonly amount_xof: number;
  readonly state: ShareState;
  readonly payable_from_us: string | null;
  readonly own_holds: readonly Hold[];
  readonly shop_holds: readonly Hold[];
}

/** The money of one sale at `now`. */
export async function saleMoney(tx: Tx, orderId: string, now: ServerNow): Promise<SaleMoney> {
  const [sale] = await tx<SaleMoney[]>`
    SELECT s.order_id, s.amount_xof, s.state, ${us(tx, tx`s.payable_from`)} AS payable_from_us, s.own_holds, s.shop_holds
    FROM (${salesMoney(tx, tx`o.id = ${orderId}`, now)}) s
  `;
  if (sale === undefined) throw new Error("shares: no such order");
  return sale;
}

/** The reasons of `holds`, each said once and always in the same order. */
export const reasonsOf = (holds: readonly Hold[]): readonly HoldReason[] =>
  REASONS.filter((reason) => holds.some((hold) => hold.reason === reason));

/** The contract's ShopShare. */
export interface Share {
  readonly amount_xof: number;
  readonly state: ShareState;
  readonly reasons: readonly HoldReason[];
  readonly payable_from?: string;
}

/** The shop's share of an order, as of `now`. */
export async function shareOf(tx: Tx, orderId: string, now: ServerNow): Promise<Share> {
  const sale = await saleMoney(tx, orderId, now);
  const { state, payable_from_us: from } = sale;
  const timeCame = from !== null && now.epochMicroseconds >= BigInt(from);
  return {
    amount_xof: sale.amount_xof,
    state,
    reasons: state === "held" ? reasonsOf([...sale.own_holds, ...(timeCame ? sale.shop_holds : [])]) : [],
    ...(state === "waiting" && from !== null ? { payable_from: instantOf(from) } : {}),
  };
}

/** What of an order says how much of its money is its shop's. */
export interface PricedOrder {
  readonly order_state: "open" | "successful" | "failed" | "cancelled";
  readonly final_price_xof: number | null;
  /** The debit that pays for it. */
  readonly paid_by: string | null;
}
/** What the partner still holds of the order's money for its shop, whatever keeps it there. */
export async function heldForShop(tx: Tx, order: PricedOrder): Promise<number> {
  const priced = order.order_state !== "open" && order.final_price_xof !== null && order.paid_by !== null;
  const held = priced ? await heldOf(tx, order.paid_by) : {};
  return (held.conditional_merchant_payable ?? 0) + (held.merchant_eligible ?? 0);
}
