// What a case about a shop is at, asked in SQL: of its shop's side, `b`, or of the case, `c` (docs/plans/stage-4-disputes.md;
// T9, T42; FQ128). The money's reads ask it too, so it's apart from ./shop-side.ts, which reads the money's.

import type postgres from "postgres";

type Tx = postgres.TransactionSql;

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
/** Whether `b` holds its sale's money: a customer's report not decided, or looked at again (T42; FQ128). */
export const sideHolds = (tx: Tx) => tx`(b.kind = 'dispute' AND b.state IN ('open', 'in_review'))`;

/** Whether the shop's appeal on the case `c` waits for its answer: Studio's to know, never the buyer's (T9). */
export const shopAppeals = (tx: Tx) =>
  tx`EXISTS (SELECT 1 FROM app.branch_case s WHERE s.case_id = c.id AND s.state = 'appealed')`;
