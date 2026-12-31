// A payout as finance reads it, and the sales not payable yet (the contract's StudioPayout, StudioHeldSale and
// StudioBranchMoney; S11; spec §16, §19; T1, T9, T13, T34, T38, T42, T55; F14; FQ124, FQ126;
// docs/plans/stage-4-settlements.md sections 2, 3 and 7). Everything is worked out at each read: one that's being
// prepared pays those of its sales that are payable now, and one nobody confirmed in twenty-four hours reads as to be
// verified, whatever the worker has done.

import type postgres from "postgres";
import type { Actor } from "../authz/actor.ts";
import { branchOf } from "../reservations.ts";
import type { ServerNow } from "../time/clock.ts";
import { contractInstant, pgInstant } from "../time/instants.ts";
import { lostTrace, notHad, type NextSending } from "./differences.ts";
import type { PartnerStatus } from "./payments.ts";
import type { Holder } from "./payout-accounts.ts";
import { payoutStateAt, type PayoutState, type StoredPayoutTrouble } from "./payouts.ts";
import {
  caseAboutPayout,
  caseShown,
  differenceAbout,
  differenceShown,
  endedWithoutTrace,
  historyOf,
  instantOf,
  us,
  wordOf,
  type CaseShown,
  type Sql,
} from "./reads.ts";
import { eachOnce, nothingKeeps, salesMoney, whatKeeps, type Hold } from "./shares.ts";
import { moneyOfPayout, partOf, yourPart } from "./whose.ts";

type Tx = postgres.TransactionSql;

/** Whether something is still to be settled about `p`, which an operator sent: what its index holds. */
const unsettled = (tx: Tx) =>
  tx`(p.state IN ('submitted', 'exception') OR p.trouble IS NOT NULL OR p.ask_since IS NOT NULL)`;

/** The sales of `p`, still being prepared, that can be paid now. */
const payableNow = (tx: Tx, now: ServerNow) => tx`
  SELECT s.order_id, s.amount_xof
  FROM (${salesMoney(
    tx,
    tx`o.id = ANY (ARRAY(SELECT l.order_id FROM app.payout_line l WHERE l.payout_id = p.id AND p.state = 'preparing'))`,
    now,
  )}) s
  WHERE s.state = 'payable'`;

/**
 * Whether the partner refused `r` for a reason only it knows: not because of the account, which the shop then gives again
 * (FQ129), nor was it closed without a trace.
 */
const refusedUnexplained = (tx: Tx) => tx`(r.refusal = 'other' AND NOT ${endedWithoutTrace(tx, "payout", tx`r`)})`;

/** How many payouts with the sale `order` (a column) the partner refused so. */
const refusals = (tx: Tx, order: Sql) => tx`(
  SELECT count(*)::int4 FROM app.payout_line was JOIN app.payout r ON r.id = was.payout_id
  WHERE was.order_id = ${order} AND ${refusedUnexplained(tx)})`;

/** Of those with the sale of these it refused the most, the one it refused last: the one to ask it about. */
async function lastRefused(
  tx: Tx,
  sales: readonly PaidSale[],
): Promise<{ readonly id: string; readonly reference: string } | undefined> {
  const [last] = await tx<{ id: string; reference: string }[]>`
    SELECT r.id, r.reference FROM app.payout_line was JOIN app.payout r ON r.id = was.payout_id
    WHERE was.order_id = ANY (${sales.map(({ order_id: id }) => id)}) AND ${refusedUnexplained(tx)}
    ORDER BY count(*) OVER (PARTITION BY was.order_id) DESC, r.settled_at DESC, r.id COLLATE "C" LIMIT 1
  `;
  return last;
}

/**
 * Whether `p` is listed: one with nothing left to pay isn't, until the next preparation (T55). `states`, only those; what
 * is named again is what its index holds.
 */
