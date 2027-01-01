// « Confirmer ma participation » in the buyer's words (tu), as the founder's mockup of 29 December 2026 draws B17
// (ADR-086; docs/plans/stage-6-app-redesign.md; ux §11; spec §11). The screen only draws what these give.
// - How many, first, where a plan lets each buyer take several (ADR-098): every amount under it is the server's for all of
//   them. Until it has answered for the number shown, no amount of another number is.
// - What is paid now is alone and large; then the highest price of a plan that succeeds, and the most that's left to pay
//   at the counter (T28, T39). Fees have a line of their own (T38). None is worked out here.
// - The box names the maximum, and is never ticked for the buyer (T33). What changed since they read it is shown
//   beside what it was, and is ticked again.
import {
  formatAmount,
  formatAmountShort,
  formatDateTime,
  formatFullDateTime,
  spokenAmount,
} from "@monbro/domain/format";

import type { PlaceQuote, Review } from "../api/joining.ts";
import type { TheirPlan } from "../api/plans.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { landmarkOf, newSpot } from "../requests/reservationWords.ts";
import { entryLine } from "../requests/termWords.ts";
import { pickupDays } from "./planWords.ts";

export type AmountRow = {
  id: "due" | "fees" | "most" | "left";
  label: Said;
  amount: Said;
  /** What it was when the buyer last agreed; null when it hasn't changed. */
  was: Said | null;
};

export type JoinView = {
  simulated: boolean;
  entry: BuyerEntry;
  exact: string;
  /** « Combien en veux-tu ? », and « 3 au maximum » or « Il n’en reste que 2. »; null in a plan of one each. */
  pieces: { value: number; most: number; note: string } | null;
  /** What the partner asks for now; its parts when there are fees. */
  total: Said;
  /** What it was when the buyer last agreed; null when it hasn't changed. So is `mostWas`. */
  totalWas: Said | null;
  parts: AmountRow[];
  /** « Prix maximum pour 2 », « Reste à payer au maximum »; none when it's all paid online. */
  rows: AmountRow[];
  /** « Le reste dépend du prix final. »; null when it's all paid online. */
  rest: string | null;
  /** What becomes of what is paid now, whether the plan succeeds or not. */
  assured: string[];
  shop: string;
  /** Its address, when it's outside the buyer's zones (T18), or a new one (FQ176). */
  address: string[];
  /** « Retrait du 2 au 5 janvier · Gounghin », then « Dernier retrait le 5 janvier 2027 à 18 h. » (T4). */
  pickup: Said;
  pickupLast: Said;
  networks: { id: string; name: string }[];
  /** Until when the buyer may leave, then that fees don't come back. */
  rules: Said[];
  /** « Un montant a changé », with what it was on its row, or « Les conditions du plan ont changé »: what to do, then
   * what's said once it's ticked again. */
  changed: { title: string; body: string; accepted: string } | null;
  /** « J’accepte de payer 15 000 F CFA au maximum, et »; `spoken`: the whole sentence, its conditions too. */
  accept: Said;
  /** The maximum they last agreed to, with « Avant »; said with the sentence too. */
  mostWas: Said | null;
  /** « Je peux retirer l’article à Pissy. », for a shop outside; null otherwise. */
  collect: string | null;
  pay: Said;
};

const said = (francs: number): Said => ({ text: formatAmount(francs), spoken: spokenAmount(francs) });
/** « 14 000 F », on the rows under what is paid now, as the mockup writes them. */
const short = (francs: number): Said => ({ text: formatAmountShort(francs), spoken: spokenAmount(francs) });
/** An amount that's being asked for: the one read before was for another number. */
const awaited = (): Said => ({ text: "…", spoken: tb("join.loading") });

/** What the page says from the plan, as one text: with others, the terms aren't the ones quoted. */
export const factsOf = ({ entry, minimum, maxEach }: TheirPlan) =>
  JSON.stringify([entry.title, entryLine(entry), minimum, maxEach]);

/** Where to collect: said of a shop outside the buyer's zones, and of one that has moved since its plan began. */
function addressOf({ address, landmark, moved, outside }: PlaceQuote): string[] {
  if (!moved && !outside) return [];
  const where = moved ? newSpot({ address, landmark }) : { address, landmark: landmarkOf({ address, landmark }) };
  return [where.address, where.landmark].filter((line) => line !== null);
}

