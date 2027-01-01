// Plans d'offre as the mock serves them (design handoff 8's brief): Debby's zones are Gounghin, Pissy and Patte d'Oie, and
// it's Thursday 3 December 2026 at 10:00 until an example says otherwise. The fan at Boutique A: 30 places, at least 10
// buyers, 13 500, 12 000 from 20 then 10 000, a deposit of 3 000, until Friday 4 December at 18:00. The specification's fan
// starts at 15 000 for one to nine buyers: nobody pays that when ten must join (ADR-085), so it's the shop's price without
// the plan (ADR-087): the server no longer says one (ADR-107), and the examples keep it until no page's tests read it. The rice, paid in full, until Saturday; the solar kit until Tuesday. The blender missed its ten buyers the day before. All
// of it is the simulated partner's money (T44), and everything is synthetic (T60).
import type { Examples } from "./examples.ts";
import { FAN_PLAN, fanDeposit, NETWORK, products, ventilateur, without } from "./payments.ts";
import { alimentationWend, rizCard } from "./prices.ts";
import { branches } from "./world.ts";

const at = (day: number, time: string) => `2026-12-${String(day).padStart(2, "0")}T${time}:00Z`;
const READ = at(3, "10:00");
const HASH = "5f2b8c0d9e7a4136b1c4d8e2f7a90b3c6d5e8f1a2b4c7d9e0f3a6b8c1d4e7f20";

type Step = readonly [from: number, unitXof: number];
export interface Terms {
  readonly id: string;
  readonly product: {
    variant: object;
    catalog_version: number;
    condition: string;
  };
  readonly shop: { public_id: string; name: string; zone: object };
  readonly places: number;
  readonly minimum: number;
  /** The most pieces one buyer may take: one each, unless the shop said more (ADR-095). */
  readonly maxEach?: number;
  /** As the shop writes them: the first from one buyer, each of the others from more than the minimum (ADR-085). */
  readonly steps: readonly Step[];
  /** The shop's price without the plan, when it gave one: no longer said by the server (ADR-107). */
  readonly starting?: number;
  readonly deposit?: number;
  readonly fees?: number;
  readonly warrantyMonths: number;
  readonly place: object;
  readonly opens: string;
  readonly closes: string;
  /** Until when a buyer may leave: the close, unless the shop said earlier. */
  readonly leaveBefore?: string;
  readonly result: string;
  readonly pickup: readonly [from: string, until: string];
}
/** The shops' public ids: the first two as the offers and the prices of the day name them. */
export const boutiqueAPublicId = "bq_3Hd8Kw6Pz1";
const comptoirIssaPublicId = "bq_5Ts9Vb2Nc7";
export const shopOf = (publicId: string, { name, zone }: { name: string; zone: object }) => ({
  public_id: publicId,
  name,
  zone,
});
const weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const hours = weekdays.map((day) => ({ day, opens: "08:00", closes: "18:00" }));
export const productOf = (variant: object) => ({
  variant,
  catalog_version: 1,
  condition: "new",
});

