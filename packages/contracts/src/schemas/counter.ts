// The counter (spec §14, §17, §20; ux B22 to B24, B31, M04, M12, M16, M17, W03; T13, T22 to T25, T27,
// T72; ADR-072): a reservation of a private offer, a day's price or a private answer, its pickup code, the
// purchase it makes, the handover and its receipt, a purchase's review, and the public storefront that shows
// reviews. A pickup code is in
// `PickupCode` alone, the answer of `getPickupCode` to the reservation's buyer (T13): never in a list,
// a receipt, an idempotency record or a shop's answer. A shop sees a reservation and a purchase by
// their reference, never a buyer's name or phone (FQ48), and never the request's budget (T8).
import Type from "typebox";

import {
  amountXof,
  BranchRef,
  count,
  cursor,
  displayText,
  id,
  input,
  instant,
  noteText,
  serverTime,
  timedPage,
  version,
  ZoneRef,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CampaignSummary } from "./campaigns.ts";
import { OfferFee, OfferProduct } from "./intents.ts";
import { piecesOfASale, simulated } from "./payments.ts";
import { countUntil, StorefrontPrice, StorefrontProduct } from "./prices.ts";
import { PickupPlace, PublicStorefront } from "./pro.ts";

const PICKUP_DIGITS = "^[0-9]{6}$";

const reference = (description: string) =>
  Type.String({
    pattern: "^[A-Z0-9]{4}-[A-Z0-9]{4}$",
    description: `${description} It names nothing else and is never a secret: the code is (FQ48; T13).`,
  });

const quantity = () => Type.Integer({ minimum: 1, maximum: 1000 });

// Reservations.

export const OfferReservationSource = named(
  "OfferReservationSource",
  "Reserve a private offer, at the version the buyer reviewed (T27).",
  input({
    type: Type.Literal("offer"),
    offer_id: id(),
    offer_version: Type.Integer({
      minimum: 1,
      description:
        "The version reviewed: a newer one, a revision of the request since, or an offer that lapsed answers OFFER_STALE, and the buyer reviews it again (T26, T27).",
    }),
  }),
);

export const DailyPriceReservationSource = named(
  "DailyPriceReservationSource",
  "Reserve at a shop's current price in Le Prix du Jour, at the version the buyer read (T2, T27; ADR-072).",
  input({
    type: Type.Literal("daily_price"),
    price_id: id("`DailyPrice.id`: one branch's and one pack's."),
    price_version: Type.Integer({
      minimum: 1,
      description:
        "`DailyPrice.version`: a price that changed, reached its 24 hours or was withdrawn since answers PRICE_STALE.",
    }),
    accepted_zone_id: opt(
      id(
        "The shop's zone, when it isn't one of Mes zones: the buyer accepts going there, for this reservation alone (T18). Without it, or with another zone, INVALID_REQUEST naming it. A review given it accepts nothing: it shows the address first.",
      ),
    ),
  }),
);

export const PriceAnswerReservationSource = named(
  "PriceAnswerReservationSource",
  "Reserve at a shop's private answer, for the buyer it was given to and nobody else (T11; ADR-072). Its zone is one they asked in.",
  input({
    type: Type.Literal("price_answer"),
    answer_id: id("`PriceAnswer.id`."),
    answer_version: Type.Integer({
      minimum: 1,
      description:
        "`PriceAnswer.version`: an answer given again, taken back or past its 24 hours since answers PRICE_STALE.",
    }),
  }),
);

export const ReservationSource = tagged(
  "ReservationSource",
  "What's reserved: a private offer, a day's price or a private price answer, one kind of reservation after that (ADR-072).",
  "type",
  [OfferReservationSource, DailyPriceReservationSource, PriceAnswerReservationSource],
);

export const ReservationSourceType = named(
  "ReservationSourceType",
  "What it was reserved at: a private offer, a price of the day or a private answer; or campaign, the reservation a Plan d'offre made for a buyer who had paid, once it succeeded (ADR-078). A reservation without it was made at an offer.",
  Type.Enum(["offer", "daily_price", "price_answer", "campaign"]),
);

