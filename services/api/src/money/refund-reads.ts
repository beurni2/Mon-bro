// A refund as it's read (the contract's Refund and StudioRefund; B28, S10; spec §13, §17; T1, T9, T34, T38, T39, T41,
// T55; FQ126; docs/plans/stage-4-refunds.md sections 3 and 7). Its state is worked out at each read: one that nobody
// confirmed in twenty-four hours reads as to be verified, whatever the worker has done.

import { refundable } from "@monbro/domain/money";
import type postgres from "postgres";
import type { Actor } from "../authz/actor.ts";
import { branchOf } from "../reservations.ts";
import { operatorOf } from "../operators.ts";
import type { ServerNow } from "../time/clock.ts";
import { contractInstant, pgInstant } from "../time/instants.ts";
import { deniedUnasked, shopNamed, type PartnerStatus } from "./payments.ts";
import { paidAfterAll } from "./payouts.ts";
import {
  caseAboutForStudio,
  caseShown,
  differenceAbout,
  differenceShown,
  endedWithoutTrace,
  historyOf,
  instantOf,
  us,
  wordOf,
  type CaseAbout,
  type CaseShown,
  type Sql,
} from "./reads.ts";
import { lacksFor, lostTrace, mayBeOf, mayLeaveAgain, notHad, stillNotHad, type NextSending } from "./differences.ts";
import { canAskAbout, canMakeAgain } from "./refund-jobs.ts";
import type { RefundReason, StoredRefundState, StoredRefundTrouble } from "./refunds.ts";
import { moneyOfRefund, partOf, yourPart } from "./whose.ts";

type Tx = postgres.TransactionSql;

/** The contract's RefundState. */
export type RefundState = "due" | "in_progress" | "confirmed" | "to_verify" | "cancelled";

/** How long after it was owed a refund that isn't settled is late (FQ126). */
const SETTLED_WITHIN = "24 hours";
/** Whether `r` is still owed, or ended: the words of their indexes (0061). */
export const refundOwed = (tx: Tx) => tx`r.state IN ('due', 'submitted', 'exception')`;
export const refundEnded = (tx: Tx) => tx`r.state IN ('confirmed', 'resolved_unpaid', 'cancelled')`;
/**
 * Whether `r`, still to leave, waits for its shop's money: decided, but the shop had been paid, and that isn't all back. One
 * sent once that the partner never had waits for it again when that money didn't stay (T41): not one that its statements may
 * have, nor one that no longer leaves by itself, nor one whose buyer has all their money again.
 */
export const refundAwaits = (tx: Tx) => tx`(
  coalesce(app.debt_left(r.waits_for) > 0, false)
  AND NOT EXISTS (SELECT 1 FROM app.payment p WHERE p.debit_id = r.debit_id AND p.state = 'reversed')
  AND (r.state = 'due' OR (r.state = 'submitted' AND (r.to_send OR (${stillNotHad(tx, tx`r`)} AND ${mayLeaveAgain(
    tx,
    "refund",
    tx`r`,
    shopNamed(tx, tx`r.debit_id`),
  )})))))`;
/**
 * Whether `r` is late at `at` (T1). One that waited for its shop's money could be sent from the moment it was all back,
 * so its time runs from there.
 */
const isLate = (tx: Tx, at: string) => tx`(
  ${refundOwed(tx)} AND NOT ${refundAwaits(tx)}
  AND coalesce((SELECT s.returned_at FROM app.shop_debt s WHERE s.id = r.waits_for), r.owed_since) + ${SETTLED_WITHIN}::interval <= ${at})`;
/** The state `r` reads as at `at`: one the partner never had, that goes again or waits to, is due as before. */
export const readRefundState = (tx: Tx, at: string) => tx`(
  CASE WHEN r.state = 'exception' OR ${isLate(tx, at)} THEN 'to_verify'
       WHEN r.state = 'submitted' THEN CASE WHEN r.to_send OR ${refundAwaits(tx)} THEN 'due' ELSE 'in_progress' END
       WHEN r.state = 'resolved_unpaid' THEN 'cancelled'
       ELSE r.state END)`;
/**
 * Whether the partner has said something else of `r` since it was closed with nothing given back, which its record is still
 * to settle: the buyer may have that money, so it reads as an answer that doesn't match.
 */
const inDoubt = (tx: Tx) => tx`(r.trouble = 'refused' AND r.ask_since IS NOT NULL)`;
/** Whether someone has to look at `r` at `at` (the contract's `trouble`). */
export const refundToCheck = (tx: Tx, at: string) => tx`(r.trouble IS NOT NULL OR ${isLate(tx, at)})`;

