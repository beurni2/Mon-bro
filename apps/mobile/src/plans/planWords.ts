// Les bons plans in the buyer's words (tu), as handoff 8 draws B15 and B16 (Stage 6, slice 2; ux §10, §11;
// spec §10, §11; docs/plans/stage-6-app-offers.md). The screens only draw what these give.
// - Every amount and every count is the server's; nothing is added up or compared here (T30, T38, T39).
// - A plan's price never goes alone: its maximum and what is paid now are beside it (T28).
// - « Provisoire » before the result, « Prix final » after a plan that succeeded, and nowhere else (T36, T37).
// - Past its end by the server's clock, a plan takes nobody, whatever the copy on the phone says (T1). What
//   became of it is the server's to say: until it does, the page says that it has ended and gives no price.
// - Why a plan takes nobody new is never said (T9): only that it doesn't.
import {
  formatAmount,
  formatDateTime,
  formatDay,
  formatDayTime,
  formatFullDateTime,
  formatTime,
  spokenAmount,
} from "@monbro/domain/format";

import type { MyPlan, PlanCard, PlanTier, TheirPlan } from "../api/plans.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { refundLineOf } from "../payments/paymentWords.ts";
import { conditionWord, place, type Said } from "../requests/matchWords.ts";
import { countText } from "../requests/terms.ts";
import { entryLine } from "../requests/termWords.ts";
import type { SharedPlan } from "./share.ts";

/** A plan as a buyer finds it at an instant: `running` alone takes someone new, and `full` may again. `ended`:
 * its end has passed since it was read, so what became of it isn't known. */
export type PlanStage =
  "scheduled" | "running" | "full" | "suspended" | "ended" | "verifying" | "successful" | "unsuccessful" | "cancelled";

/** The last payments are checked for about ten minutes (FQ25): an older « verifying » says nothing any more. */
const CHECKED_MS = 10 * 60_000;

/** At the server's time `now` (milliseconds). `readAt`: when the server said it. */
export function stageAt(
  plan: Pick<PlanCard, "state" | "full" | "suspended" | "opensAt" | "closesAt">,
  now: number,
  readAt: string,
): PlanStage {
  if (plan.state === "verifying") return now < Date.parse(readAt) + CHECKED_MS ? "verifying" : "ended";
  if (plan.state !== "scheduled" && plan.state !== "open") return plan.state;
  if (now >= Date.parse(plan.closesAt)) return "ended";
  if (plan.suspended) return "suspended";
  // Its opening is the server's to say: until it does, nobody is told that it takes someone (T1).
  if (plan.state === "scheduled") return "scheduled";
  return plan.full ? "full" : "running";
}

/** Whether a buyer may ask to join it now: it takes someone, and no place of theirs still stands or may still be paid
 * for (T32, T35). One that ended for a reason this version doesn't know may ask again, once its payment is settled:
 * the server decides (src/plans/JoinFlow.tsx). */
export const canJoin = (plan: TheirPlan, now: number) =>
  stageAt(plan, now, plan.serverTime) === "running" &&
  (plan.place === null || (plan.place.state === "ended" && !plan.place.checking));

/** Whether its price can still move. */
export const isLive = (stage: PlanStage) =>
  stage === "scheduled" || stage === "running" || stage === "full" || stage === "suspended";

/** Every instant at which what a plan says ends (`stageAt`). */
export const endsOfPlan = (plan: Pick<PlanCard, "state" | "opensAt" | "closesAt">, readAt: string) =>
  plan.state === "verifying"
    ? [new Date(Date.parse(readAt) + CHECKED_MS).toISOString()]
    : plan.state === "scheduled"
      ? [plan.opensAt, plan.closesAt]
      : plan.state === "open"
        ? [plan.closesAt]
        : [];
/** How many of them have passed since it was read: the page then reads it again. */
export const pastOfPlan = (plan: Pick<PlanCard, "state" | "opensAt" | "closesAt">, readAt: string, now: number) =>
  endsOfPlan(plan, readAt).filter((end) => Date.parse(end) <= now).length;

const amountSaid = (francs: number): Said => ({ text: formatAmount(francs), spoken: spokenAmount(francs) });

