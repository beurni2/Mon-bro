// Slice 7a (B22; docs/plans/stage-2-app-reservations.md): reserving an offer and the reservation, for
// its buyer. The review asks `previewReservation` with the terms the buyer saw on B09 (the offer's
// version, branch, variant, quantity and total), which reserves nothing; "Réserver" sends the same
// body to `createReservation` under one idempotency key for every retry (T54), and the server checks
// it all again in one transaction (T23, T24, T27). A reservation is read by its id (`getReservation`)
// and cancelled once (`cancelReservation`, its key and `If-Match` the version read). Every answer is
// whitelisted to what B22 shows (`theirReservation`): never a pickup code (T13: its own read, slice 8). Nothing here reaches the phone's storage (src/api/keys.ts `reservation`: memory only, T14).
// Slice 7b (B22 / Mes réservations, B04 / Retrait du jour): the buyer's reservations
// (`listMyReservations`), each kept by its card's own fields (`ownReservation`) so Mes réservations
// and Accueil's pickup due today read offline with the time of their last refresh (T52): the
// reference, the state, the branch, the product's title, the quantity, the amount the counter
// collects and the deadline. Never a code (T13): the list carries none, and nothing else is kept.
// Since the api lane's PR #184 each also keeps its product's condition and catalog photo, for F38's and
// F01's « Neuf · quantité 1 » and labelled photo: the variant's id, title and approved image, whose
// addresses are public derivatives (ADR-046), never signed, so they may be kept (as
// src/api/products.ts `ownImage`); the variant's other fields stay out.
// Slice 7c (M12): the branch's reservations for its staff holding `confirm_pickups`
// (`listBranchReservations`), each kept by its card's own fields (`shopReservation`) so the counter
// reads them offline with the time of their last refresh (T52): the reference, the state, the
// variant and condition, the quantity, the amount and the deadline, whether a case holds it and
// whether the line's stock falls short of it, and (slice 8b) its purchase's id, which opens M17.
// Since Stage 6 (ADR-088) its product's catalog photo too, for its card: one public address with its words
// and kind (`soldCard`), never the image's id. Never a code, a buyer's name or phone (T13; FQ48): the answer
// carries none; never the total: nothing else is kept.
// Slice 8a (B23; docs/plans/stage-2-app-pickup.md): the buyer's pickup code (`getPickupCode`), read
// only on « Ma réservation » once the buyer checked the product and the amount, whitelisted to the
// code alone (`TheirCode`), and kept by its query in memory alone while the page is open
// (src/api/keys.ts `pickupCode`; T13, FQ50); a new code on request (`reissuePickupCode`, one key for
// every retry, its answer carrying no code). A reservation now names its purchase, in memory only: a
// collected one reads when it was handed over, and B24 the receipt, from src/api/receipt.ts (slice 8c).
import type { Period } from "./pro.ts";
import { commandHeaders } from "./commands.ts";
import { isSimulated } from "./payments.ts";
import { movedTo, type Spot } from "./pickup.ts";
import { soldCard, type OwnAttribute, type OwnImage } from "./products.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isBranchReservationPage,
  isPickupCode,
  isPickupCodeReissue,
  isReservation,
  isReservationPage,
  isReservationPreview,
  type BranchReservationPageBody,
  type ReservationBody,
  type ReservationCreateBody,
  type ReservationPageBody,
  type ReservationPreviewBody,
} from "./shapes.ts";

/** What's reserved, at the version the buyer read (T27): an offer, a shop's price of the day, or its private
 * answer (Stage 3, slice 7). */
export type ReserveSource =
  | { type: "offer"; id: string; version: number }
  /** `acceptedZoneId`: the shop's zone when it isn't one of Mes zones, accepted for this reservation alone
   * (T18); null otherwise. */
  | { type: "daily_price"; id: string; version: number; acceptedZoneId: string | null }
  | { type: "price_answer"; id: string; version: number };

/** What the buyer saw and reserves: its source, and its terms as stated there. */
export type ReserveTerms = {
  source: ReserveSource;
  /** The branch the review shows. An offer names it from the start; a price is one branch's, which its
   * preview names: null until then. */
  branchId: string | null;
  variantId: string;
  quantity: number;
  /** The total the buyer accepted (« À payer au retrait »), in whole F CFA. */
  total: number;
};

/** The most units one reservation takes at a day's price or a private answer (FQ115; the contract's). */
export const MOST_AT_A_PRICE = 5;

