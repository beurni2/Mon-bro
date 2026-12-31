// Les bons plans in the buyer's words (tu), as the founder's mockups of 29 December 2026 draw them (ADR-086;
// docs/plans/stage-6-app-redesign.md; ux §10, §11; spec §10, §11). The screens only draw what these give.
// - A plan counts pieces, not people (ADR-098; the founder, 30 December 2026): its steps, its price and what's left of it.
//   Its amounts are for one piece; a buyer's own are for all of theirs, and say how many.
// - Every amount is the server's; nothing is added up here (T38, T39), but what a buyer of several still has to pay, or
//   pays in all, which is the plan's own amount for one piece, that many times (`forAll`). The one count made here is how
//   many pieces a plan published with a minimum still needs. Without one, it says nothing of it.
// - One price is large: the one from the fewest pieces a plan needs, until they're reserved; then the price now, with the
//   most it can be once it's below it (T28). How low it can still go is said as that: « Peut encore baisser à … ».
// - « Provisoire » before the result, « Prix final » after a plan that succeeded, and nowhere else (T36, T37).
// - Past its end by the server's clock, a plan takes nobody, whatever the copy on the phone says (T1). What
//   became of it is the server's to say: until it does, the page says that it has ended and gives no price.
// - Why a plan takes nobody new is never said (T9): only that it doesn't.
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

import type { MyPlace, MyPlan, PlanCard, PlanTier, TheirPlan } from "../api/plans.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { finalFor, refundLineOf } from "../payments/paymentWords.ts";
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
/** The same words by ear. */
const same = (text: string): Said => ({ text, spoken: text });
/** « 14 000 F »: a plan's prices, as the mockups write them. What is paid or comes back keeps « F CFA » (T48). */
const priceSaid = (francs: number): Said => ({ text: formatAmountShort(francs), spoken: spokenAmount(francs) });

/** « Ouvre le vendredi 4 décembre à 18 h », in full by ear (T4). */
const opensSaid = ({ opensAt }: Pick<PlanCard, "opensAt">, now: number): Said => ({
  text: tb("plan.opens", { when: formatDayTime(opensAt, { now: new Date(now).toISOString() }) }),
  spoken: tb("plan.opens", { when: formatFullDateTime(opensAt) }),
});

/** How many pieces are paid for, of how many: « 5 sur 10 », then « pièces réservées » (T30). */
export type ProgressView = {
  count: string;
  what: string;
  spoken: string;
  /** Its bar: from 0 to 1. */
  share: number;
};
function progressOf({ confirmed, places }: Pick<PlanCard, "confirmed" | "places">): ProgressView {
  const vars = { count: confirmed, places };
  return {
    count: tb("plan.count", vars),
    what: tb("plan.countWhat"),
    spoken: tb(confirmed < 2 ? "plan.countOneSpoken" : "plan.countSpoken", vars),
    share: Math.min(1, confirmed / places),
  };
}

/** A plan's price, each amount with one plain meaning (the founder, 29 December 2026): what one costs without the plan,
 * crossed out; the price, with what it is; then how low it can still go. */
export type PriceView = {
  /** « Prix de départ : 15 000 F »: the shop's own price, which nobody pays here; null when it gave none, and once the
   * price is final. */
  start: Said | null;
  /** « Prix maximum, dès 3 pièces réservées », « Prix provisoire », « Prix final »: what the amount is, by ear (T28). */
  label: string;
  /** The same in few words, beside the amount: « dès 3 pièces réservées », « prix provisoire », « maximum »; null for
   * « Prix final », which stands over it. */
  beside: string | null;
  amount: Said;
  /** « Peut encore baisser à 12 500 F », as long as it can, once others pay; its amount, and what follows it. */
  lower: (Said & { after: string }) | null;
  /** « Maximum : 14 000 F », once the price is below it: it can go back up when someone leaves (T28). */
  most: Said | null;
};

/** The price of the fewest pieces a plan needs, from its steps. A card has none: it's its highest one there, but in a plan
 * paid in full and published before ADR-085. */
const firstPrice = ({ tiers, minimum }: Partial<Pick<TheirPlan, "tiers">> & Pick<PlanCard, "minimum">) =>
  tiers?.find((one) => one.to >= minimum)?.price ?? null;

/** What that price is, in words. A plan that needs one piece says no number, nor one whose first step isn't known. */
const fromWords = (minimum: number | null, under: boolean): { label: string; beside: string } =>
  minimum === null || minimum === 1
    ? { label: tb("plan.most"), beside: tb("plan.mostShort") }
    : {
        label: tb(under ? "plan.fromSpoken" : "plan.mostFrom", { count: minimum }),
        beside: tb("plan.from", { count: minimum }),
      };