const isListed = (tx: Tx, states: readonly PayoutState[] | undefined, now: ServerNow) => tx`(
  p.state <> 'dropped' AND (p.state <> 'preparing' OR EXISTS (${payableNow(tx, now)}))
  AND ${states === undefined ? tx`true` : tx`${payoutStateAt(tx, pgInstant(now.epochMicroseconds))} = ANY (${[...states]})`}
  AND ${
    states?.every((state) => state !== "paid" && state !== "refused") === true
      ? tx`(p.state = 'preparing' OR ${unsettled(tx)})`
      : tx`true`
  })`;

/** One of the sales a payout pays. */
export interface PaidSale {
  readonly order_id: string;
  readonly reference: string;
  readonly payment_id: string;
  readonly product_title: string;
  /** How many pieces its buyer took (ADR-095). */
  readonly quantity: number;
  readonly amount_xof: number;
  readonly collected_us: string;
}
/** A payout, as of a moment, with what it pays, or would pay now. */
export interface PayoutRow {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly state: PayoutState;
  readonly trouble: StoredPayoutTrouble | null;
  readonly refusal: "account" | "other" | null;
  /** Whether it's over because the partner has no trace of it, or it had told us of it and has none since. */
  readonly no_trace: boolean;
  /** While it's prepared, how often the partner refused one of its sales for a reason only it knows, the most of them all;
   * null afterwards. */
  readonly refused_before: number | null;
  readonly asks: boolean;
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly amount_xof: number;
  readonly sales: number;
  /** The first handed over first. Asked for one page, or for a sending; empty in a list. */
  readonly lines: readonly PaidSale[];
  readonly account_id: string;
  readonly network: string;
  readonly number_suffix: string;
  readonly holder: Holder;
  readonly verified_us: string;
  readonly prepared_us: string;
  readonly sent_us: string | null;
  readonly paid_us: string | null;
  readonly provider_reference: string | null;
  readonly partner_status: PartnerStatus | null;
  readonly partner_heard_us: string | null;
  readonly partner_effective_us: string | null;
}

/**
 * The payouts `rest` selects (a fragment after `WHERE`, on `p`, with its order), as they read at `now`, in one statement:
 * so what an operator previews is what they're shown. One with nothing to pay isn't there.
 */
export async function payoutRows(tx: Tx, rest: Sql, now: ServerNow, whole: boolean): Promise<PayoutRow[]> {
  const state = payoutStateAt(tx, pgInstant(now.epochMicroseconds));
  return tx<PayoutRow[]>`
    SELECT p.id, p.reference, p.simulated, ${state} AS state, p.trouble, p.refusal,
           (${state} = 'refused' AND ${endedWithoutTrace(tx, "payout", tx`p`)})
             OR ${lostTrace(tx, "payout", tx`p`)} AS no_trace,
           CASE WHEN p.state = 'preparing' THEN pays.refused END AS refused_before,
           p.sent_at IS NOT NULL AND ${unsettled(tx)} AS asks, p.branch_id, p.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name,
           pays.amount_xof, pays.sales, pays.lines, a.id AS account_id, a.network, a.number_suffix, a.holder,
           ${us(tx, tx`a.settled_at`)} AS verified_us, ${us(tx, tx`p.created_at`)} AS prepared_us,
           ${us(tx, tx`p.approved_at`)} AS sent_us, ${us(tx, tx`p.confirmed_at`)} AS paid_us, p.provider_reference,
           p.partner_status, ${us(tx, tx`p.partner_heard_at`)} AS partner_heard_us,
           ${us(tx, tx`p.partner_effective_at`)} AS partner_effective_us
    FROM app.payout p
    JOIN app.branch b ON b.id = p.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    -- The account it was sent on, or the one that stands: a sale is payable only with one.
    JOIN app.payout_account a ON a.id = coalesce(p.account_id, (
      SELECT s.id FROM app.payout_account s WHERE s.merchant_id = p.merchant_id AND s.replaced_at IS NULL))
    CROSS JOIN LATERAL (
      -- Read once: worked out again for each of its two hundred orders, they'd take seconds.
      WITH paid AS MATERIALIZED (
        SELECT l.order_id, l.amount_xof FROM app.payout_line l WHERE l.payout_id = p.id AND p.state <> 'preparing'
        UNION ALL ${payableNow(tx, now)}
      )
      SELECT count(*)::int4 AS sales, sum(l.amount_xof)::float8 AS amount_xof,
             max(CASE WHEN p.state = 'preparing' THEN ${refusals(tx, tx`l.order_id`)} END) AS refused,
             ${
               whole
                 ? tx`coalesce(json_agg(json_build_object(
                        'order_id', o.id, 'reference', o.reference, 'amount_xof', l.amount_xof,
                        'collected_us', ${us(tx, tx`o.handed_over_at`)}, 'product_title', accepted.title,
                        'quantity', COALESCE((SELECT r.quantity FROM app.participation r WHERE r.order_id = o.id), 1),
                        'payment_id', (SELECT y.id FROM app.payment y WHERE y.debit_id = o.paid_by)
                      ) ORDER BY o.handed_over_at, o.id COLLATE "C"), '[]'::json)`
                 : tx`'[]'::json`
             } AS lines
      FROM paid l
      JOIN app.paid_order o ON o.id = l.order_id
      JOIN app.catalog_version accepted ON accepted.entry_id = o.variant_id AND accepted.number = o.catalog_version
    ) pays
    WHERE pays.sales > 0 AND ${rest}
  `;
}