/** The same words with an instant: « vendredi 4 décembre à 18 h », in full by ear (T4). */
const dated = (words: "plan.until" | "plan.opens", at: string, now: number): Said => ({
  text: tb(words, { when: formatDayTime(at, { now: new Date(now).toISOString() }) }),
  spoken: tb(words, { when: formatFullDateTime(at) }),
});

/** « 17/30 paiements confirmés », and « 17 paiements confirmés sur 30 » by ear. */
function countSaid({ confirmed, places }: Pick<PlanCard, "confirmed" | "places">): Said {
  const vars = { count: confirmed, places };
  return confirmed < 2
    ? { text: tb("plan.countOne", vars), spoken: tb("plan.countOneSpoken", vars) }
    : { text: tb("plan.count", vars), spoken: tb("plan.countSpoken", vars) };
}

/** An amount paid now, its fees after it when there are any: « 3 000 F CFA + 100 F CFA de frais » (T38). */
const withFees = ({ upfront }: Pick<PlanCard, "upfront">, paid: string, amount: (francs: number) => string) =>
  upfront.fees > 0 ? tb("plan.withFees", { paid, fees: amount(upfront.fees) }) : paid;

/** What is paid now: « Acompte · 3 000 F CFA », « Paiement intégral · 14 000 F CFA ». */
function upfrontSaid(plan: Pick<PlanCard, "upfront">): Said {
  const { kind, amount: paid } = plan.upfront;
  const words = (amount: (francs: number) => string) =>
    withFees(plan, tb("payments.paid", { kind: tb(`payments.kinds.${kind}`), amount: amount(paid) }), amount);
  return { text: words(formatAmount), spoken: words(spokenAmount) };
}

/** What leaving does, said before it's asked (F06): what comes back is the server's sum. Null once they can't, by its
 * word and by its clock (T1). */
function leaveOf({ place, cancelBefore }: TheirPlan, now: number): Said | null {
  if (!place?.canLeave || now >= Date.parse(cancelBefore)) return null;
  const { back, withFees } = place;
  if (back === null) return { text: tb("plan.leave.bodyUnpaid"), spoken: tb("plan.leave.bodyUnpaid") };
  const { text, spoken } = amountSaid(back);
  const line = (amount: string) =>
    [tb("plan.leave.body", { amount }), withFees ? tb("plan.leave.fees") : null].filter(Boolean).join(" ");
  return { text: line(text), spoken: line(spoken) };
}

const same = (text: string): Said => ({ text, spoken: text });

function placeView(plan: TheirPlan, now: number, live: boolean): PlaceView | null {
  const said = placeSaid(plan, now, live);
  return said && { ...said, spoken: [said.title, said.body?.spoken].filter(Boolean).join(" ") };
}

function placeSaid(plan: TheirPlan, now: number, live: boolean): Omit<PlaceView, "spoken"> | null {
  const { place, upfront, balance } = plan;
  if (!place) return null;
  const { paymentId } = place;
  const base = {
    paymentId,
    title: null,
    body: null,
    refunding: false,
    paid: null,
    left: [],
    leave: leaveOf(plan, now),
  };
  // What comes back goes with why, so that nobody takes one for the other.
  const back = place.refund && refundLineOf(place.refund);
  const withBack = { ...base, body: back, refunding: back !== null };
  // Its payment is still to be made, or its page was left before the end: the way to it is right under.
  if (place.state === "paying")
    return { ...base, title: tb("payments.states.checking"), body: same(tb("plan.participation.paying")) };
  // They left while the partner hadn't said, or says again: what they asked for is done, and what comes back is
  // said, or that what it may still take will (F06).
  if (place.checking && place.ended === "buyer_cancelled")
    return {
      ...withBack,
      title: tb("payments.reasons.buyer_cancelled"),
      body: back ?? same(tb("plan.leave.unpaid")),
    };
  if (place.checking || place.state === "checking")
    return { ...base, title: tb("payments.states.checking"), body: same(tb("payments.once")) };
  if (place.state === "ended") {
    switch (place.ended) {
      // The plan's own state says these.
      case "minimum_not_met":
      case "plan_cancelled":
        return base;
      // Why it ended never changes; what became of its money does, and that's what's said (T34, T35).
      case "payment_failed":
      case "payment_taken_back":
        return place.settled === "confirmed"
          ? { ...withBack, title: tb("payments.notIn") }
          : {
              ...base,
              title: tb(`payments.states.${place.settled === "reversed" ? "reversed" : "failed"}`),
              body: same(tb("payments.notIn")),
            };
      case "buyer_cancelled":
      case "no_place":
      case "amount_mismatch":
      case "not_supplied":
      case "dispute":
        return { ...withBack, title: tb(`payments.reasons.${place.ended}`) };
      default:
        return { ...withBack, title: tb("payments.notIn") };
    }
  }
  const deposit = upfront.kind === "deposit";
  return {
    ...withBack,
    title: tb(deposit ? "plan.participation.confirmed.deposit" : "plan.participation.confirmed.full"),
    // The phone's copy doesn't hold it.
    paid:
      place.paid === null
        ? null
        : {
            label: tb(deposit ? "plan.participation.depositPaid" : "plan.participation.fullPaid"),
            amount: amountSaid(place.paid),
          },
    left:
      deposit && live && balance
        ? [
            { label: tb("join.leftNow"), amount: amountSaid(balance.now) },
            { label: tb("join.leftMost"), amount: amountSaid(balance.most) },
          ]
        : [],
  };
}

