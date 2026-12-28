// Whose money something is about (FQ150; docs/plans/stage-4-own-decisions.md): who made the purchase and its shop, as the
// database has them. Studio's steps that decide about money give it to the authorization module (`money.decide`; T6), and
// its reads say the operator's own part in it (the contract's `your_part`).

import type postgres from "postgres";
import type { Actor } from "../authz/actor.ts";
import { decide, partIn, type BeforeMoney, type MoneyFacts } from "../authz/decide.ts";
import { grantsOf } from "../grants.ts";
import type { ServerNow } from "../time/clock.ts";
import { orderNamedFor } from "./about.ts";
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
/** The order of the payment `p`: the one it was asked for; else, of money nobody asked for, the one the partner named since. */
const orderOf = (tx: Tx, p: Sql) =>
  tx`coalesce(${p}.order_id, ${orderNamedFor(tx, tx`(${p}.provider, ${p}.environment)`, tx`${p}.provider_reference`)})`;
const orderOfDebit = (tx: Tx, debitId: Sql) =>
  tx`(SELECT coalesce(d.order_id, ${orderOf(tx, tx`p`)})
      FROM app.debit d LEFT JOIN app.payment p ON p.debit_id = d.id WHERE d.id = ${debitId})`;

/** A case's: its sale's, whether its payment or its shop's side names it; else the shop's alone, whose own case it is. */
export const moneyOfCase = (tx: Tx, caseId: string): Promise<MoneyFacts> =>
  factsOf(tx`
    SELECT o.user_id AS buyer, coalesce(b.merchant_id, s.merchant_id) AS merchant
    FROM app.support_case c
    LEFT JOIN app.branch_case s ON s.case_id = c.id
    LEFT JOIN app.payment p ON p.id = c.payment_id
    LEFT JOIN app.paid_order o ON o.id = coalesce(${orderOf(tx, tx`p`)}, s.order_id)
    LEFT JOIN app.branch b ON b.id = o.branch_id
    WHERE c.id = ${caseId}`);

/** A refund's: the sale its payment was asked for, or that the partner named for it since; or none. */
export const moneyOfRefund = (tx: Tx, refundId: string): Promise<MoneyFacts> =>
  ofOrder(tx, orderOfDebit(tx, tx`(SELECT r.debit_id FROM app.refund r WHERE r.id = ${refundId})`));

/** A payout's: its shop's alone, for a buyer receives nothing of it. */
export const moneyOfPayout = (tx: Tx, payoutId: string): Promise<MoneyFacts> =>
  factsOf(tx`SELECT NULL AS buyer, p.merchant_id AS merchant FROM app.payout p WHERE p.id = ${payoutId}`);

/**
 * A Plan d'offre's (S06): its shop's, whose sales it makes or ends, and the operator's own when they have a place there,
 * paid or being paid, whose price and money a decision may change. Read once the plan's lock is held: nobody takes a place
 * without it (ADR-079).
 */
export const moneyOfPlan = (tx: Tx, campaignId: string, operatorId: string): Promise<MoneyFacts> =>
  factsOf(tx`
    SELECT (SELECT p.user_id FROM app.participation p
            WHERE p.campaign_id = c.id AND p.user_id = ${operatorId} AND p.ended_at IS NULL) AS buyer,
           c.merchant_id AS merchant
    FROM app.campaign c WHERE c.id = ${campaignId}`);

/**
 * What a difference with the partner is about. A movement that's about nothing asked for here is of whoever's payment the
 * partner named for it, if it named one, and nobody's otherwise.
 */
export async function moneyOfDifference(tx: Tx, id: string): Promise<MoneyFacts> {
  const its = await differenceKept(tx, id);
  if (its === undefined) return NOBODYS;
  const subject = await subjectOfDifference(tx, its);
  if (subject.kind === "refund") return moneyOfRefund(tx, subject.id);
  if (subject.kind === "payout") return moneyOfPayout(tx, subject.id);
  if (subject.kind === "debt")
    return ofOrder(tx, orderOfDebit(tx, tx`(SELECT t.debit_id FROM app.shop_debt t WHERE t.id = ${subject.id})`));
  if (subject.kind === "payment" && subject.asked)
    return ofOrder(tx, tx`(SELECT p.order_id FROM app.payment p WHERE p.id = ${subject.id})`);
  return ofOrder(tx, orderNamedFor(tx, tx`(${its.provider}, ${its.environment})`, tx`${its.provider_reference}`));
}

/** The operator before that money, with the roles they hold at shops as they are now: read once the locks are held. */
const before = async (tx: Tx, operator: Actor, money: MoneyFacts, now: ServerNow): Promise<BeforeMoney> => ({
  money,
  atShops: operator.kind === "studio" ? await grantsOf(tx, operator.userId, now) : [],
});

/** The refusal of a step that decides about it, naming what it's about; none for whoever has no part in it (T6). */
export async function ownMoney(tx: Tx, operator: Actor, money: MoneyFacts, param: string, now: ServerNow) {
  const decision = decide(operator, { action: "money.decide", ...(await before(tx, operator, money, now)) }, now);
  return decision.allowed ? undefined : { refusal: decision.refusal, facts: { param } };
}
/** Whether a shop's payout is the operator's own money, for a page of them. */
export async function yourShops(tx: Tx, operator: Actor, now: ServerNow): Promise<(merchantId: string) => boolean> {
  const { atShops } = await before(tx, operator, NOBODYS, now);
  return (merchantId) =>
    !decide(operator, { action: "money.decide", money: { buyerId: null, merchantId }, atShops }, now).allowed;
}

/** The operator's own part in it (the contract's `your_part`), or none. */
export const partOf = async (tx: Tx, operator: Actor, money: MoneyFacts, now: ServerNow) =>
  operator.kind === "studio" ? partIn(operator.userId, await before(tx, operator, money, now), now) : null;
/** What the operator reads of it: nothing without one. */
export const yourPart = (part: Awaited<ReturnType<typeof partOf>>) => (part === null ? {} : { your_part: part });
