// Plans d'offre as buyers and guests read them, and a buyer's place in one (spec §10 to §13, §30; ux §11; B15 to B21,
// B31, W01; T9, T10, T16, T18, T28, T31 to T39, T44, T72). Declared in Stage 6's contract, part 1
// (`docs/plans/stage-6-api.md` sections 8 and 9). A campaign is a Plan d'offre: « Plan d’offre » on every screen.
// Every amount and every count is the server's (T38): no page adds, subtracts or compares one. Nobody but its buyer
// reads a place, and no field says how many are being paid but to the plan's shop and Studio (T10): a buyer or a guest
// reads that it's full for now, so that the places left are being paid.
import Type from "typebox";

import { amountXof, count, displayText, id, input, instant, serverTime, timedPage } from "../common.ts";
import { named, opt } from "../registry.ts";
import { CatalogVariantSummary, ItemCondition, productImages } from "./catalog.ts";
import { PickupPlace } from "./pro.ts";
import { currency, PaymentKind, PaymentState, RefundState, simulated } from "./payments.ts";
import { DailyPriceShop } from "./prices.ts";

export const CampaignState = named(
  "CampaignState",
  "Where a published plan stands, by the server's clock (T1): scheduled, before its opening; open, until its close; verifying, the last payments are being checked (« Vérification des derniers paiements »), about ten minutes at most (FQ142); successful, with its one final price; unsuccessful, too few pieces were paid; cancelled, by the shop or by Mon Bro. The last three are for good (T36). « Full for now » and suspended aren't states: `full_for_now` and `suspended` say them (T37).",
  Type.Enum(["scheduled", "open", "verifying", "successful", "unsuccessful", "cancelled"]),
);

export const CampaignTier = named(
  "CampaignTier",
  "One price the plan can end at: what everyone pays for a piece when that many were paid at the close (spec §10.1; ADR-095). A price for fewer pieces than the plan's `minimum` is nobody's, and isn't here (ADR-085; `from` says the one exception).",
  Type.Object({
    from: Type.Integer({
      minimum: 1,
      description:
        "From how many pieces: the plan's `minimum` for the first, so 1 for a new plan. Or 1, for a plan paid in full that was published before ADR-085 with a dearer price for fewer buyers: it keeps its terms.",
    }),
    to: Type.Integer({
      minimum: 1,
      description: "To how many: the plan's places for the last.",
    }),
    unit_xof: amountXof("Its price, for one piece.", 1),
    current: Type.Boolean({
      description:
        "Whether it's the price for the pieces paid now: the first one until `minimum` are. Once the plan has succeeded, the final price's; none is once it's unsuccessful or cancelled.",
    }),
  }),
);

export const CampaignNext = named(
  "CampaignNext",
  "« Encore 3 pour atteindre 12 000 F » (ux §11): how many pieces, and the price they bring. Only before the close, and never at the lowest price. Until `minimum` pieces are paid, it's the first price under the maximum.",
  Type.Object({
    missing: Type.Integer({
      minimum: 1,
      description: "How many more pieces paid it takes: one buyer may bring several.",
    }),
    unit_xof: amountXof("The price they bring.", 1),
  }),
);

export const CampaignUpfront = named(
  "CampaignUpfront",
  "What's paid online for each piece, the same way for everyone (T32): « Je participe · 3 000 F CFA ». A buyer of several pays it for each, in one payment: the quote says their amounts (`createCampaignQuote`).",
  Type.Object({
    kind: PaymentKind,
    amount_xof: amountXof("For the product: the deposit, or the highest price.", 1),
    fees_xof: amountXof(
      "The buyer's fees, once for a payment whatever its pieces: 0 when there are none, as in the pilot. Once the payment has given a place they don't come back, whatever becomes of the plan or of the place: only the product's money does. A payment that gives no place comes back whole, fees included (spec §13).",
    ),
    total_xof: amountXof("Both: what the partner asks for.", 1),
  }),
);

