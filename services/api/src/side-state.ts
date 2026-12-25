// What a case about a shop is at, asked in SQL: of its shop's side, `b`, or of the case, `c` (docs/plans/stage-4-disputes.md;
// T9, T42; FQ128). The money's reads ask it too, so it's apart from ./shop-side.ts, which reads the money's.

import type postgres from "postgres";

type Tx = postgres.TransactionSql;

/** Whether a question waits for the shop's answer on `b`, a side as it's stored (./shop-side.ts `waitsForShop`). */
export const sideWaits = (tx: Tx) => tx`(
  b.state <> 'resolved' AND b.asked_at IS NOT NULL AND b.answered_at IS NULL
  AND (b.decided_at IS NULL OR b.asked_at > b.decided_at))`;
/** Whether `b` holds its sale's money: a customer's report not decided, or looked at again (T42; FQ128). */
export const sideHolds = (tx: Tx) => tx`(b.kind = 'dispute' AND b.state IN ('open', 'in_review'))`;

/** Whether the shop's appeal on the case `c` waits for its answer: Studio's to know, never the buyer's (T9). */
export const shopAppeals = (tx: Tx) =>
  tx`EXISTS (SELECT 1 FROM app.branch_case s WHERE s.case_id = c.id AND s.state = 'appealed')`;
