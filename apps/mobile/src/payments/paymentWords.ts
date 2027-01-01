// A buyer's payments in their words (tu), as handoff 7 draws B28 and Accueil's card, its differences in
// docs/design/handoff-7/check.md (Stage 4, slice 2; docs/plans/stage-4-app-payments.md). The screens only draw what
// these give.
// - The title is where the money is now. A payment being checked says so, whatever else is known of it (T33). A
//   confirmed one with money to give back is titled by its refund, the least settled first (T41): « en cours » only
//   once the partner has it, « remboursés » only once it says so (T34).
// - What was paid, what comes back and what's left to pay are three lines, never one sum; the fees are a fourth (T38).
import { formatAmount, formatConfirmedAt, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import {
  isBeingChecked,
  type MyPayment,
  type PaymentLine,
  type RefundReason,
  type RefundState,
  type TheirPayment,
  type TheirRefund,
  type Unsettled,
} from "../api/payments.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { entryLine } from "../requests/termWords.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";

const amounts = (francs: number, say = (amount: string) => amount): Said => ({
  text: say(formatAmount(francs)),
  spoken: say(spokenAmount(francs)),
});
/** « Remboursement en cours · 3 000 F CFA », by its own state's words and no other's (T34, T41). */
export const refundLineOf = ({ state, amount }: NonNullable<PaymentLine["refund"]>): Said =>
  amounts(amount, (said) => tb("payments.refund.line", { state: tb(`payments.refund.${state}.title`), amount: said }));
/** « Simulation » is said once over a list's cards when the simulated partner's money is in each of them; else in each
 * card that has it, so it never stands over real money (T44). */
export const allSimulated = (cards: readonly { simulated: boolean }[]) =>
  cards.length > 0 && cards.every((card) => card.simulated);
const placeOf = ({ shop, zone }: MyPayment) => tb("daily.place", { shop, zone });
const kindOf = ({ kind }: MyPayment) => tb(`payments.kinds.${kind}`);
/** « Taille M · 2 pièces »: every amount said of it is for all of them. */
const detailOf = ({ entry, quantity }: MyPayment) =>
  [entryLine(entry), quantity > 1 ? tb("payments.pieces.count", { count: quantity }) : ""].filter(Boolean).join(" · ");

/** « Prix final », or « Prix final pour 2 pièces »: the sum of a buyer who took several (src/plans/planWords.ts,
 * src/requests/pickupWords.ts). */
export const finalFor = (quantity: number) =>
  quantity > 1 ? tb("payments.pieces.price.final", { count: quantity }) : tb("plan.price.final");

/** What became of the payment itself. */
function stateOf(one: MyPayment): string {
  if (isBeingChecked(one)) return tb("payments.states.checking");
  if (one.state === "failed") return tb("payments.states.failed");
  if (one.state === "reversed") return tb("payments.states.reversed");
  return tb(one.hasPlace ? `payments.states.${one.kind}` : "payments.states.noPlace");
}

export type PaymentLineView = {
  id: string;
  title: string;
  /** What tells the product from another of the same name, and how many when it's several; empty for most. */
  detail: string;
  shop: string;
  /** « Acompte · 3 000 F CFA · aujourd’hui ». */
  paid: Said;
  /** « Remboursement en cours · 5 000 F CFA ». */
  state: Said;
  /** Mon Bro is checking something: the line stands out (F02). */
  stands: boolean;
};

/** `now`: the server's time of the answer. */
export function paymentLineOf(one: PaymentLine, now: string): PaymentLineView {
  const refund = one.state === "confirmed" ? one.refund : null;
  const day = formatConfirmedAt(one.startedAt, { now, start: false }).replace(/^le /u, "").split(" à ")[0];
  return {
    id: one.id,
    title: one.entry.title,
    detail: detailOf(one),
    shop: placeOf(one),
    paid: {
      text: tb("payments.paidOn", { kind: kindOf(one), amount: formatAmount(one.amount), day: day ?? "" }),
      spoken: tb("payments.paidOn", {
        kind: kindOf(one),
        amount: spokenAmount(one.amount),
        day: formatFullDateTime(one.startedAt),
      }),
    },
    state: refund ? refundLineOf(refund) : { text: stateOf(one), spoken: stateOf(one) },
    stands: isBeingChecked(one) || refund?.state === "to_verify",
  };
}

/** Accueil's card: the payment being checked, or, without a connection, what the phone keeps of it. */
export type PaymentCardView = {
  id: string;
  simulated: boolean;
  /** « Acompte · 3 000 F CFA », or « Référence · P7QM-4TXD ». */
  line: Said;
};
export const paymentCardOf = (one: MyPayment): PaymentCardView => ({
  id: one.id,
  simulated: one.simulated,
  line: amounts(one.amount, (amount) => tb("payments.paid", { kind: kindOf(one), amount })),
});
export const keptCardOf = ({ id, simulated, reference }: Unsettled): PaymentCardView => {
  const say = (amount: string) => tb("payments.paid", { kind: tb("payments.reference"), amount });
  return {
    id,
    simulated,
    line: { text: say(shownReference(reference)), spoken: say(spokenReference(reference)) },
  };
};

export type PaymentRow = { label: string; value: string; spoken: string; testID: string };
export type PaymentView = {
  id: string;
  simulated: boolean;
  /** A refund under way or confirmed; the words carry it, the icon helps. */
  icon: "clock" | "check" | null;
  title: string;
  /** « 3 000 F CFA », « 5 000 F CFA remboursés ». */
  amount: Said;
  /** When a refund was confirmed. */
  when: Said | null;
  body: string | null;
  sums: PaymentRow[];
  /** Why money goes back, when the body says something else. */
  reason: string | null;
  /** Another refund has its line in the sums: said beside the refund it explains, above them, never under the other's. */
  reasonFirst: boolean;
  product: string;
  detail: string;
  shop: string;
  /** « Acompte », when nothing above says it. */
  kind: string | null;
  startedAt: Said;
  facts: PaymentRow[];
};

const LEAST_SETTLED: readonly RefundState[] = ["to_verify", "due", "in_progress", "confirmed"];
/** The refund that most needs following: the least settled, the latest of them. */
function leadOf(refunds: readonly TheirRefund[]): TheirRefund | null {
  for (const state of LEAST_SETTLED) {
    const one = refunds.filter((refund) => refund.state === state).at(-1);
    if (one) return one;
  }
  return null;
}

/** Why it goes back; null for a debit nobody asked for, which no buyer reads (the contract's). */
const reasonOf = (reason: RefundReason) => (reason === "not_asked" ? null : tb(`payments.reasons.${reason}`));

const row = (testID: string, label: string, francs: number): PaymentRow => {
  const { text, spoken } = amounts(francs);
  return { label, value: text, spoken, testID };
};

const momentOf = (at: string, now: string): Said => ({
  text: formatConfirmedAt(at, { now, start: true }),
  spoken: formatFullDateTime(at),
});

function refundBody(lead: TheirRefund): string | null {
  if (lead.state === "confirmed") return null;
  if (lead.state === "to_verify") return tb(lead.late ? "payments.refund.late" : "payments.refund.looking");
  return lead.waits ? tb("payments.refund.waits") : reasonOf(lead.reason);
}

function paymentBody(one: TheirPayment): string | null {
  if (isBeingChecked(one)) return tb(one.payUrl === null ? "payments.leave" : "payments.unopened");
  // Taken back after the plan's final price: the product may have been collected, so the plan's page alone says where the
  // buyer stands (T34, T36).
  const over = one.state === "reversed" && one.finalPrice !== null;
  return (one.state === "failed" || one.state === "reversed") && !over ? tb("payments.notIn") : null;
}

/** What a refund waits for, or why it goes back, where nothing else on the page says it (Mon reçu). Once confirmed, the
 * difference from the final price needs no reason any more. */
export const refundWhy = (one: TheirRefund): string | null =>
  refundBody(one) ?? (one.reason === "price_difference" ? null : reasonOf(one.reason));

/** `now`: the server's time of the answer, moved on since. */
export function paymentViewOf(one: TheirPayment, now: string): PaymentView {
  const lead = one.state === "confirmed" ? leadOf(one.refunds) : null;
  const body = lead ? refundBody(lead) : paymentBody(one);
  // The final price beside what was paid says the difference by itself (F06, F07).
  const why = lead && lead.reason !== "price_difference" ? reasonOf(lead.reason) : null;
  const others = one.refunds.filter((refund) => refund !== lead);
  return {
    id: one.id,
    simulated: one.simulated,
    icon: lead?.state === "in_progress" ? "clock" : lead?.state === "confirmed" ? "check" : null,
    title: lead ? tb(`payments.refund.${lead.state}.title`) : stateOf(one),
    amount: lead
      ? amounts(lead.amount, (amount) =>
          lead.state === "confirmed" ? tb("payments.refund.confirmed.amount", { amount }) : amount,
        )
      : amounts(one.amount),
    when: lead?.confirmedAt ? momentOf(lead.confirmedAt, now) : null,
    body,
    sums: [
      ...(lead ? [row("payment-paid", kindOf(one), one.amount)] : []),
      ...(one.fees > 0 ? [row("payment-fees", tb("payments.fees"), one.fees)] : []),
      ...(one.taken !== null && one.taken !== one.amount + one.fees
        ? [row("payment-taken", tb("payments.taken"), one.taken)]
        : []),
      ...(one.finalPrice === null ? [] : [row("payment-final", finalFor(one.quantity), one.finalPrice)]),
      ...(one.balance === null ? [] : [row("payment-balance", tb("payments.pickup"), one.balance)]),
      ...others.map((refund) =>
        row(`payment-refund-${refund.id}`, tb(`payments.refund.${refund.state}.title`), refund.amount),
      ),
    ],
    reason: why === body ? null : why,
    reasonFirst: others.length > 0,
    product: one.entry.title,
    detail: detailOf(one),
    shop: placeOf(one),
    kind: lead || (one.state === "confirmed" && one.hasPlace) ? null : kindOf(one),
    startedAt: momentOf(one.startedAt, now),
    facts: [
      ...(one.network === null
        ? []
        : [{ label: tb("payments.means"), value: one.network, spoken: one.network, testID: "payment-means" }]),
      referenceRow(one.reference),
    ],
  };
}

export const referenceRow = (reference: string): PaymentRow => ({
  label: tb("payments.reference"),
  value: shownReference(reference),
  spoken: spokenReference(reference),
  testID: "payment-reference",
});
