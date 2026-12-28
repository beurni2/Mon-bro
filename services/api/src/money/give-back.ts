// Money the partner took and we can't match, given back to whoever paid it (spec §16, §17; S12; F13; T34, T35, T38 to T41,
// T43; docs/plans/stage-4-corrections.md section 2): a debit nobody asked for, of another sum than asked, or for another
// shop. Someone looked into its difference, and nobody types a sum: all that the debit took goes back, by the refund its
// entry makes (./journal.ts), which leaves as any other does (./refund-jobs.ts).

import type postgres from "postgres";
import { settlePlace } from "../campaign-places.ts";
import { newId } from "../ids.ts";
import { jobDue } from "../jobs.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros } from "../time/instants.ts";
import { addDifferenceStep, lacksFor, settleDifference } from "./differences.ts";
import { post } from "./journal.ts";
import { confirmTaken } from "./payment-word.ts";
import { deniedUnasked, lockPayments, type Partner, type Payment } from "./payments.ts";
import { us } from "./reads.ts";

type Tx = postgres.TransactionSql;

/**
 * What may go back now of the difference `f` about the payment `p` (the contract's `give_back_xof`): what its debit took,
 * while that's nobody's, and the partner says the same of it, in its messages, its record and its statements. Null for any
 * other: one that any of them says otherwise of, that is still asked about, or that its statement lacks, may not be there
 * to give back; nor may one whose payment has another difference that would keep its refund from leaving.
 */
export const givesBackXof = (tx: Tx) => tx`(
  SELECT d.taken_xof::float8 FROM app.debit d LEFT JOIN app.paid_order o ON o.id = d.order_id
  WHERE d.id = p.debit_id AND f.settled_at IS NULL AND f.movement = 'payment' AND f.ours_recorded IS NOT TRUE
    AND f.partner_xof = d.taken_xof AND f.partner_times = 1
    AND p.state = 'to_verify' AND p.trouble IN ('wrong_amount', 'not_asked', 'mismatch') AND NOT ${deniedUnasked(tx)}
    -- Its record is asked under the first payment's reference.
    AND NOT EXISTS (SELECT 1 FROM app.payment asked WHERE asked.id IN (p.id, p.repeats) AND asked.ask_since IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM app.difference f WHERE ${lacksFor(tx)})
    AND NOT EXISTS (
      SELECT 1 FROM app.statement_line l JOIN app.partner_statement s ON s.id = l.statement_id
      WHERE l.provider_reference = d.provider_reference
        AND (l.kind = 'reversal' OR (l.kind = 'collection' AND l.amount_xof <> d.taken_xof))
        AND s.provider = d.provider AND s.environment = d.environment))`;

/**
 * Gives it back (T39), once: false when there's nothing to. What the difference is about is locked, then itself
 * (./difference-subjects.ts), and the clock read after (T1).
 */
export async function giveBack(
  tx: Tx,
  its: Partner & { readonly id: string; readonly version: number },
  by: { readonly operatorId: string; readonly reason: string },
  now: ServerNow,
): Promise<boolean> {
  const [row] = await tx<
    { payment: string; first: string; debit: string; taken_us: string; back_xof: number | null }[]
  >`
    SELECT p.id AS payment, coalesce(p.repeats, p.id) AS first, b.id AS debit,
           ${us(tx, tx`b.taken_at`)} AS taken_us, ${givesBackXof(tx)} AS back_xof
    FROM app.difference f JOIN app.payment p ON p.id = f.payment_id JOIN app.debit b ON b.id = p.debit_id
    WHERE f.id = ${its.id}
  `;
  const takenAt = fromMicros(row?.taken_us);
  if (row?.back_xof == null || takenAt === null) return false;
  const payment = (await lockPayments(tx, row.first)).find(({ id }) => id === row.payment);
  if (payment === undefined) throw new Error("give-back: a difference's payment went missing");

  // Nobody asked for one taken for another shop either.
  const because = payment.orderId === null || payment.forAnotherShop ? "not_asked" : "amount_mismatch";
  const source = { id: its.id, happenedAt: now.epochMicroseconds, because } as const;
  await post(tx, row.debit, { kind: "unexplained_owed_back" }, source, now);
  await confirmTaken(tx, payment, takenAt, now);
  // The place it was asked for, if any, ends with it (F13).
  if (payment.orderId !== null) await settlePlace(tx, payment.orderId, now);
  const said = { byOperator: by.operatorId, note: by.reason };
  await addDifferenceStep(tx, its.id, { kind: "given_back", amountXof: row.back_xof, ...said }, now);
  await settleDifference(tx, its, "given_back", now);
  await wakeNamed(tx, its, payment, now);
  return true;
}

/**
 * The partner may have named that debit for a payment of ours since: that one ends once its record says it once more
 * (./payment-word.ts), so it's asked about now. It isn't locked here: its order would be, after the debit (ADR-077).
 */
async function wakeNamed(
  tx: Tx,
  { provider, environment }: Partner,
  { id: givenBack, providerReference: theirs }: Payment,
  now: ServerNow,
): Promise<void> {
  const named = await tx<{ id: string }[]>`
    SELECT p.id FROM app.payment p
    WHERE p.provider = ${provider} AND p.environment = ${environment} AND p.id <> ${givenBack} AND p.state = 'to_verify'
      AND EXISTS (SELECT 1 FROM app.payment_event e WHERE e.payment_id = p.id AND e.provider_reference = ${theirs})
    ORDER BY p.id COLLATE "C"
  `;
  for (const { id } of named) await jobDue(tx, "payment.follow", id, newId("job"), now);
}
