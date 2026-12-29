// « Confirmer ma participation » in the buyer's words (tu), as the founder's mockup of 29 December 2026 draws B17
// (ADR-086; docs/plans/stage-6-app-redesign.md; ux §11; spec §11). The screen only draws what these give.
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
  /** What the partner asks for now; its parts when there are fees. */
  total: Said;
  /** What it was when the buyer last agreed; null when it hasn't changed. So is `mostWas`. */
  totalWas: Said | null;
  parts: AmountRow[];
  /** « Prix maximum », « Reste à payer au maximum »; none when it's all paid online. */
  rows: AmountRow[];
  /** « Le reste dépend du prix final. »; null when it's all paid online. */
  rest: string | null;
  /** What becomes of what is paid now, whether the plan succeeds or not. */
  assured: string[];
  shop: string;
  /** Its address, when it's outside the buyer's zones (T18). */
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

/** What the page says from the plan, as one text: with others, the terms aren't the ones quoted. */
export const factsOf = ({ entry, minimum }: TheirPlan) => JSON.stringify([entry.title, entryLine(entry), minimum]);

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
  const { due, fees, total, maximum, balance } = review.quote;
  return JSON.stringify([termsOf(review), due, fees, total, maximum, balance.most]);
};

const changed = (what: "amount" | "terms") => ({
  title: tb(`join.changed.${what}.title`),
  body: tb(`join.changed.${what}.body`),
  accepted: tb(`join.changed.${what}.accepted`),
});

/** `before`: what the buyer read last, or ticked. */
export function joinViewOf(review: Review, before: Review, now: number): JoinView {
  const { quote, plan } = review;
  const changedFrom = (amount: (one: PlaceQuote) => number, say = said) =>
    amount(before.quote) === amount(quote) ? null : say(amount(before.quote));
  const row = (id: AmountRow["id"], label: string | Said, amount: (one: PlaceQuote) => number): AmountRow => ({
    id,
    label: typeof label === "string" ? { text: label, spoken: label } : label,
    amount: short(amount(quote)),
    was: changedFrom(amount, short),
  });
  const accept = (amount: (francs: number) => string) => {
    const most = amount(quote.maximum);
    return quote.fees > 0
      ? tb("join.acceptFees", { amount: most, fees: amount(quote.fees) })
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
    total: said(quote.total),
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
          row("most", tb("plan.most"), (one) => one.maximum),
          row("left", tb("join.leftMost"), (one) => one.balance.most),
        ]
      : [],
    rest: deposit ? tb("join.price.final.rest") : null,
    assured: assuredOf(quote, plan.minimum),
    shop: tb("daily.place", { shop: quote.shop.name, zone: quote.shop.zone }),
    address: quote.outside
      ? [quote.address, ...(quote.landmark === null ? [] : [tb("reserve.landmark", { landmark: quote.landmark })])]
      : [],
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
      agreedOf(before) === agreedOf(review) ? null : changed(termsOf(before) === termsOf(review) ? "amount" : "terms"),
    accept: {
      text: accept(formatAmount),
      spoken: [
        `${accept(spokenAmount)} ${tb("join.conditions")}`,
        ...(mostWas ? [tb("join.was", { amount: mostWas.spoken })] : []),
      ].join(" "),
    },
    mostWas,
    collect: quote.outside ? tb("reserve.acceptZone", { zone: quote.shop.zone }) : null,
    pay: payOf(quote),
  };
}

/** « Payer mon acompte », as the founder's mockup has it, its amount large on the page and by ear; with fees, a deposit
 * isn't all that's taken, so the button says how much (T38, T48). */
function payOf({ kind, fees, total }: PlaceQuote): Said {
  const words = (amount: string) => tb("join.pay", { amount });
  return kind === "deposit" && fees === 0
    ? { text: tb("join.payDeposit"), spoken: `${tb("join.payDeposit")}, ${spokenAmount(total)}` }
    : { text: words(formatAmount(total)), spoken: words(spokenAmount(total)) };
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