/** Whether whoever pays may still leave the plan, at a time of the server's. */
export const leavesAt = ({ cancelBefore }: Pick<PlaceQuote, "cancelBefore">, at: number) =>
  at < Date.parse(cancelBefore);

/** All that isn't an amount: the terms by their hash, then each thing the page says of them. */
const termsOf = ({ quote, plan }: Review) =>
  JSON.stringify([
    quote.terms,
    factsOf(plan),
    quote.kind,
    quote.shop,
    quote.address,
    quote.landmark,
    quote.outside,
    quote.pickup,
    quote.cancelBefore,
    leavesAt(quote, Date.parse(quote.serverTime)),
  ]);

/** What the buyer agrees to, as one text: ticked for what this page says, the box isn't for anything else (T33). The
 * price now isn't on it: it moves with each payment, and changes nothing that's agreed to. */
export const agreedOf = (review: Review) => {
  const { quantity, due, fees, total, maximum, balance } = review.quote;
  return JSON.stringify([termsOf(review), quantity, due, fees, total, maximum, balance.most]);
};

/** What was read `last`, with the amounts of `review`: a buyer who asks for another number has changed them, so only the
 * plan's own terms can be found to have. */
export const withAmountsOf = (last: Review, { quote }: Review): Review => ({
  ...last,
  quote: {
    ...last.quote,
    quantity: quote.quantity,
    due: quote.due,
    fees: quote.fees,
    total: quote.total,
    maximum: quote.maximum,
    balance: quote.balance,
  },
});

const changed = (what: "amount" | "terms") => ({
  title: tb(`join.changed.${what}.title`),
  body: tb(`join.changed.${what}.body`),
  accepted: tb(`join.changed.${what}.accepted`),
});

/** « Il n’en reste que 2. » */
export const leftSaid = (count: number) =>
  count === 1 ? tb("join.pieces.leftOne") : tb("join.pieces.left", { count });

/**
 * Why an account that took places without paying takes no other for now (FQ174): three times in this plan, with the minutes
 * left to wait; or two others to pay at this moment, when the server gives no wait.
 */
export function unpaidSaid(waitSeconds: number | null): string {
  if (waitSeconds === null) return tb("join.twoUnpaid");
  const count = Math.ceil(waitSeconds / 60);
  return count === 1 ? tb("join.triedOne") : tb("join.tried", { count });
}

/** The place they already have here, for another number: reserved by the partner's word alone (T34). */
export const alreadySaid = ({ pieces, reserved }: { pieces: number; reserved: boolean }) => {
  const said = reserved ? ("reserved" as const) : ("already" as const);
  return pieces === 1 ? tb(`join.${said}One`) : tb(`join.${said}`, { count: pieces });
};

/** How many the buyer asks for: `left`, when the shop has fewer left than it lets each one take. `counting`: what was read
 * last isn't for them, or no longer holds, and its amounts are being asked for (T33, T38). */
export type Wanted = { quantity: number; most: number; left: boolean; counting: boolean };

