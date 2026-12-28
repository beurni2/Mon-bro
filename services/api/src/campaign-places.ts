// A buyer's place in a Plan d'offre follows its payment (spec §11, §12, §15, §17; T24, T32, T34 to T37; F03 to F05, F10, F13,
// F15, P07; ADR-079; docs/plans/stage-6-admit.md). The partner's word, a case or two people change the place's order and
// its payment, in ./money; then `settlePlace` brings the place to what they say, in the same transaction, and the database
// refuses to keep one without the other (migration 0086). Nothing else confirms a place.
//
// Whoever may change one takes its plan's lock before the order's (`lockPlanOf`): how many places are free is counted
// under it, so the last one goes to one buyer.

import type postgres from "postgres";
import { campaignRows, isFull } from "./campaign-view.ts";
import { outbox } from "./command.ts";
import { newId } from "./ids.ts";
import { endOrder, lockOrder } from "./money/paid-orders.ts";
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
 * The partner took it before the close (T3). And the place is still theirs: its five minutes run, or ran at the close
 * (F15). Once they're over it isn't lost by that alone (T35): it's theirs again while the plan takes new buyers and has a
 * place free, and never someone else's (F05). An order that isn't a plan's has no place to wait for.
 */
export async function mayAdmit(tx: Tx, orderId: string, takenAt: bigint, now: ServerNow): Promise<boolean> {
  const [place] = await tx<{ campaign_id: string; ended: boolean; held_us: string; closes_us: string }[]>`
    SELECT r.campaign_id, r.ended_at IS NOT NULL AS ended, ${us(tx, tx`r.held_until`)} AS held_us,
           ${us(tx, tx`c.closes_at`)} AS closes_us
    FROM app.participation r JOIN app.campaign c ON c.id = r.campaign_id WHERE r.order_id = ${orderId}`;
  if (place === undefined) return true;
  const [held, closes, at] = [BigInt(place.held_us), BigInt(place.closes_us), now.epochMicroseconds];
  if (place.ended || takenAt >= closes) return false;
  if (held > (at < closes ? at : closes)) return true;
  const [plan] = await campaignRows(tx, tx`c.id = ${place.campaign_id}`, now);
  return plan?.state === "open" && plan.stops.length === 0 && !isFull(plan);
}

/** Why a place ends by itself: what its order says once that has ended, else what its payment came to. */
type EndsBecause = "payment_failed" | "no_place" | "amount_mismatch" | "payment_taken_back" | "dispute";

interface Settling {
  readonly id: string;
  readonly campaign_id: string;
  readonly version: number;
  readonly confirmed: boolean;
  /** Its order has ended, and why; null while it goes on. */
  readonly over: string | null;
  readonly paid: boolean;
  /** Where the payment asked for it stands. */
  readonly payment: PaymentState;
  /** That payment took another sum than asked. */
  readonly another_sum: boolean;
}

/** What `its` comes to: confirmed, ended, or nothing yet. */
function comesTo({
  confirmed,
  over,
  paid,
  payment,
  another_sum: anotherSum,
}: Settling): "confirmed" | EndsBecause | null {
  if (over === "payment_taken_back" || over === "dispute") return over;
  if (over !== null) throw new Error(`campaign-places: a plan's order ended by itself, ${over}`);
  if (paid) return confirmed ? null : "confirmed";
  // Still asked about, or looked at by a person: its five minutes say whether others may take it (T35).
  if (payment === "pending" || payment === "to_verify") return null;
  if (payment === "failed") return "payment_failed";
  if (payment === "reversed") return "payment_taken_back";
  return anotherSum ? "amount_mismatch" : "no_place";
}

/**
 * Brings the place of this order, if it has one that hasn't ended, to what the order and its payment now say: confirmed
 * once it's paid, ended once it can't be (T34). An order that nobody will pay ends with it, so whatever the partner takes
 * for it later goes back whole (T35). The plan and the order are locked, and `now` was read after them.
 */
export async function settlePlace(tx: Tx, orderId: string, now: ServerNow): Promise<void> {
  const [its] = await tx<Settling[]>`
    SELECT r.id, r.campaign_id, r.version, r.confirmed_at IS NOT NULL AS confirmed,
           CASE WHEN o.state IN ('cancelled', 'failed') THEN o.ended_because END AS over, o.paid_by IS NOT NULL AS paid,
           p.state AS payment, coalesce(d.taken_xof <> o.due_now_xof + o.buyer_fees_xof, false) AS another_sum
    FROM app.participation r
    JOIN app.paid_order o ON o.id = r.order_id
    JOIN app.payment p ON p.order_id = o.id AND p.repeats IS NULL
    LEFT JOIN app.debit d ON d.id = p.debit_id
    WHERE r.order_id = ${orderId} AND r.ended_at IS NULL`;
  if (its === undefined) return;
  const to = comesTo(its);
  if (to === null) return;
  const at = pgInstant(now.epochMicroseconds);
  const version = its.version + 1;
  await tx`
    UPDATE app.participation SET ${tx({
      ...(to === "confirmed" ? { confirmed_at: at } : { ended_at: at, ended_because: to }),
      version,
      updated_at: at,
    })} WHERE id = ${its.id}`;
  if (to !== "confirmed" && its.over === null) await endOrder(tx, await lockOrder(tx, orderId), "no_place", now);
  await outbox(tx, {
    type: to === "confirmed" ? "participation.confirmed" : "participation.ended",
    aggregateType: "participation",
    aggregateId: its.id,
    aggregateVersion: version,
    requestId: newId("req"),
    now,
    payload: { campaign_id: its.campaign_id },
  });
}