export const fan: Terms = {
  id: FAN_PLAN,
  product: productOf(products.ventilateur.variant),
  shop: shopOf(boutiqueAPublicId, branches.boutiqueAGounghin),
  places: 30,
  minimum: 10,
  steps: [
    [1, 13_500],
    [20, 12_000],
    [30, 10_000],
  ],
  starting: 15_000,
  deposit: 3_000,
  warrantyMonths: 6,
  place: {
    address: "Rue du marché",
    landmark: "En face de la pharmacie",
    hours,
  },
  opens: at(1, "09:05"),
  closes: at(4, "18:00"),
  result: at(4, "18:10"),
  pickup: [at(5, "08:00"), at(11, "18:00")],
};
/** The same plan once its shop has moved: the address it was published with, and the new one (FQ176). */
export const fanMoved: Terms = {
  ...fan,
  place: {
    ...fan.place,
    moved_to: { address: "Avenue de la Liberté", landmark: "À côté de la station-service" },
  },
};
/** The same fan in another plan of the shop's, paid in full: five buyers are enough, at 15 000 until the tenth. */
export const fanInFull: Terms = {
  ...without(fan, "deposit", "starting"),
  id: "pl_ventilateur_boutique_a_total",
  minimum: 5,
  steps: [[1, 15_000], [10, 13_500], ...fan.steps.slice(1)],
};
/** The same fan as a shop publishes it since ADR-095: no minimum, and up to three pieces for one buyer. */
export const fanSeveral: Terms = {
  ...fan,
  id: "pl_ventilateur_boutique_a_plusieurs",
  minimum: 1,
  maxEach: 3,
};
const rice: Terms = {
  id: "pl_riz_alimentation_wend",
  product: productOf(rizCard),
  shop: alimentationWend,
  places: 75,
  minimum: 30,
  steps: [
    [1, 12_500],
    [75, 12_000],
  ],
  warrantyMonths: 0,
  place: { address: "Avenue de Pissy", hours },
  opens: at(1, "08:00"),
  closes: at(5, "18:00"),
  result: at(5, "18:10"),
  pickup: [at(7, "08:00"), at(12, "18:00")],
};
const solar: Terms = {
  id: "pl_kit_solaire_comptoir_issa",
  product: productOf({
    id: "var_kit_solaire_100w",
    title: "Kit solaire · 100 W",
    generic: true,
    pack: { count: 1 },
    attributes: [],
  }),
  shop: shopOf(comptoirIssaPublicId, branches.comptoirIssaPatteDoie),
  places: 25,
  minimum: 15,
  steps: [
    [1, 75_000],
    [25, 70_000],
  ],
  deposit: 15_000,
  warrantyMonths: 12,
  place: { address: "Route de Patte d’Oie", hours },
  opens: at(2, "10:00"),
  closes: at(8, "18:00"),
  leaveBefore: at(7, "18:00"),
  result: at(8, "18:10"),
  pickup: [at(9, "08:00"), at(15, "18:00")],
};
const blender: Terms = {
  id: "pl_mixeur_comptoir_issa",
  product: productOf({
    id: "var_mixeur_1_5_l",
    title: "Mixeur 1,5 L · 400 W",
    generic: true,
    pack: { count: 1 },
    attributes: [],
  }),
  shop: shopOf(comptoirIssaPublicId, branches.comptoirIssaPatteDoie),
  places: 20,
  minimum: 10,
  steps: [
    [1, 9_500],
    [20, 8_500],
  ],
  deposit: 2_000,
  warrantyMonths: 3,
  place: { address: "Route de Patte d’Oie", hours },
  opens: at(1, "09:00"),
  closes: at(2, "18:00"),
  result: at(2, "18:10"),
  pickup: [at(3, "08:00"), at(9, "18:00")],
};

type State = "scheduled" | "open" | "verifying" | "successful" | "unsuccessful" | "cancelled";
export interface Now {
  readonly state?: State;
  readonly confirmed: number;
  readonly full?: boolean;
  readonly suspended?: boolean;
  readonly readAt?: string;
  readonly decidedAt?: string;
}

/** The prices a plan can end at: its first one from its minimum of buyers, since it fails with fewer (ADR-085). */
export function endsOf({ steps: [first, ...others], minimum }: Pick<Terms, "steps" | "minimum">): Step[] {
  return [[minimum, first?.[1] ?? 0], ...others];
}

