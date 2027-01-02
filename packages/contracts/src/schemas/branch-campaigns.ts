// Plans d'offre as their shop prepares, publishes and follows them (spec §10, §12, §13, §18, §30; ux §16; M13 to M16, M18;
// T9, T10, T20, T23, T31, T32, T34, T36 to T38, T72). Declared in Stage 6's contract, part 2
// (`docs/plans/stage-6-api.md` sections 3, 4, 7 and 8). A draft stays on the shop's phone: the server checks it and
// keeps nothing before it's published. The three numbers of T10, paid, being paid and free, are here and in Studio
// alone. No buyer is ever named, here or in the purchases a plan makes (T9, T13).
import Type from "typebox";

import { amountXof, count, id, input, instant, noteText, serverTime, timedPage, totalXof } from "../common.ts";
import { named, opt } from "../registry.ts";
import {
  CampaignNext,
  CampaignPickup,
  CampaignProduct,
  CampaignState,
  CampaignTier,
  CampaignUpfront,
  STARTING,
} from "./campaigns.ts";
import { currency, PaymentKind, simulated } from "./payments.ts";
import { BranchCheckState, CampaignEligibility } from "./pro.ts";

const day = (description: string) =>
  Type.String({ pattern: "^[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$", description });

const atLeast = (minimum: number, description: string) => Type.Integer({ minimum, description });

export const CampaignLimits = named(
  "CampaignLimits",
  "What a plan may be now (FQ131 to FQ133, FQ141): read, never written into an app, so that changing one changes no app. The deposit's bounds depend on the lowest price: a preview says them.",
  Type.Object({
    places_min: atLeast(2, "The fewest places."),
    places_max: atLeast(2, "The most, and never more than the branch's free units."),
    max_each: atLeast(1, "The most pieces a shop may let one buyer take, and never more than the plan has (FQ160)."),
    tiers_min: atLeast(2, "The fewest prices, the highest included."),
    tiers_max: atLeast(2, "The most."),
    opens_within_days: atLeast(1, "How far ahead it may open, at most."),
    runs_days_min: atLeast(1, "The shortest, from the opening to the close."),
    runs_days_max: atLeast(1, "The longest."),
    pickup_within_days: atLeast(
      1,
      "How long after the close the collection starts, at most; the day after it, at least.",
    ),
    pickup_days_min: atLeast(1, "The fewest days of collection."),
    pickup_days_max: atLeast(1, "The most."),
    pickup_days_usual: atLeast(1, "What a new draft starts with."),
  }),
);

export const CampaignReadiness = named(
  "CampaignReadiness",
  "Whether the shop can publish a plan at this branch now, what it lacks, and what a plan may be. A draft can be written meanwhile. `eligibility` is the shop's as it stands at this branch: `suspended` too when Mon Bro suspended this branch alone, `paid_feature` when plans aren't open there; the address's own check is never in it. `check_state` is there for an address with a check of its own, as beside it in the shop's list (`BranchAccess`): only `approved` may publish (FQ146).",
  Type.Object({
    can_publish: Type.Boolean({
      description:
        "Whether terms without a problem would be published now: `eligibility` is `eligible`, and `check_state` is `approved` or absent. When it's false, one of the two says why.",
    }),
    eligibility: CampaignEligibility,
    check_state: opt(BranchCheckState),
    limits: CampaignLimits,
    server_time: serverTime(),
  }),
);

const tierInput = input({
  from: opt(
    Type.Integer({
      minimum: 0,
      maximum: 100_000,
      description: "From how many pieces reserved: 1 for the first price, then more than the one before.",
    }),
  ),
  unit_xof: opt(amountXof("What everyone then pays for a piece.")),
});