export const CampaignProduct = named(
  "CampaignProduct",
  "What the plan sells, as it was published: a later change of the catalogue changes nothing here (T72; CAT-08).",
  Type.Object({
    variant: CatalogVariantSummary,
    catalog_version: Type.Integer({ minimum: 1 }),
    condition: ItemCondition,
  }),
);

export const STARTING =
  "No longer said (ADR-107): it was a price the shop gave as its own without the plan. « Prix de départ » is the plan's first price, `maximum_xof`. Declared until no page names it.";

const LOWEST = "« Peut encore baisser à … »: the lowest price it can reach. Never shown as one it will (T28).";

const cardFields = {
  id: id("The plan's id: random, and the one its public page is opened by. It says nothing of the others (T7, T16)."),
  state: CampaignState,
  simulated: simulated(),
  currency: currency(),
  product: CampaignProduct,
  shop: DailyPriceShop,
  full_for_now: Type.Boolean({
    description:
      "Every piece is paid or being paid (« Toutes les places sont prises pour le moment »): one may come back before the close (T37). A place can be asked for while the plan is `open`, and neither this nor `suspended`; a quote says when fewer are left than asked. false unless it's `open`.",
  }),
  suspended: Type.Boolean({
    description:
      "It takes nobody new for now, for any cause but its places: the shop, Mon Bro or a payment that can't be taken here. Which one is never said, nor that there are several (T10, A14; FQ143). Whoever has a place keeps it. false once it's closed or cancelled.",
  }),
  confirmed: count(
    "« 5 sur 10 pièces réservées »: the pieces whose payment the partner confirmed, and those alone (T30, T34; ADR-095): a buyer of two counts for two. Once the plan is decided or cancelled, how many there were then, for good.",
  ),
  places: Type.Integer({ minimum: 2, description: "How many pieces there are." }),
  max_each: Type.Integer({
    minimum: 1,
    description: "« Jusqu’à 3 par personne »: the most pieces one buyer may take (ADR-095; FQ160). 1: one each.",
  }),
  minimum: Type.Integer({
    minimum: 1,
    description:
      "Fewer pieces paid at the close, and what everyone paid for the product goes back. 1 for a new plan, whose shop sets none (ADR-095): only one published before may ask for more.",
  }),
  provisional_xof: opt(
    amountXof(
      "« Prix provisoire »: the price of one piece for those paid now, and the maximum until `minimum` are; it may rise again if a buyer leaves (spec §11). Absent once the plan is decided or cancelled, so it's never read as a final one (T37).",
      1,
    ),
  ),
  maximum_xof: amountXof(
    "« Maximum »: the most anyone pays for one piece: the price at `minimum`, since the plan brings nothing with fewer (ADR-085); for a plan paid in full, what's paid online. Always shown beside the price (T28).",
    1,
  ),
  lowest_xof: opt(amountXof(LOWEST, 1)),
  starting_xof: opt(amountXof(STARTING, 1)),
  final_xof: opt(amountXof("« Prix final », for one piece: with `successful` alone. It never changes (T36).", 1)),
  upfront: CampaignUpfront,
  opens_at: instant("When it opens, or opened."),
  closes_at: instant("The end of the plan: from that instant nobody joins and nobody leaves."),
};

export const CampaignSummary = named(
  "CampaignSummary",
  "A plan on a line of « Bons plans », on Accueil and on its shop's page (B04, B15, B31, W03). Its price never goes without its maximum and what is paid now (T28). It never holds a buyer (T9).",
  Type.Object(cardFields),
);

export const CampaignPage = timedPage(
  "CampaignPage",
  "The plans open or about to open in the zones asked, the soonest to close first, then id (FQ134): the same order for everyone. One that closes between two pages may be missed. A plan that has ended isn't listed.",
  CampaignSummary,
);

export const CampaignBalance = named(
  "CampaignBalance",
  "What would be left to pay at pickup (spec §13): 0 when the whole price is paid online. On a plan, for one piece; in a quote, for all those asked. Absent once the plan is decided or cancelled: a buyer's own place then says what they owe.",
  Type.Object({
    now_xof: amountXof("At the provisional price."),
    most_xof: amountXof("At the maximum: the most the shop may ask for."),
  }),
);