const placeOf = ({ shop }: Pick<PlanCard, "shop">) => place({ branch: { name: shop.name, zone: shop.zone } });

export type PlanLineView = {
  id: string;
  entry: BuyerEntry;
  /** What tells the exact product and its title doesn't say: its brand, its specifications (T64). */
  exact: string;
  /** « Boutique A · Gounghin »; null on that shop's own page. */
  shop: string | null;
  price: string;
  maximum: string;
  upfront: string;
  count: string;
  /** « Complet pour le moment », « Ce plan ne prend plus… »: why nobody new can join now. */
  held: string | null;
  /** « Jusqu’au vendredi 4 décembre à 18 h », « Ouvre le … ». */
  when: string;
  /** The whole line, as a screen reader hears it. */
  spoken: string;
};

/** One of B15's plans; null once its end has passed: the list holds those that can still be joined. */
export function planLineOf(plan: PlanCard, now: number, readAt: string, named = true): PlanLineView | null {
  const stage = stageAt(plan, now, readAt);
  if (!isLive(stage) || plan.price === null) return null;
  const price = amountSaid(plan.price);
  const maximum = amountSaid(plan.maximum);
  const upfront = upfrontSaid(plan);
  const count = countSaid(plan);
  const when = stage === "scheduled" ? dated("plan.opens", plan.opensAt, now) : dated("plan.until", plan.closesAt, now);
  const held = stage === "full" ? tb("plan.fullShort") : stage === "suspended" ? tb("plan.suspended") : null;
  const shop = named ? placeOf(plan) : null;
  const exact = entryLine(plan.entry);
  return {
    id: plan.id,
    entry: plan.entry,
    exact,
    shop,
    price: price.text,
    maximum: maximum.text,
    upfront: upfront.text,
    count: count.text,
    held,
    when: when.text,
    spoken: [
      plan.entry.title,
      exact,
      shop,
      `${tb("plan.price.provisional")}, ${price.spoken}`,
      `${tb("plan.maximum")}, ${maximum.spoken}`,
      upfront.spoken,
      count.spoken,
      held,
      when.spoken,
    ]
      .filter(Boolean)
      .join(". "),
  };
}

export type MyPlanView = {
  id: string;
  title: string;
  /** What tells the exact product and its title doesn't say (T64). */
  exact: string;
  /** « Boutique A · Gounghin »: two shops may each have a plan for the same product. */
  shop: string;
  /** The partner has confirmed their payment (T34). */
  confirmed: boolean;
  /** « Tu participes » once it has; « Paiement en vérification » until then. */
  stands: string;
  count: string;
  when: string;
  spoken: string;
};

/** A running plan the buyer takes part in, as Accueil and « Bons plans » say it (B04 / Plan en cours). */
export function myPlanOf({ plan, place }: MyPlan, now: number, readAt: string): MyPlanView {
  const stage = stageAt(plan, now, readAt);
  const confirmed = !place.checking && (place.state === "confirmed" || place.state === "counted");
  const stands = tb(confirmed ? "plan.participation.confirmed.short" : "payments.states.checking");
  const count = countSaid(plan);
  const when =
    stage === "verifying"
      ? same(tb("plan.verifying.title"))
      : isLive(stage)
        ? dated("plan.until", plan.closesAt, now)
        : same(tb("plan.ended"));
  const exact = entryLine(plan.entry);
  const shop = placeOf(plan);
  return {
    id: plan.id,
    title: plan.entry.title,
    exact,
    shop,
    confirmed,
    stands,
    count: count.text,
    when: when.text,
    spoken: [plan.entry.title, exact, shop, stands, count.spoken, when.spoken].filter(Boolean).join(". "),
  };
}