export const CampaignTerms = named(
  "CampaignTerms",
  "What the shop decides (M13; spec §10.1): one payment model (T32), and how many pieces one buyer may take (ADR-095). Anything may still be missing or out of bounds, a price's row half filled included, and 0 is taken as it's typed: the answer says so on its field. INVALID_REQUEST is only for what the page keeps out by itself: a text for a number, a date that doesn't exist, a number past its field's `maximum`, or a deposit beside the full price, which the phone drops when the shop picks the full price. Dates and days are the branch's.",
  input({
    places: opt(Type.Integer({ minimum: 0, maximum: 100_000, description: "« Pièces pour ce plan »." })),
    max_each: opt(
      Type.Integer({
        minimum: 0,
        maximum: 100_000,
        description:
          "« Maximum par acheteur »: the most pieces one buyer may take (ADR-095). Absent: one each. At most `CampaignLimits.max_each` and `places`, and never so many that one buyer could owe more than an amount may be, or, with several, pay online more than the partner pays a shop at once.",
      }),
    ),
    minimum: opt(
      Type.Integer({
        minimum: 0,
        maximum: 100_000,
        description:
          "Not asked any more (ADR-095): absent, 1, so the plan succeeds from the first piece paid. Taken from an app that still asks it: fewer pieces than `places`.",
      }),
    ),
    warranty_months: opt(
      Type.Integer({ minimum: 0, maximum: 1_000, description: "0 for no warranty; 60 at most, as an offer's." }),
    ),
    tiers: opt(
      Type.Array(tierInput, {
        maxItems: 10,
        description:
          "In the order typed: pieces reserved rise, prices fall. The first price holds from the first piece until the second price; with a `minimum`, from it, and the second asks for more than it (ADR-085).",
      }),
    ),
    starting_xof: opt(
      amountXof(
        "Taken from an app that still asks for one, judged by nothing, and left out: the plan's first price is its « Prix de départ » (ADR-107).",
      ),
    ),
    upfront: opt(PaymentKind),
    deposit_xof: opt(amountXof("With a deposit: how much (FQ132). With the full price, INVALID_REQUEST.")),
    opens_at: opt(instant("When it opens. Absent: as soon as it's published.")),
    closes_at: opt(instant("« Fin du plan ».")),
    cancel_before: opt(instant("Until when a buyer may leave. Absent: until the close.")),
    pickup_from: opt(day("The first day to collect.")),
    pickup_until: opt(day("The last one: it ends when the shop closes that day.")),
  }),
);

export const CampaignPreviewRequest = named(
  "CampaignPreviewRequest",
  "A draft to check, as the phone holds it.",
  input({
    registration_id: id("What the plan sells: a product this branch registered (`listBranchProducts`; T65)."),
    terms: CampaignTerms,
  }),
);

export const CampaignTermsField = named(
  "CampaignTermsField",
  "What a problem is about, for the page to say it there.",
  Type.Enum([
    "product",
    "places",
    "max_each",
    "minimum",
    "warranty_months",
    "tiers",
    "starting_xof",
    "upfront",
    "deposit_xof",
    "opens_at",
    "closes_at",
    "cancel_before",
    "pickup_from",
    "pickup_until",
  ]),
);

export const CampaignTermsProblem = named(
  "CampaignTermsProblem",
  "One reason these terms can't be published (T31; spec §10.2). missing: nothing given yet; with a `row`, its pieces or its price, 0 included. too_low and too_high: `least` or `most` says how far it may go; with a `row`, its number of pieces. too_low with a `row` says one thing: this price is for no more pieces than `minimum`, so it's the plan's first price, and those before it, which nobody could pay, go (ADR-085). too_early and too_late: `earliest` or `latest` does. not_rising: this price needs no more pieces than the one before it. not_falling: it isn't lower. wrong_step: a deposit that isn't one of the round sums `deposit` allows. full_only: no deposit is possible at so low a price (FQ132), so the plan is paid in full. not_enough_stock: more pieces than the branch has free, which `most` gives (A09). shop_closed: the shop doesn't open that day. above_day_price, on the first price: it's more than the branch sells the product for today in Le Prix du Jour, which `most` gives (FQ175). On `product`: no_photo, Mon Bro hasn't approved a photo of it yet (FQ67); not_sold, the branch doesn't sell it now; already_planned, another of the branch's plans sells it and hasn't closed yet, one at a time (FQ175).",
  Type.Object({
    field: CampaignTermsField,
    row: opt(atLeast(1, "With `tiers`: which price, 1 for the first. Absent when it's about how many there are.")),
    problem: Type.Enum([
      "missing",
      "too_low",
      "too_high",
      "too_early",
      "too_late",
      "not_rising",
      "not_falling",
      "wrong_step",
      "full_only",
      "not_enough_stock",
      "shop_closed",
      "no_photo",
      "not_sold",
      "already_planned",
      "above_day_price",
    ]),
    least: opt(atLeast(0, "With `too_low`: pieces, prices, months or F CFA, as its field counts.")),
    most: opt(atLeast(0, "With `too_high`, `not_enough_stock` and `above_day_price`, the same.")),
    earliest: opt(instant("With `too_early`. For a day, when it starts.")),
    latest: opt(instant("With `too_late`. For a day, when it starts.")),
  }),
);