/** Where and when to collect, from the branch's own details (spec §14). */
export type PickupPlace = Spot & {
  hours: Period[];
  /** Its shop's new address, when it has moved since (FQ176); null, or nothing in an older copy, while it hasn't. */
  movedTo?: Spot | null;
};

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

type OfPlanBody = NonNullable<ReservationBody["campaign"]>;
export type PlanSaleEnd = NonNullable<OfPlanBody["ended_because"]>;
const PLAN_SALE_ENDS: readonly PlanSaleEnd[] = ["not_supplied", "dispute", "payment_taken_back"];

/** What a Plan d'offre adds to the reservation it made (Stage 6; T39): its price, set once, and the part of it paid
 * online, whose payment has the rest of the story. No deadline ends it (T43, FQ135). In memory only (T14). */
export type OfPlan = {
  paymentId: string;
  finalPrice: number;
  paidOnline: number;
  /** The simulated partner's money (T44). */
  simulated: boolean;
  /** Its last day has passed, and it's still there to hand over. */
  late: boolean;
  /** Why it ended without a handover; null while it hasn't, and for a reason this app doesn't know yet. */
  ended: PlanSaleEnd | null;
};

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
  version: number;
  /** The offer it was made on and the request it answers; null for one made at a day's price or at a shop's
   * private answer, which comes from no request (Stage 3). */
  offer: { id: string; intentId: string } | null;
  unitPrice: number;
  fees: { label: string; amount: number }[];
  pickup: PickupPlace;
  /** `suspended`: the branch was suspended since; still collectable until its deadline (FQ46). */
  standing: "active" | "suspended";
  /** The thread with the branch, still linked (spec §14). */
  threadId: string | null;
  /** The branch's public storefront (B31, slice 9), « Voir la boutique »; null when it has none. */
  storefrontId: string | null;
  /** The purchase it makes (a collected one reads when it was handed over): an id, never a secret. */
  purchaseId: string;
  /** With one a plan made alone. */
  plan?: OfPlan;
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
  movedTo: movedTo(pickup),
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

/** The offer reserved, when it was made on one: its ids go together (src/api/shapes.ts `isReservation`). */
function offerOf(body: Partial<Pick<ReservationBody, "offer_id" | "intent_id">>): TheirReservation["offer"] {
  return body.offer_id === undefined || body.intent_id === undefined
    ? null
    : { id: body.offer_id, intentId: body.intent_id };
}

function planOf({ campaign, payment_id }: Pick<ReservationBody, "campaign" | "payment_id">): { plan?: OfPlan } {
  return campaign === undefined || payment_id === undefined
    ? {}
    : {
        plan: {
          paymentId: payment_id,
          finalPrice: campaign.final_xof,
          paidOnline: campaign.paid_online_xof,
          simulated: isSimulated(campaign),
          late: campaign.late,
          ended: PLAN_SALE_ENDS.find((one) => one === campaign.ended_because) ?? null,
        },
      };
}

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
  version: body.version,
  offer: offerOf(body),
  unitPrice: body.unit_price_xof,
  fees: body.fees.map((fee) => ({ label: fee.label, amount: fee.amount_xof })),
  pickup: pickupOf(body.pickup),
  standing: body.branch_standing,
  threadId: body.thread_id ?? null,
  storefrontId: body.storefront_id ?? null,
  purchaseId: body.purchase_id,
  ...planOf(body),
  serverTime: body.server_time,
});

function sourceOf(source: ReserveSource): ReservationCreateBody["source"] {
  switch (source.type) {
    case "offer":
      return { type: "offer", offer_id: source.id, offer_version: source.version };
    case "daily_price":
      return {
        type: "daily_price",
        price_id: source.id,
        price_version: source.version,
        ...(source.acceptedZoneId === null ? {} : { accepted_zone_id: source.acceptedZoneId }),
      };
    case "price_answer":
      return { type: "price_answer", answer_id: source.id, answer_version: source.version };
  }
}

const bodyOf = (terms: ReserveTerms): ReservationCreateBody => ({
  source: sourceOf(terms.source),
  // A price is its branch's alone, so the contract refuses one named beside it.
  ...(terms.source.type === "offer" && terms.branchId !== null ? { branch_id: terms.branchId } : {}),
  variant_id: terms.variantId,
  quantity: terms.quantity,
  accepted_total_xof: terms.total,
});

/** An answer for another branch, product, quantity or total than the terms sent is no answer: the
 * amount shown is always the one the buyer accepted. */
const answersTerms = (body: ReservationPreviewBody | ReservationBody, terms: ReserveTerms) =>
  (terms.branchId === null || body.branch.id === terms.branchId) &&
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