export const CampaignPickup = named(
  "CampaignPickup",
  "Where and when to collect, fixed when the plan was published (FQ133): a later change of the shop's hours moves nothing. When its address has changed since, `place.moved_to` is the new one; the plan takes nobody new until the shop has said that they collect there (FQ176). A quote, and the plan as its buyer reads it once they have a place, give the address the shop had said by then.",
  Type.Object({
    place: PickupPlace,
    from: instant("The first moment to collect."),
    until: instant("The last one: when the shop closes on the last day."),
  }),
);

export const Campaign = named(
  "Campaign",
  "A plan's page, the same for everyone (B16, B20, B21, W01): what's sold, by which shop, every price, what is paid when, until when. Never a buyer, a place being paid, or the shop's stock (T9, T10).",
  Type.Object({
    ...cardFields,
    images: productImages("Its product's, by the version the plan sells (T72):", "product.variant.image"),
    warranty_months: Type.Integer({ minimum: 0, description: "0 for none." }),
    lowest_xof: amountXof(LOWEST, 1),
    tiers: Type.Array(CampaignTier, {
      minItems: 1,
      maxItems: 10,
      description:
        "The prices it can end at, from the highest, `maximum_xof`, to the lowest: four at most for now (FQ131), a limit of the server's.",
    }),
    next: opt(CampaignNext),
    balance: opt(CampaignBalance),
    cancel_before: instant(
      "Until when a buyer may leave: the close, or earlier if the shop said so when it published.",
    ),
    pickup: CampaignPickup,
    result_expected_at: instant(
      "When the price should be known: « vers », never « au plus tard » (FQ137). It can come sooner.",
    ),
    decided_at: opt(instant("When it was decided: with `successful` and `unsuccessful` (« Prix fixé le … »).")),
    server_time: serverTime(),
  }),
);

export const ParticipationState = named(
  "ParticipationState",
  "Where a buyer's place stands, and the headline of its page whatever its payment's own state: paying, held while the partner asks for the payment; checking, the partner hasn't said yet and the five minutes are over or the plan has closed, or it took another sum than asked and Mon Bro looks at it (« Ton paiement est en cours de vérification. Ne paie pas une deuxième fois. »; T35); confirmed, the partner has the payment (« Tu participes ! »; T34); counted, the plan succeeded with it; ended, there's no place any more, and `ended_because` says why.",
  Type.Enum(["paying", "checking", "confirmed", "counted", "ended"]),
);

export const ParticipationEnd = named(
  "ParticipationEnd",
  "Why a place ended: payment_failed, nothing was taken, or it was for another shop (F13); not_confirmed, the partner hadn't answered when the plan was decided; no_place, the payment came once the place was gone (F05), or after the close (F15); amount_mismatch, the partner took another sum than asked (F13); buyer_cancelled; payment_taken_back, the partner gave the money back itself, so Mon Bro owes nothing (F10); minimum_not_met; plan_cancelled, by the shop or by Mon Bro; not_supplied, the shop couldn't supply (F12); dispute, decided for the buyer. It's what was known when the place ended, and it never changes: `payment_state` and the amounts say what became of the money since. While `payment_state` is `pending` or `to_verify`, money may still be taken, or was and is being looked at: all of it would come back, and the buyer mustn't pay again (T35).",
  Type.Enum([
    "payment_failed",
    "not_confirmed",
    "no_place",
    "amount_mismatch",
    "buyer_cancelled",
    "payment_taken_back",
    "minimum_not_met",
    "plan_cancelled",
    "not_supplied",
    "dispute",
  ]),
);

