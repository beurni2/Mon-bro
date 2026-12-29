// A shop's own Plans d'offre in its words (vous), as handoff 8 draws M14 and M15 (Stage 6, slice 8; ux §16, §17; spec §10,
// §12, §18; docs/plans/stage-6-app-shop-plan.md). The screens only draw what these give.
// - Every amount and every count is the server's (T30, T38, T39); its three figures stay apart (T37).
// - A price never goes alone: its maximum is beside it (T28). « Provisoire » before the result, « Prix final » after a plan
//   that succeeded, and nowhere else (T36, T37).
// - Past its end by the server's clock, a plan takes nobody; what became of it is the server's to say (T1).
// - What goes back to buyers is said as a sum that returns, never as a refund done (T34, T47). Nobody is named (T9, T10).
import {
  formatAmount,
  formatDateTime,
  formatDay,
  formatDayTime,
  formatFullDateTime,
  formatTime,
  spokenAmount,
} from "@monbro/domain/format";

import type { PlanResult, ShopPlan, ShopPlanCard } from "../api/branchPlans.ts";
import { tp, type ProKey } from "../copy/index.ts";
import { isLive, stageAt, type PlanStage } from "../plans/planWords.ts";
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

const same = (text: string): Said => ({ text, spoken: text });
const nowOf = (now: number) => ({ now: new Date(now).toISOString() });
/** « 24/30 paiements confirmés », and « 24 paiements confirmés sur 30 » by ear. */
function countSaid({ confirmed, places }: Pick<ShopPlanCard, "confirmed" | "places">): Said {
  const vars = { count: grouped(confirmed), places: grouped(places) };
  return confirmed < 2
    ? { text: tp("plans.own.countOne", vars), spoken: tp("plans.own.countOneSpoken", vars) }
    : { text: tp("plans.own.count", vars), spoken: tp("plans.own.countSpoken", vars) };
}
const dated = (words: "plans.own.until" | "plans.own.opens", at: string, now: number): Said => ({
  text: tp(words, { when: formatDayTime(at, nowOf(now)) }),
  spoken: tp(words, { when: formatFullDateTime(at) }),
});
/** « Ouvre le jeudi 3 décembre à 8 h », until it opens. */
const opensSaid = ({ opensAt }: ShopPlanCard, now: number): Said | null =>
  now < Date.parse(opensAt) ? dated("plans.own.opens", opensAt, now) : null;
/** « Neuf » or « Noir · 40 cm · Neuf »: what its title doesn't say (T64). */
const exactOf = ({ card, condition }: ShopPlanCard, warranty: string | null = null) =>
  [cardLine(card), conditionWord(condition), warranty].filter(Boolean).join(" · ");

/** `now`: the price reached, which its maximum goes with (T28); `from`: the one from its fewest buyers, its highest. */
type ShopPrice = { kind: "now" | "from" | "final"; label: string; amount: Said };

/** What its first price is: from its fewest buyers, by its own steps. Offres' line has none, and a plan published before
 * ADR-085 may have a higher maximum: no number of buyers is said there. */
const fromLabel = ({ minimum, price, tiers }: ShopPlanCard & Partial<Pick<ShopPlan, "tiers">>) =>
  minimum > 1 && tiers?.filter((one) => one.from <= minimum).at(-1)?.price === price
    ? tp("plans.own.price.from", { count: grouped(minimum) })
    : tp("plans.own.maximum");

/** The price it has at that stage: none once its end has passed without a word from the server. */
function priceOf(plan: ShopPlanCard, stage: PlanStage): ShopPrice | null {
  if (plan.finalPrice !== null)
    return { kind: "final", label: tp("plans.own.price.final"), amount: sum(plan.finalPrice) };
  if (plan.price === null || !(isLive(stage) || stage === "verifying")) return null;
  // As its buyers read it: until the fewest it needs have paid, no price is « provisoire » (ADR-086).
  return plan.confirmed >= plan.minimum
    ? { kind: "now", label: tp("plans.own.price.provisional"), amount: sum(plan.price) }
    : { kind: "from", label: fromLabel(plan), amount: sum(plan.price) };
}

export type ShopPlanLine = {
  id: string;
  /** Its photo, its title, and under it what the title doesn't say, with its condition. */
  card: CardView;
  /** « En cours », « Réussi »: words, never a colour alone (T49). */
  state: string;
  /** « Prix dès 3 acheteurs », « Prix provisoire » with its maximum (T28), or « Prix final » alone. */
  prices: { label: string; amount: Said }[];
  /** Null once its end has passed without a word from the server: those still paying aren't counted yet. */
  count: Said | null;
  when: Said | null;
};