export const CampaignPurchaseEnd = named(
  "CampaignPurchaseEnd",
  "Why a purchase from a plan ended without a handover: not_supplied, the shop couldn't supply it (F12; FQ140); dispute, a case was decided for the buyer; payment_taken_back, the partner gave the payment back itself (F10). Its buyer always reads why. In the shop, whoever may read a sale's case does too (`manage_branches`; M19); its other people read not_supplied, and of the two others only that it ended: what became of someone's payment isn't theirs to know (T9, T13).",
  Type.Enum(["not_supplied", "dispute", "payment_taken_back"]),
);

export const CampaignPurchase = named(
  "CampaignPurchase",
  "What a Plan d'offre adds to the purchase it made (spec §13; B23, M16, M17; ADR-078). Its buyer paid online before, so nothing is ever taken from them by a deadline (T43).",
  Type.Object({
    campaign_id: id("The plan."),
    final_xof: amountXof(
      "What it's sold at: the plan's « Prix final » for one piece, times how many its buyer took (ADR-095).",
      1,
    ),
    paid_online_xof: amountXof(
      "« Déjà payé en ligne »: the part of the final price paid online. What was paid above it goes back, and isn't here. The rest is what the counter collects. If the shop can't supply it, this is what goes back.",
    ),
    simulated: opt(simulated()),
    late: Type.Boolean({
      description:
        "The last day of collection has passed: it's still there to hand over, and Mon Bro follows it with a case (FQ135). false once it's handed over or ended.",
    }),
    ended_because: opt(CampaignPurchaseEnd),
  }),
);

export const ReservationCreate = named(
  "ReservationCreate",
  "Reserve (spec §14, §28): the source at the version reviewed, then the branch, the variant, the quantity and the total the buyer saw. At the offer's current version, each as that version states it, else INVALID_REQUEST naming the field; an older version answers OFFER_STALE whatever it names. The server checks the source's version, price, branch, zone rules, expiry, registration and free stock again, then reserves, in one transaction (T23, T28). Nothing is paid upfront.",
  input({
    source: ReservationSource,
    branch_id: opt(
      id(
        "With an offer, required: its branch, as reviewed. With a price or an answer, INVALID_REQUEST: each is one branch's, which the buyer knows by its page (T16).",
      ),
    ),
    variant_id: id("The variant, as reviewed."),
    quantity: Type.Integer({
      minimum: 1,
      maximum: 1000,
      description:
        "With an offer, its quantity, as reviewed. With a price or an answer, as many as the buyer wants, 5 at most (FQ115): more answers INVALID_REQUEST naming it.",
    }),
    accepted_total_xof: amountXof(
      'The total the buyer accepted, as "À payer au retrait" showed it: the offer version\'s total, or the price times the quantity.',
      1,
    ),
  }),
);

export const ReservationState = named(
  "ReservationState",
  "reserved: held until its deadline; collected: handed over (spec §14); cancelled by the buyer; expired at its deadline, by the server's clock at every read (T1), whatever the sweep has done, unless a case holds it (`on_hold`); resolved by a support case (spec §17), or, from a plan, ended as `campaign.ended_because` says. One a plan made is never cancelled by its buyer nor expired, and it's ended from the moment its payment is no longer its shop's, whatever job is still to run. Each but reserved releases its units once (A05), a moment later in that one case, or has handed them over. A shop never ends a buyer's reservation (FQ45): one past its deadline is already expired and its units free, so there's nothing for the branch to release.",
  Type.Enum(["reserved", "collected", "cancelled", "expired", "resolved"]),
);

export const ReservationPreview = named(
  "ReservationPreview",
  "What reserving now would hold (B22's review; spec §14: confirm the pickup address, deadline and total before reserving): the deadline by FQ47's rule from the server's clock (T1), where and when to collect, and what the counter collects. Nothing is held or kept.",
  Type.Object({
    branch: BranchRef,
    product: OfferProduct,
    quantity: quantity(),
    total_xof: amountXof("The offer version's total, or the price times the quantity."),
    amount_due_xof: amountXof('"À payer au retrait".'),
    deadline: instant("The deadline a reservation made now would have."),
    pickup: PickupPlace,
    server_time: serverTime(),
  }),
);