export const Participation = named(
  "Participation",
  "A buyer's place in a plan, for that buyer alone (B20, B21). At most one that hasn't ended (T32), for one piece or several: every amount here is for them all. `refund_state` is the least settled of its refunds, as in `PaymentPage`.",
  Type.Object({
    id: id(),
    campaign_id: id(),
    state: ParticipationState,
    quantity: Type.Integer({
      minimum: 1,
      description:
        "How many pieces it's for: what its buyer chose before paying, for good (ADR-095). They're left, given back and collected together.",
    }),
    ended_because: opt(ParticipationEnd),
    held_until: opt(instant("With `paying`: the end of its five minutes (FQ25).")),
    payment_id: id(
      "Its payment (`getPaymentAttempt`), which gives the partner's page to open and says where it stands. A place already confirmed or counted keeps its state, its words and its amounts while its payment is looked at again (`to_verify`): the payment's own page says that.",
    ),
    payment_state: PaymentState,
    paid_xof: amountXof(
      "« Acompte déjà payé » or « Déjà payé »: what its payment brought for the product, once the partner confirmed at least the sum asked; anything above it is owed back. 0 until then, when another sum was taken and all of it goes back, and once the partner took it back.",
    ),
    fees_xof: amountXof(
      "The buyer's fees paid with it, never part of the price: 0 when there are none, and whenever `paid_xof` is 0.",
    ),
    can_cancel: Type.Boolean({
      description: "« Annuler ma participation »: the place hasn't ended, and it's still before `cancel_before`.",
    }),
    back_if_cancelled_xof: opt(
      amountXof(
        "With `can_cancel`, for a `confirmed` place: what would come back, said before the question. It's `paid_xof`, the product's money, whole. The buyer's fees, when there are any (`fees_xof`), aren't in it and don't come back, which the page says beside it (spec §13). Absent before that: whatever the partner takes would come back, all of it.",
        1,
      ),
    ),
    pickup_balance_xof: opt(
      amountXof(
        "With `counted`, until it's collected: what's left to pay at the shop, the final price of its pieces less what was paid online, or 0 (T39).",
      ),
    ),
    refund_owed_xof: amountXof(
      "What's still to come back, from the moment it's owed. Its payment (`getPaymentAttempt`) says the same a moment later.",
    ),
    refunded_xof: amountXof("What the partner confirmed it gave back."),
    refund_state: opt(RefundState),
    reservation_id: opt(
      id(
        "With `counted`, a moment after the plan's decision: the reservation it became, with its deadline (« Voir mon retrait », B21; `getReservation`). Its code is read apart (`getPickupCode`; T13).",
      ),
    ),
    purchase_id: opt(
      id(
        "Beside `reservation_id`, never without it: its purchase, with the receipt once it's collected (`getPurchase`).",
      ),
    ),
  }),
);

export const MyCampaign = named(
  "MyCampaign",
  "A plan as a signed-in buyer opens it: the plan, and their own place if they have or had one, the last.",
  Type.Object({
    campaign: Campaign,
    participation: opt(Participation),
    outside_my_zones: Type.Boolean({
      description: "The shop is outside the zones they shop in: joining asks them to accept that pickup (T18).",
    }),
  }),
);

export const MyParticipation = named(
  "MyParticipation",
  "A plan that runs and their place in it.",
  Type.Object({ campaign: CampaignSummary, participation: Participation }),
);
export const MyParticipationPage = timedPage(
  "MyParticipationPage",
  "The plans a buyer takes part in that aren't decided yet, the soonest to close first, then id, whatever their zones are now. Once decided, a plan is reached from its payment, and its purchase from the purchases.",
  MyParticipation,
);

export const PaymentNetwork = named(
  "PaymentNetwork",
  "A mobile money network the partner takes payments from here (spec §11).",
  Type.Object({ id: id(), name: displayText(40, "As shown.") }),
);

export const CampaignQuoteCreate = named(
  "CampaignQuoteCreate",
  "« Combien en veux-tu ? » (B17; ADR-095).",
  input({
    quantity: opt(
      Type.Integer({
        minimum: 1,
        maximum: 1_000,
        description:
          "How many pieces: 1 without it, and never more than the plan's `max_each`, or INVALID_REQUEST naming it.",
      }),
    ),
    buying_plan_id: opt(
      id(
        "The Plan d'achat they came from (B34; T18). For someone in it, when this offer answers it and the shop's zone is one of its open ones, that zone must be one of theirs for the plan, or ZONE_NOT_ACCEPTED; once it is, the quote asks nothing about zones (`outside_my_zones` is false). In every other case it's the quote without it, with its own question about the address, and nothing is said of the plan: someone who isn't in it, a plan removed, a zone closed, a shop that moved out of its zones, an offer that doesn't answer it, an id that names nothing (T7).",
      ),
    ),
  }),
);