/** A plan with that many payments confirmed: each amount the server would work out from its terms (spec §10 to §13). */
export function plan(terms: Terms, now: Now) {
  const { state = "open", confirmed, full = false, suspended = false, readAt = READ, decidedAt } = now;
  const steps = endsOf(terms);
  const prices = steps.map(([, unit]) => unit);
  const reached = Math.max(0, steps.filter(([from]) => from <= confirmed).length - 1);
  const price = prices[reached] ?? 0;
  const next = steps[reached + 1];
  const maximum = prices[0] ?? 0;
  const paidNow = terms.deposit ?? maximum;
  const fees = terms.fees ?? 0;
  const provisional = state === "scheduled" || state === "open" || state === "verifying";
  const card = {
    id: terms.id,
    state,
    simulated: true,
    currency: "XOF",
    product: terms.product,
    shop: terms.shop,
    full_for_now: full,
    suspended,
    confirmed,
    places: terms.places,
    max_each: terms.maxEach ?? 1,
    minimum: terms.minimum,
    ...(provisional ? { provisional_xof: price } : {}),
    maximum_xof: maximum,
    lowest_xof: prices.at(-1) ?? 0,
    ...(terms.starting === undefined ? {} : { starting_xof: terms.starting }),
    ...(state === "successful" ? { final_xof: price } : {}),
    upfront: {
      kind: terms.deposit === undefined ? "full" : "deposit",
      amount_xof: paidNow,
      fees_xof: fees,
      total_xof: paidNow + fees,
    },
    opens_at: terms.opens,
    closes_at: terms.closes,
  };
  const page = {
    ...card,
    warranty_months: terms.warrantyMonths,
    tiers: steps.map(([from, unit], step) => ({
      from,
      to: (steps[step + 1]?.[0] ?? terms.places + 1) - 1,
      unit_xof: unit,
      current: step === reached && state !== "unsuccessful" && state !== "cancelled",
    })),
    ...(provisional && state !== "verifying" && next !== undefined
      ? { next: { missing: next[0] - confirmed, unit_xof: next[1] } }
      : {}),
    ...(provisional
      ? {
          balance:
            terms.deposit === undefined
              ? { now_xof: 0, most_xof: 0 }
              : {
                  now_xof: price - terms.deposit,
                  most_xof: maximum - terms.deposit,
                },
        }
      : {}),
    cancel_before: terms.leaveBefore ?? terms.closes,
    pickup: {
      place: terms.place,
      from: terms.pickup[0],
      until: terms.pickup[1],
    },
    result_expected_at: terms.result,
    ...(decidedAt === undefined ? {} : { decided_at: decidedAt }),
    server_time: readAt,
  };
  return { card, page };
}

const FAN_PLACE = "ppn_debby_ventilateur";
const paying = {
  id: FAN_PLACE,
  campaign_id: fan.id,
  state: "paying",
  quantity: 1,
  held_until: at(3, "10:06"),
  payment_id: fanDeposit.id,
  payment_state: "pending",
  paid_xof: 0,
  fees_xof: 0,
  can_cancel: true,
  refund_owed_xof: 0,
  refunded_xof: 0,
};
const checking = { ...without(paying, "held_until"), state: "checking" };
const confirmed = {
  ...checking,
  state: "confirmed",
  payment_state: "confirmed",
  paid_xof: 3_000,
  back_if_cancelled_xof: 3_000,
};
const closed = { ...without(confirmed, "back_if_cancelled_xof"), can_cancel: false };
const counted = {
  ...closed,
  state: "counted",
  pickup_balance_xof: 7_000,
  reservation_id: "res_debby_ventilateur_plan",
  purchase_id: "pur_debby_ventilateur_plan",
};
/** A place that's over, with what comes back and how far that is. */
const ended = (because: string, owed = 0, refund?: string, refunded = 0) => ({
  ...closed,
  state: "ended",
  ended_because: because,
  refund_owed_xof: owed,
  refunded_xof: refunded,
  ...(refund === undefined ? {} : { refund_state: refund }),
});
const unpaid = { payment_state: "failed", paid_xof: 0 };
const cancelledByMe = ended("buyer_cancelled", 3_000, "due");
/** She left before the partner answered. */
const leftWhileChecking = { ...ended("buyer_cancelled"), payment_state: "pending", paid_xof: 0 };

/** Two pieces of the plan that lets a buyer take three: each amount is for both. */
const two = (place: typeof confirmed | typeof closed) => ({
  ...place,
  id: "ppn_debby_ventilateur_deux",
  campaign_id: fanSeveral.id,
  payment_id: "pay_debby_ventilateur_deux",
  quantity: 2,
  paid_xof: 6_000,
  ...("back_if_cancelled_xof" in place ? { back_if_cancelled_xof: 6_000 } : {}),
});