const reservedTerms = {
  id: id(),
  source: opt(ReservationSourceType),
  reference: reference("Its purchase's reference, which the buyer shows at the counter beside the code."),
  state: ReservationState,
  branch: BranchRef,
  product: OfferProduct,
  quantity: quantity(),
  total_xof: amountXof("The accepted total, kept as reserved (T72)."),
  amount_due_xof: amountXof(
    '"À payer au retrait": what the counter collects. Nothing is paid upfront (spec §14), but for a plan\'s: 0 when all of it was paid online, and once it ended.',
  ),
  deadline: instant(
    "For a plan's, the end of its last day of collection, after which it still waits (`campaign.late`). Otherwise, when the hold ends (FQ47's default: 24 hours after reserving, moved to the end of the branch's next opening period if that falls while it's closed; never shorter), snapshotted. While a case holds it, it waits: the case's resolution releases the reservation once or sets a new deadline (slice 8).",
  ),
  on_hold: Type.Boolean({
    description:
      "A support case holds it (spec §14, §17): it can't be handed over, and doesn't lapse, until the case resolves; the buyer can still cancel it, unless a plan made it. Nothing is cancelled silently.",
  }),
  stock_exception: Type.Boolean({
    description:
      "While it reads reserved: its branch's line has fewer units than it promised (spec §9), a count or a discrepancy having found fewer than its reservations hold, until units received, a release or a count cover them. Every reservation of the line reads it while that lasts. The reservation stays counted and can still be collected at its accepted terms or cancelled, while operations follow up. It holds nothing by itself.",
  }),
  campaign: opt(CampaignPurchase),
  purchase_id: id("The purchase it makes, which the handover completes."),
  created_at: instant("When it was reserved."),
};

export const Reservation = named(
  "Reservation",
  "A reservation, for its buyer (B22, B23): the terms of its offer, its price or its answer as reserved (T72), the branch and where to collect, the deadline and what the counter collects. Never the pickup code itself (T13): `getPickupCode` reads it.",
  Type.Object({
    ...reservedTerms,
    version: version(),
    intent_id: opt(id("With an offer alone: the request it reserves for.")),
    offer_id: opt(id("With an offer alone.")),
    offer_version: opt(Type.Integer({ minimum: 1, description: "With an offer alone: the version reserved." })),
    payment_id: opt(
      id("With a plan alone: its payment (`getPaymentAttempt`), where what comes back and the way to help are."),
    ),
    unit_price_xof: amountXof("One unit's price."),
    fees: Type.Array(OfferFee),
    pickup: PickupPlace,
    branch_standing: Type.Enum(["active", "suspended"], {
      description:
        "suspended: the branch was suspended after the reservation, which can still be collected until its deadline (FQ46), or after it for a plan's; nothing new starts there.",
    }),
    storefront_id: opt(id("The branch's public storefront (B31), once published.")),
    thread_id: opt(id("The thread with the branch about the offer, still linked (spec §14).")),
    server_time: serverTime(),
  }),
);

export const ReservationSummary = named(
  "ReservationSummary",
  "A reservation in the buyer's list (B22 / Mes réservations; B04's pickup due), with its product as the reservation carries it (the variant at the catalog version reserved, its approved image if any, its condition and whether it's an alternative).",
  Type.Object({
    id: id(),
    reference: reference("Its purchase's reference."),
    state: ReservationState,
    branch: BranchRef,
    title: Type.String({ description: "The product's title, as reserved." }),
    product: OfferProduct,
    quantity: quantity(),
    amount_due_xof: amountXof("What the counter collects."),
    deadline: instant("When the hold ends; for a plan's, the end of its last day of collection."),
    on_hold: Type.Boolean(),
    stock_exception: Type.Boolean(),
    campaign: opt(CampaignPurchase),
    ended_at: opt(
      instant(
        "When it ended, absent while it's reserved: the handover, the buyer's cancellation or the case's resolution, or whatever ended a plan's (`campaign.ended_because`); for one that expired, its deadline, whenever its units were released (T1).",
      ),
    ),
  }),
);

