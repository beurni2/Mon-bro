// The counter's words (slice 8b; docs/plans/stage-2-app-counter.md), for the branch's staff (vous):
// M16's board (F30 to F32), M17's handover (F21, F33 to F36) and the counter's search. Times are the
// branch's, from the server's clock (T1, T4): a purchase ready past its deadline has ended and leaves
// the board at that instant, unless a case holds it. The code the buyer presents is never in these
// words (T13), and a refused code reads the same whatever the cause (T25). The screens only draw what
// these give.
// One a Plan d'offre made (Stage 6, slice 9; ux §16; docs/plans/stage-6-app-counter.md) has its buyer's money in it
// already: no deadline ends it (T43, FQ135), what was paid online is beside what's left to collect, 0 F CFA included,
// and what goes back is said as a sum that returns, never as a refund done (T34).
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { CounterPurchase, PlanSale, ShopPurchase } from "../api/purchases.ts";
import { tp } from "../copy/index.ts";
import { countText } from "../requests/terms.ts";
import { waitText } from "../screens/failures.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { cardLine, conditionWord } from "./productWords.ts";

/** A line as a screen shows it and as a screen reader hears it. */
export type Said = { text: string; spoken: string };

/** M16's filters, in F30's order: to hand over, handed over, held by a case. */
export type CounterFilter = "ready" | "collected" | "held";
export const COUNTER_FILTERS: readonly CounterFilter[] = ["ready", "collected", "held"];

/** Where a purchase sits on the board as of now: ready (not held, before its deadline, or after it for a plan's), held
 * by a case, handed over, or ended (cancelled, or past its deadline unheld: off the board, in M12). */
export type BoardState = CounterFilter | "ended";

type Placed = Pick<ShopPurchase, "state" | "onHold" | "deadline" | "plan">;
type Dated = Pick<ShopPurchase, "deadline" | "plan">;

/** A plan's own last day has passed, by the server's word or its clock since (T1). */
export const isLate = ({ plan, deadline }: Dated, now: number) =>
  plan !== undefined && (plan.late || Date.parse(deadline) <= now);

export function boardStateAt(purchase: Placed, now: number): BoardState {
  if (purchase.state === "collected") return "collected";
  if (purchase.state === "cancelled") return "ended";
  if (purchase.onHold) return "held";
  if (purchase.plan) return "ready";
  return Date.parse(purchase.deadline) <= now ? "ended" : "ready";
}

/** A card's parts heard as one, those it has. */
const asOne = (parts: readonly (string | null | undefined)[]) => parts.filter(Boolean).join(". ");

const at = (iso: string, now: number) => formatDateTime(iso, { now: new Date(now).toISOString() });

/** « Réservation R3K8-4TXD », said sign by sign. */
export const referenceLine = (reference: string): Said => ({
  text: tp("reservations.reference", { reference: shownReference(reference) }),
  spoken: tp("reservations.reference", { reference: spokenReference(reference) }),
});

/** An amount's row: its label, the amount, and both as heard. */
export type AmountView = { label: string; text: string; spoken: string };

const amountRow = (label: string, amount: number): AmountView => ({
  label,
  text: formatAmount(amount),
  spoken: tp("reservations.amountSpoken", { label, amount: spokenAmount(amount) }),
});

/** One card of M16's board. */
export type BoardCardView = {
  id: string;
  /** It says a sum, in the simulated partner's money (T44): said over the cards, or in this one. */
  simulated: boolean;
  filter: CounterFilter;
  /** À remettre, Remis: the state's badge above the title. Contestés: F32's sale card's badge. */
  badge: string;
  title: string;
  line: string;
  reference: Said;
  amount: AmountView | null;
  time: Said | null;
  /** Contestés: the case holds it, nothing is handed over until it's decided. */
  held: string | null;
  /** Contestés: F32's head card above the sale's, « Réservation R3K8-4TXD », « Hisense · quantité 1 »,
   * and what a screen reader hears for it; the sale's card then says its own words alone. */
  head: { line: string; spoken: string } | null;
  /** The link's words and what a screen reader hears for it. */
  open: { label: string; spoken: string };
  /** The card read as one; `spokenStateSaid` without its state, where the page's title says it. */
  spoken: string;
  spokenStateSaid: string;
};