export const CampaignDepositRange = named(
  "CampaignDepositRange",
  "The deposits the lowest price allows (FQ132): from `least_xof` to `most_xof`, every `step_xof`. Absent while there's no lowest price, or when it's too low for a deposit.",
  Type.Object({
    least_xof: amountXof("The smallest.", 1),
    most_xof: amountXof("The largest.", 1),
    step_xof: amountXof("From one to the next.", 1),
  }),
);

export const CampaignYield = named(
  "CampaignYield",
  "What one piece brings the shop at one price (spec §10.2): « Au plus bas, 10 000 F CFA par pièce ». The account the partner pays to is `getPayoutAccount`'s, for the owner and the finance role: a manager's line names none (FQ129).",
  Type.Object({
    from: atLeast(1, "That price's first piece: the plan's minimum for the highest."),
    unit_xof: amountXof("The price.", 1),
    online_xof: amountXof("What the partner pays out to the shop, before any fee of its own."),
    counter_xof: amountXof("What the shop collects at the counter."),
  }),
);

/** The terms everyone reads, here and in Studio (./studio-campaigns.ts). */
export const publicTerms = {
  warranty_months: atLeast(0, "0 for no warranty."),
  tiers: Type.Array(CampaignTier, {
    minItems: 1,
    maxItems: 10,
    description: "The prices it can end at, from the highest to the lowest.",
  }),
  upfront: CampaignUpfront,
  closes_at: instant("« Fin … »."),
  cancel_before: instant("Until when a buyer may leave."),
  pickup: CampaignPickup,
};

export const CampaignWillSay = named(
  "CampaignWillSay",
  "« Voici ce que l’acheteur verra. » (M13): the terms as they'd be published, the shop's closing hour of the last day included (FQ133).",
  Type.Object({
    places: atLeast(2, "« 30 pièces »."),
    max_each: atLeast(1, "« Jusqu’à 3 par personne »: 1 for one each."),
    minimum: atLeast(1, "1, unless the draft still gives one."),
    ...publicTerms,
    starting_xof: opt(amountXof("No longer said (ADR-107): the first of `tiers` is the plan's « Prix de départ ».", 1)),
    opens_at: opt(instant("Absent: as soon as it's published.")),
  }),
);

export const CampaignPreview = named(
  "CampaignPreview",
  "What the server says of a draft now (M13). It keeps nothing, moves no stock and tells nobody. With no problem, `will_say` and `terms_hash` are there; the shop may still lack something else (`getBranchCampaignReadiness`).",
  Type.Object({
    product: CampaignProduct,
    simulated: simulated(),
    currency: currency(),
    free_units: count("« 38 libres en stock »: what the branch has free of it now."),
    problems: Type.Array(CampaignTermsProblem, {
      description: "Every reason it can't be published, in the order of the page's fields. Empty when there's none.",
    }),
    deposit: opt(CampaignDepositRange),
    yields: Type.Array(CampaignYield, {
      description:
        "For each price the plan can end at, from the highest to the lowest. Empty while the prices, the minimum or the payment have a problem.",
    }),
    will_say: opt(CampaignWillSay),
    terms_hash: opt(
      Type.String({
        pattern: "^[0-9a-f]{64}$",
        description: "Names exactly what `will_say` and `product` say: the publication sends it back.",
      }),
    ),
    server_time: serverTime(),
  }),
);