export type TierView = {
  id: string;
  /** « 1 à 9 acheteurs », « 1 acheteur » or « 3 acheteurs » on the first; « 10 à 19 », « 30 » after it. */
  buyers: string;
  amount: string;
  /** « Maximum » or « Objectif », and « Actuel » where the price is now: words, never the weight alone (T49). */
  marks: string[];
  current: boolean;
  spoken: string;
};

function tierOf(tier: PlanTier, index: number, all: readonly PlanTier[]): TierView {
  const { from, to, current } = tier;
  const first = index === 0;
  const alone = from === to;
  const range = alone ? countText(from) : tb("plan.tierRange", { from, to });
  // The first step starts at the plan's minimum, or at one buyer: a step for one count alone says which.
  const one = from === 1 ? tb("plan.tierOne") : tb("plan.tierBuyers", { range });
  const marks = [
    ...(first ? [tb("plan.maximum")] : index === all.length - 1 ? [tb("plan.marks.objective")] : []),
    ...(current ? [tb("plan.marks.current")] : []),
  ];
  const buyers = alone && first ? one : tb(alone ? "plan.tierAloneSpoken" : "plan.tierSpoken", { from, to });
  return {
    id: String(from),
    buyers: first ? (alone ? one : tb("plan.tierBuyers", { range })) : range,
    amount: formatAmount(tier.price),
    marks,
    current,
    spoken: [`${buyers}, ${spokenAmount(tier.price)}`, ...marks].join(". "),
  };
}

export type PlanStatus = { icon: "info" | "clock"; title: string; spoken?: string; body: string | null };

/** What a plan that hasn't ended shows, whoever it takes. */
export type PlanOffer = {
  /** « Encore 3 pour atteindre 12 000 F CFA »; null at the lowest price. */
  next: Said | null;
  /** What is paid now; null once this buyer has paid it. */
  upfront: Said | null;
  /** Until when, then the collection. */
  dates: Said[];
  /** What too few buyers do, and what comes back of a full payment. */
  notes: string[];
};

export type PlanView = {
  simulated: boolean;
  entry: BuyerEntry;
  /** As a line's. */
  exact: string;
  /** « Neuf · garantie 6 mois ». */
  facts: string;
  shop: string;
  /** Said before everything else when nobody new can join; null while anyone can. */
  status: PlanStatus | null;
  /** The price under its label; null once the plan has ended without one, or one that isn't known. `now`: it's the
   * « provisoire » one, the only one on sunshine (handoff 8's check). */
  price: { label: string; amount: Said; now: boolean } | null;
  /** « Prix fixé le 4 décembre à 18:06. » (FQ137). */
  fixed: Said | null;
  count: Said | null;
  /** The ladder, as long as the price is « provisoire »: it holds the maximum (T28). */
  tiers: TierView[];
  /** Null once it has ended. */
  offer: PlanOffer | null;
  place: PlaceView | null;
  /** What the decision means for this buyer's money and their pickup (B21); null while there's none, or for someone it
   * changes nothing for. */
  outcome: OutcomeView | null;
  /** « Je participe · 3 000 F CFA », to someone who may; null otherwise. */
  join: Said | null;
  /** « Partager », and what it sends (src/plans/share.ts); null once nobody can join any more. */
  share: ShareView | null;
};

/** `first`: the page's own button, for a buyer who takes part; a quiet line for anyone else. */
export type ShareView = { label: string; first: boolean; plan: SharedPlan };

