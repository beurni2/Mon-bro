// What a case about a shop is at, asked in SQL: of its shop's side, `b`, or of the case, `c` (docs/plans/stage-4-disputes.md,
// docs/plans/stage-4-reported-again.md; T9, T42; FQ128, FQ145). The money's reads ask it too, so it's apart from
// ./shop-side.ts, which reads the money's.

import type postgres from "postgres";

type Tx = postgres.TransactionSql;
type Sql = postgres.PendingQuery<postgres.Row[]>;

/**
 * Whether `b` goes on after its decision (FQ128): its shop still owes what it was paid for the sale, and the case that
 * follows that hasn't ended. Once it has, nobody at Studio would read what's written there.
 */
export const sideOwes = (tx: Tx) =>
  tx`EXISTS (SELECT 1 FROM app.shop_debt s JOIN app.support_case its ON its.debt_id = s.id AND its.state <> 'resolved'
             WHERE s.decided_case_id = b.case_id AND app.debt_left(s.id) > 0)`;
/**
 * Whether a question waits for the shop's answer on `b`, a side as it's stored (./shop-side.ts `waitsForShop`): one asked
 * after its decision too, while the shop owes.
 */
export const sideWaits = (tx: Tx) => tx`(
  (b.state <> 'resolved' OR ${sideOwes(tx)}) AND b.asked_at IS NOT NULL AND b.answered_at IS NULL
  AND (b.decided_at IS NULL OR b.asked_at > b.decided_at))`;
/**
 * When the sale's product was found supplied as agreed, for a side `b` that comes after that: the first such decision, about
 * a report made since the pickup, when `b` was reported later, or before the pickup, and is contested since. Null for any
 * other side, that decision's own among them.
 */
const foundBefore = (tx: Tx, b: Sql) => tx`(
  SELECT min(found.decided_at) FROM app.branch_case found JOIN app.paid_order its ON its.id = found.order_id
  WHERE found.order_id = ${b}.order_id AND found.id <> ${b}.id AND found.outcome = 'supplied_as_agreed'
    AND found.opened_at >= its.handed_over_at
    AND (found.decided_at <= ${b}.opened_at OR ${b}.opened_at < its.handed_over_at))`;
/**
 * Whether `b` comes after that: it's read and decided as any other, and holds none of the sale's money by itself. That
 * decision's own appeal alone does (FQ145).
 */
export const comesAgain = (tx: Tx, b: Sql = tx`b`) => tx`(${foundBefore(tx, b)} IS NOT NULL)`;
/**
 * Whether the customer's report `b` counts for its sale's money: one that comes again does once its shop is asked about it
 * since, or while a decision to give that money back waits there for the partner's word.
 */
export const sideCounts = (tx: Tx, b: Sql = tx`b`) => tx`(
  coalesce(${b}.asked_at >= ${foundBefore(tx, b)}, NOT ${comesAgain(tx, b)})
  OR EXISTS (SELECT 1 FROM app.waiting_decision w WHERE w.case_id = ${b}.case_id AND w.applied_at IS NULL))`;
/** Whether `b` holds its sale's money: a customer's report that counts, not decided, or looked at again (T42; FQ128, FQ145). */
export const sideHolds = (tx: Tx, b: Sql = tx`b`) =>
  tx`(${b}.kind = 'dispute' AND ${b}.state IN ('open', 'in_review') AND ${sideCounts(tx, b)})`;
/** Since when: the report, or its buyer's appeal on the case `c`; for one that comes again, that first question or decision. */
export const sideHoldsSince = (tx: Tx) => tx`greatest(
  CASE WHEN b.decided_at IS NULL THEN b.opened_at ELSE c.appealed_at END,
  (SELECT min(since.at) FROM (
     SELECT asked.at FROM app.branch_case_event asked WHERE asked.branch_case_id = b.id AND asked.kind = 'question'
     UNION ALL SELECT w.decided_at FROM app.waiting_decision w WHERE w.case_id = b.case_id AND w.applied_at IS NULL) since
   WHERE since.at >= ${foundBefore(tx, tx`b`)}))`;

/**
 * Whether there's nothing to decide in the case `c` of a purchase nobody collected (FQ135): it was handed over, or its money
 * goes back, and the case is about to end; or its buyer's own case about that sale goes on, and that one decides.
 */
export const decidedElsewhere = (tx: Tx) =>
  tx`(c.kind = 'purchase_not_collected' AND NOT EXISTS (
        SELECT 1 FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id
        WHERE p.id = c.payment_id AND o.state = 'successful' AND o.handed_over_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM app.branch_case b WHERE b.order_id = o.id AND ${sideHolds(tx)})))`;

/** Whether the shop's appeal on the case `c` waits for its answer: Studio's to know, never the buyer's (T9). */
export const shopAppeals = (tx: Tx) =>
  tx`EXISTS (SELECT 1 FROM app.branch_case s WHERE s.case_id = c.id AND s.state = 'appealed')`;
