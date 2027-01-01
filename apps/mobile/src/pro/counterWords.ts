// The counter's words (slice 8b; docs/plans/stage-2-app-counter.md), for the branch's staff (vous):
// a purchase's card (a plan's own list, and the one Ventes' search finds) and M17's handover (F21, F33 to F36). Times are the
// branch's, from the server's clock (T1, T4): a purchase ready past its deadline has ended and leaves
// the list at that instant, unless a case holds it. The code the buyer presents is never in these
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
import type { SaleCardView } from "../screens/SaleCard.tsx";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { cardLine, conditionWord } from "./productWords.ts";

/** A line as a screen shows it and as a screen reader hears it. */
export type Said = { text: string; spoken: string };

/** Where a purchase stands as of now: ready (not held, before its deadline, or after it for a plan's), held by a case,
 * handed over, or ended (cancelled, or past its deadline unheld). */
export type BoardState = "ready" | "collected" | "held" | "ended";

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

/** « 14 000 F CFA à encaisser », what a card says of the money at the counter. */
export const dueSaid = (amount: number): Said =>
  amount === 0
    ? { text: tp("sales.nothingDue"), spoken: tp("sales.nothingDue") }
    : {
        text: tp("sales.due", { amount: formatAmount(amount) }),
        spoken: tp("sales.due", { amount: spokenAmount(amount) }),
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

/** The same after the product's title: « Polo en coton · Taille M · coton · Neuf · quantité 1 » (an order's card). */
const titled = (purchase: Pick<CounterPurchase, "id" | "title" | "attributes" | "condition" | "quantity">) =>
  tp("counter.receipt.line", {
    title: purchase.title,
    details: detailsOf(purchase),
    count: countText(purchase.quantity),
  });

/** « Retrait avant le 12 décembre à 18 h », or « Dernier jour passé le … » for a plan's, which waits all the same. */
export function deadlineSaid(purchase: Dated, now: number): Said {
  const words = isLate(purchase, now) ? "counter.late" : "reservations.deadline";
  return {
    text: tp(words, { date: at(purchase.deadline, now) }),
    spoken: tp(words, { date: formatFullDateTime(purchase.deadline) }),
  };
}

/** A purchase's card, wherever it stands: a plan's own, or the one a full number finds beyond the list kept. */
export function purchaseCardOf(purchase: ShopPurchase, now: number): SaleCardView {
  const state = boardStateAt(purchase, now);
  const reference = referenceLine(purchase.reference);
  const line = productLine(purchase);
  const open = state === "ready" || state === "held";
  const amount = state === "ready" ? dueSaid(purchase.amountDue) : null;
  const time: Said | null =
    state === "ready"
      ? deadlineSaid(purchase, now)
      : state === "collected" && purchase.handedOverAt
        ? {
            text: tp("counter.handedOver", { date: at(purchase.handedOverAt, now) }),
            spoken: tp("counter.handedOver", { date: formatFullDateTime(purchase.handedOverAt) }),
          }
        : null;
  const held = state === "held" ? tp("sales.held") : null;
  // The server says `cancelled` of every one that ended without a handover, whether its buyer cancelled it, its time passed
  // or a case closed it: only that it's over is known here (T48).
  const over = purchase.state === "ready" ? "expired" : purchase.state === "cancelled" ? "over" : purchase.state;
  const status = open ? null : tp(`reservations.badges.${over}`);
  return {
    id: purchase.id,
    simulated: open && (purchase.plan?.simulated ?? false),
    photo: purchase.image ?? null,
    title: purchase.title,
    line,
    reference,
    status,
    amount,
    time,
    held,
    problem: null,
    opens: tp(state === "collected" ? "counter.openReceipt" : "reservations.open"),
    spoken: asOne([
      tp("reservations.cardSpoken", {
        title: purchase.title,
        state: held ?? status ?? tp("reservations.badges.reserved"),
      }),
      line,
      reference.spoken,
      amount?.spoken,
      time?.spoken,
    ]),
  };
}

/** What's left to hand over of a plan, as of now, in the server's order: those nobody came for after those still
 * expected, then what a case holds. */
export function planCardsOf(items: readonly ShopPurchase[], now: number): SaleCardView[] {
  const standing = (state: BoardState) => items.filter((one) => boardStateAt(one, now) === state);
  const ready = standing("ready");
  return [
    ...ready.filter((one) => !isLate(one, now)),
    ...ready.filter((one) => isLate(one, now)),
    ...standing("held"),
  ].map((one) => purchaseCardOf(one, now));
}

/** M17 / Acquittement (F21): what the cashier checks before the code. */
export type HandoverView = {
  /** Its money is the simulated partner's: said once on its page (T44). */
  simulated: boolean;
  /** What's handed over: its name, « R3K8-4TXD · Taille M · coton · Neuf · quantité 1 ». */
  title: string;
  line: Said;
  /** « À encaisser ». */
  due: AmountView;
  /** « 3 000 F CFA déjà payés en ligne, sur 14 000 F CFA »: a plan's sale; null for a reservation, all paid here. */
  paid: Said | null;
  /** Its last day has passed: it can still be handed over (FQ135). */
  late: string | null;
  /** Money to collect: the shop's receipt number goes with the handover (the contract asks it). */
  needsReceipt: boolean;
  /** The acknowledgement, unticked at first: « J’ai encaissé 2 500 F CFA et je remets le produit au
   * client. » */
  ack: { text: string; spoken: string };
};

const finalOf = ({ plan, quantity }: Pick<CounterPurchase, "plan" | "quantity">) =>
  plan
    ? amountRow(
        quantity > 1 ? tp("plans.own.several.price.final", { count: quantity }) : tp("plans.own.price.final"),
        plan.finalPrice,
      )
    : null;
/** Nothing is paid online for a reservation (spec §14). */
const onlineOf = (plan: PlanSale | undefined) => amountRow(tp("counter.handover.paidOnline"), plan?.paidOnline ?? 0);

export function handoverOf(purchase: CounterPurchase, now: number): HandoverView {
  const line = (reference: string) => `${reference} · ${productLine(purchase)}`;
  const { plan, quantity } = purchase;
  const paid = (amount: (value: number) => string) =>
    plan
      ? tp(quantity > 1 ? "counter.handover.paidMany" : "counter.handover.paid", {
          paid: amount(plan.paidOnline),
          total: amount(plan.finalPrice),
          count: quantity,
        })
      : "";
  return {
    simulated: plan?.simulated ?? false,
    title: purchase.title,
    line: { text: line(shownReference(purchase.reference)), spoken: line(spokenReference(purchase.reference)) },
    due: amountRow(tp("counter.handover.collect"), purchase.amountDue),
    paid: plan ? { text: paid(formatAmount), spoken: paid(spokenAmount) } : null,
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
    final: finalOf(purchase),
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