/** The result, for a buyer who had a place in it (B21). */
export type OutcomeView = {
  /** « 30 acheteurs », with the final price. */
  buyers: string | null;
  /** « Acompte déjà payé », « Remboursement en cours », « À payer au retrait »: none from the phone's copy. */
  rows: { id: "paid" | "refund" | "left"; label: string; amount: Said }[];
  /** Under the money, when it doesn't say it all: the partner took the payment back, the fees don't come back. */
  notes: string[];
  /** Null when there's nothing to collect. `said`: « Retrait du 5 décembre au 11 décembre à 18 h », or that it was.
   * `id`: « Voir mon retrait »; null for a moment after the decision. */
  pickup: { said: Said; id: string | null } | null;
  /** The way to the payment, « Suivre le remboursement » or « Voir mon paiement »; null when it has nothing more to
   * say, and from the phone's copy, which doesn't hold it. */
  payment: { id: string; label: string } | null;
};

/** Where the buyer's own place stands (B20). */
export type PlaceView = {
  /** Null from the phone's copy, which doesn't hold it. */
  paymentId: string | null;
  /** « Ton acompte est confirmé. Tu participes ! »; null when the plan's own state says it. */
  title: string | null;
  body: Said | null;
  /** The two, as a screen reader is told them. */
  spoken: string;
  /** `body` says what comes back, or came back. */
  refunding: boolean;
  /** « Acompte déjà payé », once the partner has confirmed it (T34). */
  paid: { label: string; amount: Said } | null;
  /** « À payer au retrait », at the price now and at the maximum; none once it's all paid, or the price is set. */
  left: { label: string; amount: Said }[];
  /** What « Annuler ma participation » does, asked before it's done; null once they can't leave. */
  leave: Said | null;
};

/** « Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés. » (FQ137), with its day when that isn't the
 * day the plan ends (T4). */
function resultSaid({ closesAt, resultAt }: Pick<TheirPlan, "closesAt" | "resultAt">) {
  const day = formatDay(resultAt, { now: closesAt });
  const when = formatTime(resultAt);
  return day === formatDay(closesAt, { now: closesAt })
    ? tb("plan.result", { when })
    : tb("plan.resultOn", { day, when });
}

function statusOf(stage: PlanStage, plan: TheirPlan, now: number): PlanStatus | null {
  switch (stage) {
    case "running":
      return null;
    case "successful":
    case "ended":
      return { icon: "info", title: tb("plan.ended"), body: null };
    case "scheduled": {
      const { text, spoken } = dated("plan.opens", plan.opensAt, now);
      return { icon: "clock", title: text, spoken, body: null };
    }
    case "full":
      return {
        icon: "info",
        title: tb("plan.full.title"),
        // All of them confirmed and nobody can leave any more: none comes back.
        body: plan.confirmed < plan.places || now < Date.parse(plan.cancelBefore) ? tb("plan.full.body") : null,
      };
    case "suspended":
      return { icon: "info", title: tb("plan.suspended"), body: null };
    case "verifying":
      return {
        icon: "clock",
        title: tb("plan.verifying.title"),
        body: `${tb("plan.verifying.body")} ${resultSaid(plan)}`,
      };
    case "unsuccessful":
      return {
        icon: "info",
        title: tb("plan.unsuccessful.title"),
        body:
          plan.minimum === 1
            ? null
            : tb(plan.confirmed < 2 ? "plan.unsuccessful.bodyOne" : "plan.unsuccessful.body", {
                count: plan.confirmed,
                minimum: plan.minimum,
              }),
      };
    default:
      return { icon: "info", title: tb("plan.cancelled"), body: null };
  }
}

export function pickupSaid({ pickup }: Pick<TheirPlan, "pickup">, now: number): Said {
  const at = { now: new Date(now).toISOString() };
  return {
    text: tb("plan.pickup", { from: formatDay(pickup.from, at), until: formatDateTime(pickup.until, at) }),
    spoken: tb("plan.pickup", { from: formatFullDateTime(pickup.from), until: formatFullDateTime(pickup.until) }),
  };
}

function offerOf(plan: TheirPlan, now: number): PlanOffer {
  const { next } = plan;
  return {
    next: next && {
      text: tb("plan.next", { count: next.missing, amount: formatAmount(next.price) }),
      spoken: tb(next.missing === 1 ? "plan.nextOneSpoken" : "plan.nextSpoken", {
        count: next.missing,
        amount: spokenAmount(next.price),
      }),
    },
    upfront: plan.place?.state === "confirmed" ? null : upfrontSaid(plan),
    dates: [dated("plan.until", plan.closesAt, now), pickupSaid(plan, now)],
    notes: [
      // Fees, when there are any, aren't promised back (spec §13).
      ...(plan.minimum > 1
        ? [tb(plan.upfront.fees > 0 ? "plan.minimumFees" : "plan.minimum", { count: plan.minimum })]
        : []),
      ...(plan.upfront.kind === "full" ? [tb("plan.difference")] : []),
    ],
  };
}

