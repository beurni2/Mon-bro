// Boutique A's Plans d'offre as its owner reads them (M13 to M15, M18; design handoff 8's brief), and the purchases they
// make as the buyer and the counter read those (B23, B24, M16, M17). The fan is ./campaigns.ts's: 24 paid, 3 being paid
// and 3 free on Friday 4 December 2026 at 11:00, thirty at the close and 10 000 F CFA for all. The oil missed its twenty
// buyers two days before; the television opens the day after. All of it is the simulated partner's money (T44), and
// everything is synthetic (T60).
import {
  boutiqueAPublicId,
  endsOf,
  fan,
  fanInFull,
  fanMoved,
  fanSeveral,
  plan,
  productOf,
  shopOf,
  type Terms,
} from "./campaigns.ts";
import { ecranorCard } from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { FAN_PLAN, fanDeposit, products, without } from "./payments.ts";
import { branches } from "./world.ts";

const at = (day: number, time: string) => `2026-12-${String(day).padStart(2, "0")}T${time}:00Z`;
const FRIDAY = at(4, "11:00");
const DECIDED = at(4, "18:06");
const HASH = "9c1e5a7b3d2f4860a1b7c3d9e5f20486b8d0f2a4c6e8091b3d5f7a9c1e2b4d60";
const REGISTRATION = "bpr_boutique_a_ventilateur";
const shop = shopOf(boutiqueAPublicId, branches.boutiqueAGounghin);

export const oil: Terms = {
  id: "pl_huile_boutique_a",
  product: productOf(products.huile.variant),
  shop,
  places: 40,
  minimum: 20,
  steps: [
    [1, 5_400],
    [40, 5_000],
  ],
  warrantyMonths: 0,
  place: fan.place,
  opens: at(1, "11:00"),
  closes: at(2, "18:00"),
  result: at(2, "18:10"),
  pickup: [at(3, "08:00"), at(9, "18:00")],
};
export const television: Terms = {
  id: "pl_televiseur_boutique_a",
  product: productOf(ecranorCard),
  shop,
  places: 10,
  minimum: 4,
  steps: [
    [1, 155_000],
    [10, 140_000],
  ],
  deposit: 30_000,
  warrantyMonths: 12,
  place: fan.place,
  opens: at(5, "08:00"),
  closes: at(11, "18:00"),
  result: at(11, "18:10"),
  pickup: [at(12, "08:00"), at(18, "18:00")],
};

export interface More {
  readonly beingPaid?: number;
  /** How many people its confirmed pieces are of: one each, unless said (ADR-095). */
  readonly buyers?: number;
  /** How many pieces the purchases handed over and ended are of: one each, unless said. */
  readonly pieces?: { readonly handed_over: number; readonly ended: number };
  readonly stops?: readonly string[];
  readonly registration?: string;
  /** What became of the purchases by now: those not collected are still to hand over. */
  readonly counter?: { handed_over?: number; late?: number; on_hold?: number; ended?: number };
  readonly stopped?: { at: string; reason: string };
  readonly cancelled?: { at: string; by: string; reason?: string };
}

