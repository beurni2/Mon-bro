// The counter's operations (spec §14, §17, §18, §20, §28; ux B22 to B24, B31, M04, M12, M16, M17, W03;
// T13, T20, T22 to T25, T27, T54, T72): reserving a private offer, a day's price or a private answer, the
// buyer's pickup code, the branch's reservations and purchases, the handover, the buyer's purchases, reviews
// and the public storefront. A branch's operations name the branch (T20): the caller's capability there is checked
// before the record is looked up, so FORBIDDEN says nothing of what exists, and another branch's
// record answers NOT_FOUND, exactly as one that doesn't exist (T7). Every state is as of the read,
// by the server's clock (T1). Built by Stage 2's slices 5 (reservations, the code, M12), 6 (the
// handover, purchases, reviews, M04) and 7 (the storefront).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as c from "../schemas/counter.ts";
import { ReportCreate, ReportReceipt } from "../schemas/intents.ts";

const PRICE_CHECKS =
  "At a day's price or a private answer (Stage 3; ADR-072), in this order: a price that isn't there, or an answer that isn't the caller's, NOT_FOUND (T7, T11); a price that no longer counts or an answer that no longer holds, its shop no longer selling the pack or suspended, or a pack no longer followed, whatever version is named, then an older version, PRICE_STALE, with no reason told; a version it hasn't reached, INVALID_REQUEST naming it; at the current version, `branch_id` sent, another variant, a sixth unit, another total, or a shop outside Mes zones without `accepted_zone_id` (T18), INVALID_REQUEST naming it; the same buyer already holding a reservation of this pack there at such a price, STATE_CONFLICT (FQ115); an account already holding five at such prices, across every shop, RESERVATION_LIMIT (FQ117); a line the branch doesn't count or with too few free units, STOCK_CONFLICT with what is available (FQ111). An account reviews and reserves at such prices at most 60 times in 10 minutes, RATE_LIMITED past it.";

const RESERVE_CHECKS =
  "At an offer, in this order: an offer the caller can't see (another buyer's, one above the budget, or one that isn't there) answers NOT_FOUND before any term is compared (T7, T8); no `branch_id`, INVALID_REQUEST naming it; a version the offer hasn't reached, INVALID_REQUEST naming `source.offer_version`; at the offer's current version, a branch, variant, quantity or total other than its own, INVALID_REQUEST naming it; an older version, whatever terms it names (so no answer tells apart a version the buyer can't read: T8), a revision of the request since or a lapsed validity, OFFER_STALE (T26, T27); an offer withdrawn, declined, suspended or reserved, a request reserved (another of its offers is held), closed, fulfilled or removed (FQ74), a registration paused, unavailable or removed, a variant archived, or a branch suspended, its zone closed or its merchant no longer approved since (A14; FQ46), STATE_CONFLICT; an expired request, INTENT_EXPIRED; too little free stock, STOCK_CONFLICT with what is available. An offer whose product Studio merged into another since is reserved as it stands: the product it agreed is the one named, reviewed and kept (T72), and the unit is taken from its branch's line of the one it became (T64); a merge that commits while the reservation waits for it, OFFER_STALE.";