/** A row's place in a list: its instant and its id, so one that moves meanwhile makes no other be skipped. */
export interface Place {
  readonly since: bigint;
  readonly id: string;
}
const CURSOR = /^(\d{1,17})\.([A-Za-z0-9_-]{1,64})$/u;
export const placeOf = (cursor: string): Place | undefined => {
  const [, micros, id] = CURSOR.exec(cursor) ?? [];
  return micros === undefined || id === undefined ? undefined : { since: BigInt(micros), id };
};

/** The payouts in a list, the last prepared first, then id: after `after`'s place, `limit` at most. */
export const payoutPage = (
  tx: Tx,
  of: {
    readonly branchId: string | undefined;
    readonly states: readonly PayoutState[] | undefined;
    readonly after: Place | undefined;
    readonly limit: number;
  },
  now: ServerNow,
): Promise<PayoutRow[]> =>
  payoutRows(
    tx,
    // An array: chosen first, then read by their ids.
    tx`p.id = ANY (ARRAY(
         SELECT p.id FROM app.payout p
         WHERE ${isListed(tx, of.states, now)}
           AND ${of.branchId === undefined ? tx`true` : tx`p.branch_id = ${of.branchId}`}
           AND ${
             of.after === undefined
               ? tx`true`
               : tx`(p.created_at < ${pgInstant(of.after.since)}
                     OR (p.created_at = ${pgInstant(of.after.since)} AND p.id COLLATE "C" > ${of.after.id}))`
           }
         ORDER BY p.created_at DESC, p.id COLLATE "C" LIMIT ${of.limit}))
       ORDER BY p.created_at DESC, p.id COLLATE "C"`,
    now,
    false,
  );

/** One in S11's list, in a preview and in a sending (the contract's StudioPayoutSummary). */
export const payoutSummary = (row: PayoutRow) => ({
  id: row.id,
  reference: row.reference,
  simulated: row.simulated,
  state: row.state,
  branch: branchOf(row),
  amount_xof: row.amount_xof,
  // None is taken out before the partner's contract sets one (spec §40; FQ21).
  fees_xof: 0,
  sales: row.sales,
  network: row.network,
  number_suffix: row.number_suffix,
  holder: row.holder,
  account_verified_at: instantOf(row.verified_us),
  ...(row.state === "to_verify" ? { trouble: row.trouble ?? "no_answer" } : {}),
  ...(row.state === "refused" && row.refusal !== null ? { refusal: row.refusal } : {}),
  no_trace: row.no_trace,
  ...(row.refused_before === null ? {} : { refused_before: row.refused_before }),
  prepared_at: instantOf(row.prepared_us),
  ...(row.sent_us === null ? {} : { sent_at: instantOf(row.sent_us) }),
  ...(row.state === "paid" && row.paid_us !== null ? { paid_at: instantOf(row.paid_us) } : {}),
  ...wordOf(row),
});