/** The same plan as its buyers read it, with what its shop reads of it and never a buyer (T9, T10). */
export function own(terms: Terms, now: Parameters<typeof plan>[1], more: More = {}) {
  const { beingPaid = 0, stops = [], registration = REGISTRATION, counter = {}, stopped, cancelled } = more;
  const { page } = plan(terms, now);
  const { buyers = page.confirmed } = more;
  const running = ["scheduled", "open", "verifying"].includes(page.state);
  const paidByEach = page.upfront.amount_xof;
  const final = page.state === "successful" ? page.tiers.find((tier) => tier.current)?.unit_xof : undefined;
  const online = Math.min(paidByEach, final ?? 0);
  const { handed_over = 0, late = 0, on_hold = 0, ended = 0 } = counter;
  const pieces = more.pieces ?? { handed_over, ended };
  const sold = page.confirmed - pieces.ended;
  const card = {
    id: page.id,
    state: page.state,
    simulated: true,
    currency: "XOF",
    product: page.product,
    confirmed: page.confirmed,
    being_paid: beingPaid,
    free: page.state === "scheduled" || page.state === "open" ? page.places - page.confirmed - beingPaid : 0,
    places: page.places,
    max_each: page.max_each,
    minimum: page.minimum,
    ...("provisional_xof" in page ? { provisional_xof: page.provisional_xof } : {}),
    ...(final === undefined ? {} : { final_xof: final }),
    maximum_xof: page.maximum_xof,
    ...("starting_xof" in page ? { starting_xof: page.starting_xof } : {}),
    opens_at: page.opens_at,
    stops,
    closes_at: page.closes_at,
  };
  const whole = {
    ...card,
    registration_id: registration,
    warranty_months: page.warranty_months,
    tiers: page.tiers,
    upfront: page.upfront,
    cancel_before: page.cancel_before,
    pickup: page.pickup,
    ...("next" in page ? { next: page.next } : {}),
    result_expected_at: page.result_expected_at,
    ...(running
      ? { if_cancelled: { buyers, pieces: page.confirmed, back_xof: page.confirmed * page.upfront.amount_xof } }
      : {}),
    ...("decided_at" in page ? { decided_at: page.decided_at } : {}),
    ...(final === undefined
      ? {}
      : {
          result: {
            final_xof: final,
            buyers,
            pieces: page.confirmed,
            online_xof: sold * online,
            counter_xof: sold * (final - online),
            left_to_collect_xof: (sold - pieces.handed_over) * (final - online),
            to_hand_over: buyers - handed_over - ended,
            handed_over,
            late,
            on_hold,
            ended,
          },
        }),
    ...(stopped === undefined ? {} : { stopped }),
    ...(cancelled === undefined ? {} : { cancelled }),
    ...(running || final !== undefined
      ? {}
      : { back_xof: page.confirmed * page.upfront.amount_xof, back_buyers: buyers }),
    server_time: page.server_time,
  };
  return { card, page: whole };
}

const running = own(fan, { confirmed: 24, readAt: FRIDAY }, { beingPaid: 3 });
const soon = own(
  television,
  { state: "scheduled", confirmed: 0, readAt: FRIDAY },
  {
    registration: "bpr_boutique_a_ecranor_new",
  },
);
const missed = own(
  oil,
  { state: "unsuccessful", confirmed: 12, readAt: FRIDAY, decidedAt: at(2, "18:04") },
  { registration: "bpr_boutique_a_huile" },
);
const published = own(fan, { confirmed: 0, readAt: at(1, "09:05") });
const done = (readAt: string, counter: More["counter"] = {}) =>
  own(fan, { state: "successful", confirmed: 30, readAt, decidedAt: DECIDED }, { counter });
const cancelledAt = at(3, "15:00");
/** What Mon Bro writes for the shop when it stops or cancels a plan (./studio-campaigns.ts). */
export const STOP_REASON = "Nous vérifions la garantie annoncée avec vous avant d’accepter d’autres acheteurs.";
export const CANCEL_REASON = "Le modèle en stock n’est pas celui de la fiche publiée.";

const limits = {
  places_min: 2,
  places_max: 1_000,
  max_each: 50,
  tiers_min: 2,
  tiers_max: 4,
  opens_within_days: 14,
  runs_days_min: 1,
  runs_days_max: 14,
  pickup_within_days: 7,
  pickup_days_min: 3,
  pickup_days_max: 14,
  pickup_days_usual: 7,
};
const readiness = (status: string, missing: readonly string[] = [], check?: string) => ({
  can_publish: status === "eligible" && (check === undefined || check === "approved"),
  eligibility: { status, missing },
  ...(check === undefined ? {} : { check_state: check }),
  limits,
  server_time: at(1, "09:00"),
});