// ---- For its buyer.

/** A refund as the payment's own read brings it, in the same statement. */
export interface BuyersRefund {
  readonly id: string;
  readonly reference: string;
  readonly amount_xof: number;
  readonly reason: RefundReason;
  readonly state: RefundState;
  readonly late: boolean;
  readonly awaits: boolean;
  readonly owed_us: string;
  readonly sent_us: string | null;
  readonly confirmed_us: string | null;
}

/** Those of a debit (a column) as JSON, the oldest first. One that another replaced isn't there: one sum is owed, once. */
export const refundsOfDebit = (tx: Tx, debit: Sql, at: string) => tx`
  SELECT coalesce(json_agg(json_build_object(
           'id', r.id, 'reference', r.reference, 'amount_xof', r.amount_xof, 'reason', r.reason,
           'state', ${readRefundState(tx, at)}, 'late', ${isLate(tx, at)}, 'awaits', ${refundAwaits(tx)},
           'owed_us', ${us(tx, tx`r.owed_since`)},
           'sent_us', ${us(tx, tx`r.first_sent_at`)}, 'confirmed_us', ${us(tx, tx`r.confirmed_at`)}
         ) ORDER BY r.created_at, r.id), '[]'::json) AS refunds
  FROM app.refund r WHERE r.debit_id = ${debit} AND r.state <> 'resolved_unpaid'`;

/** One of them (the contract's Refund): never the partner's reference or its word, nor why it's to be checked (T9). */
export const buyersRefund = (refund: BuyersRefund) => ({
  id: refund.id,
  reference: refund.reference,
  amount_xof: refund.amount_xof,
  reason: refund.reason,
  state: refund.state,
  late: refund.late,
  // That the shop's money is awaited, and nothing of what it owes (T9).
  awaiting_recovery: refund.awaits,
  owed_since: instantOf(refund.owed_us),
  ...sentAt(refund),
  ...(refund.confirmed_us === null ? {} : { confirmed_at: instantOf(refund.confirmed_us) }),
});

/** When the partner was first asked; not of one that's due, also when it never had it and it goes again. */
const sentAt = ({ state, sent_us }: { readonly state: RefundState; readonly sent_us: string | null }) =>
  sent_us === null || state === "due" ? {} : { sent_at: instantOf(sent_us) };

const SETTLED_LAST: readonly RefundState[] = ["to_verify", "due", "in_progress", "confirmed"];
/** The least settled of a payment's refunds, so a sum not sent is never said to be on its way (T34). */
export function refundStateOf(refunds: readonly Pick<BuyersRefund, "state">[]): {
  readonly refund_state?: RefundState;
} {
  const least = SETTLED_LAST.find((state) => refunds.some((refund) => refund.state === state));
  return least === undefined ? {} : { refund_state: least };
}

// ---- For finance.

/** A refund, as of a moment, with the payment it gives back from. */
interface RefundRow {
  readonly id: string;
  readonly reference: string;
  readonly payment_id: string;
  readonly payment_reference: string;
  readonly simulated: boolean;
  readonly amount_xof: number;
  readonly reason: RefundReason;
  readonly state: RefundState;
  readonly late: boolean;
  readonly awaits: boolean;
  readonly trouble: StoredRefundTrouble | "late" | null;
  readonly stored_state: StoredRefundState;
  /** Whether it's `refused` because the partner has no trace of it, or it had told us of it and has none since. */
  readonly no_trace: boolean;
  /** Whether its record at the partner is still to be asked. */
  readonly asking: boolean;
  /** Whether nothing may leave its payment now, as `mayLeave` of ./refund-word.ts says. */
  readonly doubted: boolean;
  readonly assignee_id: string | null;
  readonly assignee_name: string | null;
  readonly next_check_us: string | null;
  readonly owed_us: string;
  readonly sent_us: string | null;
  readonly confirmed_us: string | null;
  readonly provider_reference: string | null;
  readonly partner_status: PartnerStatus | null;
  readonly partner_heard_us: string | null;
  readonly partner_effective_us: string | null;
  readonly replaces: string | null;
  readonly replaced_by: string | null;
  readonly updated_us: string;
  readonly version: number;
  /** The buyer's case about that payment. */
  readonly about: CaseAbout | null;
  readonly difference: CaseShown | null;
  /** What the journal says of that payment's money. */
  readonly taken_xof: number;
  readonly fees_xof: number;
  readonly back_xof: number;
  readonly owed_xof: number;
  readonly taken_back_xof: number;
  /** All null for a debit nobody asked for. */
  readonly final_price_xof: number | null;
  readonly product_title: string | null;
  readonly quantity: number;
  readonly branch_id: string | null;
  readonly merchant_id: string;
  /** The shop it names to the partner. */
  readonly names_shop: string | null;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
}

