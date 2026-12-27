// Slice 8c (B24; docs/plans/stage-2-app-receipt.md): the buyer's purchase, its receipt and its review.
// `getPurchase` is read for its buyer alone (anyone else NOT_FOUND, T7) and whitelisted to what a
// collected reservation and B24 show (`ownPurchase`): the reference, the state, whether a case holds it, the receipt once handed
// over (spec §14, immutable: the product as reserved, the quantity, the branch as it was at the
// handover, the warranty when one was stated and each fee's label and amount as reserved, paid at the
// counter apart from paid through the partner, what remains, the shop's receipt number, the
// handover's time), the buyer's own review (the five ratings, the text, when, whether Studio hid it,
// the branch's response) and whether it may still be reviewed. Memory only (src/api/keys.ts `purchase`, T14): a
// collected reservation reads the same query for « Remis le … », so one key keeps one shape.
// `createReview` (spec §20): one review per purchase, five ratings kept apart and an optional text,
// under one key for every retry of the same review (T54); its answer is the review as its author reads
// it, never the buyer's name (FQ44).
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import { isMyReview, isPurchase, type MyReviewBody, type PurchaseBody, type ReviewCreateBody } from "./shapes.ts";

/** The five aspects of a purchase, each rated apart from 1 to 5 (spec §20), in F49's order. */
export const ASPECTS = ["priceCompliance", "accuracy", "availability", "service", "collection"] as const;
export type Aspect = (typeof ASPECTS)[number];
export type Ratings = Record<Aspect, number>;

/** The buyer's own review, as B24 shows it (F50). */
export type OwnReview = {
  ratings: Ratings;
  text: string | null;
  /** The purchase's month (« 2026-12 »), as the public badge « Achat vérifié » carries it (FQ44). */
  month: string;
  createdAt: string;
  /** Hidden by Studio: no longer public; its author still reads it, marked (FQ91). */
  hidden: boolean;
  /** The branch's one response (spec §20). */
  response: { text: string; respondedAt: string } | null;
};

/** The handover's receipt (spec §14; ux §15), immutable: B24 draws the product, the quantity and the
 * branch from it, as they were at the handover, never from the purchase's current copies. */
export type OwnReceipt = {
  product: { variant: BuyerEntry; condition: "new" | "used" };
  quantity: number;
  /** The branch's name and zone as they were at the handover. */
  branch: { name: string; zone: string };
  /** The warranty of the offer's version reserved, in months: 0 for none (T72). Null when the shop said
   * nothing of one, as at a day's price or a private answer (Stage 3). */
  warrantyMonths: number | null;
  /** The fees of the offer's version reserved, already in the total (spec §5): none when empty. */
  fees: readonly { label: string; amount: number }[];
  total: number;
  paidAtCounter: number;
  /** The part of the total paid through the partner: a plan's alone. What was paid above it goes back, and isn't here. */
  paidOnline: number;
  /** What the buyer still owes after the handover: 0, since the counter collects the whole balance. */
  outstanding: number;
  /** The shop's own receipt number, when money was due at the counter. */
  counterReference: string | null;
  handedOverAt: string;
};

export type MyPurchase = {
  id: string;
  reference: string;
  state: PurchaseBody["state"];
  onHold: boolean;
  reservationId: string;
  /** With one a Plan d'offre made: the payment that began it (Stage 6). */
  paymentId: string | null;
  receipt: OwnReceipt | null;
  review: OwnReview | null;
  /** Handed over, not yet reviewed, and bought by someone who doesn't work at that shop (FQ87). */
  reviewable: boolean;
  serverTime: string;
};

export const ownReview = (body: MyReviewBody): OwnReview => ({
  ratings: {
    priceCompliance: body.price_compliance,
    accuracy: body.accuracy,
    availability: body.availability,
    service: body.service,
    collection: body.collection,
  },
  text: body.text ?? null,
  month: body.purchase_month,
  createdAt: body.created_at,
  hidden: body.hidden,
  response: body.response ? { text: body.response.text, respondedAt: body.response.responded_at } : null,
});

const warrantyOf = (receipt: Partial<Pick<NonNullable<PurchaseBody["receipt"]>, "warranty_months">>) =>
  receipt.warranty_months ?? null;

/** The purchase as a collected reservation and B24 show it, and nothing else of the answer: B24 names the product, the
 * quantity and the branch from the receipt alone. */
export const ownPurchase = (body: PurchaseBody): MyPurchase => ({
  id: body.id,
  reference: body.reference,
  state: body.state,
  onHold: body.on_hold,
  reservationId: body.reservation_id,
  paymentId: body.payment_id ?? null,
  receipt: body.receipt
    ? {
        product: {
          variant: buyerVariant(body.receipt.product.variant),
          condition: body.receipt.product.condition,
        },
        quantity: body.receipt.quantity,
        branch: { name: body.receipt.branch.name, zone: body.receipt.branch.zone.name },
        warrantyMonths: warrantyOf(body.receipt),
        fees: body.receipt.fees.map((fee) => ({ label: fee.label, amount: fee.amount_xof })),
        total: body.receipt.total_xof,
        paidAtCounter: body.receipt.paid_at_counter_xof,
        paidOnline: body.receipt.paid_online_xof,
        outstanding: body.receipt.outstanding_xof,
        counterReference: body.receipt.counter_receipt_reference ?? null,
        handedOverAt: body.receipt.handed_over_at,
      }
    : null,
  review: body.review ? ownReview(body.review) : null,
  reviewable: body.reviewable,
  serverTime: body.server_time,
});

/** `GET /v1/purchases/{id}`: the buyer's purchase; anyone else's, or none, is NOT_FOUND (T7), answered
 * as null: not there. */
export const purchaseQuery = (send: Send, purchaseId: string) => async (): Promise<Fetched<MyPurchase | null>> => {
  try {
    const answer = await fetched(
      send,
      { method: "GET", path: "/v1/purchases/{purchase_id}", params: { purchase_id: purchaseId } },
      isPurchase,
    );
    if (answer.data.id !== purchaseId) throw new FailureError({ kind: "unavailable" });
    return { data: ownPurchase(answer.data), at: answer.at };
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
};

/** A review as it is sent: the five ratings, and the text when there is one, trimmed. */
export type ReviewDraft = { ratings: Ratings; text: string };

export const reviewBody = (draft: ReviewDraft): ReviewCreateBody => {
  const text = draft.text.trim();
  return {
    price_compliance: draft.ratings.priceCompliance,
    accuracy: draft.ratings.accuracy,
    availability: draft.ratings.availability,
    service: draft.ratings.service,
    collection: draft.ratings.collection,
    ...(text === "" ? {} : { text }),
  };
};

/** `POST /v1/purchases/{id}/review`, idempotent: the review it made, as its author reads it. Its
 * ratings must be the ones sent, or the answer isn't this review. */
export async function createReview(
  send: Send,
  key: string,
  purchaseId: string,
  draft: ReviewDraft,
): Promise<Fetched<OwnReview>> {
  const body = reviewBody(draft);
  const answer: Fetched<MyReviewBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/purchases/{purchase_id}/review",
      params: { purchase_id: purchaseId },
      headers: commandHeaders(key),
      body,
    },
    isMyReview,
  );
  const review = ownReview(answer.data);
  if (ASPECTS.some((aspect) => review.ratings[aspect] !== draft.ratings[aspect]))
    throw new FailureError({ kind: "unavailable" });
  return { data: review, at: answer.at };
}