const willSay = {
  places: fan.places,
  max_each: 1,
  minimum: fan.minimum,
  warranty_months: fan.warrantyMonths,
  tiers: published.page.tiers,
  starting_xof: fan.starting,
  upfront: published.page.upfront,
  closes_at: fan.closes,
  cancel_before: fan.closes,
  pickup: published.page.pickup,
};
const previewed = {
  product: fan.product,
  simulated: true,
  currency: "XOF",
  free_units: 38,
  server_time: at(1, "09:03"),
};
const deposits = { least_xof: 2_000, most_xof: 3_000, step_xof: 500 };
const preview = {
  ...previewed,
  problems: [],
  deposit: deposits,
  yields: endsOf(fan).map(([from, unit]) => ({
    from,
    unit_xof: unit,
    online_xof: 3_000,
    counter_xof: unit - 3_000,
  })),
  will_say: willSay,
  terms_hash: HASH,
};
/** The same draft without a minimum, letting one buyer take three pieces: its first price holds from the first (ADR-095). */
const several = {
  ...preview,
  yields: preview.yields.map((one, step) => (step === 0 ? { ...one, from: 1 } : one)),
  will_say: {
    ...willSay,
    max_each: 3,
    minimum: 1,
    tiers: willSay.tiers.map((tier, step) => (step === 0 ? { ...tier, from: 1 } : tier)),
  },
};
const refused = (problems: readonly object[], more: object = {}) => ({ ...previewed, problems, yields: [], ...more });
const missing = (...fields: string[]) => fields.map((field) => ({ field, problem: "missing" }));