export const CampaignPublication = named(
  "CampaignPublication",
  "« Publier » (M13; spec §30): the draft, and the hash of what the shop read of it.",
  input({
    registration_id: id("What the plan sells, as previewed."),
    terms: CampaignTerms,
    terms_hash: Type.String({ pattern: "^[0-9a-f]{64}$", description: "The preview's." }),
    buying_plan_id: opt(
      id(
        "The Plan d'achat this plan answers (M23; ADR-111): it's listed among its proposals from its publication. One this branch can't answer with this product now, whatever the reason, NOT_FOUND naming it (T7); one it answers already, STATE_CONFLICT naming it. Nothing is published then: sent again without it, the plan is the shop's own.",
      ),
    ),
  }),
);

export const CampaignStop = named(
  "CampaignStop",
  "Why the plan takes nobody new, as its shop reads it: units_missing, the branch's stock is short of pieces it promised (M11; spec §9); stopped, Mon Bro stopped new places on this plan; address_changed, the branch's address isn't the one buyers are told to collect at, until the shop says that it is (`confirmCampaignAddress`; FQ176); shop_restricted, the shop is restricted or suspended, or may not offer plans any more; not_open, plans or paid places are closed for everyone. Buyers read that it takes nobody new, never why (A14).",
  Type.Enum(["units_missing", "stopped", "address_changed", "shop_restricted", "not_open"]),
);

export const CampaignAddress = named(
  "CampaignAddress",
  "« Confirmer cette adresse » (M14; FQ176): the branch's address as the shop read it on the plan's page (`pickup.place.moved_to`, or the published one it went back to).",
  input({ address: Type.String({ minLength: 1, maxLength: 200, description: "Where new buyers collect." }) }),
);

/** A plan's line, for its shop and for Studio. */
export const shopCardFields = {
  id: id("The plan's id, the one its public page is opened by (« Partager le plan »)."),
  state: CampaignState,
  simulated: simulated(),
  currency: currency(),
  product: CampaignProduct,
  confirmed: count(
    "« 24 sur 30 pièces réservées »: the pieces paid, a buyer of two counting for two (ADR-095). Once the plan is decided or cancelled, how many there were.",
  ),
  being_paid: count(
    "The pieces being paid now. Those of a buyer whose five minutes are over are free again, even while their payment is still checked (T35). Once the plan has closed, the pieces the partner hasn't answered for; 0 once it's decided or cancelled.",
  ),
  free: count("The pieces neither paid nor being paid. 0 once it has closed."),
  places: atLeast(2, "How many pieces it has: those set aside when it was published."),
  max_each: atLeast(1, "The most pieces one buyer may take: 1 for one each."),
  minimum: atLeast(
    1,
    "Fewer pieces paid at the close, and what everyone paid for the product goes back. 1 for a new plan (ADR-095).",
  ),
  provisional_xof: opt(amountXof("« Prix provisoire ». Absent once the plan is decided or cancelled (T37).", 1)),
  maximum_xof: amountXof("« Maximum »: the price of the first of `tiers`, always beside the other (T28; ADR-085).", 1),
  starting_xof: opt(amountXof(STARTING, 1)),
  final_xof: opt(amountXof("« Prix final »: with `successful` alone (T36).", 1)),
  opens_at: instant("When it opens, or opened."),
  stops: Type.Array(CampaignStop, {
    uniqueItems: true,
    description:
      "Every reason it takes nobody new, before or after its opening. Empty when there's none, and once it has closed: buyers read `suspended` exactly while it isn't.",
  }),
  closes_at: instant("The end of the plan."),
};

export const BranchCampaignSummary = named(
  "BranchCampaignSummary",
  "One of the branch's plans, on its line in Offres and on « Argent de la boutique » (M14, M18).",
  Type.Object(shopCardFields),
);

export const BranchCampaignPage = timedPage(
  "BranchCampaignPage",
  "The branch's plans: those not decided yet first, the soonest to close first; then the others, the last to end first; then id.",
  BranchCampaignSummary,
);

export const CampaignIfCancelled = named(
  "CampaignIfCancelled",
  "What cancelling the plan now would do, said before the question (« Annuler le plan »; spec §12). Absent once the plan is decided or cancelled.",
  Type.Object({
    buyers: count(
      "How many people have paid: what each paid for the product goes back. The partner may have taken back the payment of someone who had paid at the close: they count for the price while the plan is `verifying`, and have their money already, so they aren't here.",
    ),
    pieces: count("How many pieces they paid for (ADR-095): `confirmed`, but for those of the buyers left out above."),
    back_xof: totalXof(
      "What goes back to them, together: what's paid online for a piece, times `pieces`. A payment without its answer yet is returned too if it's taken.",
    ),
  }),
);