/** Whether a reservation is the one asked for: made on that offer, or on no offer at all. */
const madeFrom = (body: ReservationBody, source: ReserveSource) =>
  source.type === "offer"
    ? body.offer_id === source.id && body.offer_version === source.version
    : body.offer_id === undefined && (body.source === undefined || body.source === source.type);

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
  if (!answersTerms(answer.data, terms) || !madeFrom(answer.data, terms.source))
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

/** A reservation in the buyer's list as the phone keeps it (slice 7b): its card's fields, nothing
 * else. */
export type OwnReservation = {
  id: string;
  /** Its purchase's reference, shown at the counter beside the code; never a secret (FQ48). */
  reference: string;
  state: ReservationState;
  branch: { id: string; name: string; zone: string };
  /** The product's title, as reserved. */
  title: string;
  /** Its catalog photo as the card draws it (F38, F01): the variant's id, title and approved image,
   * nothing else of its card. */
  photo: BuyerEntry;
  condition: "new" | "used";
  quantity: number;
  /** « À payer au retrait »: what the counter collects. */
  amountDue: number;
  deadline: string;
  /** A support case holds it (spec §14, §17): not handed over, and not lapsing, until it resolves. */
  onHold: boolean;
  /** When it ended, as the server says it; absent while it's reserved, and on a copy kept offline from
   * before the list said it. */
  endedAt?: string;
  /** With one a Plan d'offre made alone (Stage 6): no deadline ends it (T43, FQ135). None of its money (T14). */
  plan?: { late: boolean; simulated: boolean };
};

/** The buyer's reservations, with the server's time of the answer (T1: a deadline is read against
 * it). */
export type MyReservations = { items: OwnReservation[]; serverTime: string };

type SummaryBody = ReservationPageBody["items"][number];

/** A variant as a list's photo needs it: its id, title and image, by name. */
const photoOf = (variant: BuyerEntry): BuyerEntry => ({
  kind: "variant",
  id: variant.id,
  title: variant.title,
  attributes: [],
  required: [],
  ...(variant.image ? { image: variant.image } : {}),
});

/** The fields kept, by name: an answer's other fields, today's or a later contract's, never reach
 * the phone's storage (T9's whitelist, on this side). */
export const ownReservation = (summary: SummaryBody): OwnReservation => ({
  id: summary.id,
  reference: summary.reference,
  state: summary.state,
  branch: branchOf(summary),
  title: summary.title,
  photo: photoOf(buyerVariant(summary.product.variant)),
  condition: summary.product.condition,
  quantity: summary.quantity,
  amountDue: summary.amount_due_xof,
  deadline: summary.deadline,
  onHold: summary.on_hold,
  ...(summary.ended_at ? { endedAt: summary.ended_at } : {}),
  ...(summary.campaign ? { plan: { late: summary.campaign.late, simulated: isSimulated(summary.campaign) } } : {}),
});

/** The most reservations the list reads at once: the contract's largest page. À retirer comes first
 * in the server's order, so a long history never hides one to collect. */
export const MY_RESERVATIONS_AT_MOST = 100;

/** `GET /v1/me/reservations`: the buyer's reservations, À retirer first (the nearest deadline
 * first), then the history, the last ended first. */
export const myReservationsQuery = (send: Send) => async (): Promise<Fetched<MyReservations>> => {
  const answer = await fetched(
    send,
    { method: "GET", path: "/v1/me/reservations", query: { limit: MY_RESERVATIONS_AT_MOST } },
    isReservationPage,
  );
  return {
    data: { items: answer.data.items.map(ownReservation), serverTime: answer.data.server_time },
    at: answer.at,
  };
};

/** One of the branch's reservations as the phone keeps it (slice 7c, M12): its card's fields and M12 /
 * Libérée's, nothing else. */
export type ShopReservation = {
  id: string;
  /** Its purchase's reference, which the buyer shows at the counter; never a secret (FQ48). */
  reference: string;
  state: ReservationState;
  /** The variant reserved, by id (M11's line), title and the attributes its card names (F28's
   * « Taille M »), in its condition. */
  variantId: string;
  title: string;
  attributes: OwnAttribute[];
  /** Its catalog photo; none without one. */
  image?: OwnImage;
  condition: "new" | "used";
  quantity: number;
  /** « À encaisser au comptoir » while reserved; « Montant prévu » once it ended. */
  amountDue: number;
  deadline: string;
  /** A support case holds it (spec §14, §17): not handed over, and not lapsing, until it resolves. */
  onHold: boolean;
  /** The line's stock falls short of what its reservations promised (spec §9): still collectable. */
  stockException: boolean;
  /** The purchase it makes (slice 8b): a reserved one opens the counter's handover (M17). */
  purchaseId: string;
  /** With one a Plan d'offre made alone (Stage 6): no deadline ends it (T43, FQ135); its money may be the simulated
   * partner's (T44). */
  plan?: { late: boolean; simulated: boolean };
};