export const BRANCH_CAMPAIGN_EXAMPLES: Record<string, Examples> = {
  getBranchCampaignReadiness: {
    ready: { summary: "Boutique A can publish a plan", value: readiness("eligible") },
    missing: {
      summary: "Its payout account isn't checked yet, and Mon Bro hasn't opened plans to it",
      value: readiness("pending", ["settlement_identity", "operational_readiness"]),
    },
    closed_for_now: {
      summary: "Nothing is missing on its side: plans aren't open there yet",
      value: readiness("pending", ["paid_feature"]),
    },
    suspended: {
      summary: "The shop is restricted, or this branch alone is suspended: no new plan",
      value: readiness("suspended"),
    },
    address_checked: {
      summary: "An address added later, which Mon Bro has checked",
      value: readiness("eligible", [], "approved"),
    },
    address_not_checked: {
      summary: "The shop lacks nothing, but this address, added later, waits for its own check (FQ146)",
      value: readiness("eligible", [], "submitted"),
    },
  },
  previewBranchCampaign: {
    good: {
      summary: "Nothing wrong: at the lowest price, 3 000 online and 7 000 at the counter",
      value: preview,
    },
    several_each: {
      summary: "Up to three pieces each and no minimum: the first price holds from the first piece (ADR-095)",
      value: several,
    },
    empty: {
      summary: "A new draft: what's still to give, each on its field",
      value: refused(
        missing("places", "warranty_months", "tiers", "upfront", "closes_at", "pickup_from", "pickup_until"),
      ),
    },
    too_many_each: {
      summary: "Forty pieces for one buyer, in a plan of thirty (FQ160)",
      value: {
        ...without(several, "will_say", "terms_hash"),
        problems: [{ field: "max_each", problem: "too_high", most: 30 }],
      },
    },
    limits: {
      summary: "Under the least, past the most, too early or too late: each says how far it may go",
      value: refused([
        { field: "places", problem: "too_high", most: 1_000 },
        { field: "minimum", problem: "too_low", least: 1 },
        { field: "warranty_months", problem: "too_high", most: 60 },
        { field: "tiers", problem: "too_low", least: 2 },
        { field: "closes_at", problem: "too_late", latest: at(15, "09:03") },
        { field: "pickup_from", problem: "too_early", earliest: at(16, "00:00") },
      ]),
    },
    not_sold: {
      summary: "The branch stopped selling the product since",
      value: { ...without(preview, "will_say", "terms_hash"), problems: [{ field: "product", problem: "not_sold" }] },
    },
    prices: {
      summary: "The third price needs no more buyers than the second, and the fourth isn't lower",
      value: refused([
        { field: "tiers", row: 3, problem: "not_rising" },
        { field: "tiers", row: 4, problem: "not_falling" },
      ]),
    },
    below_minimum: {
      summary: "15 000, then 13 500 from 10 when ten buyers at least must join: 13 500 is the first price (ADR-085)",
      value: refused([{ field: "tiers", row: 2, problem: "too_low", least: 11 }]),
    },
    half_typed: {
      summary: "The second price has its buyers and not its sum yet, and the third is for more buyers than the places",
      value: refused([
        { field: "tiers", row: 2, problem: "missing" },
        { field: "tiers", row: 3, problem: "too_high", most: 30 },
      ]),
    },
    deposit: {
      summary: "2 700 F CFA isn't one of the deposits a lowest price of 10 000 allows",
      value: refused([{ field: "deposit_xof", problem: "wrong_step" }], { deposit: deposits }),
    },
    full_only: {
      summary: "A lowest price of 1 200 F CFA: too low for a deposit",
      value: refused([{ field: "upfront", problem: "full_only" }]),
    },
    stock: {
      summary: "Thirty pieces asked, 22 free (A09)",
      value: {
        ...without(preview, "will_say", "terms_hash"),
        free_units: 22,
        problems: [{ field: "places", problem: "not_enough_stock", most: 22 }],
      },
    },
    dates: {
      summary: "It closes too soon, and the last day of collection is a Sunday, when the shop is closed",
      value: {
        ...without(preview, "will_say", "terms_hash"),
        problems: [
          { field: "closes_at", problem: "too_early", earliest: at(2, "09:03") },
          { field: "pickup_until", problem: "shop_closed" },
        ],
      },
    },
    above_day_price: {
      summary: "A first price of 15 000, and the shop sells it for 12 500 today in Le Prix du Jour (FQ175)",
      value: refused([{ field: "tiers", row: 1, problem: "above_day_price", most: 12_500 }]),
    },
    already_planned: {
      summary: "Another plan of the branch's sells the product, and hasn't closed yet (FQ175)",
      value: {
        ...without(preview, "will_say", "terms_hash"),
        problems: [{ field: "product", problem: "already_planned" }],
      },
    },
    no_photo: {
      summary: "Mon Bro hasn't approved a photo of the product yet (FQ67)",
      value: { ...without(preview, "will_say", "terms_hash"), problems: [{ field: "product", problem: "no_photo" }] },
    },
  },
  publishBranchCampaign: {
    published: { summary: "Published: open at once, its thirty pieces set aside", value: published.page },
  },
  listBranchCampaigns: {
    all: {
      summary: "Friday 4 December, 11:00: the fan runs, the television opens tomorrow, the oil missed its minimum",
      value: { items: [running.card, soon.card, missed.card], server_time: FRIDAY },
    },
    running: {
      summary: "Those that run (M18)",
      value: { items: [running.card, soon.card], server_time: FRIDAY },
    },
    none: { summary: "No plan yet", value: { items: [], server_time: FRIDAY } },
  },
  getBranchCampaign: {
    running: { summary: "24 of 30 paid, 3 being paid, 3 free: six more for 10 000", value: running.page },
    scheduled: { summary: "Published, open tomorrow at 8:00", value: soon.page },
    units_missing: {
      summary: "A piece broke: the branch's stock is short of it, so the plan takes nobody new",
      value: own(fan, { confirmed: 24, readAt: FRIDAY }, { beingPaid: 3, stops: ["units_missing"] }).page,
    },
    address_changed: {
      summary: "Its shop has moved: nobody new joins until it says that they collect at the new address (FQ176)",
      value: own(fanMoved, { confirmed: 24, readAt: FRIDAY }, { stops: ["address_changed"] }).page,
    },
    stopped: {
      summary: "Mon Bro stopped new places on it",
      value: own(
        fan,
        { confirmed: 24, readAt: FRIDAY },
        { stops: ["stopped"], stopped: { at: at(4, "10:40"), reason: STOP_REASON } },
      ).page,
    },
    stopped_then_closed: {
      summary: "Its places stayed closed until the end: 24 buyers, 12 000 F CFA, and why nobody else could join",
      value: own(
        fan,
        { state: "successful", confirmed: 24, readAt: at(4, "18:12"), decidedAt: at(4, "18:01") },
        { stopped: { at: at(4, "10:40"), reason: STOP_REASON } },
      ).page,
    },
    restricted: {
      summary:
        "The shop is restricted, and paid places are closed for everyone: nobody new, and the close goes on (FQ143)",
      value: own(fan, { confirmed: 24, readAt: FRIDAY }, { stops: ["shop_restricted", "not_open"] }).page,
    },
    several_each: {
      summary: "Up to three pieces each: 24 of 30 paid by 14 people, so 72 000 F CFA would go back (ADR-095)",
      value: own(fanSeveral, { confirmed: 24, readAt: FRIDAY }, { beingPaid: 3, buyers: 14 }).page,
    },
    several_each_collecting: {
      summary: "Thirty pieces for 17 people: 15 handed over, 27 pieces in all, and two people still to come, for 3",
      value: own(
        fanSeveral,
        { state: "successful", confirmed: 30, readAt: at(8, "17:00"), decidedAt: DECIDED },
        { buyers: 17, counter: { handed_over: 15 }, pieces: { handed_over: 27, ended: 0 } },
      ).page,
    },
    verifying: {
      summary: "Closed at 18:00, two payments still being checked",
      value: own(fan, { state: "verifying", confirmed: 28, readAt: at(4, "18:02") }, { beingPaid: 2 }).page,
    },
    successful: {
      summary: "Thirty buyers, 10 000 F CFA: 90 000 paid online, 210 000 to collect",
      value: done(at(4, "18:12")).page,
    },
    collecting: {
      summary:
        "The next Tuesday: 24 handed over, one held by a customer's case, one not supplied, whose 3 000 went back: 87 000 online, 203 000 at the counter",
      value: done(at(8, "17:00"), { handed_over: 24, on_hold: 1, ended: 1 }).page,
    },
    late: {
      summary: "The day after the last one: two pieces nobody came for, still to hand over (FQ135)",
      value: done(at(12, "09:00"), { handed_over: 27, late: 2, ended: 1 }).page,
    },
    paid_in_full: {
      summary: "Paid in full online: nothing to collect at the counter",
      value: own(fanInFull, { state: "successful", confirmed: 30, readAt: at(4, "18:12"), decidedAt: DECIDED }).page,
    },
    unsuccessful: { summary: "Twelve buyers of the twenty needed: no final price, no sale", value: missed.page },
    cancelled: {
      summary: "Cancelled by the shop: 51 000 F CFA go back to 17 buyers",
      value: own(
        fan,
        { state: "cancelled", confirmed: 17, readAt: at(3, "15:05") },
        {
          cancelled: { at: cancelledAt, by: "shop" },
        },
      ).page,
    },
    cancelled_by_mon_bro: {
      summary: "Cancelled by Mon Bro",
      value: own(
        fan,
        { state: "cancelled", confirmed: 17, readAt: at(3, "15:05") },
        {
          cancelled: { at: cancelledAt, by: "mon_bro", reason: CANCEL_REASON },
        },
      ).page,
    },
  },
  confirmCampaignAddress: {
    confirmed: {
      summary: "New buyers collect at the new address: the plan takes them again",
      value: own(fanMoved, { confirmed: 24, readAt: at(4, "11:02") }).page,
    },
  },
  cancelBranchCampaign: {
    cancelled: {
      summary: "Cancelled for good: 51 000 F CFA go back to 17 buyers",
      value: own(
        fan,
        { state: "cancelled", confirmed: 17, readAt: cancelledAt },
        {
          cancelled: { at: cancelledAt, by: "shop" },
        },
      ).page,
    },
  },
};

