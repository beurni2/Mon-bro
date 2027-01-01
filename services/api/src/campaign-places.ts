// A buyer's place in a Plan d'offre follows its payment (spec §11, §12, §15, §17; T24, T32, T34 to T37; F03 to F06, F10,
// F12, F13, F15, P07; ADR-079; docs/plans/stage-6-admit.md, stage-6-leave.md, stage-6-not-supplied.md). The partner's word,
// a case or two people change the place's order and its payment, in ./money; then `settlePlace` brings the place to what
// they say, in the same transaction, and the database refuses to keep one without the other (migration 0086). Nothing else
// confirms a place. A plan that has ended gives none, whatever else is said of it: each place still open then ends as that
// end says, but for those that counted in a plan that succeeded. One of those ends once its shop says it can't supply it.
//
// Whoever may change one takes its plan's lock before the order's (`lockPlanOf`): how many pieces are free is counted
// under it, so the last ones go to one buyer. A place is for all of its buyer's pieces, or none (ADR-095).

import type postgres from "postgres";
import { campaignRows, piecesLeft } from "./campaign-view.ts";
import { outbox } from "./command.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import { endOrder, lockOrder, type EndedBecause } from "./money/paid-orders.ts";
import type { PaymentState } from "./money/payments.ts";
import { us } from "./reservations.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Rest = postgres.PendingQuery<postgres.Row[]>;

/**
 * Takes the lock of the plan whose place one of these orders is (a list, as a fragment), before the order's own (T24,
 * ADR-079). Nothing for any other order. A place names its plan and its order for good, so what's read here can't change.
 */
export async function lockPlanOf(tx: Tx, orders: Rest): Promise<void> {
  await tx`
    SELECT 1 FROM app.campaign
    WHERE id = ANY (ARRAY(SELECT r.campaign_id FROM app.participation r WHERE r.order_id IN (${orders})))
    ORDER BY id COLLATE "C" FOR NO KEY UPDATE`;
}

/**
 * Whether money the partner took at `takenAt` may still give its place to the buyer of this order, its plan's lock held.
 * The plan hasn't ended (T36), and the partner took it before the close (T3). And the place is still theirs: its five
 * minutes run, or ran at the close (F15), or the partner's word of it reached us while they ran and waited to be applied
 * (ADR-109), its pieces having gone to nobody meanwhile. Once they're over it isn't lost by that alone (T35): it's theirs
 * again while the plan takes new buyers and has all of its pieces free, and never someone else's (F05). An order that isn't
 * a plan's has no place to wait for.
 */
export async function mayAdmit(tx: Tx, orderId: string, takenAt: bigint, now: ServerNow): Promise<boolean> {
  const [place] = await tx<
    { campaign_id: string; quantity: number; ended: boolean; held_us: string; closes_us: string; in_time: boolean }[]
  >`
    SELECT r.campaign_id, r.quantity, r.ended_at IS NOT NULL OR e.campaign_id IS NOT NULL AS ended,
           ${us(tx, tx`r.held_until`)} AS held_us, ${us(tx, tx`c.closes_at`)} AS closes_us,
           COALESCE(app.proof_waiting(r.order_id) < r.held_until, false) AS in_time
    FROM app.participation r JOIN app.campaign c ON c.id = r.campaign_id
    LEFT JOIN app.campaign_end e ON e.campaign_id = c.id WHERE r.order_id = ${orderId}`;
  if (place === undefined) return true;
  const [held, closes, at] = [BigInt(place.held_us), BigInt(place.closes_us), now.epochMicroseconds];
  if (place.ended || takenAt >= closes) return false;
  if (held > (at < closes ? at : closes)) return true;
  const [plan] = await campaignRows(tx, tx`c.id = ${place.campaign_id}`, now);
  if (plan === undefined) return false;
  // Its own pieces are among those being paid: they're short only when a « Payer » came before this message was written.
  if (place.in_time) return plan.confirmed + plan.being_paid <= plan.places;
  return plan.state === "open" && plan.stops.length === 0 && piecesLeft(plan) >= place.quantity;
}

/** Who ends a place by their own word: its buyer leaves (F06), or its shop can't supply what they bought (F12). */
type SaidEnd = "buyer_cancelled" | "not_supplied";
/**
 * Why a place ends (the contract's ParticipationEnd): someone said so; its plan ended, and says why (`app.campaign_says`,
 * 0090); or else what its order says once that has ended, or what its payment came to.
 */