/** One of Offres' plans. */
export function shopPlanLineOf(plan: ShopPlanCard, now: number, readAt: string): ShopPlanLine {
  const stage = shopStageAt(plan, now, readAt);
  const price = priceOf(plan, stage);
  const exact = exactOf(plan);
  return {
    id: plan.id,
    card: { ...cardOf(plan.card), line: exact },
    state: tp(`plans.own.states.${stage}`),
    prices: price
      ? [
          { label: price.label, amount: price.amount },
          ...(price.kind === "now" ? [{ label: tp("plans.own.maximum"), amount: sum(plan.maximum) }] : []),
        ]
      : [],
    count: stage === "ended" ? null : countSaid(plan),
    when: isLive(stage) ? (opensSaid(plan, now) ?? dated("plans.own.until", plan.closesAt, now)) : null,
  };
}

export type ShopPlanView = {
  simulated: boolean;
  title: string;
  exact: string;
  /** What's said before the figures: nobody new can join, its end, what became of it. */
  status: { icon: "info" | "clock"; title: string; spoken: string; body: string | null } | null;
  /** The branch promised pieces that its stock lacks: the way to it, for whoever counts them (T20). */
  short: boolean;
  price: ShopPrice | null;
  /** « Prix de départ », its amount crossed out as buyers see it, while the price can still move: nobody pays it (ADR-087). */
  start: { label: string; amount: Said } | null;
  /** Beside a price that can still move: the maximum, and what each buyer pays now (T28, T38). */
  beside: Said[];
  /** « 24/30 paiements confirmés », « 3 paiements en cours », « 3 places libres »; « 30 acheteurs » once it's decided. */
  counts: Said[];
  next: Said | null;
  dates: Said[];
  /** What too few buyers do, while there are too few. */
  minimum: string | null;
  /** M15: « Déjà payé en ligne », « À encaisser au comptoir ». */
  rows: { id: "online" | "counter"; label: string; amount: Said }[];
  /** Where its purchases are, each kind with its number; what goes back to buyers. */
  notes: Said[];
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

const STOPS = ["units_missing", "stopped", "shop_restricted", "not_open"] as const;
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
          ...(plan.confirmed > 0 ? [tp("plans.own.kept")] : []),
        ].join(" ") || null,
      );
    case "ended":
      return status("info", tp("plans.own.ended"));
    case "verifying":
      return status("clock", tp("plans.own.states.verifying"), `${tp("plans.own.verifying")} ${resultWords(plan)}`);
    case "unsuccessful":
      return status(
        "info",
        tp("plans.own.states.unsuccessful"),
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
  buyers: number,
  back: number,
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
    backSaid(ifCancelled.buyers, ifCancelled.back, {
      one: "plans.own.cancel.bodyOne",
      many: "plans.own.cancel.body",
    }) ??
    // Someone who counts can have their money already: the partner took their payment back (T36).
    same(tp(confirmed === 0 ? "plans.own.cancel.bodyNone" : "plans.own.cancel.bodyOver"));
  if (beingPaid === 0) return said;
  const also = tp("plans.own.cancel.paying");
  return { text: `${said.text} ${also}`, spoken: `${said.spoken} ${also}` };
}

