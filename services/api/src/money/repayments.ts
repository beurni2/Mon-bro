// A shop's money coming back to the partner (spec §16, §17; T24, T34, T39, T40, T41, T55; F14; FQ128; ADR-077;
// docs/plans/stage-4-paid-decisions.md section 4). Nothing here asks for it: the partner tells of it under the debt's
// reference, and its word alone counts it. Once all of it is there, the refund that waited leaves, and its case ends.

import type postgres from "postgres";
import { newId } from "../ids.ts";
import { jobDue } from "../jobs.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { examineDebt } from "./differences.ts";
import { post } from "./journal.ts";
import { lockOrder } from "./paid-orders.ts";
import type { Movement } from "./partner.ts";
import type { Partner } from "./payments.ts";

type Tx = postgres.TransactionSql;

interface Debt {
  readonly debit_id: string;
  readonly merchant_id: string;
  /** What was never counted as back. */
  readonly left_xof: number;
}

/**
 * Counts what the partner says came back of a debt, once for each of its movements; whether it was read. It isn't when it
 * can't be right: another shop's money, more than what's still owed, or a movement it said otherwise of, before or after we
 * counted it, which then isn't back any more (0068 `app.debt_left`). A person looks into it, as a difference.
 */
export async function hearRepayment(
  tx: Tx,
  clock: Clock,
  partner: Partner,
  debtId: string,
  movement: Movement,
  messageId: string,
): Promise<boolean> {
  // On its way, or still so when it was told, for one counted since: it moves nothing.
  if (movement.status === "pending") return true;
  const now = await lockDebt(tx, clock, debtId);
  const read = await count(tx, partner, debtId, movement, messageId, now);
  await examineDebt(tx, partner, debtId, now);
  return read;
}

/** Locks what decides about a shop's debt, the order whose money it is (ADR-077), and reads the clock (T1). */
export async function lockDebt(tx: Tx, clock: Clock, debtId: string): Promise<ServerNow> {
  const [of] = await tx<{ order_id: string }[]>`
    SELECT d.order_id FROM app.shop_debt s JOIN app.debit d ON d.id = s.debit_id WHERE s.id = ${debtId}
  `;
  if (of === undefined) throw new Error("repayments: a debt went missing");
  await lockOrder(tx, of.order_id);
  return clock.sample(tx);
}

async function count(
  tx: Tx,
  { provider, environment }: Partner,
  debtId: string,
  { status, amount, currency, merchant, effectiveAt, providerReference }: Movement,
  messageId: string,
  now: ServerNow,
): Promise<boolean> {
  const [debt] = await tx<Debt[]>`
    SELECT s.debit_id, b.merchant_id,
           (s.owed_xof - coalesce((SELECT sum(r.returned_xof) FROM app.shop_debt_return r WHERE r.debt_id = s.id), 0))::float8
             AS left_xof
    FROM app.shop_debt s JOIN app.debit d ON d.id = s.debit_id JOIN app.paid_order o ON o.id = d.order_id
    JOIN app.branch b ON b.id = o.branch_id
    WHERE s.id = ${debtId}
  `;
  if (debt === undefined) throw new Error("repayments: a debt went missing");

  // Another message says otherwise of it, heard before or after, or still waiting for its turn (T34).
  const [denied] = await tx`SELECT 1 WHERE app.repayment_denied(${messageId})`;
  if (denied !== undefined) return false;
  // The same, told again: it settles no doubt told between the two, and what's counted stays as it is.
  const [counted] = await tx<{ stands: boolean }[]>`
    SELECT NOT app.repayment_denied(message_id) AS stands FROM app.shop_debt_return
    WHERE provider = ${provider} AND environment = ${environment} AND provider_reference = ${providerReference}
  `;
  if (counted !== undefined) return counted.stands;
  // Refused: nothing moved.
  if (status === "failed") return true;
  if (status !== "confirmed" || currency !== "XOF" || effectiveAt === null) return false;
  if (merchant !== debt.merchant_id || amount > debt.left_xof) return false;

  const id = newId("sdr");
  await tx`
    INSERT INTO app.shop_debt_return ${tx({
      id,
      debt_id: debtId,
      provider,
      environment,
      provider_reference: providerReference,
      returned_xof: amount,
      currency: "XOF",
      happened_at: pgInstant(effectiveAt),
      message_id: messageId,
      recorded_at: pgInstant(now.epochMicroseconds),
    })}
  `;
  await post(tx, debt.debit_id, { kind: "debt_returned", amount }, { id, happenedAt: effectiveAt }, now);
  if (amount === debt.left_xof) await allBack(tx, debtId, now);
  return true;
}

/** All of a debt came back: the refund that waited for it leaves, unless it was cancelled since, and its case ends. */
async function allBack(tx: Tx, debtId: string, now: ServerNow): Promise<void> {
  await tx`UPDATE app.shop_debt SET returned_at = ${pgInstant(now.epochMicroseconds)} WHERE id = ${debtId}`;
  await goOn(tx, debtId, now);
}
/** What waited for a debt looks at it again: it goes on when nothing is left to come back. One already sent is asked about. */
export async function goOn(tx: Tx, debtId: string, now: ServerNow): Promise<void> {
  const [refund] = await tx<{ id: string }[]>`
    SELECT id FROM app.refund WHERE waits_for = ${debtId} AND state IN ('due', 'submitted')
  `;
  if (refund !== undefined) await jobDue(tx, "refund.follow", refund.id, newId("job"), now);
  const [its] = await tx<{ id: string }[]>`SELECT id FROM app.support_case WHERE debt_id = ${debtId}`;
  if (its === undefined) throw new Error("repayments: a debt without its case");
  await jobDue(tx, "money_recovery.end", its.id, newId("job"), now);
}
