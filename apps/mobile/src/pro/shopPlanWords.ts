// A shop's own Plans d'offre in its words (vous), as handoff 8 draws M14 and M15 (Stage 6, slice 8; ux §16, §17; spec §10,
// §12, §18; docs/plans/stage-6-app-shop-plan.md). The screens only draw what these give.
// - Every amount and every count is the server's (T30, T38, T39); its three figures stay apart (T37).
// - A price never goes alone: what it is stands beside it, over its first one crossed out once below it (T28, ADR-106). « Provisoire » before the result, « Prix final » after a plan
//   that succeeded, and nowhere else (T36, T37).
// - Past its end by the server's clock, a plan takes nobody; what became of it is the server's to say (T1).
// - What goes back to buyers is said as a sum that returns, never as a refund done (T34, T47). Nobody is named (T9, T10).
import {
  formatAmount,
  formatAmountShort,
  formatDateTime,
  formatDay,
  formatDayTime,
  formatFullDateTime,
  formatTime,
  spokenAmount,
} from "@monbro/domain/format";

import type { PlanResult, ShopPlan, ShopPlanCard } from "../api/branchPlans.ts";
import { tp, type ProKey } from "../copy/index.ts";
import {
  endsAtMidnight,
  isLive,
  pickupDays,
  stageAt,
  type PlanStage,
  type ProgressView,
  type TierView,
} from "../plans/planWords.ts";
import type { Said } from "../requests/matchWords.ts";
import type { CardView } from "../screens/Products.tsx";
import { grouped } from "./catalogWords.ts";
import { NEW_PLAN, type PlanFields } from "./planForm.ts";
import { sum } from "./planEdition.ts";
import { cardOf } from "./ProductsFlow.tsx";
import { cardLine, conditionWord } from "./productWords.ts";

/** Where it stands at the server's time `now` (milliseconds). */
export const shopStageAt = (plan: ShopPlanCard, now: number, readAt: string): PlanStage =>
  stageAt(
    {
      state: plan.state,
      full: plan.state === "open" && plan.free === 0,
      suspended: plan.stops.length > 0,
      opensAt: plan.opensAt,
      closesAt: plan.closesAt,
    },
    now,
    readAt,
  );

/** Something of it still moves: others pay until it's decided, then its pieces are handed over. */
export const moves = (plan: ShopPlan) => isRunning(plan) || (plan.result !== null && plan.result.toHandOver > 0);

/** Until it's decided or cancelled. */
export const isRunning = ({ state }: Pick<ShopPlanCard, "state">) =>
  state === "scheduled" || state === "open" || state === "verifying";

/** It takes buyers, or will. */
export const takesBuyers = ({ state }: Pick<ShopPlanCard, "state">) => state === "scheduled" || state === "open";

const same = (text: string): Said => ({ text, spoken: text });
const nowOf = (now: number) => ({ now: new Date(now).toISOString() });
/** A Plan d'offre's own prices on its page: « 12 000 F », said whole (T48). Money paid and given back keep « F CFA ». */
const planPrice = (francs: number): Said => ({ text: formatAmountShort(francs), spoken: spokenAmount(francs) });
/** « 24/30 pièces réservées » and its bar, « 24 pièces réservées sur 30 » by ear: those paid for (T30). */
function progressOf({ confirmed, places }: Pick<ShopPlanCard, "confirmed" | "places">): ProgressView {
  const vars = { count: grouped(confirmed), places: grouped(places) };
  return {
    count: tp("plans.own.count", vars),
    what: tp("plans.own.countWhat"),
    spoken: tp(confirmed < 2 ? "plans.own.countOneSpoken" : "plans.own.countSpoken", vars),
    share: Math.min(1, confirmed / places),
  };
}
const dated = (words: "plans.own.until" | "plans.own.opens", at: string, now: number): Said => ({
  text: tp(words, { when: formatDayTime(at, nowOf(now)) }),
  spoken: tp(words, { when: formatFullDateTime(at) }),
});
/** « Ouvre le jeudi 3 décembre à 8 h », until it opens. */
const opensSaid = ({ opensAt }: ShopPlanCard, now: number): Said | null =>
  now < Date.parse(opensAt) ? dated("plans.own.opens", opensAt, now) : null;