export const COUNTER_OPERATIONS: Operation[] = [
  {
    id: "previewReservation",
    method: "post",
    path: "/v1/reservation-previews",
    summary: "Review a reservation before making it",
    description: `For the offer's buyer, the buyer a private answer was given to, or anyone signed in at a day's price (B22's review; spec §14: confirm the pickup address, deadline and total before reserving): the deadline reserving now would give, by FQ47's rule from the server's clock (T1), where and when to collect, and what the counter collects. Nothing is held or kept. The same body and checks as \`createReservation\`: ${RESERVE_CHECKS} ${PRICE_CHECKS}`,
    body: c.ReservationCreate,
    ok: { status: 200, json: c.ReservationPreview },
    errors: ["OFFER_STALE", "PRICE_STALE", "STOCK_CONFLICT", "STATE_CONFLICT", "RESERVATION_LIMIT", "INTENT_EXPIRED"],
  },
  {
    id: "createReservation",
    method: "post",
    path: "/v1/reservations",
    summary: "Reserve",
    description: `For the offer's buyer, or a signed-in buyer at a day's price or at the answer given to them (B22; spec §14, §28; T19): one transaction checks the source's version, price, branch, zone rules, expiry and registration and the free stock again, allocates the units, snapshots the terms (T72), creates the reservation and its purchase, moves an offer's request to reserved and issues one pickup code (T23, T24). "À payer au retrait": nothing is paid upfront. ${RESERVE_CHECKS} ${PRICE_CHECKS} Nothing is reserved on any error.`,
    idempotent: true,
    body: c.ReservationCreate,
    ok: { status: 201, json: c.Reservation },
    errors: ["OFFER_STALE", "PRICE_STALE", "STOCK_CONFLICT", "STATE_CONFLICT", "RESERVATION_LIMIT", "INTENT_EXPIRED"],
  },
  {
    id: "getReservation",
    method: "get",
    path: "/v1/reservations/{reservation_id}",
    summary: "Read a reservation",
    description:
      "For its buyer alone (B22, B23): the terms as reserved, where and when to collect, what the counter collects and `server_time` for the deadline (T1). A reservation past its deadline reads expired at this read, whatever the sweep has done, unless a case holds it. Never the code (T13). Anyone else gets NOT_FOUND (T7).",
    ok: { status: 200, json: c.Reservation },
  },
  {
    id: "listMyReservations",
    method: "get",
    path: "/v1/me/reservations",
    summary: "List the buyer's reservations",
    description:
      "The signed-in buyer's reservations (B22 / Mes réservations; B04's pickup due), by state as of this read (T1).",
    query: Type.Object({ state: opt(c.ReservationState), ...pageQuery }),
    ok: { status: 200, json: c.ReservationPage },
  },
  {
    id: "cancelReservation",
    method: "post",
    path: "/v1/reservations/{reservation_id}/cancellation",
    summary: "Cancel a reservation",
    description:
      "For its buyer (B22): the units return to free stock once (A05), the code stops working, an offer's request is active again if it's still valid (spec §4, §14), and the thread and history stay linked. A reservation a case holds can be cancelled too: the case goes on (spec §17). A retry with the same key answers the cancellation it made; a reservation no longer reserved, or one a plan made, whose buyer may leave only before the close, answers STATE_CONFLICT.",
    idempotent: true,
    versioned: true,
    ok: { status: 201, json: c.Reservation },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "getPickupCode",
    method: "get",
    path: "/v1/reservations/{reservation_id}/pickup-code",
    summary: "Show the pickup code",
    description:
      "For the reservation's buyer alone, on any of their devices (B23; spec §14; T13): the code, from its encrypted copy, with `Cache-Control: no-store` as every answer. The only answer that carries it: never a list, a receipt, a command's answer, an outbox event or a log. A reservation no longer reserved answers STATE_CONFLICT. While a case holds it the code is shown, and the handover refuses it until the case resolves. Anyone else gets NOT_FOUND (T7).",
    ok: { status: 200, json: c.PickupCode },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "reissuePickupCode",
    method: "post",
    path: "/v1/reservations/{reservation_id}/pickup-code-reissues",
    summary: "Issue a new pickup code",
    description:
      "For its buyer (B23): a new code, the old one void at once, the reissue audited and throttled (spec §14; T13): an account asks for 5 reissues in an hour from the first, each try counted whether or not it reissues, then RATE_LIMITED with `retry_after_seconds`, before anything is looked up (nothing kept, so the same key may be sent again); a retry under a key already answered is never limited. The answer carries no code; `getPickupCode` reads the new one. A redemption racing it decides with the code current when it takes the credential's lock. A reservation no longer reserved answers STATE_CONFLICT.",
    idempotent: true,
    ok: { status: 201, json: c.PickupCodeReissue },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listBranchReservations",
    method: "get",
    path: "/v1/branches/{branch_id}/reservations",
    summary: "List the branch's reservations",
    description:
      "For staff of the branch holding `confirm_pickups` (M12; T20): its reservations by reference, product, quantity, amount to collect and deadline, by state as of this read (T1); never a code, a buyer's name or phone (T13; FQ48), nor anything of the request but what was reserved (T8). A lapsed one reads expired, its units already free: a shop never ends a buyer's reservation (FQ45). Other staff there get FORBIDDEN.",
    query: Type.Object({ state: opt(c.ReservationState), ...pageQuery }),
    ok: { status: 200, json: c.BranchReservationPage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "listBranchPurchases",
    method: "get",
    path: "/v1/branches/{branch_id}/purchases",
    summary: "List the branch's purchases",
    description:
      "For staff of the branch holding `confirm_pickups` (M16): its purchases by M16's filters, as of this read (T1), or the one with the reference the buyer shows (spec §14: an authorized cashier looks up the branch's order without the secret). A reference from another branch lists nothing. Never a code, a buyer's name or phone (T13; FQ48). Staff holding `publish_offers` alone, a manager, read the purchases plans made, and no other: M15's « Voir les réservations à remettre », and « Je ne peux pas fournir » (FQ140). Other staff there get FORBIDDEN.",
    query: Type.Object({
      view: opt(
        Type.Enum(["ready", "on_hold", "collected", "cancelled"], {
          description: "M16's filters: ready and not held; held by a case; collected; cancelled.",
        }),
      ),
      reference: opt(
        Type.String({ pattern: "^[A-Z0-9]{4}-[A-Z0-9]{4}$", description: "Only the purchase with this reference." }),
      ),
      campaign_id: opt(id("Only the purchases this plan of the branch made.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: c.BranchPurchasePage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "getBranchPurchase",
    method: "get",
    path: "/v1/branches/{branch_id}/purchases/{purchase_id}",
    summary: "Read a purchase at the counter",
    description:
      "For staff of the branch holding `confirm_pickups` (M17): what to hand over and collect, and its state now, which the app reads again after a timeout before showing any action (spec §14: recover by fetching its current state). Staff holding `publish_offers` alone read one a plan made (FQ140); any other answers them NOT_FOUND. Other staff there get FORBIDDEN; another branch's, NOT_FOUND (T7).",
    ok: { status: 200, json: c.BranchPurchase },
    errors: ["FORBIDDEN"],
  },
  {
    id: "redeemPurchase",
    method: "post",
    path: "/v1/purchases/{purchase_id}/redeem",
    summary: "Confirm the handover",
    description:
      "\"Confirmer la remise\" (M17; spec §14, §28; T25; A10): for staff holding `confirm_pickups` at the purchase's branch, the branch named in the body. In one transaction the server checks the code, the branch, the deadline, any hold and the purchase's state, then records the redemption, the fulfilment, the stock's handover and the sale, and answers the immutable receipt; an offer's request is fulfilled (spec §4). A retry with the same key answers the recorded receipt. In this order: without `confirm_pickups` at the branch named, FORBIDDEN, before the purchase is looked up; a purchase not at that branch, NOT_FOUND (T7); one handed over or cancelled, STATE_CONFLICT; one a case holds, PURCHASE_ON_HOLD; one past its deadline, STATE_CONFLICT, as the board shows it, unless a plan made it (FQ135); an amount to collect other than the one the cashier confirmed, BALANCE_CHANGED; money to collect without the shop's receipt number, INVALID_REQUEST naming `counter_receipt_reference`; then the limits, in a transaction before the handover's: once the purchase has had 5 attempts in 15 minutes, by any staff, or the staff account, across its sessions, 30 in 15 minutes that handed nothing over, RATE_LIMITED with the seconds left; then fewer units on the shelf than the reservation holds (a count or a discrepancy found them gone, spec §9), STATE_CONFLICT; then the code: a wrong or replaced one answers PICKUP_CODE_REFUSED, the same for each, saying nothing about any buyer. An attempt that reaches the limits and passes them is kept (the staff account, the request and the time, never the code) and counts, whatever follows; the refusals before the limits count nothing, and a retry of an answered key is never limited. Nothing else is recorded on any error. A purchase made before its branch's suspension can still be handed over until its deadline (FQ46), or after it when a plan made it.",
    idempotent: true,
    body: c.Redemption,
    ok: { status: 201, json: c.BranchPurchase },
    errors: ["FORBIDDEN", "PICKUP_CODE_REFUSED", "STATE_CONFLICT", "PURCHASE_ON_HOLD", "BALANCE_CHANGED"],
  },
  {
    id: "getPurchase",
    method: "get",
    path: "/v1/purchases/{purchase_id}",
    summary: "Read a purchase",
    description:
      "For its buyer alone (B23, B24): its state, its receipt once handed over, and its review. Anyone else gets NOT_FOUND (T7).",
    ok: { status: 200, json: c.Purchase },
  },
  {
    id: "listMyPurchases",
    method: "get",
    path: "/v1/me/purchases",
    summary: "List the buyer's purchases",
    description: "The signed-in buyer's purchases (B24 / Mes achats), by state as of this read (T1).",
    query: Type.Object({ state: opt(c.PurchaseState), ...pageQuery }),
    ok: { status: 200, json: c.PurchasePage },
  },
  {
    id: "getBranchDashboard",
    method: "get",
    path: "/v1/branches/{branch_id}/dashboard",
    summary: "Read the branch's dashboard",
    description:
      "For staff of the branch (M04): its counts, each only for a capability the caller holds there (T20): a count they can't act on is absent. Counts only, naming no buyer (T8, T13).",
    ok: { status: 200, json: c.BranchDashboard },
  },
  {
    id: "createReview",
    method: "post",
    path: "/v1/purchases/{purchase_id}/review",
    summary: "Review a purchase",
    description:
      "For the purchase's buyer, once it was handed over (spec §20; B24): five ratings kept apart and an optional text. One review per purchase: a retry with the same key answers the review it made; a purchase not handed over or already reviewed answers STATE_CONFLICT. It's public at once as FQ44 says, without the buyer's name.",
    idempotent: true,
    body: c.ReviewCreate,
    ok: { status: 201, json: c.MyReview },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listBranchReviews",
    method: "get",
    path: "/v1/branches/{branch_id}/reviews",
    summary: "List the branch's reviews",
    description:
      "For the branch's owner or a manager there, holding `manage_branches` (spec §20; FQ70): every review of it, those Studio hid included, with its response, to respond or report. Never the buyer, the purchase or a time beyond the purchase's month (FQ44). Other staff there get FORBIDDEN.",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: c.BranchReviewPage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "respondToReview",
    method: "post",
    path: "/v1/branches/{branch_id}/reviews/{review_id}/response",
    summary: "Respond to a review",
    description:
      "For the branch's owner or a manager there, holding `manage_branches` (FQ70): its one public response (spec §20). Other staff there get FORBIDDEN. A retry with the same key answers the response it made; a second response, or one to a review Studio hid, answers STATE_CONFLICT. A shop never edits or removes a review.",
    idempotent: true,
    body: c.ReviewResponseCreate,
    ok: { status: 201, json: c.BranchReview },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "reportReview",
    method: "post",
    path: "/v1/branches/{branch_id}/reviews/{review_id}/reports",
    summary: "Report a review",
    description:
      "For the branch's owner or a manager there, holding `manage_branches` (FQ70): to Studio, which keeps or hides it with a reason (spec §20; FQ44); it stays public until then, and its author isn't told who reported it. Other staff there get FORBIDDEN. A retry with the same key answers the report it made; reporting again while Studio hasn't decided changes nothing; a review Studio kept may be reported again, and one it hid answers STATE_CONFLICT.",
    idempotent: true,
    body: ReportCreate,
    ok: { status: 201, json: ReportReceipt },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "getPublicStorefront",
    method: "get",
    path: "/v1/storefronts/{public_id}",
    summary: "Read a public storefront",
    description:
      "A branch's storefront as anyone reads it (W03, B31; spec §18): the same `PublicStorefront` projection as M20's preview (T9), the shop's prices that count now (spec §6), the products it has now (ADR-099), its Plans d'offre that take buyers now or will, and the merchant's other published branches. A restricted or closed branch reads so (FQ42), and a link to it still explains it. An unknown or unpublished `public_id` answers NOT_FOUND alike (T7, T16). Public.",
    public: true,
    ok: { status: 200, json: c.PublicStorefrontView },
  },
  {
    id: "listStorefrontReviews",
    method: "get",
    path: "/v1/storefronts/{public_id}/reviews",
    summary: "Read a storefront's reviews",
    description:
      "The branch's visible reviews, each linked to a completed purchase (W03, B31; spec §20; FQ44): the ratings, the text, the purchase's month and the branch's response, never the buyer's name, the purchase or its price; with their summary. An unknown or unpublished `public_id` answers NOT_FOUND alike (T7, T16). Public.",
    public: true,
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: c.PublicReviewPage },
  },
];