// Debby's purchase from the fan's plan (B23, B24, M16, M17).

const REFERENCE = "R7M2-5QHD";
const LAST = fan.pickup[1];
const product = { ...fan.product, alternative: false };
/** What a plan's purchase says beside an ordinary one's: 3 000 paid online, 7 000 left at the counter. */
const from = (more: object = {}) => ({
  campaign_id: FAN_PLAN,
  final_xof: 10_000,
  paid_online_xof: 3_000,
  simulated: true,
  late: false,
  ...more,
});
const bought = {
  id: "pur_debby_ventilateur_plan",
  reference: REFERENCE,
  state: "ready",
  branch: branches.boutiqueAGounghin,
  product,
  quantity: 1,
  amount_due_xof: 7_000,
  on_hold: false,
  reservation_id: "res_debby_ventilateur_plan",
  deadline: LAST,
  campaign: from(),
};
/** Two fans in one purchase, of the plan that lets a buyer take three (ADR-095). */
const boughtTwo = {
  ...bought,
  id: "pur_debby_ventilateur_deux",
  reference: "T3XH-9VCD",
  quantity: 2,
  amount_due_xof: 14_000,
  reservation_id: "res_debby_ventilateur_deux",
  campaign: from({ campaign_id: fanSeveral.id, final_xof: 20_000, paid_online_xof: 6_000 }),
};
const collecting = at(5, "11:00");
const handedOver = at(5, "11:04");
const receipt = {
  product,
  quantity: 1,
  branch: branches.boutiqueAGounghin,
  warranty_months: fan.warrantyMonths,
  fees: [],
  total_xof: 10_000,
  paid_at_counter_xof: 7_000,
  paid_online_xof: 3_000,
  outstanding_xof: 0,
  counter_receipt_reference: "F-0418",
  handed_over_at: handedOver,
};
const collected = { ...bought, state: "collected", amount_due_xof: 0, receipt, server_time: handedOver };
const inFullReady = {
  ...bought,
  id: "pur_debby_ventilateur_total",
  reference: "K4WT-6BNR",
  reservation_id: "res_debby_ventilateur_total",
  amount_due_xof: 0,
  campaign: from({ campaign_id: fanInFull.id, paid_online_xof: 10_000 }),
};
const inFullCollected = {
  ...inFullReady,
  state: "collected",
  receipt: {
    ...without(receipt, "counter_receipt_reference"),
    paid_at_counter_xof: 0,
    paid_online_xof: 10_000,
  },
};
const tooLate = at(12, "09:00");
const notSupplied = {
  ...bought,
  state: "cancelled",
  amount_due_xof: 0,
  campaign: from({ ended_because: "not_supplied" }),
};