/** The refunds `rest` selects (a fragment after `WHERE`, on `r`, with its order), as they read at `now`. */
export async function refundRows(tx: Tx, rest: Sql, now: ServerNow): Promise<RefundRow[]> {
  const at = pgInstant(now.epochMicroseconds);
  return tx<RefundRow[]>`
    SELECT r.id, r.reference, p.id AS payment_id, p.reference AS payment_reference, r.simulated,
           r.amount_xof::float8 AS amount_xof, r.reason, ${readRefundState(tx, at)} AS state,
           ${isLate(tx, at)} AS late, ${refundAwaits(tx)} AS awaits,
           CASE WHEN ${inDoubt(tx)} THEN 'mismatch' WHEN r.trouble IS NULL AND ${isLate(tx, at)} THEN 'late'
                ELSE r.trouble END AS trouble,
           r.state AS stored_state,
           (r.trouble IS NOT DISTINCT FROM 'refused' AND r.ask_since IS NULL AND ${endedWithoutTrace(tx, "refund", tx`r`)})
             OR ${lostTrace(tx, "refund", tx`r`)} AS no_trace,
           r.ask_since IS NOT NULL AS asking,
           p.state <> 'confirmed' OR first.ask_since IS NOT NULL OR ${deniedUnasked(tx)}
             OR EXISTS (SELECT 1 FROM app.refund its WHERE its.debit_id = r.debit_id
                          AND (its.trouble = 'mismatch' OR its.ask_since IS NOT NULL))
             OR (o.paid_by = d.id AND EXISTS (SELECT 1 FROM ${paidAfterAll(tx, tx`o.id`)}))
             OR EXISTS (SELECT 1 FROM app.difference f WHERE ${lacksFor(tx)})
             OR coalesce(app.debt_left(r.waits_for) > 0, false) AS doubted,
           r.assignee_id, u.display_name AS assignee_name, ${us(tx, tx`r.next_check_at`)} AS next_check_us,
           ${us(tx, tx`r.owed_since`)} AS owed_us, ${us(tx, tx`r.first_sent_at`)} AS sent_us,
           ${us(tx, tx`r.confirmed_at`)} AS confirmed_us, r.provider_reference, r.partner_status,
           ${us(tx, tx`r.partner_heard_at`)} AS partner_heard_us,
           ${us(tx, tx`r.partner_effective_at`)} AS partner_effective_us, r.replaces,
           (SELECT again.id FROM app.refund again WHERE again.replaces = r.id) AS replaced_by,
           ${us(tx, tx`r.updated_at`)} AS updated_us, r.version,
           ${caseAboutForStudio(tx, tx`p.id`)} AS about,
           ${differenceAbout(
             tx,
             tx`f.refund_id = r.id OR (r.state IN ('due', 'submitted', 'exception') AND ${lacksFor(tx)})
                OR (((r.state = 'submitted' AND r.partner_status = 'not_received') OR ${lostTrace(tx, "refund", tx`r`)})
                      AND ${mayBeOf(tx, "refund", tx`r`, shopNamed(tx, tx`r.debit_id`))})`,
           )} AS difference,
           d.taken_xof::float8 AS taken_xof, held.fees AS fees_xof, held.back AS back_xof, held.owed AS owed_xof,
           held.taken_back AS taken_back_xof, o.final_price_xof::float8 AS final_price_xof,
           accepted.title AS product_title, o.branch_id, b.merchant_id,
           COALESCE((SELECT place.quantity FROM app.participation place WHERE place.order_id = o.id), 1) AS quantity,
           ${shopNamed(tx, tx`r.debit_id`)} AS names_shop, o.branch_name, o.zone_id, o.zone_name
    FROM app.refund r
    JOIN app.debit d ON d.id = r.debit_id
    JOIN app.payment p ON p.debit_id = d.id
    JOIN app.payment first ON first.id = coalesce(p.repeats, p.id)
    LEFT JOIN app.app_user u ON u.id = r.assignee_id
    LEFT JOIN app.paid_order o ON o.id = d.order_id
    LEFT JOIN app.branch b ON b.id = o.branch_id
    LEFT JOIN app.catalog_version accepted ON accepted.entry_id = o.variant_id AND accepted.number = o.catalog_version
    CROSS JOIN LATERAL (${moneyOf(tx, tx`d.id`)}) held
    WHERE ${rest}
  `;
}

/**
 * What our journal says of a debit's money (a column): the buyer's fees in it, what went back on the partner's word,
 * what's still owed back, and what the partner took back by itself.
 */