export const ReservationPage = timedPage(
  "ReservationPage",
  "The buyer's reservations, each state as of this read (T1): À retirer first (reserved, the nearest deadline first), then the history, the last ended first (`ended_at`); then id.",
  ReservationSummary,
);

export const PickupCode = named(
  "PickupCode",
  "The buyer's pickup code (B23): shown only to the reservation's buyer, on any of their devices, from the server's encrypted copy (T13), while the reservation is reserved. Shown at the counter only after the buyer has checked the goods and the cashier the amount (spec §14). What to do at the counter is the app's own copy (ux B23), not the branch's.",
  Type.Object({
    reservation_id: id(),
    code: Type.String({
      pattern: PICKUP_DIGITS,
      description: "Six digits. Never logged, cached, notified or sent anywhere else (T13).",
    }),
    expires_at: instant(
      "When it stops working: the reservation's deadline. A plan's still works after it, until the handover (FQ135).",
    ),
    server_time: serverTime(),
  }),
);

export const PickupCodeReissue = named(
  "PickupCodeReissue",
  "A new pickup code issued and the old one void (spec §14; T13), audited. It carries no code, since a command's answer is kept for its retries: the buyer reads the new one through `getPickupCode`.",
  Type.Object({
    reservation_id: id(),
    reissued_at: instant("When the old code stopped working."),
    server_time: serverTime(),
  }),
);

export const BranchReservation = named(
  "BranchReservation",
  "A reservation at the branch, for its staff (M12): its reference, product, quantity, what the counter collects and its deadline, its state as of this read (T1); no code, buyer name or phone (T13; FQ48), and nothing of the request but what was reserved (T8).",
  Type.Object(reservedTerms),
);

export const BranchReservationPage = timedPage(
  "BranchReservationPage",
  "The branch's reservations (M12), each state as of this read (T1): reserved first, the nearest deadline first, then the others, the last reserved first; then id.",
  BranchReservation,
);

// Reviews (spec §20; FQ44).

const rating = (description: string) => Type.Integer({ minimum: 1, maximum: 5, description });

const ratingFields = {
  price_compliance: rating("The price charged was the price agreed."),
  accuracy: rating("The item was as described."),
  availability: rating("The item was there."),
  service: rating("The welcome and the help."),
  collection: rating("The pickup itself."),
};

export const ReviewCreate = named(
  "ReviewCreate",
  "Review a purchase once it was handed over (spec §20): five ratings kept apart, each from 1 to 5, and an optional short text, which refuses phone numbers where it's written (T13).",
  input({ ...ratingFields, text: opt(noteText(500, "What the buyer adds.")) }),
);

export const ReviewResponse = named(
  "ReviewResponse",
  "The branch's one response to a review (spec §20).",
  Type.Object({ text: Type.String(), responded_at: instant("When it was written.") }),
);

const reviewFields = {
  id: id(),
  ...ratingFields,
  text: opt(Type.String()),
  purchase_month: Type.String({
    pattern: "^[0-9]{4}-(0[1-9]|1[0-2])$",
    description:
      '"Achat vérifié" with the month of the purchase (FQ44): never its day, the purchase, its price or the buyer.',
  }),
  response: opt(ReviewResponse),
};

export const PublicReview = named(
  "PublicReview",
  "A review as anyone reads it (W03, B31; FQ44): the ratings, the text, the purchase's month and the branch's response; never the buyer's name, the purchase or its price. A review Studio hid is never one.",
  Type.Object(reviewFields),
);

const hidden = Type.Boolean({ description: "Hidden by Studio, its reason kept: no longer public (FQ44)." });

export const MyReview = named(
  "MyReview",
  "A review, for its author (B24): as public, with when it was written and whether Studio hid it; never who reported it (spec §20).",
  Type.Object({ ...reviewFields, hidden, created_at: instant("When it was written.") }),
);