const reserved = {
  id: bought.reservation_id,
  source: "campaign",
  reference: REFERENCE,
  state: "reserved",
  branch: branches.boutiqueAGounghin,
  product,
  quantity: 1,
  total_xof: 10_000,
  amount_due_xof: 7_000,
  deadline: LAST,
  on_hold: false,
  stock_exception: false,
  campaign: from(),
  purchase_id: bought.id,
  created_at: at(4, "18:07"),
};
const mine = {
  ...reserved,
  version: 1,
  payment_id: fanDeposit.id,
  unit_price_xof: 10_000,
  fees: [],
  pickup: fan.place,
  branch_standing: "active",
  storefront_id: boutiqueAPublicId,
  server_time: at(4, "18:12"),
};
const line = {
  id: reserved.id,
  reference: REFERENCE,
  state: "reserved",
  branch: branches.boutiqueAGounghin,
  title: products.ventilateur.variant.title,
  product,
  quantity: 1,
  amount_due_xof: 7_000,
  deadline: LAST,
  on_hold: false,
  stock_exception: false,
  campaign: from(),
};
const boardLine = {
  id: bought.id,
  reference: REFERENCE,
  state: "ready",
  title: products.ventilateur.variant.title,
  product,
  quantity: 1,
  amount_due_xof: 7_000,
  on_hold: false,
  deadline: LAST,
  campaign: from(),
};

