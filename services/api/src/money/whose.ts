// Whose money something is about (FQ150; docs/plans/stage-4-own-decisions.md): who made the purchase and its shop, as the
// database has them. Studio's steps that decide about money give it to the authorization module (`money.decide`; T6), and
// its reads say the operator's own part in it (the contract's `your_part`).

import type postgres from "postgres";
import type { Actor } from "../authz/actor.ts";
import { decide, partIn, type MoneyFacts } from "../authz/decide.ts";
import type { ServerNow } from "../time/clock.ts";
import { differenceKept, subjectOfDifference } from "./difference-subjects.ts";
import type { Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** Money that nobody here is known to have a part in. */
const NOBODYS: MoneyFacts = { buyerId: null, merchantId: null };

const factsOf = async (
  rows: Promise<readonly { readonly buyer: string | null; readonly merchant: string | null }[]>,
) => {
  const [row] = await rows;
  return row === undefined ? NOBODYS : { buyerId: row.buyer, merchantId: row.merchant };
};
/** Those of the sale `orderId` names, a value to select. */
const ofOrder = (tx: Tx, orderId: Sql) =>
  factsOf(tx`
    SELECT o.user_id AS buyer, b.merchant_id AS merchant
    FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${orderId}`);
const orderOfDebit = (tx: Tx, debitId: Sql) => tx`(SELECT d.order_id FROM app.debit d WHERE d.id = ${debitId})`;

/** A case's: its sale's, whether its payment or its shop's side names it; else the shop's alone, whose own case it is. */
export const moneyOfCase = (tx: Tx, caseId: string): Promise<MoneyFacts> =>
  factsOf(tx`
    SELECT o.user_id AS buyer, coalesce(b.merchant_id, s.merchant_id) AS merchant
    FROM app.support_case c
    LEFT JOIN app.branch_case s ON s.case_id = c.id
    LEFT JOIN app.payment p ON p.id = c.payment_id
    LEFT JOIN app.paid_order o ON o.id = coalesce(p.order_id, s.order_id)
    LEFT JOIN app.branch b ON b.id = o.branch_id
    WHERE c.id = ${caseId}`);

/** A refund's: the sale its debit paid for, or none. */
export const moneyOfRefund = (tx: Tx, refundId: string): Promise<MoneyFacts> =>
  ofOrder(tx, orderOfDebit(tx, tx`(SELECT r.debit_id FROM app.refund r WHERE r.id = ${refundId})`));

/** A payout's: its shop's alone, for a buyer receives nothing of it. */
export const moneyOfPayout = (tx: Tx, payoutId: string): Promise<MoneyFacts> =>
  factsOf(tx`SELECT NULL AS buyer, p.merchant_id AS merchant FROM app.payout p WHERE p.id = ${payoutId}`);

/** What a difference with the partner is about: nobody's while nothing here is about its movement. */
export async function moneyOfDifference(tx: Tx, id: string): Promise<MoneyFacts> {
  const its = await differenceKept(tx, id);
  if (its === undefined) return NOBODYS;
  const subject = await subjectOfDifference(tx, its);
  if (subject.kind === "refund") return moneyOfRefund(tx, subject.id);
  if (subject.kind === "payout") return moneyOfPayout(tx, subject.id);
  if (subject.kind === "debt")
    return ofOrder(tx, orderOfDebit(tx, tx`(SELECT t.debit_id FROM app.shop_debt t WHERE t.id = ${subject.id})`));
  if (subject.kind === "payment")
    return ofOrder(tx, tx`(SELECT p.order_id FROM app.payment p WHERE p.id = ${subject.id})`);
  return NOBODYS;
}

/** Whether a payout to that shop is the operator's own money, for a page of them. */
export const isYourShop = (operator: Actor, merchantId: string, now: ServerNow): boolean =>
  ownMoney(operator, { buyerId: null, merchantId }, "payout_ids", now) !== undefined;

/** The refusal of a step that decides about it, naming what it's about; none for whoever has no part in it (T6). */
export function ownMoney(operator: Actor, money: MoneyFacts, param: string, now: ServerNow) {
  const decision = decide(operator, { action: "money.decide", money }, now);
  return decision.allowed ? undefined : { refusal: decision.refusal, facts: { param } };
}

/** What the operator reads of their own part in it (the contract's `your_part`). */
export const yourPart = (operator: Actor, money: MoneyFacts, now: ServerNow) => {
  const part = operator.kind === "studio" ? partIn(operator, money, now) : null;
  return part === null ? {} : { your_part: part };
};