export const BranchReview = named(
  "BranchReview",
  "A review, for the branch reviewed: as public, with whether it reported it and whether Studio hid it (spec §20: a shop can report a review, never edit or remove it); once hidden, without its text (FQ91). No time beyond the purchase's month, so a shop can't match it to a handover (FQ44).",
  Type.Object({
    ...reviewFields,
    branch: BranchRef,
    hidden,
    reported: Type.Boolean({ description: "The branch reported it and Studio hasn't decided yet." }),
  }),
);

export const BranchReviewPage = timedPage(
  "BranchReviewPage",
  "The branch's reviews, for its staff: the newest first, then id.",
  BranchReview,
);

export const ReviewResponseCreate = named(
  "ReviewResponseCreate",
  "The branch's one response (spec §20), the branch named by the path (T20). It refuses phone numbers where it's written (T13).",
  input({ text: noteText(500, "The response.") }),
);

// Rounded to one decimal by the server; no `multipleOf`, which binary fractions would fail (4.3 / 0.1).
const average = (description: string) => opt(Type.Number({ minimum: 1, maximum: 5, description }));

export const RatingSummary = named(
  "RatingSummary",
  "The branch's visible reviews, counted, and averaged per rating to one decimal (W03); only a perfect average reads 5 (4.96 reads 4.9). With none, the averages are absent.",
  Type.Object({
    reviews: count("Visible reviews."),
    price_compliance: average("Price compliance's average."),
    accuracy: average("Accuracy's average."),
    availability: average("Availability's average."),
    service: average("Service's average."),
    collection: average("Collection's average."),
  }),
);

export const PublicReviewPage = named(
  "PublicReviewPage",
  "A storefront's verified-purchase reviews (W03, B31; FQ44), the newest first, then id, with their summary as of this read.",
  Type.Object({
    summary: RatingSummary,
    items: Type.Array(PublicReview),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
  }),
);

// Purchases and the handover.

export const PurchaseState = named(
  "PurchaseState",
  "ready: to hand over, once the buyer has checked the goods; collected: handed over, with its receipt; cancelled: its reservation ended without a handover, as of each read (T1): its deadline passing included, but for a plan's, which waits (FQ135); and for a plan's, from the moment its payment is no longer its shop's, whatever job is still to run. A case's hold is `on_hold`, beside the state, as a refund's state will be (spec §27; M16: sale and refund stay apart).",
  Type.Enum(["ready", "collected", "cancelled"]),
);

export const Receipt = named(
  "Receipt",
  "The handover's receipt, immutable (spec §14; B24, M17): the product as reserved, the branch, the warranty and the fees when an offer's version or a plan stated them, what was paid at the counter and through the partner, what remains, and when it was handed over.",
  Type.Object({
    product: OfferProduct,
    quantity: quantity(),
    branch: BranchRef,
    warranty_months: opt(
      Type.Integer({
        minimum: 0,
        description:
          "The warranty of the offer's version or of the plan, in months: 0 for none (T72). Absent for a price or a private answer, where the shop stated none either way.",
      }),
    ),
    fees: Type.Array(OfferFee, {
      description: "The fees of the offer's version reserved, in the total (spec §5): none when empty (T72).",
    }),
    total_xof: amountXof("The accepted total; a plan's final price, for all its pieces."),
    paid_at_counter_xof: amountXof("Collected at the counter."),
    paid_online_xof: amountXof(
      "The part of the total collected through the payment partner: 0 but for a plan's. What a buyer paid above the final price isn't here: it goes back.",
    ),
    outstanding_xof: amountXof(
      "What the buyer still owes after the handover: 0 in Stage 2, where the counter collects the whole balance; B24's line (ux B22, B24).",
    ),
    counter_receipt_reference: opt(Type.String({ description: "The shop's own receipt number, when money was due." })),
    handed_over_at: instant("When the handover was recorded, by the server's clock (T1)."),
  }),
);

const purchaseFields = {
  id: id(),
  reference: reference("The reference the buyer shows at the counter."),
  state: PurchaseState,
  branch: BranchRef,
  product: OfferProduct,
  quantity: quantity(),
  amount_due_xof: amountXof("What the counter collects now: 0 once handed over."),
  on_hold: Type.Boolean({ description: "A support case holds it: not handed over until the case resolves." }),
  reservation_id: id(),
  deadline: instant(
    "Its reservation's deadline: after it, nothing is handed over unless a case held it, or a plan made it (`campaign.late`).",
  ),
  campaign: opt(CampaignPurchase),
  receipt: opt(Receipt),
  server_time: serverTime(),
};