/** What the variant's card names, then its condition: « Taille M · coton · Neuf », or « Neuf ». */
function detailsOf(purchase: Pick<CounterPurchase, "id" | "title" | "attributes" | "condition">) {
  const named = cardLine({ id: purchase.id, title: purchase.title, attributes: purchase.attributes });
  const condition = conditionWord(purchase.condition);
  return named ? tp("reservations.details", { attributes: named, condition }) : condition;
}

/** Part 6's F39: « Taille M · coton · Neuf · quantité 1 ». */
const productLine = (purchase: Pick<CounterPurchase, "id" | "title" | "attributes" | "condition" | "quantity">) =>
  tp("reservations.line", { details: detailsOf(purchase), count: countText(purchase.quantity) });

/** The same after the product's title: « Polo en coton · Taille M · coton · Neuf · quantité 1 » (a
 * contested sale's card, an order's card). */
const titled = (purchase: Pick<CounterPurchase, "id" | "title" | "attributes" | "condition" | "quantity">) =>
  tp("counter.receipt.line", {
    title: purchase.title,
    details: detailsOf(purchase),
    count: countText(purchase.quantity),
  });

/** « Échéance · 12 décembre à 18 h », or « Dernier jour passé · … » for a plan's, which waits all the same. */
export function deadlineSaid(purchase: Dated, now: number): Said {
  const words = isLate(purchase, now) ? (["counter.late", "counter.lateSpoken"] as const) : DEADLINE;
  return {
    text: tp(words[0], { date: at(purchase.deadline, now) }),
    spoken: tp(words[1], { date: formatFullDateTime(purchase.deadline) }),
  };
}
const DEADLINE = ["reservations.deadline", "reservations.deadlineSpoken"] as const;

export function boardCardOf(purchase: ShopPurchase, now: number): BoardCardView | null {
  const state = boardStateAt(purchase, now);
  if (state === "ended") return null;
  const reference = referenceLine(purchase.reference);
  const line = productLine(purchase);
  const badge = tp(`counter.badges.${state}`);
  const amount = state === "collected" ? null : amountRow(tp("reservations.due"), purchase.amountDue);
  const time: Said | null =
    state === "ready"
      ? deadlineSaid(purchase, now)
      : state === "collected" && purchase.handedOverAt
        ? {
            text: tp("counter.handedOver", { date: at(purchase.handedOverAt, now) }),
            spoken: tp("counter.handedOver", { date: formatFullDateTime(purchase.handedOverAt) }),
          }
        : null;
  const held = state === "held" ? tp("reservations.held") : null;
  const head =
    state === "held"
      ? {
          line: titled(purchase),
          spoken: tp("counter.headSpoken", { reference: reference.spoken, line: titled(purchase) }),
        }
      : null;
  const facts = [line, reference.spoken, amount?.spoken, time?.spoken];
  const open =
    state === "collected"
      ? {
          label: tp("counter.openReceipt"),
          spoken: tp("counter.openReceiptLabel", { reference: spokenReference(purchase.reference) }),
        }
      : {
          label: tp("reservations.open"),
          spoken: tp("reservations.openLabel", { reference: spokenReference(purchase.reference) }),
        };
  return {
    id: purchase.id,
    simulated: amount !== null && (purchase.plan?.simulated ?? false),
    filter: state,
    badge,
    title: purchase.title,
    line,
    reference,
    amount,
    time,
    held,
    head,
    open,
    spoken: head
      ? asOne([badge, amount?.spoken, held])
      : asOne([tp("reservations.cardSpoken", { title: purchase.title, state: badge }), ...facts]),
    spokenStateSaid: asOne([purchase.title, ...facts]),
  };
}

/** M16 as drawn as of now: its three filters, the cards the chosen one keeps in the server's order
 * (ready by the nearest deadline; the others the newest first), and the line when it keeps none. A plan's nobody came
 * for wait after those still expected, or they'd stand before the day's own for good. */
export function boardOf(items: readonly ShopPurchase[], now: number, filter: CounterFilter) {
  const cards = [...items.filter((one) => !isLate(one, now)), ...items.filter((one) => isLate(one, now))]
    .map((one) => boardCardOf(one, now))
    .filter((card): card is BoardCardView => card !== null && card.filter === filter);
  return {
    filters: COUNTER_FILTERS.map((one) => ({ filter: one, label: tp(`counter.filters.${one}`) })),
    cards,
    none: tp(`counter.none.${filter}`),
  };
}