/** The examples ./counter.ts adds to its own operations, for a purchase a plan made. */
export const PLAN_PURCHASE_EXAMPLES: Record<string, Examples> = {
  getReservation: {
    from_a_plan: { summary: "From a plan: 3 000 paid online, 7 000 at pickup", value: mine },
    from_a_plan_paid: {
      summary: "From a plan paid in full: nothing to pay at pickup",
      value: {
        ...mine,
        id: inFullReady.reservation_id,
        reference: inFullReady.reference,
        purchase_id: inFullReady.id,
        payment_id: "pay_debby_ventilateur",
        amount_due_xof: 0,
        campaign: inFullReady.campaign,
      },
    },
    from_a_plan_new_address: {
      summary: "Its shop has moved since she joined: the address she agreed to, and the new one (FQ176)",
      value: { ...mine, pickup: fanMoved.place },
    },
    from_a_plan_late: {
      summary: "The last day has passed: it still waits, and nothing is decided about her money (FQ135)",
      value: { ...mine, campaign: from({ late: true }), server_time: tooLate },
    },
  },
  listMyReservations: {
    from_a_plan: {
      summary: "À retirer: the fan of her plan",
      value: { items: [line], server_time: at(4, "18:12") },
    },
  },
  listBranchReservations: {
    from_a_plan: {
      summary: "One a plan made: never its buyer",
      value: { items: [reserved], server_time: collecting },
    },
  },
  listBranchPurchases: {
    from_a_plan: {
      summary: "One a plan made, and one nobody came for",
      value: {
        items: [
          {
            ...boardLine,
            id: "pur_ventilateur_plan_oublie",
            reference: "M8QC-2VLK",
            campaign: from({ late: true }),
          },
          { ...boardLine, state: "collected", amount_due_xof: 0, handed_over_at: handedOver },
        ],
        server_time: tooLate,
      },
    },
  },
  getBranchPurchase: {
    from_a_plan: {
      summary: "To hand over: 7 000 to collect, 3 000 already paid online",
      value: { ...bought, server_time: collecting },
    },
    from_a_plan_two: {
      summary: "Two pieces, handed over together: 14 000 to collect, 6 000 already paid online",
      value: { ...boughtTwo, server_time: collecting },
    },
    from_a_plan_paid: {
      summary: "Paid in full online: 0 to collect",
      value: { ...inFullReady, server_time: collecting },
    },
    from_a_plan_late: {
      summary: "The last day has passed: it can still be handed over (FQ135)",
      value: { ...bought, campaign: from({ late: true }), server_time: tooLate },
    },
    from_a_plan_ended: {
      summary: "For the cashier: it's over, nothing to hand over, and why isn't said (T9)",
      value: { ...bought, state: "cancelled", amount_due_xof: 0, campaign: from(), server_time: at(6, "10:00") },
    },
    from_a_plan_taken_back: {
      summary: "For the owner: the partner gave the payment back itself, so there's nothing to hand over (F10)",
      value: {
        ...bought,
        state: "cancelled",
        amount_due_xof: 0,
        campaign: from({ ended_because: "payment_taken_back" }),
        server_time: at(6, "10:00"),
      },
    },
    from_a_plan_collected: {
      summary: "Handed over: what was paid online and at the counter, apart",
      value: { ...collected, handed_over_by: "cashier" },
    },
  },
  redeemPurchase: {
    from_a_plan: {
      summary: "Handed over once: 7 000 collected, 3 000 paid online before",
      value: { ...collected, handed_over_by: "cashier" },
    },
    from_a_plan_paid: {
      summary: "Handed over with nothing to collect",
      value: { ...inFullCollected, handed_over_by: "cashier", server_time: handedOver },
    },
  },
  getPurchase: {
    from_a_plan: {
      summary: "Collected from a plan: 3 000 online, 7 000 at the counter",
      value: { ...collected, payment_id: fanDeposit.id, reviewable: true },
    },
    from_a_plan_not_supplied: {
      summary: "The shop couldn't supply it: her 3 000 go back (F12)",
      value: {
        ...bought,
        state: "cancelled",
        amount_due_xof: 0,
        campaign: from({ ended_because: "not_supplied" }),
        payment_id: fanDeposit.id,
        reviewable: false,
        server_time: at(8, "11:00"),
      },
    },
    from_a_plan_dispute: {
      summary: "A case was decided for her before the pickup: her deposit goes back",
      value: {
        ...bought,
        state: "cancelled",
        amount_due_xof: 0,
        campaign: from({ ended_because: "dispute" }),
        payment_id: fanDeposit.id,
        reviewable: false,
        server_time: at(9, "11:00"),
      },
    },
    from_a_plan_paid: {
      summary: "Collected from a plan paid in full",
      value: { ...inFullCollected, payment_id: "pay_debby_ventilateur", reviewable: true, server_time: at(5, "11:10") },
    },
  },
  listMyPurchases: {
    from_a_plan: {
      summary: "One from a plan",
      value: {
        items: [
          {
            id: bought.id,
            reference: REFERENCE,
            state: "collected",
            branch: branches.boutiqueAGounghin,
            title: products.ventilateur.variant.title,
            quantity: 1,
            total_xof: 10_000,
            handed_over_at: handedOver,
            on_hold: false,
            reviewable: true,
            campaign: from(),
          },
        ],
        server_time: at(5, "11:10"),
      },
    },
  },
};

BRANCH_CAMPAIGN_EXAMPLES.reportPurchaseNotSupplied = {
  reported: {
    summary: "It ends, and the buyer's 3 000 go back",
    value: { ...notSupplied, server_time: at(8, "10:30") },
  },
};
