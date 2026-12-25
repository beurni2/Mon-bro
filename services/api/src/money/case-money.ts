// The money of a case about a payment (B28, B30, S07; spec §17, §19; T1, T9, T34, T38, T42; FQ128;
// docs/plans/stage-4-disputes.md): the payment as its buyer's case names it, and « L'argent de ce dossier » for Studio.
// By our references alone, on both sides: the partner's are on the payment's own page, finance's and administration's.

import type postgres from "postgres";
import type { Deps } from "../deps.ts";
import { branchOf } from "../reservations.ts";
import type { ServerNow } from "../time/clock.ts";
import { paymentRows, problemsOf, studioOrder, type PaymentProblem, type PaymentRow } from "./payment-reads.ts";
import { buyersRefund } from "./refund-reads.ts";

type Tx = postgres.TransactionSql;

/** What a case is about, when it's a payment. */
interface About {
  readonly payment_id: string | null;
  readonly problem: PaymentProblem | null;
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
 * says of its money (SupportMoney). Null for a case about something else.
 */
export async function paymentOfCase(tx: Tx, about: About, now: ServerNow) {
  if (about.payment_id === null) return null;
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
      // Nothing waits for a shop's money before a payout can have been sent (`api/st4-settlements`).
      awaiting_recovery: false,
    },
    money: {
      paid_online_xof: row.taken_xof ?? 0,
      paid_at_counter_xof: row.at_counter_xof ?? 0,
      // Only a decision about the shop's money gives some back: `api/st4-decisions`.
      refund_due_xof: 0,
    },
  };
}

/** « L'argent de ce dossier » (the contract's StudioCaseMoney; S07). Null for a case about no payment. */
export async function caseMoney(tx: Tx, deps: Pick<Deps, "storage">, about: About, now: ServerNow) {
  if (about.payment_id === null) return null;
  const row = await paymentAt(tx, about.payment_id, now);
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
    ...(row.order === null ? {} : { order: await studioOrder(tx, deps, row.order, now) }),
  };
}
