// « Vérifier et payer » in the buyer's words (tu), as handoff 8's F05 draws B17 (Stage 6, slice 3; ux §11; spec §11;
// docs/plans/stage-6-app-pay.md). The screen only draws what these give.
// - Three amounts, each with its name: what is paid now, what is left at the counter now, and the most it can be
//   (T28, T39). Fees have a line of their own (T38). None is worked out here.
// - The box names the maximum, and is never ticked for the buyer (T33). What changed since they read it is shown
//   beside what it was, and is ticked again.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { PlaceQuote, Review } from "../api/joining.ts";
import type { TheirPlan } from "../api/plans.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { entryLine } from "../requests/termWords.ts";
import { pickupSaid } from "./planWords.ts";

export type AmountRow = {
  id: "due" | "fees" | "now" | "most";
  label: string;
  amount: Said;
  /** What it was when the buyer last agreed; null when it hasn't changed. */
  was: Said | null;
};

export type JoinView = {
  simulated: boolean;
  entry: BuyerEntry;
  exact: string;
  /** What the partner asks for now, « Acompte » or « Paiement intégral »; its parts when there are fees. */
  total: Said;
  /** What it was when the buyer last agreed; null when it hasn't changed. So is `mostWas`. */
  totalWas: Said | null;
  kind: string;
  parts: AmountRow[];
  /** « À payer au retrait », now and at the maximum; none when it's all paid online. */
  left: AmountRow[];
  /** What a full payment gives back, « Rien à payer au retrait »; null for a deposit. */
  paidUp: string | null;
  shop: string;
  /** Its address, when it's outside the buyer's zones (T18). */
  address: string[];
  dates: Said;
  networks: { id: string; name: string }[];
  /** Until when the buyer may leave, then what too few buyers do. */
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

/** What the page says from the plan, as one text: with others, the terms aren't the ones quoted. */
export const factsOf = ({ entry, minimum }: TheirPlan) => JSON.stringify([entry.title, entryLine(entry), minimum]);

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
  ]);

/** What the buyer agrees to, as one text: ticked for what this page says, the box isn't for anything else (T33). */
export const agreedOf = (review: Review) => {
  const { due, fees, total, maximum, balance } = review.quote;
  return JSON.stringify([termsOf(review), due, fees, total, maximum, balance]);
};

const changed = (what: "amount" | "terms") => ({
  title: tb(`join.changed.${what}.title`),
  body: tb(`join.changed.${what}.body`),
  accepted: tb(`join.changed.${what}.accepted`),
});

/** `before`: what the buyer read last, or ticked. */
export function joinViewOf(review: Review, before: Review, now: number): JoinView {
  const { quote, plan } = review;
  const changedFrom = (amount: (one: PlaceQuote) => number) =>
    amount(before.quote) === amount(quote) ? null : said(amount(before.quote));
  const row = (id: AmountRow["id"], label: string, amount: (one: PlaceQuote) => number): AmountRow => ({
    id,
    label,
    amount: said(amount(quote)),
    was: changedFrom(amount),
  });
  const kind = tb(`payments.kinds.${quote.kind}`);
  const accept = (amount: (francs: number) => string) => {
    const most = amount(quote.maximum);
    return quote.fees > 0
      ? tb("join.acceptFees", { amount: most, fees: amount(quote.fees) })
      : tb("join.accept", { amount: most });
  };
  const mostWas = changedFrom((one) => one.maximum);
  const canLeave = now < Date.parse(quote.cancelBefore);
  const leave = (when: string) => tb(canLeave ? "join.cancel" : "join.noCancel", { when });
  const few =
    plan.minimum > 1 ? tb(quote.fees > 0 ? "join.minimumFees" : "join.minimum", { count: plan.minimum }) : null;
  return {
    simulated: quote.simulated,
    entry: plan.entry,
    exact: entryLine(plan.entry),
    total: said(quote.total),
    totalWas: changedFrom((one) => one.total),
    kind,
    parts: quote.fees > 0 ? [row("due", kind, (one) => one.due), row("fees", tb("join.fees"), (one) => one.fees)] : [],
    left:
      quote.kind === "full"
        ? []
        : [
            row("now", tb("join.leftNow"), (one) => one.balance.now),
            row("most", tb("join.leftMost"), (one) => one.balance.most),
          ],
    paidUp: quote.kind === "full" ? `${tb("join.nothingLeft")} ${tb("plan.difference")}` : null,
    shop: tb("daily.place", { shop: quote.shop.name, zone: quote.shop.zone }),
    address: quote.outside
      ? [quote.address, ...(quote.landmark === null ? [] : [tb("reserve.landmark", { landmark: quote.landmark })])]
      : [],
    dates: pickupSaid(quote, now),
    networks: quote.networks,
    rules: [
      {
        text: leave(formatDateTime(quote.cancelBefore, { now: new Date(now).toISOString() })),
        spoken: leave(formatFullDateTime(quote.cancelBefore)),
      },
      ...(few ? [{ text: few, spoken: few }] : []),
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
    pay: {
      text: tb("join.pay", { amount: formatAmount(quote.total) }),
      spoken: tb("join.pay", { amount: spokenAmount(quote.total) }),
    },
  };
}