/** The branch's reservations, with the server's time of the answer (T1). */
export type ShopReservations = { items: ShopReservation[]; serverTime: string };

type BranchReservationBody = BranchReservationPageBody["items"][number];

/** The fields kept, by name (T9's whitelist, on this side): of the catalog photo, one public address with its words and
 * kind; never the total or the time it was made. */
export const shopReservation = (body: BranchReservationBody): ShopReservation => ({
  id: body.id,
  reference: body.reference,
  state: body.state,
  variantId: body.product.variant.id,
  title: body.product.variant.title,
  ...soldCard(body.product.variant),
  condition: body.product.condition,
  quantity: body.quantity,
  amountDue: body.amount_due_xof,
  deadline: body.deadline,
  onHold: body.on_hold,
  stockException: body.stock_exception,
  purchaseId: body.purchase_id,
  ...(body.campaign ? { plan: { late: body.campaign.late, simulated: isSimulated(body.campaign) } } : {}),
});

/** The most pages read in one go, 100 each: a pilot branch has far fewer reservations. */
const MOST_PAGES = 10;

/** `GET /v1/branches/{branch_id}/reservations` (M12): every page of the branch's reservations, in the
 * server's order (reserved first, the nearest deadline first; then the others, the newest first),
 * for staff holding `confirm_pickups` (FORBIDDEN otherwise, T20). Each is kept once, where it first
 * came; another branch's reservation in the answer is taken as no answer (T20). */
export const branchReservationsQuery =
  (send: Send, branchId: string) => async (): Promise<Fetched<ShopReservations>> => {
    const items: ShopReservation[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    let at: string | null = null;
    let serverTime = "";
    for (let page = 0; page < MOST_PAGES; page += 1) {
      const answer: Fetched<BranchReservationPageBody> = await fetched(
        send,
        {
          method: "GET",
          path: "/v1/branches/{branch_id}/reservations",
          params: { branch_id: branchId },
          query: { limit: 100, ...(cursor ? { cursor } : {}) },
        },
        isBranchReservationPage,
      );
      if (answer.data.items.some((one) => one.branch.id !== branchId)) throw new FailureError({ kind: "unavailable" });
      at ??= answer.at;
      // The last page's time: the screen moves it on from when the whole list came (T1).
      serverTime = answer.data.server_time;
      for (const one of answer.data.items) {
        if (seen.has(one.id)) continue;
        seen.add(one.id);
        items.push(shopReservation(one));
      }
      cursor = answer.data.next_cursor;
      if (!cursor) break;
    }
    return { data: { items, serverTime }, at };
  };

// Slice 8a: the pickup code, a new one, and when a purchase was handed over.

/** The buyer's pickup code as « Ma réservation » holds it, in memory only (T13): the six digits and
 * nothing else. They stop working at the reservation's deadline, which the reservation gives (spec §14). */
export type TheirCode = { code: string };

/** `GET /v1/reservations/{id}/pickup-code`: the code, for the reservation's buyer alone. A reservation
 * no longer reserved answers STATE_CONFLICT, which the caller reads as « read the reservation again »;
 * an answer for another reservation is no answer. */
export const pickupCodeQuery = (send: Send, reservationId: string) => async (): Promise<Fetched<TheirCode>> => {
  const answer = await fetched(
    send,
    {
      method: "GET",
      path: "/v1/reservations/{reservation_id}/pickup-code",
      params: { reservation_id: reservationId },
    },
    isPickupCode,
  );
  if (answer.data.reservation_id !== reservationId) throw new FailureError({ kind: "unavailable" });
  return {
    data: { code: answer.data.code },
    at: answer.at,
  };
};

/** `POST /v1/reservations/{id}/pickup-code-reissues`: a new code, the old one void at once (spec §14),
 * under one key for every retry (T54). Its answer carries no code: the page reads the new one. */
export async function reissuePickupCode(send: Send, key: string, reservationId: string): Promise<void> {
  const answer = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/reservations/{reservation_id}/pickup-code-reissues",
      params: { reservation_id: reservationId },
      headers: commandHeaders(key),
    },
    isPickupCodeReissue,
  );
  if (answer.data.reservation_id !== reservationId) throw new FailureError({ kind: "unavailable" });
}
