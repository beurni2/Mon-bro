// Slice 7a (B22; docs/plans/stage-2-app-reservations.md): reserving an offer and the reservation, for
// its buyer. The review asks `previewReservation` with the terms the buyer saw on B09 (the offer's
// version, branch, variant, quantity and total), which reserves nothing; "Réserver" sends the same
// body to `createReservation` under one idempotency key for every retry (T54), and the server checks
// it all again in one transaction (T23, T24, T27). A reservation is read by its id (`getReservation`)
// and cancelled once (`cancelReservation`, its key and `If-Match` the version read). Every answer is
// whitelisted to what B22 shows (`theirReservation`): never a pickup code (T13: B23 reads it, slice
// 8), never the purchase's or the storefront's ids. Nothing here reaches the phone's storage
// (src/api/keys.ts `reservation`: memory only, T14).
import type { Period } from "./pro.ts";
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isReservation,
  isReservationPreview,
  type ReservationBody,
  type ReservationCreateBody,
  type ReservationPreviewBody,
} from "./shapes.ts";

/** What the buyer saw on B09 and reserves: the offer at its version, and its terms as stated there. */
export type ReserveTerms = {
  offerId: string;
  version: number;
  branchId: string;
  variantId: string;
  quantity: number;
  /** The total the buyer accepted (« À payer au retrait »), in whole F CFA. */
  total: number;
};

/** Where and when to collect, from the branch's own details (spec §14). */
export type PickupPlace = { address: string; landmark: string | null; hours: Period[] };

export type ReservedProduct = { variant: BuyerEntry; condition: "new" | "used"; alternative: boolean };

/** What reserving now would hold (B22 / À retirer): nothing is held or kept. */
export type ReservationPreviewed = {
  branch: { id: string; name: string; zone: string };
  product: ReservedProduct;
  quantity: number;
  total: number;
  /** « À payer au retrait ». */
  amountDue: number;
  /** The deadline a reservation made now would have (FQ47's rule, by the server's clock). */
  deadline: string;
  pickup: PickupPlace;
  serverTime: string;
};

export type ReservationState = ReservationBody["state"];

/** A reservation, as its buyer reads it on B22: never its code (T13). */
export type TheirReservation = {
  id: string;
  /** Its purchase's reference, shown at the counter beside the code; never a secret (FQ48). */
  reference: string;
  state: ReservationState;
  branch: { id: string; name: string; zone: string };
  product: ReservedProduct;
  quantity: number;
  total: number;
  amountDue: number;
  deadline: string;
  /** A support case holds it (spec §14, §17). */
  onHold: boolean;
  createdAt: string;
  version: number;
  intentId: string;
  offerId: string;
  offerVersion: number;
  unitPrice: number;
  fees: { label: string; amount: number }[];
  pickup: PickupPlace;
  /** `suspended`: the branch was suspended since; still collectable until its deadline (FQ46). */
  standing: "active" | "suspended";
  /** The thread with the branch, still linked (spec §14). */
  threadId: string | null;
  serverTime: string;
};

const branchOf = (body: { branch: ReservationBody["branch"] }) => ({
  id: body.branch.id,
  name: body.branch.name,
  zone: body.branch.zone.name,
});

const productOf = (body: { product: ReservationBody["product"] }): ReservedProduct => ({
  variant: buyerVariant(body.product.variant),
  condition: body.product.condition,
  alternative: body.product.alternative,
});

const pickupOf = (pickup: ReservationBody["pickup"]): PickupPlace => ({
  address: pickup.address,
  landmark: pickup.landmark ?? null,
  hours: pickup.hours.map((period) => ({ day: period.day, opens: period.opens, closes: period.closes })),
});

const previewed = (body: ReservationPreviewBody): ReservationPreviewed => ({
  branch: branchOf(body),
  product: productOf(body),
  quantity: body.quantity,
  total: body.total_xof,
  amountDue: body.amount_due_xof,
  deadline: body.deadline,
  pickup: pickupOf(body.pickup),
  serverTime: body.server_time,
});