type EndsBecause =
  | SaidEnd
  | "plan_cancelled"
  | "minimum_not_met"
  | "not_confirmed"
  | "payment_failed"
  | "no_place"
  | "amount_mismatch"
  | "payment_taken_back"
  | "dispute";
/**
 * Why its order ends with it, when nothing ended that before: whoever cancelled or can't supply, else nobody will pay it
 * (T35, T39).
 */
const orderEnds = (because: EndsBecause, byMonBro: boolean): EndedBecause => {
  if (because === "buyer_cancelled" || because === "not_supplied" || because === "minimum_not_met") return because;
  if (because === "plan_cancelled") return byMonBro ? "plan_cancelled" : "seller_cancelled";
  return "no_place";
};

interface Settling {
  readonly id: string;
  readonly campaign_id: string;
  readonly version: number;
  readonly confirmed: boolean;
  /** What its plan's end says of it; null while the plan runs, and once it counted in one that succeeded. */
  readonly plan_says: EndsBecause | null;
  /** Mon Bro cancelled its plan, not the shop (S06). */
  readonly by_mon_bro: boolean;
  /** Its order has ended, and why; null while it goes on. */
  readonly over: string | null;
  readonly paid: boolean;
  /** Where the payment asked for it stands. */
  readonly payment: PaymentState;
  /** That payment took another sum than asked. */
  readonly another_sum: boolean;
  /** That payment was taken for another shop than the plan's (F13). */
  readonly another_shop: boolean;
}

/** What `its` comes to: confirmed, ended, or nothing yet. Once its plan ended its buyer reads what that says, for good. */
function comesTo({
  confirmed,
  plan_says: planSays,
  over,
  paid,
  payment,
  another_sum: anotherSum,
  another_shop: anotherShop,
}: Settling): "confirmed" | EndsBecause | null {
  if (planSays !== null) return planSays;
  if (over === "payment_taken_back" || over === "dispute") return over;
  if (over !== null) throw new Error(`campaign-places: a plan's order ended by itself, ${over}`);
  if (paid) return confirmed ? null : "confirmed";
  // Still asked about, or looked at by a person: its five minutes say whether others may take it (T35).
  if (payment === "pending" || payment === "to_verify") return null;
  if (payment === "failed") return "payment_failed";
  if (payment === "reversed") return "payment_taken_back";
  if (anotherShop) return "payment_failed";
  return anotherSum ? "amount_mismatch" : "no_place";
}

/** The place of this order, if it has one that hasn't ended, with what the order and its payment say. */
async function openPlaceOf(tx: Tx, orderId: string): Promise<Settling | undefined> {
  const [its] = await tx<Settling[]>`
    SELECT r.id, r.campaign_id, r.version, r.confirmed_at IS NOT NULL AS confirmed,
           app.campaign_says(r.id) AS plan_says,
           EXISTS (SELECT 1 FROM app.campaign_end e
                   WHERE e.campaign_id = r.campaign_id AND e.decision_id IS NOT NULL) AS by_mon_bro,
           CASE WHEN o.state IN ('cancelled', 'failed') THEN o.ended_because END AS over, o.paid_by IS NOT NULL AS paid,
           p.state AS payment, coalesce(d.taken_xof <> o.due_now_xof + o.buyer_fees_xof, false) AS another_sum,
           p.for_another_shop AS another_shop
    FROM app.participation r
    JOIN app.paid_order o ON o.id = r.order_id
    JOIN app.payment p ON p.order_id = o.id AND p.repeats IS NULL
    LEFT JOIN app.debit d ON d.id = p.debit_id
    WHERE r.order_id = ${orderId} AND r.ended_at IS NULL`;
  return its;
}

/**
 * Brings the place of this order, if it has one that hasn't ended, to what its plan, the order and its payment now say:
 * confirmed once it's paid, ended once it can't be or once the plan's end says so (T34). The plan and the order are locked,
 * and `now` was read after them. Whether it changed.
 */
export async function settlePlace(tx: Tx, orderId: string, now: ServerNow): Promise<boolean> {
  const its = await openPlaceOf(tx, orderId);
  const to = its === undefined ? null : comesTo(its);
  if (its === undefined || to === null) return false;
  await changePlace(tx, orderId, its, to, now);
  return true;
}

/**
 * Ends the place of this order because `because` says so, by the request `requestId`: whoever may was asked first
 * (./campaign-leave.ts, ./campaign-not-supplied.ts). The plan and the order are locked. The place's id.
 */