/** Whether its price may still fall: not once the last payments alone are checked, nor in a suspended plan. In a full one
 * it may: who holds a place may still pay. */
const mayFall = (stage: PlanStage) => stage === "scheduled" || stage === "running" || stage === "full";

/** The price of the fewest pieces the plan needs, until they're reserved; then the price now. Then how low it can still go,
 * and, once the price is below it, the most anyone pays. A price at its highest that can't go lower is said to be the
 * maximum: a provisional one never stands without it (T28). */
function priceOf(
  plan: Pick<PlanCard, "start" | "maximum" | "lowest" | "confirmed" | "minimum" | "upfront"> &
    Partial<Pick<TheirPlan, "tiers">>,
  now: number,
  stage: PlanStage,
  inCard: boolean,
  /** Said to be for one piece: on Accueil, and where the sums around it are for several of theirs. */
  each = false,
): PriceView {
  const { start, maximum, lowest, minimum } = plan;
  const reached = plan.confirmed >= minimum;
  const first = firstPrice(plan);
  const shown = reached ? now : (first ?? maximum);
  const under = shown < maximum;
  const still = mayFall(stage) && lowest !== null && lowest < shown ? lowest : null;
  const provisional = inCard ? under : reached && (under || still !== null);
  const words = provisional
    ? {
        label: tb(each ? "plan.price.provisionalEach" : "plan.price.provisional"),
        beside: tb(each ? "plan.price.shortEach" : "plan.price.short"),
      }
    : fromWords(reached && !inCard ? null : first === null && plan.upfront.kind === "full" ? null : minimum, under);
  // The partner's fees, when there are any, come on top (T38): said once, after the last of these lines.
  const fees = plan.upfront.fees > 0 ? "Fees" : "";
  const apart = fees && !inCard && !under ? tb("plan.lowerFees") : "";
  const alone = still === null ? apart : "";
  const amount = priceSaid(shown);
  return {
    start: start === null ? null : priceSaid(start),
    label: words.label,
    beside: `${words.beside}${alone}`,
    amount: { text: amount.text, spoken: `${amount.spoken}${alone}` },
    lower: still === null ? null : { ...priceSaid(still), after: apart },
    most: under
      ? {
          text: tb(`plan.maximum${fees}`, { amount: formatAmountShort(maximum) }),
          spoken: tb(`plan.maximum${fees}Spoken`, { amount: spokenAmount(maximum) }),
        }
      : null,
  };
}

/** The same, as a screen reader hears it. */
export const priceSpoken = ({ start, label, amount, lower, most }: PriceView) =>
  [
    start && tb("plan.startSpoken", { amount: start.spoken }),
    `${label}, ${amount.spoken}`,
    lower && `${tb("plan.lower")} ${lower.spoken}${lower.after}`,
    most?.spoken,
  ]
    .filter(Boolean)
    .join(". ");

/** « 1er janv. »: a day as a card and the plan's page write it. A plan is never months away, so its year is said by ear
 * alone, with the weekday and the hour (T4). */
const shortDay = (at: string) => {
  const [day = "", month = ""] = formatDay(at, { now: at }).split("\u00a0");
  return `${day}\u00a0${SHORT_MONTHS[month] ?? month}`;
};
const SHORT_MONTHS: Readonly<Record<string, string>> = {
  janvier: "janv.",
  février: "févr.",
  juillet: "juil.",
  septembre: "sept.",
  octobre: "oct.",
  novembre: "nov.",
  décembre: "déc.",
};

/** The day an end without its hour is said to be: at midnight, the one that has just passed. */
const lastDay = (at: string) => new Date(Date.parse(at) - 1).toISOString();
export const endsAtMidnight = (at: string) => formatDay(at, { now: at }) !== formatDay(lastDay(at), { now: at });

/** « Fin le 1er janv. », and « à 20 h » on the plan's page. */
const endSaid = (at: string, hour: boolean): Said => ({
  text: tb("plan.ends", {
    when: hour ? tb("plan.dayTime", { day: shortDay(at), time: formatTime(at) }) : shortDay(lastDay(at)),
  }),
  spoken: tb("plan.ends", { when: formatFullDateTime(at) }),
});