export const Purchase = named(
  "Purchase",
  "A purchase, for its buyer (B23, B24): its state, its receipt once handed over, and its review once given.",
  Type.Object({
    ...purchaseFields,
    payment_id: opt(id("With a plan alone: its payment (`getPaymentAttempt`).")),
    review: opt(MyReview),
    reviewable: Type.Boolean({ description: "Handed over and not yet reviewed: one review per purchase (spec §20)." }),
  }),
);

export const PurchaseSummary = named(
  "PurchaseSummary",
  "A purchase in the buyer's history.",
  Type.Object({
    id: id(),
    reference: reference("Its reference."),
    state: PurchaseState,
    branch: BranchRef,
    title: Type.String({ description: "The product's title, as reserved." }),
    quantity: opt(piecesOfASale()),
    total_xof: amountXof("The accepted total; a plan's final price, for all its pieces."),
    handed_over_at: opt(instant("When it was handed over.")),
    on_hold: Type.Boolean(),
    reviewable: Type.Boolean(),
    campaign: opt(CampaignPurchase),
  }),
);

export const PurchasePage = timedPage(
  "PurchasePage",
  "The buyer's purchases, the newest first, then id.",
  PurchaseSummary,
);

export const BranchPurchase = named(
  "BranchPurchase",
  "A purchase at the branch, for its staff at the counter (M16, M17): the reference, the product, the quantity and what to collect, the receipt once handed over, and the role of the staff member who confirmed it. No code, buyer name or phone (T13; FQ48).",
  Type.Object({
    ...purchaseFields,
    handed_over_by: opt(
      Type.Enum(["owner", "cashier"], {
        description:
          "The role of the staff member who confirmed the handover, kept for audit; never on the buyer's receipt.",
      }),
    ),
  }),
);

export const BranchPurchaseSummary = named(
  "BranchPurchaseSummary",
  "A purchase in the branch's fulfilment board (M16), with its product as the purchase carries it (the variant at the catalog version reserved, its approved image if any, its condition and whether it's an alternative).",
  Type.Object({
    id: id(),
    reference: reference("Its reference."),
    state: PurchaseState,
    title: Type.String({ description: "The product's title, as reserved." }),
    product: OfferProduct,
    quantity: quantity(),
    amount_due_xof: amountXof("What the counter collects now."),
    on_hold: Type.Boolean(),
    deadline: instant("Its reservation's deadline."),
    campaign: opt(CampaignPurchase),
    handed_over_at: opt(instant("When it was handed over.")),
  }),
);

export const BranchPurchasePage = timedPage(
  "BranchPurchasePage",
  "The branch's purchases (M16), each state as of this read (T1): ready first, the nearest deadline first, then the others, the newest first; then id.",
  BranchPurchaseSummary,
);

export const Redemption = named(
  "Redemption",
  "\"Confirmer la remise\" (M17; spec §14, §28): the branch, the code the buyer presents, the amount the cashier confirmed received or verified, and the shop's receipt number when money was due. The code is compared and never kept: the record of the request for its retries digests the body with the code replaced by its keyed digest (`PICKUP_KEY`'s), so no unkeyed hash of six digits is kept (T13).",
  input({
    branch_id: id("The branch whose counter it is (T20)."),
    code: Type.String({ pattern: PICKUP_DIGITS, description: "The six digits the buyer presents." }),
    expected_balance_xof: amountXof(
      "The amount to collect the cashier confirmed: another answers BALANCE_CHANGED, and nothing is recorded.",
    ),
    counter_receipt_reference: opt(
      displayText(
        40,
        "The shop's receipt number, as written: required when money is due, else INVALID_REQUEST naming it.",
      ),
    ),
  }),
);

