// A paid order (ADR-076; spec §13, §27; T32, T35, T36, T38, T39, T59; docs/plans/stage-4-journal.md): what a buyer pays
// for online, its life, and what each step does to the money that pays for it. In Stage 4 the script `money` makes one
// and plays its steps; in Stage 6 a participation makes one and the campaign's close, a cancellation and the counter
// call the same functions.
//
// - Each step belongs to a command, whose caller locks the order first (`lockOrder`), reads the clock after its last
//   lock (T1), then says the step. A step the order isn't in a state for changes nothing and answers false.
// - Money moves only from what the partner says it took (`recordDebit`): never from an order's state.
// - What goes back to the buyer is owed in the journal here, which makes the refund beside it (./journal.ts).

import { posting, type Balances } from "@monbro/domain/money";
import type postgres from "postgres";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import type { ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { heldOf, post, type DebitEvent, type Source } from "./journal.ts";
import type { RefundReason } from "./refunds.ts";
import { SHARE_WAITS_HOURS } from "./shares.ts";
import { keptOf, makeDebt } from "./shop-debts.ts";

type Tx = postgres.TransactionSql;

/** The contract's PaidOrderState. */
export type PaidOrderState = "open" | "successful" | "failed" | "cancelled";
/**
 * Why an order ended without a sale, in the words of the contract's RefundReason. `no_place`: nobody paid it in time.
 * A payment that comes after is then owed back, and so it has to be said, or that payment would still pay for it (T35).
 */
export type EndedBecause =
  | "minimum_not_met"
  | "seller_cancelled"
  | "plan_cancelled"
  | "buyer_cancelled"
  | "no_place"
  | "not_supplied"
  | "dispute";

/** What the buyer accepted (T59), at one branch: the amounts of all the pieces their place in a plan is for (ADR-095). */
export interface OrderTerms {
  /** What makes it: the script `money`, or a place in a Plan d'offre (../campaign-join.ts). */
  readonly source: "simulation" | "campaign";
  readonly buyerId: string;
  readonly branchId: string;
  readonly variantId: string;
  readonly catalogVersion: number;
  readonly condition: "new" | "used";
  /** `full`: the highest price paid in advance; `deposit`: a part of it, the rest paid at pickup (T32). */
  readonly paymentModel: "deposit" | "full";
  readonly maximumXof: number;
  readonly dueNowXof: number;
  readonly buyerFeesXof: number;
}

/** An order as its lock found it. */
export interface PaidOrder {
  readonly id: string;
  readonly state: PaidOrderState;
  readonly dueNowXof: number;
  readonly buyerFeesXof: number;
  readonly finalPriceXof: number | null;
  /** The debit that pays for it. */
  readonly paidBy: string | null;
  readonly handedOver: boolean;
  readonly version: number;
}

/** Makes an order, open, under a reference of its own, with its branch as it's named now; its id. */
export async function openOrder(tx: Tx, terms: OrderTerms, now: ServerNow): Promise<string> {
  const id = newId("ord");
  const at = pgInstant(now.epochMicroseconds);
  for (let draw = 0; draw < REFERENCE_DRAWS; draw += 1) {
    const made = await tx`
      INSERT INTO app.paid_order (id, reference, source, user_id, branch_id, branch_name, zone_id, zone_name, variant_id,
                                  catalog_version, condition, payment_model, maximum_xof, due_now_xof, buyer_fees_xof,
                                  currency, opened_at, share_waits_hours, state, version, updated_at)
      SELECT ${id}, ${drawReference()}, ${terms.source}, ${terms.buyerId}, b.id, b.name, z.id, z.name,
             ${terms.variantId}, ${terms.catalogVersion}, ${terms.condition}, ${terms.paymentModel},
             ${terms.maximumXof}, ${terms.dueNowXof}, ${terms.buyerFeesXof}, 'XOF', ${at}, ${SHARE_WAITS_HOURS},
             'open', 1, ${at}
      FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
      WHERE b.id = ${terms.branchId}
      ON CONFLICT (reference) DO NOTHING
      RETURNING 1
    `;
    if (made.length > 0) return id;
  }
  throw new Error("paid-orders: no such branch, or no free reference after every draw");
}

/** Locks the order (ADR-077), so everything about its money waits for this command. */
export async function lockOrder(tx: Tx, orderId: string): Promise<PaidOrder> {
  const [row] = await tx<
    {
      state: PaidOrderState;
      due_now_xof: string;
      buyer_fees_xof: string;
      final_price_xof: string | null;
      paid_by: string | null;
      handed_over: boolean;
      version: number;
    }[]
  >`
    SELECT state, due_now_xof, buyer_fees_xof, final_price_xof, paid_by, handed_over_at IS NOT NULL AS handed_over,
           version
    FROM app.paid_order WHERE id = ${orderId} FOR UPDATE
  `;
  if (row === undefined) throw new Error("paid-orders: no such order");
  return {
    id: orderId,
    state: row.state,
    dueNowXof: Number(row.due_now_xof),
    buyerFeesXof: Number(row.buyer_fees_xof),
    finalPriceXof: row.final_price_xof === null ? null : Number(row.final_price_xof),
    paidBy: row.paid_by,
    handedOver: row.handed_over,
    version: row.version,
  };
}

/** What a step changes, on the order as its lock found it: one that moved since is a bug, and throws. */
async function change(tx: Tx, order: PaidOrder, now: ServerNow, columns: Record<string, string | number>) {
  const moved = await tx`
    UPDATE app.paid_order
    SET ${tx({ ...columns, version: order.version + 1, updated_at: pgInstant(now.epochMicroseconds) })}
    WHERE id = ${order.id} AND version = ${order.version}
  `;
  if (moved.count !== 1) throw new Error("paid-orders: the order moved since it was read");
}

/** What the partner says it took from a buyer, once its evidence was checked (T34). */
export interface Taken {
  readonly provider: string;
  readonly environment: string;
  readonly simulated: boolean;
  readonly providerReference: string;
  /** Fees included. */
  readonly amountXof: number;
  /** When it says it took it. */
  readonly takenAt: bigint;
  /** Whether it says it took it for another shop than its order's: it then pays for nothing. */
  readonly forAnotherShop?: boolean;
}

/**
 * What came of it: it `pays` its order; it's `owed_back`, whole, fees included, since its order no longer waits for a
 * payment or already has one (T35); or it's `unexplained`, another sum than asked, for another shop, or one nobody asked
 * for, and someone looks into it (F13). Already recorded, nothing changes: it's `known`, or it `contradicts` what was
 * recorded by its sum or its order, and the partner's record is asked (T56).
 */
export type DebitOutcome = "pays" | "owed_back" | "unexplained" | "known" | "contradicts";

/**
 * Records a debit the partner made, and posts it, once. `order` is the one it was asked for, locked; null for a debit
 * nobody asked for, which no order can be paid by later: it only ever goes back. `mayPay` is false for one that's owed
 * back even if its order still waits: a second debit, one of a payment its buyer was told had failed, or one already
 * taken back when we hear of it.
 */
export async function recordDebit(
  tx: Tx,
  order: PaidOrder | null,
  taken: Taken,
  now: ServerNow,
  mayPay = true,
): Promise<{ readonly debitId: string; readonly outcome: DebitOutcome }> {
  const debitId = newId("deb");
  const recorded = await tx`
    INSERT INTO app.debit ${tx({
      id: debitId,
      provider: taken.provider,
      environment: taken.environment,
      provider_reference: taken.providerReference,
      simulated: taken.simulated,
      order_id: order?.id ?? null,
      taken_xof: taken.amountXof,
      currency: "XOF",
      taken_at: pgInstant(taken.takenAt),
      recorded_at: pgInstant(now.epochMicroseconds),
    })}
    ON CONFLICT (provider, environment, provider_reference) DO NOTHING
    RETURNING 1
  `;
  if (recorded.length === 0) {
    const [before] = await tx<{ id: string; same: boolean }[]>`
      SELECT id, taken_xof = ${taken.amountXof} AND order_id IS NOT DISTINCT FROM ${order?.id ?? null} AS same
      FROM app.debit
      WHERE provider = ${taken.provider} AND environment = ${taken.environment}
        AND provider_reference = ${taken.providerReference}
    `;
    if (before === undefined) throw new Error("paid-orders: the debit already recorded went missing");
    return { debitId: before.id, outcome: before.same ? "known" : "contradicts" };
  }
  const source = { id: debitId, happenedAt: taken.takenAt };
  if (order === null || taken.forAnotherShop === true || taken.amountXof !== order.dueNowXof + order.buyerFeesXof) {
    await post(tx, debitId, { kind: "payment_unexplained", taken: taken.amountXof }, source, now);
    return { debitId, outcome: "unexplained" };
  }
  if (mayPay && order.state === "open" && order.paidBy === null) {
    const { dueNowXof: principal, buyerFeesXof: buyerFees } = order;
    await post(tx, debitId, { kind: "payment_confirmed", principal, buyerFees }, source, now);
    await change(tx, order, now, { paid_by: debitId });
    return { debitId, outcome: "pays" };
  }
  // It pays for nothing, so none of it is a fee.
  await post(tx, debitId, { kind: "payment_confirmed", principal: taken.amountXof, buyerFees: 0 }, source, now);
  const back = { id: debitId, happenedAt: now.epochMicroseconds, because: "no_place" } as const;
  await post(tx, debitId, { kind: "pending_owed_back" }, back, now);
  return { debitId, outcome: "owed_back" };
}

/**
 * A debit of more than was asked pays for its order after all, as two people settled (FQ127; ./corrections.ts): what was
 * asked does, and the rest goes back (T39; spec §13). The order still waits for a payment.
 */
export async function payAfterAll(
  tx: Tx,
  order: PaidOrder,
  debitId: string,
  source: Source,
  now: ServerNow,
): Promise<void> {
  if (order.state !== "open" || order.paidBy !== null) throw new Error("paid-orders: the order waits for no payment");
  const { dueNowXof: principal, buyerFeesXof: buyerFees } = order;
  await post(tx, debitId, { kind: "unexplained_matched", principal, buyerFees }, source, now);
  await change(tx, order, now, { paid_by: debitId });
}

/**
 * Gives a paid order its one final price (T36), and says whose its money then is: the shop's share, and what goes back
 * to the buyer (T39). False for one that isn't open, that nobody paid, or whose payment the partner took back.
 */
export async function setFinalPrice(tx: Tx, order: PaidOrder, priceXof: number, now: ServerNow): Promise<boolean> {
  if (order.state !== "open" || order.paidBy === null) return false;
  if (((await heldOf(tx, order.paidBy)).customer_funds_pending ?? 0) === 0) return false;
  await change(tx, order, now, {
    state: "successful",
    final_price_xof: priceXof,
    priced_at: pgInstant(now.epochMicroseconds),
  });
  const source = ownStep(order, now, "price_difference");
  await post(tx, order.paidBy, { kind: "order_succeeded", finalPrice: priceXof }, source, now);
  return true;
}

/**
 * Ends an order without a sale, and owes its buyer all that's left of the principal they paid (T39), its fees apart as
 * they're posted (T38; none in the simulation): while it's open, because
 * the minimum wasn't met, someone cancelled, or nobody paid it in time; once it's successful, because the shop can't
 * supply; and in either, because its buyer's dispute was decided for them (`giveBack`). Never once it was handed over.
 * False when the order is past that, or paid while nobody is said to have.
 */
export async function endOrder(tx: Tx, order: PaidOrder, because: EndedBecause, now: ServerNow): Promise<boolean> {
  const priced = order.state === "successful";
  if (!goesOn(order) || order.handedOver) return false;
  if (because !== "dispute" && priced !== (because === "not_supplied")) return false;
  if (because === "no_place" && order.paidBy !== null) return false;
  await change(tx, order, now, {
    state: because === "minimum_not_met" ? "failed" : "cancelled",
    ended_because: because,
    ended_at: pgInstant(now.epochMicroseconds),
  });
  if (order.paidBy === null) return true;
  const held = await heldOf(tx, order.paidBy);
  // Nothing goes back of a payment the partner took back whole: its buyer has their money again (T39).
  const left = priced ? shareIn(held) : (held.customer_funds_pending ?? 0);
  if (left > 0) {
    const source = ownStep(order, now, because);
    await post(tx, order.paidBy, { kind: priced ? "share_owed_back" : "pending_owed_back" }, source, now);
  }
  return true;
}

/**
 * Ends an order whose payment the partner took back (spec §17), unless its product was handed over: the sale then took
 * place. What it still held has already covered the taking back, so nothing goes back to its buyer (./refund-word.ts).
 */
export async function endTakenBack(tx: Tx, order: PaidOrder, now: ServerNow): Promise<void> {
  if (!goesOn(order) || order.handedOver) return;
  await change(tx, order, now, {
    state: "cancelled",
    ended_because: "payment_taken_back",
    ended_at: pgInstant(now.epochMicroseconds),
  });
}

/** Whether a sale is still to come of it, or came. */
const goesOn = ({ state }: Pick<PaidOrder, "state">): boolean => state === "open" || state === "successful";

/**
 * What giving an order's money back would move (FQ128): what its buyer would be owed; and what its shop would lose, out
 * of its share still at the partner, or would have to give back, because the partner had already paid it.
 */
export interface GivesBack {
  readonly refundXof: number;
  readonly shopLosesXof: number;
  readonly shopOwesXof: number;
}

/** What's held of the shop's share at the partner. */
const shareIn = (held: Balances): number => (held.conditional_merchant_payable ?? 0) + (held.merchant_eligible ?? 0);

/** What gives an order's money back, wherever it is: its shop's share, what waits for its final price, or what its shop was paid. */
function whereItIs(held: Balances, kept: number): DebitEvent | null {
  if (shareIn(held) > 0) return { kind: "share_owed_back" };
  if ((held.customer_funds_pending ?? 0) > 0) return { kind: "pending_owed_back" };
  return kept > (held.merchant_receivable ?? 0) ? { kind: "paid_share_owed_back", kept } : null;
}

/**
 * That, as the journal stands; or, `oncePaid`, as it will once the payout with the shop's share is confirmed. What the
 * partner took back meanwhile isn't owed to its buyer again (T39).
 */
export async function wouldGiveBack(tx: Tx, order: PaidOrder, oncePaid = false): Promise<GivesBack> {
  if (order.paidBy === null) return { refundXof: 0, shopLosesXof: 0, shopOwesXof: 0 };
  const [now, keeps] = [await heldOf(tx, order.paidBy), await keptOf(tx, order.paidBy)];
  const held = oncePaid ? { ...now, conditional_merchant_payable: 0, merchant_eligible: 0 } : now;
  const event = whereItIs(held, oncePaid ? keeps + shareIn(now) : keeps);
  const moved = event === null ? [] : posting(held, event);
  const sum = (account: keyof Balances, side: "debit" | "credit") =>
    moved.reduce((all, line) => all + (line.account === account && line.side === side ? line.amount : 0), 0);
  return {
    refundXof: sum("buyer_refund_payable", "credit"),
    shopLosesXof: sum("conditional_merchant_payable", "debit") + sum("merchant_eligible", "debit"),
    shopOwesXof: sum("merchant_receivable", "debit"),
  };
}

/**
 * A buyer's dispute is decided for them (FQ128), by the case `caseId`: all that's left of what they paid through the
 * partner is owed back. The order ends, unless the product was handed over: the sale then took place, and only its money
 * goes back. When the partner had already paid the shop, it now owes that money, and the refund waits for it: gives the
 * debt's id then. Its caller knows that no payout with this sale is on its way (../case-decisions.ts).
 */
export async function giveBack(tx: Tx, order: PaidOrder, caseId: string, now: ServerNow): Promise<string | null> {
  if ((await endOrder(tx, order, "dispute", now)) || order.paidBy === null) return null;
  const debitId = order.paidBy;
  const event = whereItIs(await heldOf(tx, debitId), await keptOf(tx, debitId));
  if (event === null) return null;
  const source = ownStep(order, now, "dispute");
  if (event.kind !== "paid_share_owed_back") {
    await post(tx, debitId, event, source, now);
    return null;
  }
  const { shopOwesXof: owedXof } = await wouldGiveBack(tx, order);
  const debtId = await makeDebt(tx, { debitId, owedXof, caseId }, now);
  await post(tx, debitId, event, { ...source, id: debtId, waitsFor: debtId }, now);
  return debtId;
}

/**
 * The product was handed over, once. The shop's share stays where it is until it's payable (T42; ./shares.ts). False for one
 * whose payment the partner took back: its buyer has their money again, and the shop would give the product for nothing.
 */
export async function handOver(tx: Tx, order: PaidOrder, now: ServerNow): Promise<boolean> {
  if (order.state !== "successful" || order.handedOver || order.paidBy === null) return false;
  if (shareIn(await heldOf(tx, order.paidBy)) === 0) return false;
  await change(tx, order, now, { handed_over_at: pgInstant(now.epochMicroseconds) });
  return true;
}

/** A step of the order's own, now, and why it owes its buyer something. */
const ownStep = (order: PaidOrder, now: ServerNow, because: RefundReason) => ({
  id: order.id,
  happenedAt: now.epochMicroseconds,
  because,
});
