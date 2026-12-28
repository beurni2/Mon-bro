// A buyer's place in a Plan d'offre as they read it (the contract's Participation; B20, B21; spec §11, §13; T1, T9, T32,
// T34, T35; docs/plans/stage-6-join.md). It's what the place's row says (db/migrations/0084) beside where its payment
// stands (./money/payment-reads.ts): a place never says that money moved, its payment does. ./campaign-join.ts takes one,
// ./campaign-leave.ts gives it back.
//
// While its five minutes run it's `paying`; after them, or once the plan has closed, what the partner did isn't known,
// so it's `checking` and never lost by that alone (T35). It counts for others by its own row (./campaign-view.ts). Once its
// plan is cancelled it has ended, and what it paid comes back: both are read from that decision, before the worker has
// ended its order (./campaign-end.ts `endPlace`; docs/plans/stage-6-leave.md section 3).

import type postgres from "postgres";
import { paymentRows, type PaymentRow } from "./money/payment-reads.ts";
import { refundStateOf } from "./money/refund-reads.ts";
import { us } from "./reservations.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Rest = postgres.PendingQuery<postgres.Row[]>;

interface PlaceRow {
  readonly id: string;
  readonly campaign_id: string;
  readonly order_id: string;
  readonly payment_id: string;
  readonly confirmed: boolean;
  /** Its five minutes run, and its plan hasn't closed. */
  readonly held: boolean;
  readonly held_us: string;
  /** Why it ended, its plan's cancellation as soon as that's decided. */
  readonly ended_because: string | null;
  /** Its plan was cancelled, and its place hasn't ended yet: what it paid comes back. */
  readonly comes_back: boolean;
  /** Its plan runs, and it's still before its `cancel_before`. */
  readonly leaves: boolean;
}

/** A place, with its payment as it reads at the same time. */
export interface Place extends PlaceRow {
  readonly payment: PaymentRow;
}

/** The places `rest` selects (a fragment after `WHERE`, on the place `r` and its plan `c`), as they read at `now`. */
export async function placesAt(tx: Tx, rest: Rest, now: ServerNow): Promise<Place[]> {
  const at = pgInstant(now.epochMicroseconds);
  const rows = await tx<PlaceRow[]>`
    SELECT r.id, r.campaign_id, r.order_id, p.id AS payment_id, r.confirmed_at IS NOT NULL AS confirmed,
           (r.held_until > ${at} AND c.closes_at > ${at}) AS held, ${us(tx, tx`r.held_until`)} AS held_us,
           COALESCE(r.ended_because, CASE WHEN e.outcome = 'cancelled' THEN 'plan_cancelled' END) AS ended_because,
           COALESCE(r.ended_at IS NULL AND e.outcome = 'cancelled', false) AS comes_back,
           (e.campaign_id IS NULL AND ${at}::timestamptz < c.cancel_before) AS leaves
    FROM app.participation r
    JOIN app.campaign c ON c.id = r.campaign_id
    LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
    -- The one it was asked for: a second debit the partner made by mistake has a payment of its own (T35).
    JOIN app.payment p ON p.order_id = r.order_id AND p.repeats IS NULL
    WHERE ${rest}
  `;
  if (rows.length === 0) return [];
  const payments = new Map(
    (await paymentRows(tx, tx`p.id = ANY(${rows.map((row) => row.payment_id)})`, now)).map((row) => [row.id, row]),
  );
  return rows.map((row) => {
    const payment = payments.get(row.payment_id);
    if (payment === undefined) throw new Error("participations: a place's payment went missing");
    return { ...row, payment };
  });
}

/** The place `userId` has in the plan, or else the last they had there; null for someone who never took one. */
export async function lastPlace(tx: Tx, campaignId: string, userId: string, now: ServerNow): Promise<Place | null> {
  const [place] = await placesAt(
    tx,
    tx`r.campaign_id = ${campaignId} AND r.user_id = ${userId}
       ORDER BY r.ended_at IS NOT NULL, r.taken_at DESC, r.id LIMIT 1`,
    now,
  );
  return place ?? null;
}

/** Where it stands (the contract's ParticipationState). */
function stateOf({ ended_because: ended, confirmed, held, payment }: Place) {
  if (ended !== null) return "ended";
  if (confirmed) return "confirmed";
  return held && payment.state === "pending" ? "paying" : "checking";
}

/** Whether its buyer may still give it back (F06; T3). */
export const mayLeave = (place: Pick<Place, "ended_because" | "leaves">): boolean =>
  place.ended_because === null && place.leaves;

/** A place for its buyer alone (the contract's Participation; T9). */
export function participationOf(place: Place): Record<string, unknown> {
  const { payment } = place;
  if (payment.order === null) throw new Error("participations: a place's payment has no order");
  const state = stateOf(place);
  // What it brought for the product: nothing until the partner confirmed it, and nothing once it took it back.
  const paid = payment.pays_its_order ? payment.order.due_now_xof : 0;
  // Until its order ends, by the same read as what's owed: the worker may end the place between the two reads.
  const comesBack = place.comes_back && payment.order.order_state === "open" ? paid : 0;
  const canCancel = mayLeave(place);
  return {
    id: place.id,
    campaign_id: place.campaign_id,
    state,
    ...(place.ended_because === null ? {} : { ended_because: place.ended_because }),
    ...(state === "paying" ? { held_until: contractInstant(BigInt(place.held_us)) } : {}),
    payment_id: place.payment_id,
    payment_state: payment.state,
    paid_xof: paid,
    fees_xof: paid === 0 ? 0 : payment.order.buyer_fees_xof,
    can_cancel: canCancel,
    ...(canCancel && state === "confirmed" && paid > 0 ? { back_if_cancelled_xof: paid } : {}),
    refund_owed_xof: payment.owed_xof + comesBack,
    refunded_xof: payment.back_xof,
    ...refundStateOf([...payment.refunds, ...(comesBack === 0 ? [] : [{ state: "due" } as const])]),
  };
}