const open17 = plan(fan, { confirmed: 17 });
const open18 = plan(fan, { confirmed: 18, readAt: at(3, "10:03") });
const riceOpen = plan(rice, { confirmed: 62 });
const solarOpen = plan(solar, { confirmed: 18 });
const solarSoon = plan(solar, { state: "scheduled", confirmed: 0, readAt: at(1, "10:00") });
const fanDone = plan(fan, {
  state: "successful",
  confirmed: 30,
  readAt: at(4, "18:12"),
  decidedAt: at(4, "18:06"),
});
const riceDone = plan(rice, {
  state: "successful",
  confirmed: 75,
  readAt: at(5, "18:12"),
  decidedAt: at(5, "18:07"),
});
const blenderDone = plan(blender, {
  state: "unsuccessful",
  confirmed: 7,
  readAt: at(2, "18:12"),
  decidedAt: at(2, "18:03"),
});
const verifying = plan(fan, {
  state: "verifying",
  confirmed: 28,
  readAt: at(4, "18:02"),
});
const cancelled = plan(fan, {
  state: "cancelled",
  confirmed: 17,
  readAt: at(3, "15:00"),
});

const mine = (campaign: object, participation?: object, outside = false) => ({
  campaign,
  ...(participation === undefined ? {} : { participation }),
  outside_my_zones: outside,
});

const networks = [
  { id: "net_a", name: NETWORK },
  { id: "net_b", name: "Réseau B" },
];
/** For `quantity` pieces: each amount the plan says for one, that many times (ADR-095). */
const quote = ({ page }: ReturnType<typeof plan>, outside = false, quantity = 1) => ({
  id: "cqt_debby_1",
  campaign_id: page.id,
  quantity,
  shop: page.shop,
  terms_hash: HASH,
  simulated: true,
  currency: "XOF",
  kind: page.upfront.kind,
  due_now_xof: page.upfront.amount_xof * quantity,
  fees_now_xof: page.upfront.fees_xof,
  total_now_xof: page.upfront.amount_xof * quantity + page.upfront.fees_xof,
  provisional_xof: (page.provisional_xof ?? 0) * quantity,
  maximum_xof: page.maximum_xof * quantity,
  balance: {
    now_xof: (page.balance?.now_xof ?? 0) * quantity,
    most_xof: (page.balance?.most_xof ?? 0) * quantity,
  },
  networks,
  pickup: page.pickup,
  outside_my_zones: outside,
  cancel_before: page.cancel_before,
  expires_at: at(3, "10:10"),
  server_time: READ,
});

/** Boutique A's running plan, on its public page. */
export const storefrontCampaigns = [open17.card];
/** Two plans in the news of the shops Debby follows (ADR-099): one taking buyers, one that ended. */
const inTheNews = ({ card }: ReturnType<typeof plan>) => ({ shop: card.shop, at: card.opens_at, campaign: card });
export const newsPlans = { open: inTheNews(open17), over: inTheNews(blenderDone) };

