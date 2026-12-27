// What the partner's word does to a payout (spec §15, §16; T34, T40, T41, T56; F14, F16; ADR-077;
// docs/plans/stage-4-settlements.md section 5). It's read as a refund's is (./instruction-word.ts); here's what's its own:
// every sale's share leaves, or none does; and one the partner refused, or never had, is closed, so its sales join another.

import type postgres from "postgres";
import { newId } from "../ids.ts";
import { jobDue } from "../jobs.ts";
import type { Clock } from "../time/clock.ts";
import { applyInstructionWord, askItsRecord, type InstructionCase, type InstructionKind } from "./instruction-word.ts";
import { postEach } from "./journal.ts";
import type { Word } from "./partner-talk.ts";
import type { PartnerAdapter } from "./partner.ts";
import type { Partner } from "./payments.ts";
import { changePayout, isOnItsWay, lockPayouts, type HeldPayout } from "./payouts.ts";
import { salesMoney } from "./shares.ts";

type Tx = postgres.TransactionSql;

/** A sale in a payout sent: the journal's entries about its share name this line's id. */
interface PaidLine {
  readonly id: string;
  readonly debit_id: string;
  readonly amount_xof: number;
}

/** What decides about a payout sent, locked: its sales, the account it goes to, and itself. */
export interface PayoutCase extends InstructionCase {
  readonly its: HeldPayout;
  readonly merchant: string;
  readonly partner: Partner & Partial<Pick<PartnerAdapter, "refusesAccount">>;
  readonly lines: readonly PaidLine[];
  /** Our reference for the account, which the partner checked it under. */
  readonly account: string;
}

/**
 * Locks the orders of its sales, their debits, its account, then itself (ADR-077), and reads the clock (T1). Only a
 * payout of this partner's, in this environment (T34), that was sent: its sales and its account then never change.
 */
export async function lockPayout(
  tx: Tx,
  clock: Clock,
  partner: PayoutCase["partner"],
  payoutId: string,
): Promise<PayoutCase> {
  const [of] = await tx<{ merchant_id: string; account_id: string }[]>`
    SELECT merchant_id, account_id FROM app.payout
    WHERE id = ${payoutId} AND provider = ${partner.provider} AND environment = ${partner.environment}
      AND account_id IS NOT NULL
  `;
  if (of === undefined) throw new Error("payout-word: no such payout sent to this partner");
  const lines = await tx<(PaidLine & { order_id: string })[]>`
    SELECT l.id, l.order_id, o.paid_by AS debit_id, l.amount_xof::float8 AS amount_xof
    FROM app.payout_line l JOIN app.paid_order o ON o.id = l.order_id WHERE l.payout_id = ${payoutId} ORDER BY l.id
  `;
  await tx`
    SELECT 1 FROM app.paid_order WHERE id = ANY (${lines.map(({ order_id: id }) => id)}) ORDER BY id COLLATE "C" FOR UPDATE
  `;
  await tx`
    SELECT 1 FROM app.debit WHERE id = ANY (${lines.map(({ debit_id: id }) => id)}) ORDER BY id COLLATE "C"
    FOR NO KEY UPDATE
  `;
  // The partner may be about to refuse it: a sending on the same account waits (../studio-payouts.ts), or is waited for.
  await tx`SELECT 1 FROM app.payout_account WHERE id = ${of.account_id} FOR NO KEY UPDATE`;
  const its = await lockedAgain(tx, payoutId);
  return { its, partner, lines, account: of.account_id, merchant: of.merchant_id, now: await clock.sample(tx) };
}
const lockedAgain = async (tx: Tx, payoutId: string): Promise<HeldPayout> => {
  const [its] = await lockPayouts(tx, [payoutId]);
  if (its === undefined) throw new Error("payout-word: the payout went missing");
  return its;
};

/** What's a payout's own when the partner's word is applied to it (./instruction-word.ts). */
export const PAYOUT: InstructionKind<PayoutCase> = {
  table: "payout",
  isOpen: isOnItsWay,
  change: changePayout,
  again: async (tx, held) => ({ ...held, its: await lockedAgain(tx, held.its.id) }),
  // Every share in it, whole: no fee is taken out before the partner's contract sets one (FQ21).
  post: (tx, { lines, now }, movedAt) =>
    postEach(
      tx,
      lines.map(({ id, debit_id: debitId, amount_xof: amount }) => ({
        debitId,
        event: { kind: "payout_confirmed", amount, merchantFees: 0 },
        source: { id, happenedAt: movedAt },
      })),
      now,
    ),
  // Nothing held it when an operator sent it (F14). But nothing left: whatever holds one of its sales since, or its shop,
  // keeps it here (T42), and it goes to no account but the one its shop is paid on now.
  mayGoAgain: async (tx, { its, account, now }) => {
    const itsSales = tx`o.id IN (SELECT l.order_id FROM app.payout_line l WHERE l.payout_id = ${its.id})`;
    const [held] = await tx`
      SELECT 1 FROM (${salesMoney(tx, itsSales, now, { neverLeft: its.id })}) s WHERE s.state <> 'payable'
      UNION ALL
      SELECT 1 FROM app.payout_account a WHERE a.id = ${account} AND a.replaced_at IS NOT NULL
      LIMIT 1
    `;
    return held === undefined;
  },
  // It's over: its sales are payable again, by a later payout, unless something holds them.
  refuse: async (tx, { its, partner, now }, columns, code) => {
    if (partner.refusesAccount === undefined) throw new Error("payout-word: only the partner's record says it failed");
    const refusal = code !== null && partner.refusesAccount(code) ? "account" : "other";
    await changePayout(tx, its, now, { ...columns, state: "refused", refusal, trouble: null, to_send: false });
    await tx`UPDATE app.payout_line SET pays = false WHERE payout_id = ${its.id}`;
  },
  // A decision that waits to know where a sale's money is looks at once, in a transaction of its own: its case is locked
  // before any order (../case-decisions.ts; ADR-077).
  heard: async (tx, { its, now }) => {
    const waiting = await tx<{ case_id: string }[]>`
      SELECT w.case_id FROM app.payout_line l JOIN app.branch_case b ON b.order_id = l.order_id
      JOIN app.waiting_decision w ON w.case_id = b.case_id AND w.applied_at IS NULL
      WHERE l.payout_id = ${its.id} ORDER BY w.case_id COLLATE "C"
    `;
    for (const { case_id: caseId } of waiting) await jobDue(tx, "case_decision.apply", caseId, newId("job"), now);
  },
};

/** Applies the partner's word to a payout we sent. */
export const applyPayoutWord = (tx: Tx, held: PayoutCase, word: Word): Promise<void> =>
  applyInstructionWord(tx, PAYOUT, held, word);
/** Has the partner's record asked about a payout, as soon as it may be, or in `afterMs`. */
export const askPayoutRecord = (tx: Tx, held: PayoutCase, afterMs?: number): Promise<void> =>
  askItsRecord(tx, PAYOUT, held.its, held.now, afterMs);