/** The money of a decided plan, each sum the server's (T38, T39), and a refund by its own state's words (T41). A payment
 * still being checked is said as such, and nothing else (T35). */
function outcomeOf(plan: TheirPlan, now: number): OutcomeView | null {
  const { place } = plan;
  if (!place || place.checking) return null;
  const counted = plan.finalPrice !== null && place.state === "counted";
  if (!counted && place.ended !== "minimum_not_met" && place.ended !== "plan_cancelled") return null;
  const { paid, paymentId, refund, settled, withFees } = place;
  const balance = counted ? place.balance : null;
  // It's there until the product is handed over; the phone's copy never has it.
  const collected = counted && paymentId !== null && balance === null;
  return {
    buyers: counted
      ? plan.confirmed === 1
        ? tb("plan.tierOne")
        : tb("plan.tierBuyers", { range: countText(plan.confirmed) })
      : null,
    rows: [
      ...(counted && paid !== null
        ? [
            {
              id: "paid" as const,
              label: tb(
                plan.upfront.kind === "deposit" ? "plan.participation.depositPaid" : "plan.participation.fullPaid",
              ),
              amount: amountSaid(paid),
            },
          ]
        : []),
      ...(refund
        ? [
            {
              id: "refund" as const,
              label: tb(`payments.refund.${refund.state}.title`),
              amount: amountSaid(refund.amount),
            },
          ]
        : []),
      ...(balance !== null ? [{ id: "left" as const, label: tb("join.left"), amount: amountSaid(balance) }] : []),
    ],
    notes: [
      ...(settled === "reversed" ? [tb("payments.states.reversed")] : []),
      // The place was confirmed, so its fees stay paid (spec §13).
      ...(!counted && refund && withFees ? [tb("plan.leave.fees")] : []),
    ],
    pickup: counted
      ? {
          said: collected ? same(tb("plan.participation.collected")) : pickupSaid(plan, now),
          id: place.pickupId,
        }
      : null,
    payment:
      paymentId === null || (counted && !refund && settled === "confirmed")
        ? null
        : { id: paymentId, label: tb(refund ? "plan.participation.refund" : "plan.participation.payment") },
  };
}

/** « Partager pour payer moins » as long as one more buyer may still lower the price, else « Partager » (handoff 8's D20).
 * Not one that takes nobody new: whoever opens it could do nothing there. */
function shareOf(plan: TheirPlan, stage: PlanStage, facts: string): ShareView | null {
  if (!isLive(stage) || stage === "suspended") return null;
  return {
    label: tb(stage === "running" && plan.next !== null ? "plan.shareLess" : "plan.share"),
    first: plan.place?.state === "confirmed" && !plan.place.checking,
    plan: {
      id: plan.id,
      title: plan.entry.title,
      exact: [entryLine(plan.entry), facts].filter(Boolean).join(" · "),
      shop: placeOf(plan),
      simulated: plan.simulated,
    },
  };
}

/** B16, at the server's time `now` (milliseconds). */
export function planViewOf(plan: TheirPlan, now: number): PlanView {
  const stage = stageAt(plan, now, plan.serverTime);
  const live = isLive(stage);
  // The price of a plan that has ended isn't known until the server says it.
  const provisional = live || stage === "verifying" ? plan.price : null;
  const facts =
    plan.warrantyMonths > 0
      ? tb("plan.condition", {
          condition: conditionWord(plan.condition),
          warranty: tb("compare.factWarranty", { count: countText(plan.warrantyMonths) }),
        })
      : conditionWord(plan.condition);
  return {
    simulated: plan.simulated,
    entry: plan.entry,
    exact: entryLine(plan.entry),
    facts,
    shop: placeOf(plan),
    status: statusOf(stage, plan, now),
    price:
      plan.finalPrice !== null
        ? { label: tb("plan.price.final"), amount: amountSaid(plan.finalPrice), now: false }
        : provisional !== null
          ? { label: tb("plan.price.provisional"), amount: amountSaid(provisional), now: true }
          : null,
    fixed:
      plan.finalPrice !== null && plan.decidedAt !== null
        ? {
            text: tb("plan.fixed", { when: formatDateTime(plan.decidedAt, { now: new Date(now).toISOString() }) }),
            spoken: tb("plan.fixed", { when: formatFullDateTime(plan.decidedAt) }),
          }
        : null,
    // With a price, how many made it.
    count: provisional !== null || plan.finalPrice !== null ? countSaid(plan) : null,
    tiers: provisional !== null ? plan.tiers.map(tierOf) : [],
    offer: live ? offerOf(plan, now) : null,
    place: placeView(plan, now, live),
    outcome: outcomeOf(plan, now),
    join: canJoin(plan, now)
      ? {
          text: tb("plan.join", { amount: formatAmount(plan.upfront.total) }),
          spoken: tb("plan.join", { amount: spokenAmount(plan.upfront.total) }),
        }
      : null,
    share: shareOf(plan, stage, facts),
  };
}