export const CAMPAIGN_EXAMPLES: Record<string, Examples> = {
  listCampaigns: {
    three: {
      summary: "Three plans in Debby's zones, the soonest to close first",
      value: {
        items: [open17.card, riceOpen.card, solarOpen.card],
        server_time: READ,
      },
    },
    about_to_open: {
      summary: "Two days earlier: the solar kit's plan opens the next day",
      value: {
        items: [
          plan(fan, { confirmed: 2, readAt: at(1, "10:00") }).card,
          plan(rice, { confirmed: 5, readAt: at(1, "10:00") }).card,
          solarSoon.card,
        ],
        server_time: at(1, "10:00"),
      },
    },
    none: {
      summary: "No plan in those zones now",
      value: { items: [], server_time: READ },
    },
  },
  getCampaign: {
    deposit: {
      summary: "The fan, with a deposit: 17 of 30, three more for 12 000",
      value: open17.page,
    },
    several_each: {
      summary: "Up to three pieces each, and no minimum: 5 of 30, fifteen more pieces for 12 000 (ADR-095)",
      value: plan(fanSeveral, { confirmed: 5 }).page,
    },
    new_address: {
      summary: "Its shop has moved since: where it said, and where it is now (FQ176)",
      value: plan(fanMoved, { confirmed: 17 }).page,
    },
    full_payment: {
      summary: "The rice, paid in full: 62 of 75",
      value: riceOpen.page,
    },
    leave_earlier: {
      summary: "The solar kit: nobody leaves after 7 December, a day before the close",
      value: solarOpen.page,
    },
    first_buyers: {
      summary: "Under its minimum: 4 buyers of the 10 it needs",
      value: plan(fan, { confirmed: 4 }).page,
    },
    full_for_now: {
      summary: "28 confirmed, the last two places being paid: full for now (T37)",
      value: plan(fan, { confirmed: 28, full: true }).page,
    },
    lowest: {
      summary: "Thirty confirmed: the lowest price, provisional until the close",
      value: plan(fan, { confirmed: 30, full: true }).page,
    },
    suspended: {
      summary: "It takes nobody new for now, without a reason (A14)",
      value: plan(fan, { confirmed: 17, suspended: true }).page,
    },
    scheduled: {
      summary: "Published, not open yet",
      value: solarSoon.page,
    },
    verifying: {
      summary: "Closed at 18:00, the last payments being checked",
      value: verifying.page,
    },
    successful: {
      summary: "Thirty buyers: 10 000 F CFA, for good",
      value: fanDone.page,
    },
    unsuccessful: {
      summary: "Seven buyers of the ten needed: no final price",
      value: blenderDone.page,
    },
    cancelled: { summary: "Cancelled before its close", value: cancelled.page },
  },
  getMyCampaign: {
    not_in: { summary: "Debby has no place in it", value: mine(open17.page) },
    outside_zones: {
      summary: "Its shop is outside her zones: joining asks her to accept it (T18)",
      value: mine(open17.page, undefined, true),
    },
    paying: {
      summary: "Her place is held while she pays",
      value: mine(plan(fan, { confirmed: 17, readAt: at(3, "10:02") }).page, paying),
    },
    checking: {
      summary: "Five minutes later, no answer: she isn't asked to pay twice (T35)",
      value: mine(plan(fan, { confirmed: 17, readAt: at(3, "10:08") }).page, checking),
    },
    confirmed: {
      summary: "« Tu participes ! »: 18 of 30",
      value: mine(open18.page, confirmed),
    },
    new_address: {
      summary: "Its shop has moved since she joined: she reads both addresses (FQ176)",
      value: mine(plan(fanMoved, { confirmed: 18, readAt: at(3, "14:00") }).page, confirmed),
    },
    two_pieces: {
      summary: "Two pieces in one place: 6 000 paid, and all of it comes back if she leaves (ADR-095)",
      value: mine(plan(fanSeveral, { confirmed: 19, readAt: at(3, "10:03") }).page, two(confirmed)),
    },
    paid_too_much: {
      summary: "The partner took 3 500: two people gave her the place, and the 500 are owed back (F13)",
      value: mine(plan(fan, { confirmed: 18, readAt: at(3, "14:00") }).page, {
        ...confirmed,
        refund_owed_xof: 500,
        refund_state: "due",
      }),
    },
    looked_at_again: {
      summary:
        "Her place is confirmed, and the partner's answers about its payment disagree since: she still takes part",
      value: mine(plan(fan, { confirmed: 18, readAt: at(3, "14:00") }).page, {
        ...confirmed,
        payment_state: "to_verify",
      }),
    },
    with_fees: {
      summary: "Were the partner to charge the buyer: leaving gives back the 3 000, not the 100 of fees",
      value: mine(plan({ ...fan, fees: 100 }, { confirmed: 18, readAt: at(3, "14:00") }).page, {
        ...confirmed,
        fees_xof: 100,
      }),
    },
    past_leaving: {
      summary: "The solar kit is still open, but nobody leaves since 18:00 the day before",
      value: mine(plan(solar, { confirmed: 21, readAt: at(8, "10:00") }).page, {
        ...closed,
        id: "ppn_debby_kit_solaire",
        campaign_id: solar.id,
        payment_id: "pay_debby_kit_solaire",
        paid_xof: 15_000,
      }),
    },
    left: {
      summary: "She left: her 3 000 are owed back",
      value: mine(plan(fan, { confirmed: 17, readAt: at(3, "14:00") }).page, cancelledByMe),
    },
    left_while_checking: {
      summary:
        "She left before the partner answered: whatever it takes would come back, and she mustn't pay again (T35)",
      value: mine(plan(fan, { confirmed: 17, readAt: at(3, "10:09") }).page, leftWhileChecking),
    },
    payment_failed: {
      summary: "The partner says nothing was taken: she may join again",
      value: mine(plan(fan, { confirmed: 17, readAt: at(3, "10:04") }).page, { ...ended("payment_failed"), ...unpaid }),
    },
    no_place: {
      summary: "Paid once every place was taken: all of it is owed back (F05)",
      value: mine(
        plan(fan, { confirmed: 30, full: true, readAt: at(3, "10:20") }).page,
        ended("no_place", 3_000, "due"),
      ),
    },
    amount_mismatch: {
      summary: "The partner took 2 900 instead of 3 000: no place, and the 2 900 are owed back (F13)",
      value: mine(plan(fan, { confirmed: 17, readAt: at(3, "14:00") }).page, {
        ...ended("amount_mismatch", 2_900, "due"),
        paid_xof: 0,
      }),
    },
    payment_taken_back: {
      summary: "The partner gave her 3 000 back itself: the place is over, and Mon Bro owes nothing (F10)",
      value: mine(plan(fan, { confirmed: 17, readAt: at(3, "16:00") }).page, {
        ...ended("payment_taken_back"),
        payment_state: "reversed",
        paid_xof: 0,
      }),
    },
    verifying: {
      summary: "Closed, and her place confirmed",
      value: mine(verifying.page, closed),
    },
    verifying_checking: {
      summary: "Closed while the partner hasn't answered about her payment",
      value: mine(verifying.page, { ...checking, payment_state: "to_verify", can_cancel: false }),
    },
    not_confirmed: {
      summary: "Decided without her: the partner never answered. Whatever it takes would come back",
      value: mine(fanDone.page, { ...ended("not_confirmed"), payment_state: "to_verify", paid_xof: 0 }),
    },
    not_supplied: {
      summary: "The shop couldn't supply: the 5 000 above the price are back, the 10 000 on their way (F12)",
      value: mine(
        plan(fanInFull, {
          state: "successful",
          confirmed: 30,
          readAt: at(8, "11:00"),
          decidedAt: at(4, "18:06"),
        }).page,
        {
          ...ended("not_supplied", 10_000, "in_progress", 5_000),
          id: "ppn_debby_ventilateur_total",
          campaign_id: fanInFull.id,
          payment_id: ventilateur.id,
          paid_xof: 15_000,
        },
      ),
    },
    dispute: {
      summary: "Decided for her after the pickup: her deposit is owed back",
      value: mine(
        plan(fan, { state: "successful", confirmed: 30, readAt: at(9, "11:00"), decidedAt: at(4, "18:06") }).page,
        ended("dispute", 3_000, "due"),
      ),
    },
    counted_deposit: {
      summary: "10 000 F CFA: 7 000 left at the shop",
      value: mine(fanDone.page, counted),
    },
    counted_two: {
      summary: "Two pieces at 10 000 F CFA: 14 000 left at the shop",
      value: mine(
        plan(fanSeveral, {
          state: "successful",
          confirmed: 30,
          readAt: at(4, "18:12"),
          decidedAt: at(4, "18:06"),
        }).page,
        {
          ...two(closed),
          state: "counted",
          pickup_balance_xof: 14_000,
          reservation_id: "res_debby_ventilateur_deux",
          purchase_id: "pur_debby_ventilateur_deux",
        },
      ),
    },
    just_decided: {
      summary: "Decided a moment ago: her purchase isn't ready to open yet",
      value: mine(
        plan(fan, { state: "successful", confirmed: 30, readAt: at(4, "18:06"), decidedAt: at(4, "18:06") }).page,
        without(counted, "reservation_id", "purchase_id"),
      ),
    },
    collected: {
      summary: "Collected the next day: nothing left to pay",
      value: mine(
        plan(fan, { state: "successful", confirmed: 30, readAt: at(5, "14:05"), decidedAt: at(4, "18:06") }).page,
        without(counted, "pickup_balance_xof"),
      ),
    },
    collected_taken_back: {
      summary:
        "Collected, then the partner took her payment back: nothing is paid, and her place still counts (T34, T36)",
      value: mine(
        plan(fan, { state: "successful", confirmed: 30, readAt: at(6, "09:30"), decidedAt: at(4, "18:06") }).page,
        { ...without(counted, "pickup_balance_xof"), payment_state: "reversed", paid_xof: 0 },
      ),
    },
    counted_full: {
      summary: "The rice at 12 000, paid 12 500: 500 on their way back, nothing left at the shop",
      value: mine(riceDone.page, {
        ...counted,
        id: "ppn_debby_riz",
        campaign_id: rice.id,
        payment_id: "pay_debby_riz_plan",
        paid_xof: 12_500,
        pickup_balance_xof: 0,
        refund_owed_xof: 500,
        refund_state: "in_progress",
        reservation_id: "res_debby_riz_plan",
        purchase_id: "pur_debby_riz_plan",
      }),
    },
    unsuccessful: {
      summary: "Too few buyers: her 2 000 are on their way back",
      value: mine(blenderDone.page, {
        ...closed,
        id: "ppn_debby_mixeur",
        campaign_id: blender.id,
        payment_id: "pay_debby_mixeur",
        state: "ended",
        ended_because: "minimum_not_met",
        paid_xof: 2_000,
        refund_owed_xof: 2_000,
        refund_state: "in_progress",
      }),
    },
    cancelled: {
      summary: "The plan was cancelled: her 3 000 are owed back",
      value: mine(cancelled.page, {
        ...closed,
        state: "ended",
        ended_because: "plan_cancelled",
        refund_owed_xof: 3_000,
        refund_state: "due",
      }),
    },
  },
  listMyParticipations: {
    one: {
      summary: "The fan's plan, which she takes part in",
      value: {
        items: [{ campaign: open18.card, participation: confirmed }],
        server_time: at(3, "10:03"),
      },
    },
    none: {
      summary: "No running plan of hers",
      value: { items: [], server_time: READ },
    },
  },
  createCampaignQuote: {
    deposit: {
      summary: "The fan: 3 000 now, 12 000 at most at the shop",
      value: quote(open17),
    },
    full_payment: {
      summary: "The rice: 14 000 now, nothing at the shop",
      value: quote(riceOpen),
    },
    two_pieces: {
      summary: "Two fans: 6 000 now, 27 000 at most, so 21 000 at most at the shop (ADR-095)",
      value: quote(plan(fanSeveral, { confirmed: 17 }), false, 2),
    },
    with_fees: {
      summary: "Were the partner to charge the buyer: 100 beside the 3 000, never in the price",
      value: quote(plan({ ...fan, fees: 100 }, { confirmed: 17 })),
    },
    new_address: {
      summary: "Its shop has moved, and says that new buyers collect there (FQ176)",
      value: quote(plan(fanMoved, { confirmed: 17 })),
    },
    outside_zones: {
      summary: "The same fan, for a buyer who doesn't shop there",
      value: quote(open17, true),
    },
  },
  joinCampaign: {
    paying: {
      summary: "Her place is held for five minutes, and her payment has started",
      value: { participation: paying, resumed: false, server_time: at(3, "10:01") },
    },
    already_paying: {
      summary: "She had started on another phone two minutes before: the same place, and the same payment (F01)",
      value: { participation: paying, resumed: true, server_time: at(3, "10:03") },
    },
  },
  cancelParticipation: {
    left: {
      summary: "She left: the place is free, and her 3 000 are owed back",
      value: { participation: cancelledByMe, server_time: at(3, "14:00") },
    },
    left_while_checking: {
      summary: "She left before the partner answered: whatever it takes would come back (T35)",
      value: { participation: leftWhileChecking, server_time: at(3, "10:09") },
    },
  },
};