/** M17 / Acquittement (F21): what the cashier checks before the code. */
export type HandoverView = {
  /** Its money is the simulated partner's: said once on its page (T44). */
  simulated: boolean;
  /** « Réservation R3K8-4TXD · Polo en coton · Taille M · coton · Neuf · quantité 1 » (F41, F43). */
  head: Said;
  due: AmountView;
  paidOnline: AmountView;
  /** « Prix final »: what a plan's piece is sold at, of which the two above are the parts; null for a reservation. */
  final: AmountView | null;
  /** Its last day has passed: it can still be handed over (FQ135). */
  late: string | null;
  /** Money to collect: the shop's receipt number goes with the handover (the contract asks it). */
  needsReceipt: boolean;
  /** The acknowledgement, unticked at first: « J’ai encaissé 2 500 F CFA et je remets le produit au
   * client. » */
  ack: { text: string; spoken: string };
};

const finalOf = (plan: PlanSale | undefined) => (plan ? amountRow(tp("plans.own.price.final"), plan.finalPrice) : null);
/** Nothing is paid online for a reservation (spec §14). */
const onlineOf = (plan: PlanSale | undefined) => amountRow(tp("counter.handover.paidOnline"), plan?.paidOnline ?? 0);

export function handoverOf(purchase: CounterPurchase, now: number): HandoverView {
  const head = (reference: string) =>
    tp("counter.handover.head", { reference, title: purchase.title, line: productLine(purchase) });
  return {
    simulated: purchase.plan?.simulated ?? false,
    head: { text: head(shownReference(purchase.reference)), spoken: head(spokenReference(purchase.reference)) },
    due: amountRow(tp("counter.handover.due"), purchase.amountDue),
    paidOnline: onlineOf(purchase.plan),
    final: finalOf(purchase.plan),
    late: isLate(purchase, now) ? tp("counter.handover.late") : null,
    needsReceipt: purchase.amountDue > 0,
    ack:
      purchase.amountDue === 0
        ? { text: tp("counter.handover.ackNothing"), spoken: tp("counter.handover.ackNothing") }
        : {
            text: tp("counter.handover.ack", { amount: formatAmount(purchase.amountDue) }),
            spoken: tp("counter.handover.ack", { amount: spokenAmount(purchase.amountDue) }),
          },
  };
}

/** The six digits as typed or pasted: anything but digits dropped (« 00 00 27 » is 000027), at most
 * six. */
export const codeOf = (typed: string) => typed.replace(/[^0-9]/g, "").slice(0, 6);

/** The shop's receipt number as sent: trimmed, at most the contract's 40 signs. */
export const RECEIPT_LENGTH = 40;
export const receiptNumberOf = (typed: string) => typed.trim().slice(0, RECEIPT_LENGTH);

/** F35's receipt: the shop's receipt number as its title (« Reçu A-3218 »), the reservation's reference
 * then its first row (part 6's F40), or the title when there's no number; the product; money at the
 * counter apart from money online; when, by which role, where (the branch on one line, F40). */
export type ReceiptView = {
  /** Its money is the simulated partner's: said once on its page (T44). */
  simulated: boolean;
  title: Said;
  line: string;
  rows: { label: string; value: string; spoken?: string; long?: "value"; testID: string }[];
  /** After an attempt that found it handed over: when and by which role, under « Aucune nouvelle
   * remise effectuée ». */
  meta: Said;
};

