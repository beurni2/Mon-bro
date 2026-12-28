// The money of a case about a payment (B28, B30, S07; spec §17, §19; T1, T9, T34, T38, T42; FQ128;
// docs/plans/stage-4-disputes.md): the payment as its buyer's case names it, and « L'argent de ce dossier » for Studio.
// By our references alone, on both sides: the partner's are on the payment's own page, finance's and administration's.

import type postgres from "postgres";
import type { Deps } from "../deps.ts";
import { branchOf } from "../reservations.ts";
import type { Bearer, CaseDecision } from "../shop-side.ts";
import { sideCounts } from "../side-state.ts";
import type { ServerNow } from "../time/clock.ts";
import { paymentRows, problemsOf, studioOrder, type PaymentProblem, type PaymentRow } from "./payment-reads.ts";
import { buyersRefund } from "./refund-reads.ts";
import { saidToOthers } from "./shares.ts";
import { debtColumns, debtShown, type DebtRow } from "./shop-debts.ts";

type Tx = postgres.TransactionSql;

/** What a case is about, when it's a payment, and what it decided about the shop. */
interface About {
  readonly id: string;
  readonly payment_id: string | null;
  readonly problem: PaymentProblem | null;
  readonly decision: CaseDecision | Bearer | null;
  /** What the decision gave back, as it was then. */
  readonly given_back_xof: number | null;
  /** Whether one that gives back waits for the partner's word on a payout. */
  readonly decision_waits: boolean;
}

async function paymentAt(tx: Tx, paymentId: string, now: ServerNow): Promise<PaymentRow> {
  const [row] = await paymentRows(tx, tx`p.id = ${paymentId}`, now);
  if (row === undefined) throw new Error("case-money: a case's payment went missing");
  return row;
}

/** What may be reported of a payment whose order is locked. */
export const problemsNow = async (tx: Tx, paymentId: string, now: ServerNow): Promise<readonly PaymentProblem[]> =>
  problemsOf(await paymentAt(tx, paymentId, now));

/**
 * The payment a case is about, as its buyer reads it (the contract's SupportCasePayment), and what the case's resolution
 * says of its money (SupportMoney). Null for a case about something else, or that no buyer opened.
 */
export async function paymentOfCase(tx: Tx, about: About, now: ServerNow) {
  if (about.payment_id === null || about.problem === null) return null;
  const row = await paymentAt(tx, about.payment_id, now);
  if (row.order === null) throw new Error("case-money: a buyer's case is about a debit nobody asked for");
  return {
    payment: {
      payment_id: row.id,
      reference: row.reference,
      problem: about.problem,
      product_title: row.order.product.title,
      branch: branchOf(row.order),
      simulated: row.simulated,
      ...(about.decision === null ? {} : { decision: about.decision }),
      awaiting_recovery: about.decision === "given_back" && row.refunds.some(({ awaits }) => awaits),
    },
    money: {
      paid_online_xof: row.taken_xof ?? 0,
      paid_at_counter_xof: row.at_counter_xof ?? 0,
      refund_due_xof: about.given_back_xof ?? 0,
    },
  };
}

/**
 * « L'argent de ce dossier » (the contract's StudioCaseMoney; S07), for finance and administration (`forFinance`) or for
 * support. Null for a case about no payment.
 */
export async function caseMoney(
  tx: Tx,
  deps: Pick<Deps, "storage">,
  about: About,
  forFinance: boolean,
  now: ServerNow,
) {
  if (about.payment_id === null) return null;
  const row = await paymentAt(tx, about.payment_id, now);
  // The payment's last, which a later case may have made (StudioCaseMoney.decision).
  const [last] = await tx<{ decision: CaseDecision | Bearer }[]>`
    SELECT c.decision FROM app.support_case c WHERE c.payment_id = ${about.payment_id} AND c.decision IS NOT NULL
    -- Who bears one taken back is said by its correction: before the case ends, when some is left to bear.
    ORDER BY coalesce((SELECT max(k.decided_at) FROM app.correction k WHERE k.case_id = c.id AND k.state = 'approved'),
                      c.resolved_at) DESC, c.id COLLATE "C" LIMIT 1
  `;
  // What its shop owes, or gave back since, and the case that follows it.
  const [debt] = await tx<(DebtRow & { case_id: string })[]>`
    SELECT ${debtColumns(tx)}, c.id AS case_id
    FROM app.payment p JOIN app.shop_debt s ON s.debit_id = p.debit_id JOIN app.support_case c ON c.debt_id = s.id
    WHERE p.id = ${about.payment_id}
  `;
  // Whether this case holds that money: not one about a sale reported again, unless its shop was asked (FQ145).
  const [side] = await tx<{ holds: boolean }[]>`
    SELECT ${sideCounts(tx)} AS holds FROM app.branch_case b
    WHERE b.case_id = ${about.id} AND b.kind = 'dispute' AND b.state IN ('open', 'in_review')
  `;
  const order = row.order === null ? null : await studioOrder(tx, deps, row.order, now);
  const share =
    order === null || forFinance ? {} : { share: { ...order.share, reasons: saidToOthers(order.share.reasons) } };
  return {
    payment_id: row.id,
    payment_reference: row.reference,
    payment_state: row.state,
    simulated: row.simulated,
    ...(about.problem === null ? {} : { problem: about.problem }),
    ...(row.taken_xof === null ? {} : { received_xof: row.taken_xof }),
    ...(row.state === "reversed" ? { taken_back_xof: row.taken_back_xof } : {}),
    confirmed_back_xof: row.back_xof,
    refund_owed_xof: row.owed_xof,
    refunds: row.refunds.map(buyersRefund),
    ...((row.at_counter_xof ?? 0) === 0 ? {} : { at_counter_xof: row.at_counter_xof }),
    ...(order === null ? {} : { order: { ...order, ...share } }),
    ...(side === undefined ? {} : { holds_share: side.holds }),
    ...(last === undefined ? {} : { decision: last.decision }),
    ...(about.decision_waits ? { decision_waiting: "given_back" } : {}),
    ...(debt === undefined
      ? {}
      : { debt: { ...debtShown(debt), ...(debt.case_id === about.id ? {} : { case_id: debt.case_id }) } }),
  };
}