export const BranchDashboard = named(
  "BranchDashboard",
  "Espace Pro's Accueil for the active branch (M04): its counts, each only for a task the caller's capabilities there allow (T20); a count the caller can't act on is absent, never zero.",
  Type.Object({
    branch: BranchRef,
    pickups_due: opt(
      count("With `confirm_pickups`: reservations to hand over before their deadline, and a plan's after it too."),
    ),
    on_hold: opt(count("With `confirm_pickups`: purchases a case holds.")),
    stock_exceptions: opt(
      count("With `adjust_stock`: lines with fewer units than they promised, until covered (spec §9)."),
    ),
    unanswered_leads: opt(
      count(
        "With `answer_requests`: open leads without the branch's offer, as the eligibility predicate admits them now (T65; FQ69).",
      ),
    ),
    offers_to_reconfirm: opt(
      count("With `answer_requests`: offers waiting for reconfirmation after a revision (T26)."),
    ),
    prices_to_confirm: opt(
      count(
        "With `confirm_prices`, and while its prices can reach buyers (no `hidden_reason` on its price list): the lines last confirmed in stock whose 24 hours have passed (expired) or that Mon Bro withdrew (withdrawn). A pack never priced isn't counted.",
      ),
    ),
    price_inquiries: opt(
      count(
        "With `confirm_prices`: the packs whose price a buyer waits for (`BranchPriceInquiry.waiting`), once each.",
      ),
    ),
    case_questions: opt(
      count(
        "The shop's cases with a question from Mon Bro that waits for an answer (M19, `question.waits`), among those the caller may read (`listBranchCases`): « 1 question de Mon Bro ». Absent for anyone who may read none.",
      ),
    ),
    server_time: serverTime(),
  }),
);

// The public storefront (W03, B31; spec §18; FQ42, FQ44).

export const StorefrontLink = named(
  "StorefrontLink",
  "Another published branch of the same merchant, for B31's toggle between branches: its storefront's public id, name, zone and standing, as its own storefront shows them, and nothing else (T9, T16).",
  Type.Object({
    public_id: id(),
    name: Type.String(),
    zone: ZoneRef,
    standing: Type.Enum(["verified", "restricted", "closed"], { description: "As `PublicStorefront.standing`." }),
  }),
);

export const PublicStorefrontView = named(
  "PublicStorefrontView",
  "A branch's public storefront (W03, B31): the same `PublicStorefront` projection as M20's preview (T9), the merchant's other published branches, and `server_time` for \"closed today\". Its prices are the shop's own confirmed retail prices (T11), its products those it has now, never how many (ADR-099; T10), and its Plans d'offre those it published. Its reviews are `listStorefrontReviews`'.",
  Type.Object({
    storefront: PublicStorefront,
    other_branches: Type.Array(StorefrontLink, { description: "Empty when the merchant has one published branch." }),
    prices: opt(
      Type.Array(StorefrontPrice, {
        maxItems: 100,
        description:
          "Its prices that count now, by the comparison's own rule, the latest confirmed first, then by title, then id (spec §18): the first hundred. Empty with none.",
      }),
    ),
    price_count: opt(count("How many of its prices count now, those past the hundredth included. Sent with `prices`.")),
    counted_until: countUntil(
      "the prices `price_count` counts, those past the hundredth included",
      "the shop may confirm a price, or take one down,",
    ),
    products: opt(
      Type.Array(StorefrontProduct, {
        maxItems: 100,
        description:
          "What it has now (ADR-099): those with a price that counts first, then the others, each by title, then id: the first hundred. Empty with none, and for a branch that takes no buyers. Always sent; optional until both apps read it.",
      }),
    ),
    product_count: opt(count("How many products it has now, those past the hundredth included. Sent with `products`.")),
    campaigns: opt(
      Type.Array(CampaignSummary, {
        maxItems: 100,
        description:
          "Its Plans d'offre open or about to open, as « Bons plans » lists them (`listCampaigns`): the soonest to close first, then id. One that takes nobody new is there too, `suspended`, whatever the shop's standing, and where its zone is closed: a plan that runs is never said not to (FQ143). Empty with none; absent from an answer that doesn't say.",
      }),
    ),
    server_time: serverTime(),
  }),
);