function notesOf(result: PlanResult, buyers: number): Said[] {
  const { handedOver, late, onHold, ended } = result;
  return [
    ...(handedOver > 0
      ? [
          counted(handedOver, "plans.own.handedOverOne", "plans.own.handedOver", {
            buyers: grouped(buyers),
          }),
        ]
      : []),
    ...(late > 0 ? [counted(late, "plans.own.lateOne", "plans.own.late")] : []),
    ...(onHold > 0 ? [counted(onHold, "plans.own.onHoldOne", "plans.own.onHold")] : []),
    ...(ended > 0 ? [counted(ended, "plans.own.notSoldOne", "plans.own.notSold")] : []),
  ].map(same);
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
  const paidNow = (amount: (francs: number) => string) => {
    const paid = amount(upfront.amount);
    return `${tp(upfront.kind === "deposit" ? "plans.own.deposit" : "plans.own.inFull")} · ${
      upfront.fees > 0 ? tp("plans.own.fees", { paid, fees: amount(upfront.fees) }) : paid
    }`;
  };
  const maximum = (amount: (francs: number) => string) => `${tp("plans.own.maximum")} · ${amount(plan.maximum)}`;
  const at = nowOf(now);
  const pickup: Said = {
    text: tp("plans.publish.pickup", {
      from: formatDay(plan.pickup.from, at),
      until: formatDateTime(plan.pickup.until, at),
    }),
    spoken: tp("plans.publish.pickup", {
      from: formatFullDateTime(plan.pickup.from),
      until: formatFullDateTime(plan.pickup.until),
    }),
  };
  // Its price is set: nothing else on the page says why nobody more could join.
  const stopped = result ? stoppedSaid(plan) : null;
  const back =
    plan.back === null
      ? null
      : // Those it goes back to: one who counted can have their money already (T36).
        backSaid(plan.back / plan.upfront.amount, plan.back, { one: "plans.own.backToOne", many: "plans.own.backTo" });
  return {
    simulated: plan.simulated,
    title: plan.card.title,
    exact: exactOf(
      plan,
      plan.warrantyMonths > 0
        ? tp("plans.own.warranty", { months: tp("leads.months", { count: plan.warrantyMonths }) })
        : null,
    ),
    status: statusOf(plan, stage, now, short),
    short,
    price,
    start:
      plan.start !== null && price && price.kind !== "final"
        ? { label: tp("plans.own.start"), amount: sum(plan.start) }
        : null,
    beside:
      price && price.kind !== "final"
        ? [
            ...(price.kind === "now" ? [{ text: maximum(formatAmount), spoken: maximum(spokenAmount) }] : []),
            { text: paidNow(formatAmount), spoken: paidNow(spokenAmount) },
          ]
        : [],
    counts:
      result !== null
        ? [same(counted(plan.confirmed, "plans.own.buyersOne", "plans.own.buyers"))]
        : price === null
          ? []
          : [
              countSaid(plan),
              ...(plan.beingPaid > 0 ? [same(counted(plan.beingPaid, "plans.own.payingOne", "plans.own.paying"))] : []),
              ...(live
                ? [
                    same(
                      plan.free === 0
                        ? tp("plans.own.freeNone")
                        : counted(plan.free, "plans.own.freeOne", "plans.own.free"),
                    ),
                  ]
                : []),
            ],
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
              text: tp("plans.own.next", { count: grouped(next.missing), amount: formatAmount(next.price) }),
              spoken: tp(next.missing === 1 ? "plans.own.nextOneSpoken" : "plans.own.nextSpoken", {
                count: grouped(next.missing),
                amount: spokenAmount(next.price),
              }),
            }
          : null,
    dates: [
      // Not open yet and stopped: its status says the stop, and this when it was to open.
      ...(stage === "suspended" ? [opensSaid(plan, now)].filter((one) => one !== null) : []),
      ...(live ? [dated("plans.own.until", plan.closesAt, now)] : []),
      ...(price ? [pickup] : []),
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
      ...(result ? notesOf(result, plan.confirmed) : []),
      ...(back ? [back] : []),
      ...(stopped ? [same(stopped)] : []),
    ],
    cancel: may ? cancelSaid(plan) : null,
    again: may && (stage === "unsuccessful" || stage === "cancelled"),
    shared: live && stage !== "suspended",
  };
}

/** What the page says by ear when its plan changes while it's open: where it stands now, with its price once it's final. */
export const shopPlanNews = ({ status, price, counts }: ShopPlanView) =>
  (status ? [status.spoken, status.body] : [price && `${price.label}, ${price.amount.spoken}`, counts[0]?.spoken])
    .filter(Boolean)
    .join(". ");

/** « Refaire un plan avec ces prix »: its terms as M13's fields hold them, but for its days, which are over. */
export function fieldsOfPlan({ warrantyMonths, places, minimum, tiers, start, upfront }: ShopPlan): PlanFields {
  // An older plan may have a price for fewer buyers than its minimum: nobody could pay it, and a new plan can't have one
  // (ADR-085). The first left is from the minimum: its field isn't typed.
  const rows = tiers
    .filter((_, index) => (tiers[index + 1]?.from ?? Infinity) > minimum)
    .map(({ from, price }, index) => ({ from: index === 0 ? "" : String(from), price: String(price) }));
  return {
    ...NEW_PLAN,
    warranty: String(warrantyMonths),
    places: String(places),
    minimum: String(minimum),
    // As many as the form opens with: the one that's missing is there to type.
    rows: [...rows, ...NEW_PLAN.rows.slice(rows.length)],
    starting: start === null ? "" : String(start),
    upfront: upfront.kind,
    deposit: upfront.kind === "deposit" ? String(upfront.amount) : "",
  };
}