/** « Retrait du 2 au 5 janv. », the month once when both days share it. Its hours are in the conditions, and by ear. */
export function pickupDays({ from, until }: TheirPlan["pickup"], short = true): Said {
  const day = short ? shortDay : (at: string) => formatDay(at, { now: at });
  const [first, last] = [day(from), day(lastDay(until))];
  const [number = first, month] = first.split("\u00a0");
  return {
    text:
      first === last
        ? tb("plan.pickupDay", { day: first })
        : tb("plan.pickup", { from: last.endsWith(`\u00a0${month ?? ""}`) ? number : first, until: last }),
    spoken: tb("plan.pickup", { from: formatFullDateTime(from), until: formatFullDateTime(until) }),
  };
}

/** An amount paid now, its fees after it when there are any: « 3 000 F CFA + 100 F CFA de frais » (T38). */
const withFees = ({ upfront }: Pick<PlanCard, "upfront">, paid: string, amount: (francs: number) => string) =>
  upfront.fees > 0 ? tb("plan.withFees", { paid, fees: amount(upfront.fees) }) : paid;

/** An amount of a plan where one may take several: « 2 500 F par pièce ». */
const eachSaid = ({ maxEach }: Pick<PlanCard, "maxEach">, amount: string) =>
  maxEach > 1 ? tb("plan.each", { amount }) : amount;

/** What is paid to take part: « Acompte : 2 500 F par pièce », « À payer : 14 000 F ». */
function upfrontSaid(plan: Pick<PlanCard, "upfront" | "maxEach">): Said {
  const { kind, amount: paid } = plan.upfront;
  const words = (amount: (francs: number) => string) =>
    withFees(plan, tb(`plan.upfront.${kind}`, { amount: eachSaid(plan, amount(paid)) }), amount);
  return { text: words(formatAmountShort), spoken: words(spokenAmount) };
}

/** How many pieces the buyer's place is for. Null when it isn't known: the phone's copy doesn't hold it, and only a plan
 * of one each says it by itself. */
const takenOf = ({ place, maxEach }: Pick<TheirPlan, "place" | "maxEach">) =>
  place?.quantity ?? (maxEach === 1 ? 1 : null);

/** « Tu avais réservé 2 pièces. », over what comes back for them. */
const hadSaid = ({ quantity }: MyPlace) =>
  quantity !== null && quantity > 1 ? tb("plan.participation.had", { count: quantity }) : null;

/** An amount the plan gives for one piece, for all of a buyer's: whole francs, a whole number of times (T38). */
const forAll = (each: number, taken: number) => each * taken;

const paidLabel = ({ upfront }: Pick<PlanCard, "upfront">) =>
  tb(upfront.kind === "deposit" ? "plan.participation.depositPaid" : "plan.participation.fullPaid");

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
    confirmed: false,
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
      // They left, and nothing was ever taken: there's nothing left of it to say.
      case "buyer_cancelled":
        return back === null && place.settled === "failed"
          ? base
          : { ...withBack, title: tb("payments.reasons.buyer_cancelled") };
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
  const taken = takenOf(plan);
  // « Tu as réservé 2 pièces. », since every sum under it is for them.
  const several = taken !== null && taken > 1 ? tb("plan.participation.several", { count: taken }) : null;
  const withPieces = (words: string) => [several, words].filter(Boolean).join(" ");
  return {
    ...withBack,
    confirmed: true,
    title: tb(deposit ? "plan.participation.confirmed.deposit" : "plan.participation.confirmed.full"),
    body: back
      ? { text: withPieces(back.text), spoken: withPieces(back.spoken) }
      : several === null
        ? null
        : same(several),
    // The phone's copy doesn't hold it.
    paid: place.paid === null ? null : { label: paidLabel(plan), amount: amountSaid(place.paid) },
    left:
      deposit && live && balance && taken !== null
        ? [{ label: tb("join.leftMost"), amount: amountSaid(forAll(balance.most, taken)) }]
        : [],
  };
}

/** A place that's gone, with its money (B20): a page of its own, apart from the plan it was in. */
export type OverView = {
  icon: "clock" | "check";
  /** « Participation annulée ». */
  title: string;
  /** Where its money is, in a sentence. */
  line: string | null;
  /** « Montant à rembourser », and its refund's state in one word; null while there's nothing to give back. */
  refund: { label: string; amount: Said; state: string; done: boolean } | null;
  /** « Suivre mon remboursement »; null from the phone's copy, which doesn't hold it. */
  follow: { paymentId: string; label: string } | null;
  /** What the plan's own page says of it, opened from there: that its payment isn't settled, so that nobody pays again
   * (T35); null once it is. */
  waiting: PlaceView | null;
  /** Its title, its line and its sum, as a screen reader is told them once they've left. */
  spoken: string;
};