/** `before`: what the buyer read last, or ticked. */
export function joinViewOf(review: Review, before: Review, now: number, wanted: Wanted): JoinView {
  const { quote, plan } = review;
  const known = !wanted.counting;
  const changedFrom = (amount: (one: PlaceQuote) => number, say = said) =>
    !known || amount(before.quote) === amount(quote) ? null : say(amount(before.quote));
  const row = (id: AmountRow["id"], label: string | Said, amount: (one: PlaceQuote) => number): AmountRow => ({
    id,
    label: typeof label === "string" ? { text: label, spoken: label } : label,
    amount: known ? short(amount(quote)) : awaited(),
    was: changedFrom(amount, short),
  });
  const accept = (say: (francs: number) => string, none: string) => {
    const most = known ? say(quote.maximum) : none;
    return quote.fees > 0
      ? tb("join.acceptFees", { amount: most, fees: known ? say(quote.fees) : none })
      : tb("join.accept", { amount: most });
  };
  const mostWas = changedFrom((one) => one.maximum);
  const canLeave = leavesAt(quote, now);
  const leave = (when: string) => tb(canLeave ? "join.cancel" : "join.noCancel", { when });
  const deposit = quote.kind === "deposit";
  const pickup = pickupDays(quote.pickup, false);
  const { zone } = quote.shop;
  return {
    simulated: quote.simulated,
    entry: plan.entry,
    exact: entryLine(plan.entry),
    pieces:
      plan.maxEach > 1
        ? {
            value: wanted.quantity,
            most: wanted.most,
            note: wanted.left ? leftSaid(wanted.most) : tb("join.pieces.most", { count: wanted.most }),
          }
        : null,
    total: known ? said(quote.total) : awaited(),
    totalWas: changedFrom((one) => one.total),
    parts:
      quote.fees > 0
        ? [
            row("due", tb(`payments.kinds.${quote.kind}`), (one) => one.due),
            row("fees", tb("join.fees"), (one) => one.fees),
          ]
        : [],
    rows: deposit
      ? [
          row(
            "most",
            wanted.quantity > 1 ? tb("join.mostFor", { count: wanted.quantity }) : tb("plan.most"),
            (one) => one.maximum,
          ),
          row("left", tb("join.leftMost"), (one) => one.balance.most),
        ]
      : [],
    rest: deposit ? tb("join.price.final.rest") : null,
    assured: assuredOf(quote, plan.minimum),
    shop: tb("daily.place", { shop: quote.shop.name, zone: quote.shop.zone }),
    address: addressOf(quote),
    pickup: {
      text: tb("join.pickup", { days: pickup.text, zone }),
      spoken: tb("join.pickup", { days: pickup.spoken, zone }),
    },
    pickupLast: {
      text: tb("join.pickupLast", {
        when: formatDateTime(quote.pickup.until, { now: new Date(now).toISOString() }),
      }),
      spoken: tb("join.pickupLast", { when: formatFullDateTime(quote.pickup.until) }),
    },
    networks: quote.networks,
    rules: [
      {
        text: leave(formatDateTime(quote.cancelBefore, { now: new Date(now).toISOString() })),
        spoken: leave(formatFullDateTime(quote.cancelBefore)),
      },
      // Said before the box (spec §13).
      ...(quote.fees > 0 ? [{ text: tb("join.feesKept"), spoken: tb("join.feesKept") }] : []),
    ],
    changed:
      !known || agreedOf(before) === agreedOf(review)
        ? null
        : changed(termsOf(before) === termsOf(review) ? "amount" : "terms"),
    accept: {
      text: accept(formatAmount, awaited().text),
      spoken: [
        `${accept(spokenAmount, awaited().spoken)} ${tb("join.conditions")}`,
        ...(mostWas ? [tb("join.was", { amount: mostWas.spoken })] : []),
      ].join(" "),
    },
    mostWas,
    collect: quote.outside ? tb("reserve.acceptZone", { zone: quote.shop.zone }) : null,
    pay: payOf(quote, known),
  };
}

/** « Payer mon acompte », as the founder's mockup has it, its amount large on the page and by ear; with fees, a deposit
 * isn't all that's taken, so the button says how much (T38, T48). */
function payOf({ kind, fees, total }: PlaceQuote, known: boolean): Said {
  const words = (amount: string) => tb("join.pay", { amount });
  const { text, spoken } = known ? said(total) : awaited();
  return kind === "deposit" && fees === 0
    ? { text: tb("join.payDeposit"), spoken: `${tb("join.payDeposit")}, ${spoken}` }
    : { text: words(text), spoken: words(spoken) };
}

/** What becomes of what is paid now. Fees, when there are any, aren't promised back (spec §13). */
function assuredOf({ kind, fees }: PlaceQuote, minimum: number): string[] {
  const few =
    minimum > 1 && (kind === "full" || fees > 0)
      ? [tb(fees > 0 ? "join.minimumFees" : "join.minimum", { count: minimum })]
      : [];
  if (kind === "full") return [tb("join.nothingLeft"), tb("plan.difference"), ...few];
  return minimum > 1 && fees === 0
    ? [tb("join.price.final.deposit", { count: minimum })]
    : [tb("join.price.final.depositAlways"), ...few];
}