/** What a page left open says by ear when its plan changes: where it stands now, with its price once it's final. */
export const planNews = ({ status, price }: PlanView) =>
  status
    ? [
        status.spoken ?? status.title,
        status.body,
        price && !price.now ? `${price.label}, ${price.amount.spoken}` : null,
      ]
        .filter(Boolean)
        .join(". ")
    : tb("plan.takes");

/** « Les conditions du plan »: seven short answers from the plan's own terms (ai §10.3; T73). */
export type PlanTerm = { id: string; title: string; text: string; spoken: string };

/** None once the plan has ended: they say what joining it does. */
export function planTermsOf(plan: TheirPlan, now: number): PlanTerm[] | null {
  const { price, balance, upfront } = plan;
  if (!isLive(stageAt(plan, now, plan.serverTime)) || price === null || balance === null) return null;
  const at = { now: new Date(now).toISOString() };
  const term = (
    id: string,
    title: string,
    words: (amount: (francs: number) => string, when: (instant: string) => string) => string,
  ): PlanTerm => ({
    id,
    title,
    text: words(formatAmount, (instant) => formatDayTime(instant, at)),
    spoken: words(spokenAmount, formatFullDateTime),
  });
  const canLeave = now < Date.parse(plan.cancelBefore);
  // What comes back is the product's money; fees, when there are any, aren't promised (spec §13).
  const back = tb(upfront.fees > 0 ? "plan.terms.productBack" : "plan.terms.paidBack");
  return [
    term("maximum", tb("plan.terms.maximum.title"), (amount) =>
      tb("plan.terms.maximum.body", { amount: amount(plan.maximum) }),
    ),
    term("price", tb("plan.terms.price.title"), (amount) =>
      [
        tb("plan.terms.price.body", { amount: amount(price), count: countSaid(plan).spoken }),
        ...(plan.next ? [tb("plan.terms.price.falls")] : []),
        ...(canLeave ? [tb("plan.terms.price.rises")] : []),
      ].join(" "),
    ),
    term("upfront", tb(`payments.kinds.${upfront.kind}`), (amount) =>
      tb(upfront.kind === "deposit" ? "plan.terms.deposit" : "plan.terms.full", {
        amount: withFees(plan, amount(upfront.amount), amount),
      }),
    ),
    term("balance", tb("plan.terms.balance.title"), (amount) =>
      upfront.kind === "deposit"
        ? tb("plan.terms.balance.body", { now: amount(balance.now), most: amount(balance.most) })
        : tb("plan.terms.balance.none"),
    ),
    term(
      "end",
      tb("plan.terms.end.title"),
      (_, when) =>
        `${tb("plan.terms.end.body", { when: when(plan.closesAt) })} ${resultSaid(plan)} ${tb("plan.terms.end.same")}`,
    ),
    term("cancel", tb("plan.terms.cancel.title"), (_, when) =>
      canLeave
        ? `${tb("plan.terms.cancel.body", { when: when(plan.cancelBefore) })} ${back}`
        : tb("plan.terms.cancel.over", { when: when(plan.cancelBefore) }),
    ),
    term(
      "back",
      tb("plan.terms.back.title"),
      () =>
        `${plan.minimum > 1 ? tb("plan.terms.back.body", { count: plan.minimum }) : tb("plan.terms.back.none")} ${back}`,
    ),
  ];
}