/**
 * Whether one sent leaves again (T41), while the partner's last word is that it has nothing of it, and what keeps it here
 * (T42): what holds its sales or its shop, and a difference with the partner that may be it, which keeps it from being
 * closed too.
 */
async function nextSending(
  tx: Tx,
  { id, merchant_id: merchant }: PayoutRow,
  now: ServerNow,
): Promise<{ readonly next?: NextSending; readonly keptBy: readonly Hold[] }> {
  const its = await notHad(tx, "payout", id, merchant);
  if (its === undefined) return { keptBy: [] };
  const kept = await whatKeeps(tx, id, now);
  const stated = its.stated.map((found) => ({ reason: "partner_difference" as const, until_us: null, ...found }));
  if (its.over || kept.forGood) return { next: "none", keptBy: stated };
  const next = nothingKeeps(kept) && stated.length === 0 ? "again" : "kept";
  return { next, keptBy: eachOnce([...stated, ...kept.holds]) };
}

/** One payout as finance reads it (the contract's StudioPayout); undefined when there's none to read. */
export async function studioPayout(
  tx: Tx,
  payoutId: string,
  viewer: Actor,
  now: ServerNow,
): Promise<Record<string, unknown> | undefined> {
  const [row] = await payoutRows(tx, tx`p.id = ${payoutId}`, now, true);
  if (row === undefined) return undefined;
  const [its] = await tx<{ about: CaseShown | null; difference: CaseShown | null }[]>`
    SELECT ${caseAboutPayout(tx, tx`${row.id}`)} AS about,
           ${differenceAbout(tx, tx`f.payout_id = ${row.id}`)} AS difference
  `;
  const { next, keptBy } = await nextSending(tx, row, now);
  const refused = (row.refused_before ?? 0) === 0 ? undefined : await lastRefused(tx, row.lines);
  return {
    ...payoutSummary(row),
    ...(refused === undefined ? {} : { last_refused: refused }),
    currency: "XOF",
    ...(row.provider_reference === null ? {} : { provider_reference: row.provider_reference }),
    lines: row.lines.map((line) => ({
      sale_id: line.order_id,
      reference: line.reference,
      payment_id: line.payment_id,
      product_title: line.product_title,
      quantity: line.quantity,
      amount_xof: line.amount_xof,
      collected_at: instantOf(line.collected_us),
    })),
    branch_money: await branchMoney(tx, row.branch_id, row, now),
    ...caseShown(its?.about ?? null),
    ...differenceShown(its?.difference ?? null),
    history: await historyOf(tx, "payout", row.id),
    can_send: row.state === "preparing",
    ...(next === undefined ? {} : { next_sending: next }),
    kept_by: keptBy.map(holdShown),
    can_check: row.asks,
    ...yourPart(await partOf(tx, viewer, await moneyOfPayout(tx, payoutId), now)),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** How many payouts wait to be sent, and how many to be checked (S01 / « Finances »). */
export async function payoutsWaiting(
  tx: Tx,
  now: ServerNow,
): Promise<{ readonly payouts_to_send: number; readonly payouts_to_check: number }> {
  const [counted] = await tx<{ payouts_to_send: number; payouts_to_check: number }[]>`
    SELECT count(*) FILTER (WHERE p.state = 'preparing')::int4 AS payouts_to_send,
           count(*) FILTER (WHERE p.state <> 'preparing')::int4 AS payouts_to_check
    FROM app.payout p WHERE ${isListed(tx, ["preparing", "to_verify"], now)}
  `;
  return counted ?? { payouts_to_send: 0, payouts_to_check: 0 };
}

// ---- The branch's money, and its sales not payable yet.

/**
 * Whether `o`, of all the shops or of one branch, has its final price and no payout that reads paid has its share: what's
 * still at the partner for a shop. They're chosen first, since working out a sale's money costs far more than choosing it.
 */
const stillThere = (tx: Tx, now: ServerNow, branchId?: string) => tx`o.id = ANY (ARRAY(
  SELECT x.id FROM app.paid_order x
  WHERE x.priced_at IS NOT NULL AND ${branchId === undefined ? tx`true` : tx`x.branch_id = ${branchId}`}
    AND NOT EXISTS (
      SELECT 1 FROM app.payout_line l JOIN app.payout p ON p.id = l.payout_id
      WHERE l.order_id = x.id AND l.pays AND ${payoutStateAt(tx, pgInstant(now.epochMicroseconds))} = 'paid')))`;
/** What's there now of a sale `each`: what the partner took back no longer is, whoever bears it. A payout that left takes its whole sum. */
const thereNow = (tx: Tx) =>
  tx`CASE WHEN each.state = 'held' THEN greatest(each.amount_xof - each.taken_back_xof, 0) ELSE each.amount_xof END`;

export type BranchMoney = Readonly<
  { simulated: boolean } & Record<
    "at_partner_xof" | "ready_xof" | "on_its_way_xof" | "waiting_xof" | "blocked_xof",
    number
  >
>;
/** Whether money is made up (T44): the partner of this environment's, or a payout's. */
type MadeUp = { readonly simulated: boolean } | undefined;
/**
 * What the partner holds for a branch now, in one row whose columns are `BranchMoney`'s: each sale in one sum, and all of
 * them in the first. Whether it's made up is its own payments' word, and `like`'s for a branch that has none.
 */
export const branchSums = (tx: Tx, branchId: string, like: MadeUp, now: ServerNow) => tx`
    SELECT coalesce(sum(s.there) FILTER (WHERE s.state IN ('payable', 'in_payout', 'waiting', 'held')), 0)::float8 AS at_partner_xof,
           coalesce(sum(s.there) FILTER (WHERE s.state = 'payable'), 0)::float8 AS ready_xof,
           coalesce(sum(s.there) FILTER (WHERE s.state = 'in_payout'), 0)::float8 AS on_its_way_xof,
           coalesce(sum(s.there) FILTER (WHERE s.state = 'waiting'), 0)::float8 AS waiting_xof,
           coalesce(sum(s.there) FILTER (WHERE s.state = 'held'), 0)::float8 AS blocked_xof,
           coalesce((SELECT bool_or(d.simulated) FROM app.paid_order o JOIN app.debit d ON d.order_id = o.id
                     WHERE o.branch_id = ${branchId}), ${like?.simulated ?? false}) AS simulated
    FROM (SELECT each.state, ${thereNow(tx)} AS there
          FROM (${salesMoney(tx, stillThere(tx, now, branchId), now)}) each) s`;
/** The same (the contract's StudioBranchMoney). */
export async function branchMoney(tx: Tx, branchId: string, like: MadeUp, now: ServerNow): Promise<BranchMoney> {
  const [sums] = await tx<BranchMoney[]>`${branchSums(tx, branchId, like, now)}`;
  if (sums === undefined) throw new Error("payout-reads: a sum without a row");
  return sums;
}

/** A sale not payable yet, as of a moment. */
export interface HeldSaleRow {
  readonly order_id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly payment_id: string;
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly product_title: string;
  readonly quantity: number;
  readonly amount_xof: number;
  /** What's left of it at the partner. */
  readonly there_xof: number;
  readonly state: "waiting" | "held";
  readonly since_us: string;
  readonly collected_us: string | null;
  readonly payable_from_us: string | null;
  readonly own_holds: readonly Hold[];
  readonly shop_holds: readonly Hold[];
}

/**
 * Those of a branch, or of all, the oldest `since` first, then id: after `after`'s place, `limit` at most. `there`, only
 * those the partner still has something of.
 */
export async function heldSaleRows(
  tx: Tx,
  of: {
    readonly branchId: string | undefined;
    readonly state: "waiting" | "held" | undefined;
    readonly there?: true;
    readonly after: Place | undefined;
    readonly limit: number;
  },
  now: ServerNow,
): Promise<HeldSaleRow[]> {
  return tx<HeldSaleRow[]>`
    -- Read once, whatever its orders are.
    WITH sale AS MATERIALIZED (
      SELECT each.*, ${thereNow(tx)}::float8 AS there_xof,
             CASE WHEN each.state = 'held' THEN each.held_since ELSE each.priced_at END AS since
      FROM (${salesMoney(tx, stillThere(tx, now, of.branchId), now)}) each
      WHERE each.state = ANY (${of.state === undefined ? ["waiting", "held"] : [of.state]})
    )
    SELECT s.order_id, s.reference, s.simulated, y.id AS payment_id, o.branch_id, s.merchant_id, o.branch_name,
           o.zone_id, o.zone_name, accepted.title AS product_title,
           COALESCE((SELECT r.quantity FROM app.participation r WHERE r.order_id = o.id), 1) AS quantity,
           s.amount_xof, s.there_xof, s.state,
           ${us(tx, tx`s.since`)} AS since_us,
           ${us(tx, tx`s.handed_over_at`)} AS collected_us, ${us(tx, tx`s.payable_from`)} AS payable_from_us, s.own_holds,
           s.shop_holds
    FROM sale s
    JOIN app.paid_order o ON o.id = s.order_id
    JOIN app.payment y ON y.debit_id = o.paid_by
    JOIN app.catalog_version accepted ON accepted.entry_id = o.variant_id AND accepted.number = o.catalog_version
    WHERE ${of.there === true ? tx`s.there_xof > 0` : tx`true`} AND ${
      of.after === undefined
        ? tx`true`
        : tx`(s.since, s.order_id COLLATE "C") > (${pgInstant(of.after.since)}, ${of.after.id})`
    }
    ORDER BY s.since, s.order_id COLLATE "C" LIMIT ${of.limit}
  `;
}

/** How many payouts are to be sent, and how many sales are held, of all the shops (spec §33): what the two lists show. */
export const payoutsToSend = (tx: Tx, now: ServerNow) =>
  tx`(SELECT count(*) FROM app.payout p WHERE ${isListed(tx, ["preparing"], now)})::int4`;
export const salesHeld = (tx: Tx, now: ServerNow) =>
  tx`(SELECT count(*) FROM (${salesMoney(tx, stillThere(tx, now), now)}) each WHERE each.state = 'held')::int4`;

/** The contract's StudioHold: a reason, and where it's followed. */
const holdShown = (hold: Hold) => ({
  reason: hold.reason,
  since: instantOf(hold.since_us),
  ...(hold.until_us === null ? {} : { until: instantOf(hold.until_us) }),
  ...(hold.id === null || hold.reference === null ? {} : { followed_in: { id: hold.id, reference: hold.reference } }),
});

/** The contract's StudioHeldSale, with every reason. */
export const heldSale = (row: HeldSaleRow) => ({
  sale_id: row.order_id,
  reference: row.reference,
  simulated: row.simulated,
  payment_id: row.payment_id,
  branch: branchOf(row),
  product_title: row.product_title,
  quantity: row.quantity,
  amount_xof: row.amount_xof,
  state: row.state,
  since: instantOf(row.since_us),
  ...(row.collected_us === null ? {} : { collected_at: instantOf(row.collected_us) }),
  ...(row.payable_from_us === null ? {} : { payable_from: instantOf(row.payable_from_us) }),
  holds: [...row.own_holds, ...row.shop_holds]
    .sort((a, b) => Number(BigInt(a.since_us) - BigInt(b.since_us)))
    .map(holdShown),
});