export async function endPlace(
  tx: Tx,
  orderId: string,
  because: SaidEnd,
  requestId: string,
  now: ServerNow,
): Promise<string> {
  const its = await openPlaceOf(tx, orderId);
  if (its === undefined || its.plan_says !== null || its.over !== null)
    throw new Error(`campaign-places: a place that ended ends again, ${because}`);
  await changePlace(tx, orderId, its, because, now, requestId);
  return its.id;
}

/**
 * Writes what the place comes to. Its order ends with it: what its buyer paid is owed back at once (T39), and whatever the
 * partner takes for it later goes back whole (T35).
 */
async function changePlace(
  tx: Tx,
  orderId: string,
  its: Settling,
  to: "confirmed" | EndsBecause,
  now: ServerNow,
  requestId: string = newId("req"),
): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const version = its.version + 1;
  await tx`
    UPDATE app.participation SET ${tx({
      ...(to === "confirmed" ? { confirmed_at: at } : { ended_at: at, ended_because: to }),
      // Said of one that ends first by something else, too: a payment taken back is heard in any order (spec §12).
      ...(its.confirmed ? {} : { proven_at: await provenAt(tx, orderId, now) }),
      version,
      updated_at: at,
    })} WHERE id = ${its.id}`;
  if (to !== "confirmed" && its.over === null)
    await endOrder(tx, await lockOrder(tx, orderId), orderEnds(to, its.by_mon_bro), now);
  await outbox(tx, {
    type: to === "confirmed" ? "participation.confirmed" : "participation.ended",
    aggregateType: "participation",
    aggregateId: its.id,
    aggregateVersion: version,
    requestId,
    now,
    payload: { campaign_id: its.campaign_id },
  });
  await lookAtOnce(tx, its, now);
  if (to !== "confirmed") await nothingLeftToCollect(tx, orderId, now);
}

/** When the partner's word that it was paid reached us, if it waits and came in the five minutes: the plan's list's moment. */
async function provenAt(tx: Tx, orderId: string, now: ServerNow): Promise<string | null> {
  const [its] = await tx<{ proven_us: string | null }[]>`
    SELECT ${us(tx, tx`w.proven_at`)} AS proven_us
    FROM app.participation r CROSS JOIN LATERAL (SELECT app.proof_waiting(r.order_id) AS proven_at) w
    WHERE r.order_id = ${orderId} AND w.proven_at >= r.taken_at AND w.proven_at < r.held_until
      AND w.proven_at <= ${pgInstant(now.epochMicroseconds)}`;
  return its?.proven_us == null ? null : pgInstant(BigInt(its.proven_us));
}

/**
 * Has a plan that closed looked at again at once. One that isn't decided is, as soon as no payment of its list waits any
 * more (FQ142). One that succeeded gives back the unit of `its` buyer, who counted and whose money goes back: nobody will
 * collect it. Their purchase holds it once it's made (./campaign-end.ts `endPurchase`), the plan until then
 * (`returnUnits`). The order is locked, so whoever makes the purchase has either done it or won't.
 */
async function lookAtOnce(tx: Tx, its: Settling, now: ServerNow): Promise<void> {
  const { campaign_id: campaignId, plan_says: planSays } = its;
  const [closed] = await tx<{ outcome: string | null }[]>`
    SELECT e.outcome FROM app.campaign c LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
    WHERE c.id = ${campaignId} AND c.closes_at <= ${pgInstant(now.epochMicroseconds)}`;
  if (closed?.outcome === null) await jobDue(tx, "campaign.close", campaignId, newId("job"), now);
  if (closed?.outcome === "successful" && planSays === null) {
    const [made] = await tx<{ id: string }[]>`SELECT id FROM app.reservation WHERE participation_id = ${its.id}`;
    if (made === undefined) await jobDue(tx, "campaign.units", campaignId, newId("job"), now);
    else await jobDue(tx, "campaign.purchase", made.id, newId("job"), now);
  }
}

/**
 * There's nothing left to collect of what this order bought: it was handed over, or its money goes back. If Mon Bro was
 * following it because nobody came (./purchase-cases.ts; FQ135), its case ends soon, by a job of its own: a case's lock
 * comes before its order's, which is held here (ADR-077).
 */
export async function nothingLeftToCollect(tx: Tx, orderId: string, now: ServerNow): Promise<void> {
  const [its] = await tx<{ case_id: string }[]>`
    SELECT case_id FROM app.branch_case WHERE order_id = ${orderId} AND kind = 'not_collected' AND decided_at IS NULL
  `;
  if (its !== undefined) await jobDue(tx, "purchase_case.end", its.case_id, newId("job"), now);
}
