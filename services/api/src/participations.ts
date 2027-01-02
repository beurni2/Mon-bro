// A buyer's place in a Plan d'offre as they read it (the contract's Participation; B20, B21; spec §11, §13; T1, T9, T32,
// T34, T35; docs/plans/stage-6-join.md). It's what the place's row says (db/migrations/0084) beside where its payment
// stands (./money/payment-reads.ts): a place never says that money moved, its payment does. ./campaign-join.ts takes one,
// ./campaign-leave.ts gives it back.
//
// While its five minutes run it's `paying`; after them, or once the plan has closed, what the partner did isn't known,
// so it's `checking` and never lost by that alone (T35). It counts for others by its own row (./campaign-view.ts). Once its
// plan is cancelled it has ended, and what it paid comes back: both are read from that decision, before the worker has
// ended its order (./campaign-end.ts `finishPlace`; docs/plans/stage-6-leave.md section 3).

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
  /** Why it ended, as its plan's end says from its decision on (`app.campaign_says`, 0090). */
  readonly ended_because: string | null;
  /** Its plan has ended, and the place hasn't yet: what it paid comes back, all of it or what's above the final price. */
  readonly comes_back: boolean;
  /** How many pieces it's for: every amount here is for them all (ADR-095). */
  readonly quantity: number;
  /** « Prix final » of its pieces, for a place that counted in a plan that succeeded; null for any other. */
  readonly final_xof: number | null;
  /** What it became a moment after its plan's decision, with its purchase (./campaign-purchases.ts); null before, and for one that didn't count. */
  readonly reservation_id: string | null;
  readonly purchase_id: string | null;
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
    SELECT r.id, r.campaign_id, r.order_id, r.quantity, p.id AS payment_id, r.confirmed_at IS NOT NULL AS confirmed,
           (r.held_until > ${at} AND c.closes_at > ${at}) AS held, ${us(tx, tx`r.held_until`)} AS held_us,
           COALESCE(r.ended_because, says.because) AS ended_because,
           (r.ended_at IS NULL AND e.campaign_id IS NOT NULL) AS comes_back,
           CASE WHEN r.ended_at IS NULL AND says.because IS NULL THEN e.final_xof * r.quantity END::int4 AS final_xof,
           bought.reservation_id, bought.id AS purchase_id,
           (e.campaign_id IS NULL AND ${at}::timestamptz < c.cancel_before) AS leaves
    FROM app.participation r
    JOIN app.campaign c ON c.id = r.campaign_id
    LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
    LEFT JOIN app.reservation kept ON kept.participation_id = r.id
    LEFT JOIN app.purchase bought ON bought.reservation_id = kept.id
    CROSS JOIN LATERAL (SELECT app.campaign_says(r.id) AS because) says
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
export function stateOf({ ended_because: ended, final_xof: final, confirmed, held, payment }: Place) {
  if (ended !== null) return "ended";
  if (final !== null) return "counted";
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
  // Paid in full, what's above the final price comes back (T39): the rest of a deposit is paid at the shop.
  const kept = Math.min(place.final_xof ?? 0, paid);
  // Until its order says so itself, by the same read as what's owed: the worker may come between the two reads.
  const comesBack = place.comes_back && payment.order.order_state === "open" ? paid - kept : 0;
  const canCancel = mayLeave(place);
  // What's left to pay at the shop, until it's collected.
  const balance =
    place.final_xof === null || paid === 0 || payment.order.handed_over_us !== null ? null : place.final_xof - kept;
  return {
    id: place.id,
    campaign_id: place.campaign_id,
    state,
    quantity: place.quantity,
    ...(place.ended_because === null ? {} : { ended_because: place.ended_because }),
    ...(state === "paying" ? { held_until: contractInstant(BigInt(place.held_us)) } : {}),
    payment_id: place.payment_id,
    payment_state: payment.state,
    paid_xof: paid,
    fees_xof: paid === 0 ? 0 : payment.order.buyer_fees_xof,
    can_cancel: canCancel,
    ...(canCancel && state === "confirmed" && paid > 0 ? { back_if_cancelled_xof: paid } : {}),
    ...(balance === null ? {} : { pickup_balance_xof: balance }),
    refund_owed_xof: payment.owed_xof + comesBack,
    refunded_xof: payment.back_xof,
    ...refundStateOf([...payment.refunds, ...(comesBack === 0 ? [] : [{ state: "due" } as const])]),
    ...(state !== "counted" || place.reservation_id === null
      ? {}
      : { reservation_id: place.reservation_id, purchase_id: place.purchase_id }),
  };
}