export const moneyOf = (tx: Tx, debit: Sql) => tx`
  SELECT coalesce(sum(app.journal_change(l.account, l.side, l.amount_xof))
                  FILTER (WHERE l.account = 'buyer_fees'), 0)::float8 AS fees,
         coalesce(sum(l.amount_xof) FILTER (WHERE j.kind = 'refund_confirmed'
                                              AND l.account = 'partner_clearing'), 0)::float8 AS back,
         coalesce(sum(app.journal_change(l.account, l.side, l.amount_xof))
                  FILTER (WHERE l.account = 'buyer_refund_payable'), 0)::float8 AS owed,
         coalesce(sum(l.amount_xof) FILTER (WHERE j.kind = 'payment_taken_back'
                                              AND l.account = 'partner_clearing'), 0)::float8 AS taken_back
  FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
  WHERE j.debit_id = ${debit}`;

/** One in S10's list and under its payment (the contract's StudioRefundSummary). */
export const refundSummary = (row: RefundRow) => ({
  id: row.id,
  reference: row.reference,
  payment_id: row.payment_id,
  payment_reference: row.payment_reference,
  simulated: row.simulated,
  amount_xof: row.amount_xof,
  reason: row.reason,
  state: row.state,
  awaiting_recovery: row.awaits,
  late: row.late,
  ...(row.trouble === null ? {} : { trouble: row.trouble }),
  no_trace: row.no_trace,
  ...(row.product_title === null || row.branch_id === null
    ? {}
    : {
        product_title: row.product_title,
        quantity: row.quantity,
        branch: branchOf({ ...row, branch_id: row.branch_id }),
      }),
  ...wordOf(row),
  ...(row.assignee_id === null ? {} : { assignee: operatorOf(row.assignee_id, row.assignee_name) }),
  ...(row.next_check_us === null ? {} : { next_check_at: instantOf(row.next_check_us) }),
  owed_since: instantOf(row.owed_us),
  updated_at: instantOf(row.updated_us),
});

/** Whether one sent leaves again (T41), while the partner's last word is that it has nothing of it; undefined otherwise. */
async function nextSending(tx: Tx, { id, names_shop: merchant, doubted }: RefundRow): Promise<NextSending | undefined> {
  const its = await notHad(tx, "refund", id, merchant);
  if (its === undefined) return undefined;
  return its.over ? "none" : doubted || its.stated.length > 0 ? "kept" : "again";
}

/** One refund as finance reads it (the contract's StudioRefund): every sum is given, and none is left to work out (T38). */
export async function studioRefund(
  tx: Tx,
  refundId: string,
  viewer: Actor,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [row] = await refundRows(tx, tx`r.id = ${refundId}`, now);
  if (row === undefined) throw new Error("refund-reads: a refund went missing");
  const kept = [
    { amount: row.back_xof, state: "confirmed" as const },
    { amount: row.owed_xof, state: "due" as const },
  ];
  const canResend = canMakeAgain({ state: row.stored_state, trouble: row.trouble, doubted: row.doubted });
  const next = await nextSending(tx, row);
  return {
    ...refundSummary(row),
    currency: "XOF",
    ...(row.provider_reference === null ? {} : { provider_reference: row.provider_reference }),
    received_xof: row.taken_xof,
    fees_xof: row.fees_xof,
    ...(row.final_price_xof === null ? {} : { final_price_xof: row.final_price_xof }),
    confirmed_back_xof: row.back_xof,
    refund_owed_xof: row.owed_xof,
    taken_back_xof: row.taken_back_xof,
    still_refundable_xof: refundable({ captured: row.taken_xof - row.fees_xof, reversed: row.taken_back_xof }, kept),
    ...caseShown(row.about),
    ...differenceShown(row.difference),
    ...sentAt(row),
    ...(row.confirmed_us === null ? {} : { confirmed_at: instantOf(row.confirmed_us) }),
    history: await historyOf(tx, "refund", row.id),
    ...(row.replaces === null ? {} : { replaces: row.replaces }),
    ...(row.replaced_by === null ? {} : { replaced_by: row.replaced_by }),
    ...(next === undefined ? {} : { next_sending: next }),
    // The one next step: another is made, or this one is asked about.
    can_check: !canResend && canAskAbout({ state: row.stored_state, trouble: row.trouble, asking: row.asking }),
    can_resend: canResend,
    ...yourPart(await partOf(tx, viewer, await moneyOfRefund(tx, refundId), now)),
    version: row.version,
    server_time: contractInstant(now.epochMicroseconds),
  };
}