export function receiptOf(purchase: CounterPurchase, now: number): ReceiptView | null {
  const receipt = purchase.receipt;
  if (!receipt) return null;
  const role = purchase.handedOverBy ? tp(`roles.${purchase.handedOverBy}`) : null;
  const title = receipt.counterReceiptReference
    ? {
        text: tp("counter.receipt.number", { number: receipt.counterReceiptReference }),
        spoken: tp("counter.receipt.number", { number: receipt.counterReceiptReference }),
      }
    : referenceLine(purchase.reference);
  const handedOver = at(receipt.handedOverAt, now);
  return {
    simulated: purchase.plan?.simulated ?? false,
    title,
    line: tp("counter.receipt.line", {
      title: purchase.title,
      details: detailsOf(purchase),
      count: countText(purchase.quantity),
    }),
    rows: [
      ...(receipt.counterReceiptReference
        ? [
            {
              label: tp("counter.receipt.reservation"),
              value: shownReference(purchase.reference),
              spoken: spokenReference(purchase.reference),
              testID: "handover-receipt-reservation",
            },
          ]
        : []),
      {
        label: tp("counter.receipt.paidAtCounter"),
        value: formatAmount(receipt.paidAtCounter),
        testID: "handover-receipt-counter",
      },
      {
        label: tp("counter.receipt.paidOnline"),
        value: formatAmount(receipt.paidOnline),
        testID: "handover-receipt-online",
      },
      { label: tp("counter.receipt.handedOverAt"), value: handedOver, testID: "handover-receipt-at" },
      ...(role ? [{ label: tp("counter.receipt.by"), value: role, testID: "handover-receipt-by" }] : []),
      {
        label: tp("counter.receipt.branch"),
        value: tp("counter.receipt.branchName", { name: purchase.branch.name, zone: purchase.branch.zone }),
        long: "value",
        testID: "handover-receipt-branch",
      },
    ],
    meta: {
      text: role ? tp("counter.receipt.meta", { date: handedOver, role }) : handedOver,
      spoken: role
        ? tp("counter.receipt.meta", { date: formatFullDateTime(receipt.handedOverAt), role })
        : formatFullDateTime(receipt.handedOverAt),
    },
  };
}

/** F36's card: the order as last read, with what the counter collects beside what was paid online. */
export type OrderView = {
  /** Its money is the simulated partner's: said once on its page (T44). */
  simulated: boolean;
  reference: Said;
  line: string;
  due: AmountView;
  paidOnline: AmountView;
  final: AmountView | null;
};

export function orderOf(purchase: CounterPurchase): OrderView {
  return {
    simulated: purchase.plan?.simulated ?? false,
    reference: referenceLine(purchase.reference),
    line: titled(purchase),
    due: amountRow(tp("reservations.due"), purchase.amountDue),
    paidOnline: onlineOf(purchase.plan),
    final: finalOf(purchase.plan),
  };
}

/** A plan's sale that's over with nothing handed over: why, as far as this person may read it (T9). */
export type OverView = { simulated: boolean; reference: Said; line: string; why: Said };

export function overOf(purchase: CounterPurchase): OverView | null {
  const { plan } = purchase;
  if (purchase.state !== "cancelled" || !plan) return null;
  const why = (back: string) =>
    plan.ended === "not_supplied"
      ? tp("counter.over.notSupplied", { amount: back })
      : tp(`counter.over.${plan.ended === "dispute" ? "dispute" : plan.ended ? "takenBack" : "unsaid"}`);
  return {
    simulated: plan.simulated,
    reference: referenceLine(purchase.reference),
    line: titled(purchase),
    why: { text: why(formatAmount(plan.paidOnline)), spoken: why(spokenAmount(plan.paidOnline)) },
  };
}

/** « Je ne peux pas fournir ce produit » (F12): what goes back, said before it's asked. */
export type CannotView = { simulated: boolean; reference: Said; line: string; back: Said };

export function cannotOf(purchase: CounterPurchase): CannotView | null {
  const { plan } = purchase;
  if (purchase.state !== "ready" || !plan) return null;
  return {
    simulated: plan.simulated,
    reference: referenceLine(purchase.reference),
    line: titled(purchase),
    back: {
      text: tp("counter.cannot.back", { amount: formatAmount(plan.paidOnline) }),
      spoken: tp("counter.cannot.back", { amount: spokenAmount(plan.paidOnline) }),
    },
  };
}

/** F36's « Dernier essai · 2 décembre à 14 h 10 », by the server's time moved on (T1). */
export const lastTryOf = (when: number): Said => ({
  text: tp("counter.unconfirmed.last", { date: at(new Date(when).toISOString(), when) }),
  spoken: tp("counter.unconfirmed.last", { date: formatFullDateTime(new Date(when).toISOString()) }),
});

/** Too many tries for this handover: the wait, or later. */
export const tooManyOf = (wait: number | null) =>
  wait === null
    ? tp("counter.handover.rateLimitedLater")
    : tp("counter.handover.rateLimited", { time: waitText(wait) });