/** A reservation's fields B22 shows, and no other. */
export const theirReservation = (body: ReservationBody): TheirReservation => ({
  id: body.id,
  reference: body.reference,
  state: body.state,
  branch: branchOf(body),
  product: productOf(body),
  quantity: body.quantity,
  total: body.total_xof,
  amountDue: body.amount_due_xof,
  deadline: body.deadline,
  onHold: body.on_hold,
  createdAt: body.created_at,
  version: body.version,
  intentId: body.intent_id,
  offerId: body.offer_id,
  offerVersion: body.offer_version,
  unitPrice: body.unit_price_xof,
  fees: body.fees.map((fee) => ({ label: fee.label, amount: fee.amount_xof })),
  pickup: pickupOf(body.pickup),
  standing: body.branch_standing,
  threadId: body.thread_id ?? null,
  serverTime: body.server_time,
});

const bodyOf = (terms: ReserveTerms): ReservationCreateBody => ({
  source: { type: "offer", offer_id: terms.offerId, offer_version: terms.version },
  branch_id: terms.branchId,
  variant_id: terms.variantId,
  quantity: terms.quantity,
  accepted_total_xof: terms.total,
});

/** An answer for another branch, product, quantity or total than the terms sent is no answer: the
 * amount shown is always the one the buyer accepted. */
const answersTerms = (body: ReservationPreviewBody | ReservationBody, terms: ReserveTerms) =>
  body.branch.id === terms.branchId &&
  body.product.variant.id === terms.variantId &&
  body.quantity === terms.quantity &&
  body.total_xof === terms.total;

/** `POST /v1/reservation-previews`: what reserving now would hold. Nothing is held or kept. */
export async function previewReservation(send: Send, terms: ReserveTerms): Promise<Fetched<ReservationPreviewed>> {
  const answer: Fetched<ReservationPreviewBody> = await fetched(
    send,
    { method: "POST", path: "/v1/reservation-previews", body: bodyOf(terms) },
    isReservationPreview,
  );
  if (!answersTerms(answer.data, terms)) throw new FailureError({ kind: "unavailable" });
  return { data: previewed(answer.data), at: answer.at };
}

/** `POST /v1/reservations`: reserves, under one key for every retry (T54); a retry after a lost
 * answer gets the reservation the first try made. */
export async function createReservation(
  send: Send,
  key: string,
  terms: ReserveTerms,
): Promise<Fetched<TheirReservation>> {
  const answer: Fetched<ReservationBody> = await fetched(
    send,
    { method: "POST", path: "/v1/reservations", headers: commandHeaders(key), body: bodyOf(terms) },
    isReservation,
  );
  if (
    !answersTerms(answer.data, terms) ||
    answer.data.offer_id !== terms.offerId ||
    answer.data.offer_version !== terms.version
  )
    throw new FailureError({ kind: "unavailable" });
  return { data: theirReservation(answer.data), at: answer.at };
}

function ownAnswer(answer: Fetched<ReservationBody>, reservationId: string): Fetched<TheirReservation> {
  if (answer.data.id !== reservationId) throw new FailureError({ kind: "unavailable" });
  return { data: theirReservation(answer.data), at: answer.at };
}

/** `GET /v1/reservations/{id}`: the buyer's reservation; anyone else's, or none, is NOT_FOUND (T7),
 * answered as null: not there. */
export const reservationQuery =
  (send: Send, reservationId: string) => async (): Promise<Fetched<TheirReservation | null>> => {
    try {
      return ownAnswer(
        await fetched(
          send,
          { method: "GET", path: "/v1/reservations/{reservation_id}", params: { reservation_id: reservationId } },
          isReservation,
        ),
        reservationId,
      );
    } catch (error) {
      if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
      throw error;
    }
  };

/** `POST /v1/reservations/{id}/cancellation`, idempotent and versioned: the units return to free
 * stock once (A05), the request is active again while it's valid (spec §4, §14). */
export async function cancelReservation(send: Send, key: string, reservationId: string, version: number) {
  const answer: Fetched<ReservationBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/reservations/{reservation_id}/cancellation",
      params: { reservation_id: reservationId },
      headers: commandHeaders(key, version),
    },
    isReservation,
  );
  return ownAnswer(answer, reservationId);
}