/** « Neuf » or « Noir · 40 cm · Neuf · jusqu’à 3 par acheteur »: what its title doesn't say (T64). */
const exactOf = ({ card, condition, maxEach }: ShopPlanCard, warranty: string | null = null) =>
  [
    cardLine(card),
    conditionWord(condition),
    warranty,
    maxEach > 1 ? tp("plans.own.each", { count: grouped(maxEach) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** `now`: the price reached, below its first one; `first`: that one, « Prix de départ » (ADR-106). */
type ShopPrice = { kind: "now" | "first" | "final"; label: string; amount: Said };

/** What its first price is. An older plan may need several pieces: until they're reserved, it's named by them, by its own
 * steps; or have one price alone. Produits' line has no steps, and one published before ADR-085 may have a higher maximum:
 * neither is said there. */
function firstLabel(plan: ShopPlanCard & Partial<Pick<ShopPlan, "tiers">>): string {
  const { confirmed, minimum, price, maximum, tiers } = plan;
  if (confirmed < minimum && minimum > 1 && tiers?.filter((one) => one.from <= minimum).at(-1)?.price === price)
    return tp("plans.own.price.from", { count: grouped(minimum) });
  return tp(tiers?.at(-1)?.price === maximum ? "plans.own.price.only" : "plans.own.start");
}

/** Its branch's address changed, and its shop hasn't said yet that new buyers collect there (FQ176). */
const hasMoved = ({ stops }: Pick<ShopPlanCard, "stops">) => stops.includes("address_changed");

/** The price it has at that stage: none once its end has passed without a word from the server. */
function priceOf(plan: ShopPlanCard, stage: PlanStage): ShopPrice | null {
  if (plan.finalPrice !== null)
    return { kind: "final", label: tp("plans.own.price.final"), amount: planPrice(plan.finalPrice) };
  if (plan.price === null || !(isLive(stage) || stage === "verifying")) return null;
  // As its buyers read it (ADR-106).
  return plan.confirmed >= plan.minimum && plan.price < plan.maximum
    ? { kind: "now", label: tp("plans.own.price.provisional"), amount: planPrice(plan.price) }
    : { kind: "first", label: firstLabel(plan), amount: planPrice(plan.price) };
}

/** Its steps, from the fewest pieces it needs: « Dès 7 pièces · 13 000 F », where the price is now, and the best one.
 * One price alone has no steps. */
function stepsOf({ tiers, minimum, confirmed }: ShopPlan): TierView[] {
  const steps = tiers
    .filter((_, index) => (tiers[index + 1]?.from ?? Infinity) > minimum)
    .map(({ from, price }) => ({ from: Math.max(from, minimum), price }));
  if (steps.length < 2) return [];
  return steps.map(({ from, price }, index) => {
    const current = confirmed >= from && confirmed < (steps[index + 1]?.from ?? Infinity);
    const best = index === steps.length - 1;
    const pieces = tp(from === 1 ? "plans.own.stepOne" : "plans.own.step", { count: grouped(from) });
    const marks = [...(current ? [tp("plans.own.marks.current")] : []), ...(best ? [tp("plans.own.marks.best")] : [])];
    return {
      id: String(from),
      pieces,
      amount: formatAmountShort(price),
      current,
      best,
      mark: marks.length > 0 ? marks.join(" · ") : null,
      spoken: [`${pieces}, ${spokenAmount(price)}`, ...marks].join(". "),
    };
  });
}

/** « Retrait du 5 au 11 décembre à 18 h »: the hour of its last day too, since this page has no conditions to say it in
 * (T4). At midnight the day before is whole, and has none. */
function pickupOf({ pickup }: ShopPlan): Said {
  const { text, spoken } = pickupDays(pickup, false);
  if (endsAtMidnight(pickup.until)) return { text, spoken };
  return { text: tp("plans.own.dayTime", { day: text, time: formatTime(pickup.until) }), spoken };
}

export type ShopPlanLine = {
  id: string;
  /** Its photo, its title, and under it what the title doesn't say, with its condition. */
  card: CardView;
  /** « En cours », « Réussi »: words, never a colour alone (T49). */
  state: string;
  /** « Prix de départ », « Prix provisoire » below it, or « Prix final ». */
  price: ShopPrice | null;
  /** Null once its end has passed without a word from the server: those still paying aren't counted yet. */
  progress: ProgressView | null;
  when: Said | null;
  /** The card as one, for a screen reader. */
  spoken: string;
};

/** One of Produits' plans. */
export function shopPlanLineOf(plan: ShopPlanCard, now: number, readAt: string): ShopPlanLine {
  const stage = shopStageAt(plan, now, readAt);
  const price = priceOf(plan, stage);
  const exact = exactOf(plan);
  const state =
    stage === "suspended" && hasMoved(plan)
      ? tp("plans.own.move.waits")
      : tp(`plans.own.states.${stage === "unsuccessful" && plan.minimum === 1 ? "nobody" : stage}`);
  const progress = stage === "ended" ? null : progressOf(plan);
  const when = isLive(stage) ? (opensSaid(plan, now) ?? dated("plans.own.until", plan.closesAt, now)) : null;
  return {
    id: plan.id,
    card: { ...cardOf(plan.card), line: exact },
    state,
    price,
    progress,
    when,
    spoken: [
      plan.card.title,
      exact,
      state,
      price && `${price.label}, ${price.amount.spoken}`,
      progress?.spoken,
      when?.spoken,
    ]
      .filter(Boolean)
      .join(". "),
  };
}

export type ShopPlanView = {
  simulated: boolean;
  /** Its photo, its title, and under it what the title doesn't say, its condition and its warranty. */
  card: CardView;
  /** What's said before the figures: nobody new can join, its end, what became of it. */
  status: { icon: "info" | "clock"; title: string; spoken: string; body: string | null } | null;
  /** The branch promised pieces that its stock lacks: the way to it, for whoever counts them (T20). */
  short: boolean;
  /** The branch has moved: its new address, which its shop confirms before anyone new joins (FQ176). `who` says that
   * someone else does, to whoever may not (T20). */
  move: { address: string; landmark: string | null; who: string | null } | null;
  price: ShopPrice | null;
  /** « Prix de départ », its first price, crossed out as buyers see it once the price is below it (ADR-106). */
  start: { label: string; amount: Said } | null;
  /** « 24/30 pièces réservées », its bar, and what brings the next price. */
  progress: ProgressView | null;
  next: Said | null;
  /** « 3 pièces en cours de paiement · 3 pièces libres »: apart from those confirmed (T37). */
  others: Said | null;
  /** « 30 acheteurs », or « 30 pièces, pour 18 acheteurs », once it's decided. */
  buyers: string | null;
  /** Its steps, while its price can still move. */
  steps: TierView[];
  /** What each buyer pays now to take part, for each piece where one may take several (T38). */
  upfront: Said | null;
  /** Until when buyers join it, and the days they collect. */
  dates: { id: "opens" | "until" | "pickup"; said: Said }[];
  /** What too few pieces reserved do, in a plan with a minimum, while there are too few. */
  minimum: string | null;
  /** M15: « Déjà payé en ligne », « À encaisser au comptoir ». */
  rows: { id: "online" | "counter"; label: string; amount: Said }[];
  /** Where its purchases are, each kind with its number; what goes back to buyers. */
  notes: { icon: "check" | "clock" | "lock" | "info" | "refresh"; said: Said }[];
  /** What cancelling does, said before it's asked; null once it can't be. */
  cancel: Said | null;
  /** It sold nothing: another may start from its prices. */
  again: boolean;
  /** Buyers can still join it, now or once it opens: « Partager le plan ». */
  shared: boolean;
};

const counted = (count: number, one: ProKey, many: ProKey, vars: Record<string, string> = {}) =>
  tp(count === 1 ? one : many, { count: grouped(count), ...vars });

const dayAndTime = (at: string, now: number): Said => ({
  text: formatDateTime(at, nowOf(now)),
  spoken: formatFullDateTime(at),
});

/** « Le prix est fixé vers 18:10… » (FQ137), with its day when that isn't the day the plan ends (T4). */
function resultWords({ closesAt, resultAt }: ShopPlan): string {
  const day = formatDay(resultAt, { now: closesAt });
  const when = formatTime(resultAt);
  return day === formatDay(closesAt, { now: closesAt })
    ? tp("plans.own.result", { when })
    : tp("plans.own.resultOn", { day, when });
}

/** Mon Bro stopped its new places, and why; null when it didn't, or let them start again. */
const stoppedSaid = ({ stoppedWhy }: ShopPlan): string | null =>
  stoppedWhy === null ? null : `${tp("plans.own.stops.stopped")} ${stoppedWhy}`;

const STOPS = ["units_missing", "stopped", "address_changed", "shop_restricted", "not_open"] as const;
const isStop = (word: string): word is (typeof STOPS)[number] => (STOPS as readonly string[]).includes(word);

function statusOf(plan: ShopPlan, stage: PlanStage, now: number, short: boolean): ShopPlanView["status"] {
  const status = (icon: "info" | "clock", title: Said | string, body: string | null = null) => {
    const { text, spoken } = typeof title === "string" ? same(title) : title;
    return { icon, title: text, spoken, body };
  };
  switch (stage) {
    case "running":
    case "successful":
      return null;
    case "scheduled":
      return status("clock", dated("plans.own.opens", plan.opensAt, now));
    case "full":
      return status("info", tp("plans.own.fullTitle"), tp("plans.own.fullBody"));
    case "suspended":
      return status(
        "info",
        tp("plans.own.stopped"),
        [
          // One this version doesn't know is left unsaid: that it takes nobody new holds.
          ...plan.stops
            .filter(isStop)
            .map((stop) => (stop === "stopped" && stoppedSaid(plan)) || tp(`plans.own.stops.${stop}`)),
          ...(short ? [tp("plans.own.checkStock")] : []),
          ...(plan.confirmed > 0 ? [tp(hasMoved(plan) ? "plans.own.keptMoved" : "plans.own.kept")] : []),
        ].join(" ") || null,
      );
    case "ended":
      return status("info", tp("plans.own.ended"));
    case "verifying":
      return status("clock", tp("plans.own.states.verifying"), `${tp("plans.own.verifying")} ${resultWords(plan)}`);
    case "unsuccessful":
      return status(
        "info",
        // With no minimum to miss, nobody has paid: there's nothing else to say of it.
        tp(plan.minimum === 1 ? "plans.own.ended" : "plans.own.states.unsuccessful"),
        [
          plan.confirmed === 0
            ? tp("plans.own.shortNone")
            : tp(plan.confirmed === 1 ? "plans.own.shortOne" : "plans.own.short", {
                count: grouped(plan.confirmed),
                minimum: grouped(plan.minimum),
              }),
          stoppedSaid(plan),
        ]
          .filter(Boolean)
          .join(" "),
      );
    default: {
      const { cancelled } = plan;
      return status(
        "info",
        tp("plans.own.states.cancelled"),
        cancelled &&
          [
            tp(cancelled.byShop ? "plans.own.cancelledByShop" : "plans.own.cancelledByMonBro", {
              when: dayAndTime(cancelled.at, now).text,
            }),
            cancelled.why,
          ]
            .filter(Boolean)
            .join(" "),
      );
    }
  }
}

/** « 51 000 F CFA reviennent à 17 acheteurs. »; null when nobody had paid. */
function backSaid(
  { buyers, back }: { buyers: number; back: number },
  words: {
    one: "plans.own.backToOne" | "plans.own.cancel.bodyOne";
    many: "plans.own.backTo" | "plans.own.cancel.body";
  },
): Said | null {
  if (buyers === 0) return null;
  const line = (amount: string) => tp(buyers === 1 ? words.one : words.many, { amount, count: grouped(buyers) });
  return { text: line(formatAmount(back)), spoken: line(spokenAmount(back)) };
}

function cancelSaid({ ifCancelled, beingPaid, confirmed }: ShopPlan): Said | null {
  if (!ifCancelled) return null;
  const said =
    backSaid(ifCancelled, {
      one: "plans.own.cancel.bodyOne",
      many: "plans.own.cancel.body",
    }) ??
    // Someone who counts can have their money already: the partner took their payment back (T36).
    same(tp(confirmed === 0 ? "plans.own.cancel.bodyNone" : "plans.own.cancel.bodyOver"));
  if (beingPaid === 0) return said;
  const also = tp("plans.own.cancel.paying");
  return { text: `${said.text} ${also}`, spoken: `${said.spoken} ${also}` };
}

const note = (icon: ShopPlanView["notes"][number]["icon"], text: string) => ({ icon, said: same(text) });

/** Its purchases, one for each buyer. */
function notesOf({ buyers, handedOver, late, onHold, ended }: PlanResult): ShopPlanView["notes"] {
  return [
    ...(handedOver > 0
      ? [
          note(
            "check",
            counted(handedOver, "plans.own.handedOverOne", "plans.own.handedOver", { buyers: grouped(buyers) }),
          ),
        ]
      : []),
    ...(late > 0 ? [note("clock", counted(late, "plans.own.lateOne", "plans.own.late"))] : []),
    ...(onHold > 0 ? [note("lock", counted(onHold, "plans.own.onHoldOne", "plans.own.onHold"))] : []),
    ...(ended > 0 ? [note("info", counted(ended, "plans.own.notSoldOne", "plans.own.notSold"))] : []),
  ];
}

/** « 30 acheteurs »; where one may take several, « 30 pièces, pour 18 acheteurs ». */
function boughtOf({ pieces, buyers }: PlanResult, several: boolean): string {
  const who = counted(buyers, "plans.own.buyersOne", "plans.own.buyers");
  return several ? counted(pieces, "plans.own.piecesOne", "plans.own.pieces", { buyers: who }) : who;
}

/** M14 and M15, at the server's time `now` (milliseconds). `may`: whoever may publish there may cancel one, and start
 * another; `counts`: whoever adjusts its stock is sent to it (T20). */
export function shopPlanViewOf(
  plan: ShopPlan,
  now: number,
  { may, counts }: { may: boolean; counts: boolean },
): ShopPlanView {
  const stage = shopStageAt(plan, now, plan.serverTime);
  const live = isLive(stage);
  const short = counts && stage === "suspended" && plan.stops.includes("units_missing");
  const price = priceOf(plan, stage);
  const { upfront, result, next } = plan;
  const missing = plan.minimum - plan.confirmed;
  const several = plan.maxEach > 1;
  const paidNow = (amount: (francs: number) => string) => {
    const paid = amount(upfront.amount);
    const label =
      upfront.kind === "deposit"
        ? tp(several ? "plans.own.depositEach" : "plans.own.deposit")
        : tp(several ? "plans.own.inFullEach" : "plans.own.inFull");
    // A buyer pays the fees once, whatever they take.
    const fees = { paid, fees: amount(upfront.fees) };
    return `${label} · ${upfront.fees > 0 ? tp(several ? "plans.own.feesOnce" : "plans.own.fees", fees) : paid}`;
  };
  const moving = price !== null && price.kind !== "final";
  const others = moving
    ? [
        ...(plan.beingPaid > 0 ? [counted(plan.beingPaid, "plans.own.payingOne", "plans.own.paying")] : []),
        ...(live
          ? [plan.free === 0 ? tp("plans.own.freeNone") : counted(plan.free, "plans.own.freeOne", "plans.own.free")]
          : []),
      ]
    : [];
  // Its price is set: nothing else on the page says why nobody more could join.
  const stopped = result ? stoppedSaid(plan) : null;
  // Those it goes back to: one who counted can have their money already (T36).
  const back = plan.back && backSaid(plan.back, { one: "plans.own.backToOne", many: "plans.own.backTo" });
  return {
    simulated: plan.simulated,
    card: {
      ...cardOf(plan.card),
      line: exactOf(
        plan,
        plan.warrantyMonths > 0
          ? tp("plans.own.warranty", { months: tp("leads.months", { count: plan.warrantyMonths }) })
          : null,
      ),
    },
    status: statusOf(plan, stage, now, short),
    short,
    move:
      stage === "suspended" && hasMoved(plan)
        ? { ...plan.spot, who: may ? null : tp("plans.own.move.someoneElse") }
        : null,
    price,
    start: price?.kind === "now" ? { label: tp("plans.own.start"), amount: planPrice(plan.maximum) } : null,
    progress: moving ? progressOf(plan) : null,
    others: others.length > 0 ? { text: others.join(" · "), spoken: others.join(". ") } : null,
    buyers: result ? boughtOf(result, several) : null,
    steps: moving ? stepsOf(plan) : [],
    upfront: moving ? { text: paidNow(formatAmount), spoken: paidNow(spokenAmount) } : null,
    next:
      live && stage !== "suspended" && missing > 0 && plan.minimum > 1
        ? {
            text: tp("plans.own.unlock", { count: grouped(missing) }),
            spoken: tp(missing === 1 ? "plans.own.unlockOneSpoken" : "plans.own.unlockSpoken", {
              count: grouped(missing),
            }),
          }
        : live && stage !== "suspended" && next
          ? {
              text: tp("plans.own.next", { count: grouped(next.missing), amount: formatAmountShort(next.price) }),
              spoken: tp(next.missing === 1 ? "plans.own.nextOneSpoken" : "plans.own.nextSpoken", {
                count: grouped(next.missing),
                amount: spokenAmount(next.price),
              }),
            }
          : null,
    dates: [
      // Not open yet and stopped: its status says the stop, and this when it was to open.
      ...(stage === "suspended" ? [opensSaid(plan, now)] : [])
        .filter((one) => one !== null)
        .map((said) => ({ id: "opens" as const, said })),
      ...(live ? [{ id: "until" as const, said: dated("plans.own.until", plan.closesAt, now) }] : []),
      ...(price ? [{ id: "pickup" as const, said: pickupOf(plan) }] : []),
    ],
    minimum:
      live && plan.confirmed < plan.minimum && plan.minimum > 1
        ? tp("plans.own.minimum", { count: grouped(plan.minimum) })
        : null,
    rows: result
      ? [
          { id: "online", label: tp("plans.own.online"), amount: sum(result.online) },
          { id: "counter", label: tp("plans.own.counter"), amount: sum(result.left) },
        ]
      : [],
    notes: [
      ...(result ? notesOf(result) : []),
      ...(back ? [{ icon: "refresh" as const, said: back }] : []),
      ...(stopped ? [note("info", stopped)] : []),
    ],
    cancel: may ? cancelSaid(plan) : null,
    again: may && (stage === "unsuccessful" || stage === "cancelled"),
    shared: live && stage !== "suspended",
  };
}

/** What the page says by ear when its plan changes while it's open: where it stands now, with its price once it's final. */
export const shopPlanNews = ({ status, price, progress, buyers }: ShopPlanView) =>
  (status
    ? [status.spoken, status.body]
    : [price && `${price.label}, ${price.amount.spoken}`, progress?.spoken ?? buyers]
  )
    .filter(Boolean)
    .join(". ");

/** « Refaire un plan avec ces prix »: its terms as M13's fields hold them, but for its days, which are over. */
export function fieldsOfPlan({ warrantyMonths, places, maxEach, minimum, tiers, upfront }: ShopPlan): PlanFields {
  // An older plan may have a price for fewer pieces than its minimum: nobody could pay it (ADR-085). A new plan has no
  // minimum: the first price left is its first one, from one piece, whose field isn't typed (ADR-098).
  const rows = tiers
    .filter((_, index) => (tiers[index + 1]?.from ?? Infinity) > minimum)
    .map(({ from, price }, index) => ({ from: index === 0 ? "" : String(from), price: String(price) }));
  return {
    ...NEW_PLAN,
    warranty: String(warrantyMonths),
    places: String(places),
    each: String(maxEach),
    // As many as the form opens with: the one that's missing is there to type.
    rows: [...rows, ...NEW_PLAN.rows.slice(rows.length)],
    upfront: upfront.kind,
    deposit: upfront.kind === "deposit" ? String(upfront.amount) : "",
  };
}