export const CampaignResult = named(
  "CampaignResult",
  "What a plan that succeeded brings (M15), and where its purchases are (M16). The price, the buyers and the pieces are the decision's, for good (T36). The rest is as of this read: a purchase that ended without a sale counts in no amount. Purchases are counted one for each buyer, whatever their pieces.",
  Type.Object({
    final_xof: amountXof("« Prix final », for one piece.", 1),
    buyers: atLeast(1, "« 24 acheteurs »."),
    pieces: atLeast(1, "« 30 pièces »: what they bought together, the plan's `confirmed` (ADR-095)."),
    online_xof: totalXof(
      "« Déjà payé en ligne »: the part of the final price paid online, for the purchases to hand over and those handed over. What an `ended` one's buyer paid goes back, and isn't here; nor is what anyone paid above the final price. Nor is what went back after the handover: given back by a case, or taken back by the partner, unless Mon Bro bears it.",
    ),
    counter_xof: totalXof(
      "The rest of the final price for the same purchases: what the counter has collected and still has to.",
    ),
    left_to_collect_xof: totalXof("« À encaisser au comptoir »: what's left of it for `to_hand_over`, now."),
    to_hand_over: count(
      "Not collected yet, `late` and `on_hold` included. The purchases themselves are there a moment after the decision.",
    ),
    handed_over: count("Collected."),
    late: count("Not collected by the last day, and still to hand over (FQ135)."),
    on_hold: count("Held by a customer's case, not handed over until it ends."),
    ended: count(
      "Neither collected nor to hand over: not supplied, ended by a case, or its payment taken back by the partner, from its word on.",
    ),
  }),
);

export const BranchCampaign = named(
  "BranchCampaign",
  "A plan's page for its shop (M14, M15): its numbers and its terms, never a buyer, a number, a network or a payment (T9, T10).",
  Type.Object({
    ...shopCardFields,
    registration_id: id(
      "The branch's product it was published from: « Reprendre » starts a new draft from it and from these terms.",
    ),
    ...publicTerms,
    next: opt(CampaignNext),
    result_expected_at: instant("When the price should be known: « vers », never « au plus tard » (FQ137)."),
    if_cancelled: opt(CampaignIfCancelled),
    decided_at: opt(instant("With `successful` and `unsuccessful`: « Prix fixé le … ».")),
    back_xof: opt(
      totalXof(
        "With `unsuccessful` and `cancelled`: what the buyers of the `confirmed` pieces paid for the product, all of which goes back. What the partner gave back by itself between the close and the end is in neither once cancelled, as in `if_cancelled`; and in both once unsuccessful, since that buyer counted.",
      ),
    ),
    back_buyers: opt(
      count(
        "With `back_xof`: how many buyers it goes back to, fewer than its pieces when some took several (ADR-095).",
      ),
    ),
    result: opt(CampaignResult),
    stopped: opt(
      Type.Object(
        { at: instant("When."), reason: Type.String({ description: "Why, as Mon Bro wrote it for the shop." }) },
        {
          description:
            "Mon Bro stopped new places on this plan (S06) and hasn't let them start again, whatever became of the plan since: a plan that then closed still says it. While the plan is `scheduled` or `open`, `stops` has `stopped` too.",
        },
      ),
    ),
    cancelled: opt(
      Type.Object(
        {
          at: instant("When."),
          by: Type.Enum(["shop", "mon_bro"], { description: "Who: the shop itself, or Mon Bro." }),
          reason: opt(Type.String({ description: "With `mon_bro`: why, as it wrote it for the shop." })),
        },
        { description: "With `cancelled`." },
      ),
    ),
    server_time: serverTime(),
  }),
);

export const PurchaseNotSupplied = named(
  "PurchaseNotSupplied",
  "« Je ne peux pas fournir » (M16; spec §12, §13; F12; FQ140), for one buyer's purchase from a plan.",
  input({ reason: noteText(300, "Why, in the shop's words: Mon Bro alone reads them, never the buyer.") }),
);