export const CampaignQuote = named(
  "CampaignQuote",
  "What joining would commit to, for this buyer, now (B17; spec §11; T33): kept on the server until `expires_at`. Nothing is held. Every amount is for all the pieces of `quantity`; the plan says those of one.",
  Type.Object({
    id: id(),
    campaign_id: id(),
    quantity: Type.Integer({ minimum: 1, description: "How many pieces it's for." }),
    shop: DailyPriceShop,
    terms_hash: Type.String({
      pattern: "^[0-9a-f]{64}$",
      description: "Of the plan's published terms: sent back when joining, so what was read is what's accepted.",
    }),
    simulated: simulated(),
    currency: currency(),
    kind: PaymentKind,
    due_now_xof: amountXof("What is paid now for the product: the deposit, or the highest price.", 1),
    fees_now_xof: amountXof(
      "The buyer's fees, paid with it: 0 when there are none. What comes back of them: as in the plan's `upfront`.",
    ),
    total_now_xof: amountXof("What the partner will ask for: « Payer … ».", 1),
    provisional_xof: amountXof("What they cost at the price now.", 1),
    maximum_xof: amountXof("« Prix maximum pour 2 »: at the highest price, what the buyer accepts.", 1),
    balance: CampaignBalance,
    networks: Type.Array(PaymentNetwork, { minItems: 1, maxItems: 10 }),
    pickup: CampaignPickup,
    address_changed: opt(
      Type.Boolean({
        description:
          "Present, and true, when the shop has said, since it published, that they collect at another address (FQ176): « Payer » then shows the address, whatever their zones.",
      }),
    ),
    outside_my_zones: Type.Boolean({
      description:
        "Joining then needs `accepts_pickup_outside_my_zones`, for this plan alone, once its address was shown (T18).",
    }),
    cancel_before: instant("Until when they may leave the plan."),
    expires_at: instant("Ten minutes after it was made, or the plan's close if that's sooner."),
    server_time: serverTime(),
  }),
);

export const CampaignJoin = named(
  "CampaignJoin",
  "« Payer » (T33). What's accepted is sent as it was read: another maximum than the quote's, a network it doesn't list, or an acceptance that's missing answers INVALID_REQUEST with its `param`, and holds nothing.",
  input({
    quote_id: id(),
    terms_hash: Type.String({ pattern: "^[0-9a-f]{64}$" }),
    network_id: id("One of the quote's `networks`."),
    accepts_maximum_xof: amountXof("The quote's `maximum_xof`, as the box named it (A11).", 1),
    accepts_terms: Type.Literal(true, {
      description: "The box: never ticked for the buyer.",
    }),
    accepts_pickup_outside_my_zones: opt(
      Type.Literal(true, {
        description: "Needed when the quote says `outside_my_zones` (T18).",
      }),
    ),
  }),
);

export const CampaignJoined = named(
  "CampaignJoined",
  "A place is held and its payment has started, or the ones this buyer already had (F01). Nothing is confirmed by this answer (T34).",
  Type.Object({
    participation: Participation,
    resumed: Type.Boolean({
      description:
        "true when this buyer had the place before this command, from another phone or under another key: they may have paid already, so the partner's page isn't opened by itself and the app says not to pay twice (T35). false for one just made, and for the same command sent again, which is answered as it was (T54): so an app that didn't get its first answer, and sent the command again, reads this as true, since the buyer may have paid from another phone meanwhile.",
    }),
    server_time: serverTime(),
  }),
);

export const ParticipationCancelled = named(
  "ParticipationCancelled",
  "The place as it is once cancelled. What it paid for the product is owed back from now; the partner's word alone says it's given back (T34).",
  Type.Object({ participation: Participation, server_time: serverTime() }),
);