function overTitle(ended: MyPlace["ended"]): string {
  switch (ended) {
    case "buyer_cancelled":
      return tb("plan.over.title");
    case "no_place":
    case "amount_mismatch":
    case "not_supplied":
    case "dispute":
      return tb(`payments.reasons.${ended}`);
    default:
      return tb("payments.notIn");
  }
}

/** « Suivre mon remboursement » until it's back; then, as with no refund, « Voir mon paiement ». */
const paymentLabel = (refund: MyPlace["refund"]) =>
  tb(refund && refund.state !== "confirmed" ? "plan.participation.refund" : "plan.participation.payment");

/** Null as long as the plan's own page says it all: they have a place, nothing was ever taken, the plan itself was
 * decided (the result has its page), or the partner is still to say, but for who left: what they asked for is done. */
function overOf({ place }: TheirPlan): OverView | null {
  if (place?.state !== "ended" || place.ended === "minimum_not_met" || place.ended === "plan_cancelled") return null;
  const { ended, refund, paymentId } = place;
  if (ended !== "buyer_cancelled" && (refund === null || place.checking)) return null;
  if (refund === null && place.settled === "failed" && !place.checking) return null;
  const done = refund?.state === "confirmed";
  const title = overTitle(ended);
  const line =
    [
      // What comes back is for all of them.
      refund ? hadSaid(place) : null,
      refund ? tb(`plan.over.refund.${refund.state}.line`) : place.checking ? tb("plan.leave.unpaid") : null,
    ]
      .filter(Boolean)
      .join(" ") || null;
  const back = refund && {
    label: tb(done ? "plan.over.refund.confirmed.amount" : "plan.over.amount"),
    amount: amountSaid(refund.amount),
    state: tb(`plan.over.refund.${refund.state}.state`),
    done,
  };
  return {
    icon: done ? "check" : "clock",
    title,
    line,
    refund: back,
    spoken: [title, line, back && `${back.label}, ${back.amount.spoken}`]
      .map((one) => one?.replace(/\.$/u, ""))
      .filter(Boolean)
      .join(". "),
    follow: paymentId === null ? null : { paymentId, label: paymentLabel(refund) },
    waiting: place.checking
      ? {
          paymentId,
          confirmed: false,
          title: tb("payments.states.checking"),
          body: same(tb("payments.once")),
          spoken: `${tb("payments.states.checking")} ${tb("payments.once")}`,
          refunding: false,
          paid: null,
          left: [],
          leave: null,
        }
      : null,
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
  price: PriceView;
  progress: ProgressView;
  /** « Complet pour le moment », « Ce plan ne prend plus… »: why nobody new can join now. */
  held: string | null;
  /** « Fin le 4 déc. », « Ouvre le … ». */
  when: string;
  /** The whole card, as a screen reader hears it. */
  spoken: string;
};

/** One of B15's plans; null once its end has passed: the list holds those that can still be joined. What is paid to
 * take part is its page's to say (ADR-086). */
export function planLineOf(plan: PlanCard, now: number, readAt: string, named = true): PlanLineView | null {
  const stage = stageAt(plan, now, readAt);
  if (!isLive(stage) || plan.price === null) return null;
  const price = priceOf(plan, plan.price, stage, true);
  const progress = progressOf(plan);
  const when = stage === "scheduled" ? opensSaid(plan, now) : endSaid(plan.closesAt, false);
  const held = stage === "full" ? tb("plan.fullShort") : stage === "suspended" ? tb("plan.suspended") : null;
  const shop = named ? placeOf(plan) : null;
  const exact = entryLine(plan.entry);
  return {
    id: plan.id,
    entry: plan.entry,
    exact,
    shop,
    price,
    progress,
    held,
    when: when.text,
    spoken: [plan.entry.title, exact, shop, priceSpoken(price), progress.spoken, held, when.spoken]
      .filter(Boolean)
      .join(". "),
  };
}

/** A plan as Accueil draws it, the buyer's own or another (ADR-106): its price for one piece, and the bar to the next one
 * with the pieces still missing. Its end, its steps and what is paid to take part are its page's. */
export type HomePlanView = {
  id: string;
  entry: BuyerEntry;
  exact: string;
  shop: string;
  /** « Tu participes », on theirs. */
  stands: string | null;
  /** Null once its end has passed: `over` says what's known of it. `label`: what the amount is; `most`: « Maximum :
   * 14 000 F », once the price is below it (T28). */
  price: { label: string; amount: string; most: string | null } | null;
  over: string | null;
  /** The bar, from 0 to 1, the price at its end while it can fall, and what it takes: « Encore 3 pièces pour passer à
   * 6 500 F. »; without that count, how many pieces of all are reserved, and how low the price can go. */
  goal: { share: number; amount: string | null; line: string };
  /** The whole card, as a screen reader hears it. */
  spoken: string;
};

export function homePlanOf(plan: PlanCard, now: number, readAt: string, theirs = false): HomePlanView {
  const stage = stageAt(plan, now, readAt);
  const price = isLive(stage) && plan.price !== null ? priceOf(plan, plan.price, stage, false, true) : null;
  // The partner's fees come on top: with the maximum once it's said, here until then (T38).
  const apart = plan.upfront.fees > 0 && !price?.most ? tb("plan.lowerFees") : "";
  const over = price ? null : tb(stage === "verifying" ? "plan.verifying.title" : "plan.ended");
  const exact = entryLine(plan.entry);
  const shop = placeOf(plan);
  const stands = theirs ? tb("plan.participation.confirmed.short") : null;
  const { spoken, ...goal } = goalOf(plan, stage, price);
  return {
    id: plan.id,
    entry: plan.entry,
    exact,
    shop,
    stands,
    price: price && { label: `${price.label}${apart}`, amount: price.amount.text, most: price.most?.text ?? null },
    over,
    goal,
    spoken: [
      stands,
      plan.entry.title,
      exact,
      shop,
      price && `${price.label}, ${price.amount.spoken}${price.lower ? apart : ""}`,
      price?.most?.spoken,
      over,
      spoken,
    ]
      .filter(Boolean)
      .join(". "),
  };
}

function goalOf(plan: PlanCard, stage: PlanStage, price: PriceView | null): HomePlanView["goal"] & { spoken: string } {
  const { next, confirmed } = plan;
  if (price && next && plan.price !== null && next.price < plan.price && mayFall(stage)) {
    const words = (amount: string) =>
      tb(next.missing === 1 ? "plan.nextOne" : "plan.next", { count: next.missing, amount });
    return {
      share: confirmed / (confirmed + next.missing),
      amount: formatAmountShort(next.price),
      line: words(formatAmountShort(next.price)),
      spoken: words(spokenAmount(next.price)),
    };
  }
  const { share, spoken } = progressOf(plan);
  const lower = price?.lower;
  const count = tb("plan.countShort", { count: confirmed, places: plan.places });
  return {
    share,
    amount: lower?.text ?? null,
    line: lower ? `${count}. ${tb("plan.lower")} ${lower.text}.` : count,
    spoken: lower ? `${spoken}. ${tb("plan.lower")} ${lower.spoken}` : spoken,
  };
}

export type MyPlanView = {
  id: string;
  entry: BuyerEntry;
  /** What tells the exact product and its title doesn't say (T64). */
  exact: string;
  /** « Boutique A · Gounghin »: two shops may each have a plan for the same product. */
  shop: string;
  /** The partner has confirmed their payment (T34). */
  confirmed: boolean;
  /** « Tu participes » once it has; « Paiement en vérification » until then. */
  stands: string;
  progress: ProgressView;
  when: string;
  spoken: string;
};

/** The partner has confirmed their payment (T34). */
export const participates = ({ state, checking }: MyPlan["place"]) =>
  !checking && (state === "confirmed" || state === "counted");

/** A running plan the buyer takes part in, as « Bons plans » says it (B15 / Je participe). */
export function myPlanOf({ plan, place }: MyPlan, now: number, readAt: string): MyPlanView {
  const stage = stageAt(plan, now, readAt);
  const confirmed = participates(place);
  const stands = tb(confirmed ? "plan.participation.confirmed.short" : "payments.states.checking");
  const progress = progressOf(plan);
  const when =
    stage === "verifying"
      ? same(tb("plan.verifying.title"))
      : isLive(stage)
        ? endSaid(plan.closesAt, true)
        : same(tb("plan.ended"));
  const exact = entryLine(plan.entry);
  const shop = placeOf(plan);
  return {
    id: plan.id,
    entry: plan.entry,
    exact,
    shop,
    confirmed,
    stands,
    progress,
    when: when.text,
    spoken: [plan.entry.title, exact, shop, stands, progress.spoken, when.spoken].filter(Boolean).join(". "),
  };
}

export type TierView = {
  id: string;
  /** « 3 à 6 pièces », « 10 pièces », « 1 pièce ». */
  pieces: string;
  amount: string;
  /** Where the price is now. */
  current: boolean;
  /** The lowest price the plan can reach. */
  best: boolean;
  /** « Prix actuel », « Meilleur prix »: what its ground says, in words (T49); null for a step that's neither. */
  mark: string | null;
  spoken: string;
};

/** The steps of a plan that succeeds: they start at the fewest pieces it needs, since below that nobody buys (T36). */
function tiersOf({ tiers, minimum, confirmed }: Pick<TheirPlan, "tiers" | "minimum" | "confirmed">): TierView[] {
  const reached = confirmed >= minimum;
  return tiers
    .filter((one) => one.to >= minimum)
    .map((one, index, all) =>
      tierOf(one, Math.max(one.from, minimum), reached && one.current, index === all.length - 1),
    );
}

function tierOf({ to, price }: PlanTier, from: number, current: boolean, best: boolean): TierView {
  const alone = from === to;
  const pieces = tierPieces(from, to);
  const spoken = alone ? pieces : tb("plan.tierSpoken", { from, to });
  const marks = [...(current ? [tb("plan.marks.current")] : []), ...(best ? [tb("plan.marks.best")] : [])];
  return {
    id: String(from),
    pieces,
    amount: formatAmountShort(price),
    current,
    best,
    mark: marks.length > 0 ? marks.join(" · ") : null,
    spoken: [`${spoken}, ${spokenAmount(price)}`, ...marks].join(". "),
  };
}

const tierPieces = (from: number, to: number) =>
  from !== to
    ? tb("plan.tierPieces", { range: tb("plan.tierRange", { from, to }) })
    : from === 1
      ? tb("plan.tierOne")
      : tb("plan.tierPieces", { range: countText(from) });

export type PlanStatus = { icon: "info" | "clock"; title: string; spoken?: string; body: string | null };

/** What a plan that hasn't ended shows, whoever it takes. */
export type PlanOffer = {
  /** « Encore 2 pièces pour passer à 13 000 F. », or « Encore 3 pièces pour débloquer le plan. » in one that has a
   * minimum, as long as someone may join; then that its best price is reached. */
  next: Said | null;
  /** « Minimum atteint »: enough is reserved for a plan that has a minimum to succeed, as things stand. */
  reached: boolean;
  /** « Acompte : 2 500 F »; null once this buyer has paid it. */
  upfront: Said | null;
  /** « Fin le 1er janv. à 20 h »: null before it opens, which its status says. */
  ends: Said;
  /** « Retrait du 2 au 5 janv. ». */
  pickup: Said;
  /** What comes back, and when. */
  back: string[];
};

export type PlanView = {
  simulated: boolean;
  entry: BuyerEntry;
  /** As a line's. */
  exact: string;
  /** « Neuf · garantie 6 mois · jusqu’à 3 par personne ». */
  facts: string;
  shop: string;
  /** Said before everything else when nobody new can join; null while anyone can. */
  status: PlanStatus | null;
  /** Null once the plan has ended without one, or one that isn't known. */
  price: PriceView | null;
  /** « Prix final »: set, once and for all (T36). */
  final: boolean;
  /** « Prix fixé le 4 décembre à 18:06. » (FQ137). */
  fixed: Said | null;
  progress: ProgressView | null;
  /** The steps, as long as the price can move; none for a plan that has one price alone. */
  tiers: TierView[];
  /** Null once it has ended. */
  offer: PlanOffer | null;
  place: PlaceView | null;
  /** Their place is gone, and its money with it, or on its way back: that has a page of its own. */
  over: OverView | null;
  /** What the decision means for this buyer's money and their pickup (B21); null while there's none, or for someone it
   * changes nothing for. */
  outcome: OutcomeView | null;
  /** « Je participe », or « Participer de nouveau » to someone who left, to whoever may; null otherwise. */
  join: Said | null;
  /** « Partager », and what it sends (src/plans/share.ts); null once nobody can join any more. */
  share: ShareView | null;
};

/** `first`: the page's own button, for a buyer who takes part; a quiet line for anyone else. */
export type ShareView = { label: string; first: boolean; plan: SharedPlan };

/** The result, for a buyer who had a place in it (B21). */
export type OutcomeView = {
  /** « 30 pièces réservées », with the final price. */
  reserved: string | null;
  /** « Prix final pour 2 pièces » to a buyer of several, « Acompte payé », « Remboursement en cours », « À payer au retrait »:
   * none from the phone's copy. */
  rows: { id: "price" | "paid" | "refund" | "left"; label: string; amount: Said }[];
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
  /** They take part: the partner has confirmed their payment, by the phone's copy too (T34). */
  confirmed: boolean;
  /** « Ton acompte est confirmé. Tu participes ! »; null when the plan's own state says it. */
  title: string | null;
  body: Said | null;
  /** The two, as a screen reader is told them. */
  spoken: string;
  /** `body` says what comes back, or came back. */
  refunding: boolean;
  /** « Acompte payé », once the partner has confirmed it (T34). */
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
      const { text, spoken } = opensSaid(plan, now);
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
      // Without a minimum, one paid piece is enough: nobody's payment was confirmed.
      return plan.minimum === 1
        ? { icon: "info", title: tb("plan.ended"), body: tb("plan.unsuccessful.nobody") }
        : {
            icon: "info",
            title: tb("plan.unsuccessful.title"),
            body: tb(plan.confirmed < 2 ? "plan.unsuccessful.bodyOne" : "plan.unsuccessful.body", {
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

/** What the next pieces bring, while someone may join: enough of them for a plan that has a minimum to succeed, then the
 * next price down. One that has a single price has no best one to reach. */
function nextOf(plan: TheirPlan, stage: PlanStage): Said | null {
  const { minimum, confirmed, next } = plan;
  const missing = minimum > 1 ? minimum - confirmed : 0;
  if (missing <= 0 && next === null) return tiersOf(plan).length > 1 ? same(tb("plan.best")) : null;
  if (stage !== "running") return null;
  if (missing > 0) return same(tb(missing === 1 ? "plan.unlockOne" : "plan.unlock", { count: missing }));
  if (next === null) return null;
  const words = (amount: string) =>
    tb(next.missing === 1 ? "plan.nextOne" : "plan.next", { count: next.missing, amount });
  return { text: words(formatAmountShort(next.price)), spoken: words(spokenAmount(next.price)) };
}

function offerOf(plan: TheirPlan, stage: PlanStage): PlanOffer {
  const { upfront, minimum } = plan;
  // Fees, when there are any, aren't promised back (spec §13).
  const back = upfront.fees > 0 ? "fees" : upfront.kind;
  return {
    next: nextOf(plan, stage),
    reached: minimum > 1 && plan.confirmed >= minimum,
    upfront: plan.place?.state === "confirmed" ? null : upfrontSaid(plan),
    ends: endSaid(plan.closesAt, true),
    pickup: pickupDays(plan.pickup),
    back: [
      ...(minimum > 1 ? [tb(`plan.back.${back}`, { count: minimum })] : []),
      ...(upfront.kind === "full" ? [tb("plan.difference")] : []),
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
  const taken = takenOf(plan);
  // It's there until the product is handed over; the phone's copy never has it.
  const collected = counted && paymentId !== null && balance === null;
  return {
    reserved: counted
      ? plan.confirmed === 1
        ? tb("plan.participation.reservedOne")
        : tb("plan.participation.reserved", { count: countText(plan.confirmed) })
      : null,
    rows: [
      ...(counted && plan.finalPrice !== null && taken !== null && taken > 1
        ? [
            {
              id: "price" as const,
              label: finalFor(taken),
              amount: amountSaid(forAll(plan.finalPrice, taken)),
            },
          ]
        : []),
      ...(counted && paid !== null
        ? [
            {
              id: "paid" as const,
              label: paidLabel(plan),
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
      ...(!counted && refund ? [hadSaid(place)].filter((one) => one !== null) : []),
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
        : { id: paymentId, label: paymentLabel(refund) },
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
  const facts = [
    conditionWord(plan.condition),
    ...(plan.warrantyMonths > 0 ? [tb("compare.factWarranty", { count: countText(plan.warrantyMonths) })] : []),
    ...(plan.maxEach > 1 ? [tb("plan.upTo", { count: plan.maxEach })] : []),
  ].join(" · ");
  const place = placeView(plan, now, live);
  const over = overOf(plan);
  const tiers = provisional !== null ? tiersOf(plan) : [];
  return {
    simulated: plan.simulated,
    entry: plan.entry,
    exact: entryLine(plan.entry),
    facts,
    shop: placeOf(plan),
    status: statusOf(stage, plan, now),
    price:
      plan.finalPrice !== null
        ? {
            start: null,
            label: tb("plan.price.final"),
            beside: null,
            amount: priceSaid(plan.finalPrice),
            most: null,
            lower: null,
          }
        : provisional !== null
          ? priceOf(plan, provisional, stage, false, place?.confirmed === true && (plan.place?.quantity ?? 1) > 1)
          : null,
    final: plan.finalPrice !== null,
    fixed:
      plan.finalPrice !== null && plan.decidedAt !== null
        ? {
            text: tb("plan.fixed", { when: formatDateTime(plan.decidedAt, { now: new Date(now).toISOString() }) }),
            spoken: tb("plan.fixed", { when: formatFullDateTime(plan.decidedAt) }),
          }
        : null,
    // With a price, how many made it.
    progress: provisional !== null || plan.finalPrice !== null ? progressOf(plan) : null,
    tiers: tiers.length > 1 ? tiers : [],
    offer: live ? offerOf(plan, stage) : null,
    place: place && over ? { ...place, spoken: over.spoken } : place,
    over,
    outcome: outcomeOf(plan, now),
    join: canJoin(plan, now) ? joinSaid(plan) : null,
    share: shareOf(plan, stage, facts),
  };
}

/** « Je participe », with what's paid by ear. Whoever left takes a new place, with a new payment: it's named so. */
function joinSaid(plan: TheirPlan): Said {
  const text = tb(plan.place?.ended === "buyer_cancelled" ? "plan.joinAgain" : "plan.join");
  return { text, spoken: `${text}. ${upfrontSaid(plan).spoken}` };
}

/** What a page left open says by ear when its plan changes: where it stands now, with its price once it's final. */
export const planNews = ({ status, price, final }: PlanView) =>
  status
    ? [status.spoken ?? status.title, status.body, price && final ? priceSpoken(price) : null]
        .filter(Boolean)
        .join(". ")
    : tb("plan.takes");

/** « Les conditions du plan »: short answers from the plan's own terms (ai §10.3; T73). */
export type PlanTerm = { id: string; title: string; text: string; spoken: string };

/** None once the plan has ended: they say what joining it does. */
export function planTermsOf(plan: TheirPlan, now: number): PlanTerm[] | null {
  const { price, balance, upfront } = plan;
  const stage = stageAt(plan, now, plan.serverTime);
  if (!isLive(stage) || price === null || balance === null) return null;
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
  const { start } = plan;
  const reached = plan.confirmed >= plan.minimum;
  const several = plan.maxEach > 1;
  const fees = upfront.fees > 0;
  return [
    ...(start === null
      ? []
      : [
          term("start", tb("plan.terms.start.title"), (amount) =>
            tb("plan.terms.start.body", { amount: amount(start) }),
          ),
        ]),
    term("maximum", tb("plan.terms.maximum.title"), (amount) =>
      tb(`plan.terms.maximum.${several ? "each" : "body"}${fees ? "Fees" : ""}`, {
        amount: eachSaid(plan, amount(plan.maximum)),
      }),
    ),
    term("price", tb(reached ? "plan.terms.price.provisional" : "plan.terms.price.title"), (amount) =>
      [
        reached || plan.minimum === 1
          ? tb("plan.terms.price.body", { amount: eachSaid(plan, amount(price)), count: progressOf(plan).spoken })
          : tb("plan.terms.price.from", {
              amount: eachSaid(plan, amount(firstPrice(plan) ?? price)),
              count: plan.minimum,
            }),
        ...(plan.next && mayFall(stage) ? [tb("plan.terms.price.falls")] : []),
        ...(canLeave && price < plan.maximum ? [tb("plan.terms.price.rises")] : []),
      ].join(" "),
    ),
    term("upfront", tb(`payments.kinds.${upfront.kind}`), (amount) =>
      [
        tb(upfront.kind === "deposit" ? "plan.terms.deposit" : "plan.terms.full", {
          amount: several ? eachSaid(plan, amount(upfront.amount)) : withFees(plan, amount(upfront.amount), amount),
        }),
        // However many are taken.
        ...(several && fees ? [tb("plan.terms.feesOnce", { amount: amount(upfront.fees) })] : []),
      ].join(" "),
    ),
    term("balance", tb("plan.terms.balance.title"), (amount, when) => {
      const { from, until } = plan.pickup;
      const left =
        upfront.kind === "full"
          ? tb("plan.terms.balance.none")
          : balance.now === balance.most
            ? tb("plan.terms.balance.most", { most: eachSaid(plan, amount(balance.most)) })
            : tb("plan.terms.balance.body", {
                now: eachSaid(plan, amount(balance.now)),
                most: amount(balance.most),
              });
      return `${left} ${tb("plan.terms.balance.when", { from: when(from), until: when(until) })}`;
    }),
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
