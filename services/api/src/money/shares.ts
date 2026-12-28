// The shop's share of an order (the contract's ShopShare; spec §13, §16; T36, T40, T42, T43; F14; FQ125;
// docs/plans/stage-4-settlements.md section 2): what the partner holds for the shop, and everything that keeps it from
// being paid out now. It's worked out at each read, from the order, its payment, its payout and the journal; nothing
// releases it by hand. Asked in SQL, of one sale or of many, so a page, the daily preparation and a sending all hear the
// same answer.

import type postgres from "postgres";
import { sideCounts, sideHolds, sideHoldsSince } from "../side-state.ts";
import type { ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { heldOf } from "./journal.ts";
import { notCovered } from "./own-funds.ts";
import { accountHold } from "./payout-accounts.ts";
import { leftWith, paidAfterAll, payoutStateAt } from "./payouts.ts";
import { instantOf, us, type Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** How long a share waits after the handover, for the buyer to say what's wrong: a term of each order made now (FQ125). */
export const SHARE_WAITS_HOURS = 48;

/** The contract's HoldReason, in the order a page that dates none of them says them. */
const REASONS = [
  "dispute",
  "payment_reversed",
  "partner_difference",
  "loss_to_cover",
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
  /**
   * The case, the refund or the difference it's followed in; null for a doubt none was found of, for a loss that waits for
   * Mon Bro's own money, and for the whole shop's two.
   */
  readonly id: string | null;
  readonly reference: string | null;
}

/** A difference taken for settled by a correction: what then no longer holds a sale (./corrections.ts). */
export interface Corrected {
  readonly id: string;
  /** The refund or the payout it's about; whether nothing of it is in doubt then, and whether it's then confirmed. */
  readonly refund_id: string | null;
  readonly payout_id: string | null;
  readonly clears: boolean;
  readonly confirms: boolean;
}

/** What a sale's money is read as if it had been: a difference corrected, or a payout that never left with it. */
export interface AsIf {
  readonly corrected?: Corrected;
  /** The payout's id. */
  readonly neverLeft?: string;
}

/**
 * Where the money of each order that `which` chooses (a condition on `o`, of `app.paid_order`) is at `now`: one row for
 * each, whose columns are `SaleMoney`'s. To be read in parentheses, as a table.
 *
 * A sale's own reasons hold it from the start. Those of its whole shop count once its own time has come (FQ125), and are
 * said before too. Nothing is held once a payout has left with it (F14). One received that the partner has contradicted
 * since is no longer sure to be paid: it reads as on its way, as its payout reads « to be verified ».
 */
export const salesMoney = (tx: Tx, which: Sql, now: ServerNow, { corrected, neverLeft }: AsIf = {}) => {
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
                WHEN sent.payout_id IS NOT NULL THEN CASE WHEN sent.state = 'paid' THEN 'paid' ELSE 'in_payout' END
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
      SELECT p.id AS payout_id, ${payoutStateAt(tx, at)} AS state, l.amount_xof FROM ${leftWith(tx, tx`o.id`)}
        AND ${isNot(tx, tx`p.id`, neverLeft)}
    ) sent ON true
    -- From the pickup, or from the day a dispute that held it was found supplied as agreed when it's later (FQ125, FQ128,
    -- FQ145).
    CROSS JOIN LATERAL (
      SELECT CASE WHEN o.handed_over_at IS NOT NULL THEN
               greatest(o.handed_over_at, (SELECT max(s.decided_at) FROM app.branch_case s
                                           WHERE s.order_id = o.id AND s.outcome = 'supplied_as_agreed'
                                             AND ${sideCounts(tx, tx`s`)}))
               + pg_catalog.make_interval(hours => o.share_waits_hours) END AS until
    ) waits
    LEFT JOIN LATERAL (${holds(ownHolds(tx, corrected))}) own ON held.share > 0 AND sent.payout_id IS NULL
    LEFT JOIN LATERAL (${holds(shopHolds(tx, ITS_SHOP(tx), at))}) shops ON held.share > 0 AND sent.payout_id IS NULL
    WHERE ${which}`;
};

/** Whether `column` is another than `id`, when there's one. */
const isNot = (tx: Tx, column: Sql, id: string | null | undefined): Sql =>
  id == null ? tx`true` : tx`${column} <> ${id}`;

/** What holds the sale of `o` alone, each once: a reason, since when, until when, and what it's followed in. */
const ownHolds = (tx: Tx, corrected: Corrected | undefined) => {
  const but = (column: Sql, id: string | null | undefined) => isNot(tx, column, id);
  const cleared = corrected?.clears === true ? corrected : null;
  return tx`
  -- A buyer's dispute does while it isn't decided, or is looked at again (T42), but for a sale reported again (FQ145).
  SELECT 'dispute', ${sideHoldsSince(tx)}, NULL::timestamptz, c.id::text, c.reference
  FROM app.branch_case b JOIN app.support_case c ON c.id = b.case_id WHERE b.order_id = o.id AND ${sideHolds(tx)}
  UNION ALL
  -- Until it's settled who bears what the partner took back (slice 9).
  SELECT 'payment_reversed',
         (SELECT max(j.posted_at) FROM app.journal_entry j WHERE j.debit_id = o.paid_by AND j.kind = 'payment_taken_back'),
         NULL, c.id, c.reference
  FROM (SELECT) one LEFT JOIN LATERAL (
    SELECT c.id, c.reference FROM app.payment p JOIN app.support_case c ON c.payment_id = p.id AND c.kind = 'money_recovery'
      AND c.debt_id IS NULL
    WHERE p.debit_id = o.paid_by ORDER BY c.opened_at DESC, c.id LIMIT 1) c ON true
  WHERE held.taken_back > 0
  UNION ALL
  -- The partner's word and ours differ, or may until its record is asked: about its payment, a refund of it, or a payout
  -- it had refused. It's followed in the difference found, the first of them (F13).
  SELECT 'partner_difference', min(differs.since), NULL, (array_agg(differs.id ORDER BY differs.since, differs.id)
           FILTER (WHERE differs.id IS NOT NULL))[1], (array_agg(differs.reference ORDER BY differs.since, differs.id)
           FILTER (WHERE differs.id IS NOT NULL))[1]
  FROM (
    SELECT coalesce(p.trouble_since, p.ask_since), NULL, NULL FROM app.payment p
    WHERE p.order_id = o.id
      AND (p.trouble = 'answers_disagree' OR p.ask_since IS NOT NULL)
    UNION ALL
    SELECT coalesce(r.trouble_since, r.ask_since), NULL, NULL FROM app.debit x JOIN app.refund r ON r.debit_id = x.id
    WHERE x.order_id = o.id
      AND ((r.trouble = 'mismatch' AND ${but(tx`r.id`, cleared?.refund_id)}) OR r.ask_since IS NOT NULL)
    UNION ALL
    SELECT coalesce(p.trouble_since, p.ask_since), NULL, NULL FROM ${paidAfterAll(tx, tx`o.id`)}
      AND (p.ask_since IS NOT NULL OR ${but(tx`p.id`, cleared?.payout_id)})
    UNION ALL
    SELECT f.opened_at, f.id::text, f.reference FROM app.payment p JOIN app.difference f ON f.payment_id = p.id
    WHERE p.order_id = o.id AND f.settled_at IS NULL AND ${but(tx`f.id`, corrected?.id)}
    UNION ALL
    SELECT f.opened_at, f.id::text, f.reference
    FROM app.payout_line l JOIN app.difference f ON f.payout_id = l.payout_id
    WHERE l.order_id = o.id AND f.settled_at IS NULL AND ${but(tx`f.id`, corrected?.id)}
  ) differs (since, id, reference) HAVING count(*) > 0
  UNION ALL
  (SELECT 'refund_open', r.owed_since, NULL, r.id, r.reference FROM app.debit x JOIN app.refund r ON r.debit_id = x.id
   WHERE x.order_id = o.id AND r.state IN ('due', 'submitted', 'exception')
     AND ${but(tx`r.id`, corrected?.confirms === true ? corrected.refund_id : null)}
   ORDER BY r.owed_since, r.id LIMIT 1)
  UNION ALL
  -- Mon Bro bears a loss of this very payment: its money has left the partner, and paying the shop from what's there would
  -- use another buyer's, until Mon Bro has put as much back (T38; FQ128, FQ149).
  SELECT 'loss_to_cover', min(j.posted_at), NULL, NULL, NULL FROM app.journal_entry j
  WHERE j.debit_id = o.paid_by AND j.kind IN ('taken_back_lost', 'money_out_lost') AND ${notCovered(tx, tx`j`)}
  HAVING count(*) > 0`;
};

/** A shop at one of its branches, and the partner that holds the money of its sales. */
type ShopAt = Readonly<Record<"merchant" | "branch" | "provider" | "environment", Sql>>;
/** The shop of the order `o`, and the partner of the debit `d` that paid for it. */
const ITS_SHOP = (tx: Tx): ShopAt => ({
  merchant: tx`b.merchant_id`,
  branch: tx`b.id`,
  provider: tx`d.provider`,
  environment: tx`d.environment`,
});
/**
 * What holds every sale of a branch, in the five columns of a hold. An account is the partner's that holds the money:
 * another's word on it, a simulated one's above all, is worth nothing here (T44). A shop is held while Studio hasn't
 * approved it or has restricted it (S03), and a branch while it's suspended (S14), alone or with its shop: since the last
 * of its features was switched off (T42), as the switches now off say it.
 */
export const shopHolds = (tx: Tx, of: ShopAt, at: Sql) => tx`
  ${accountHold(tx, of, at)}
  UNION ALL
  SELECT 'shop_restricted', min(its.since), NULL, NULL, NULL FROM (
    SELECT CASE WHEN v.status = 'restricted' THEN v.decided_at ELSE v.updated_at END
    FROM (SELECT) one LEFT JOIN app.verification v ON v.merchant_id = ${of.merchant}
    WHERE v.status IS DISTINCT FROM 'approved'
    UNION ALL
    SELECT max(off.since) FROM (
      SELECT min(s.changed_at) FROM app.feature_switch s
      WHERE NOT s.enabled AND (s.merchant_id = ${of.merchant} OR s.branch_id = ${of.branch}) GROUP BY s.key) off (since)
    HAVING app.branch_suspended(${of.branch})
  ) its (since) HAVING count(*) > 0`;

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

/** The same with one more. */
export const withReason = (reasons: readonly HoldReason[], more: HoldReason): readonly HoldReason[] =>
  REASONS.filter((reason) => reason === more || reasons.includes(reason));

/**
 * Why, for whoever isn't finance or administration, its shop and support: what Mon Bro has still to put at the partner is
 * between the two of them, so it's said as anything else they have to settle about that sale (T9, FQ127).
 */
export const saidToOthers = (reasons: readonly HoldReason[]): readonly HoldReason[] => [
  ...new Set(reasons.map((reason) => (reason === "loss_to_cover" ? "partner_difference" : reason))),
];

/** What keeps here a payout sent that never left. */
export interface Kept {
  /**
   * Whether each of its sales may be paid today, as it could when an operator sent it (T42). One that isn't is held, or
   * waits its hours again since a dispute about it was decided (FQ125, FQ128).
   */
  readonly payable: boolean;
  /** What holds its sales, or its shop, each once: the oldest first. */
  readonly holds: readonly Hold[];
  /** Whether it never leaves again: its shop is paid on another account now. */
  readonly forGood: boolean;
}
/** The same, as of `now`: nothing did when an operator sent it (F14). */
export async function whatKeeps(tx: Tx, payoutId: string, now: ServerNow): Promise<Kept> {
  // An array: its sales are chosen first, since working out the money of each costs far more.
  const itsSales = tx`o.id = ANY (ARRAY(SELECT l.order_id FROM app.payout_line l WHERE l.payout_id = ${payoutId}))`;
  const sales = await tx<Pick<SaleMoney, "own_holds" | "shop_holds">[]>`
    SELECT s.own_holds, s.shop_holds FROM (${salesMoney(tx, itsSales, now, { neverLeft: payoutId })}) s
    WHERE s.state <> 'payable'
  `;
  const moved = await tx`
    SELECT 1 FROM app.payout p JOIN app.payout_account a ON a.id = p.account_id
    WHERE p.id = ${payoutId} AND a.replaced_at IS NOT NULL
  `;
  return {
    payable: sales.length === 0,
    holds: eachOnce(sales.flatMap(({ own_holds: own, shop_holds: shops }) => [...own, ...shops])),
    forGood: moved.length > 0,
  };
}
/** Whether nothing does. */
export const nothingKeeps = ({ payable, forGood }: Kept): boolean => payable && !forGood;

/** Holds, the oldest first: of those followed in one record, or that hold a whole shop, the first. */
export function eachOnce(holds: readonly Hold[]): readonly Hold[] {
  const sorted = [...holds].sort((a, b) => Number(BigInt(a.since_us) - BigInt(b.since_us)));
  return sorted.filter(
    (hold, index) => sorted.findIndex(({ reason, id }) => reason === hold.reason && id === hold.id) === index,
  );
}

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
