// « Ma réservation »'s words (B22 and B23 as one page; docs/plans/simple-reservation.md), in the buyer's
// words (tu): what a reservation shows by its state as of now, by the server's clock (T1). To collect:
// the amount, the shop, the deadline, then the code's card with its check (spec §14; T13, FQ50). Read
// from the phone's copy, or offline: the same with its code masked. Reserved past its deadline it reads
// expired at once, unless a case holds it or a plan made it. Ended or held: one status saying what happened. The code's
// own words (the check, the digits heard one by one) are here too; the screens only draw what these
// give.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import { stateNow } from "../api/intents.ts";
import type { TheirRefund } from "../api/payments.ts";
import type { OfPlan, OwnReservation, TheirReservation } from "../api/reservations.ts";
import type { IntentBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { finalFor, refundLineOf } from "../payments/paymentWords.ts";
import { place, type Said } from "./matchWords.ts";
import {
  badgeOf,
  deadlineOf,
  dueOf,
  isLate,
  pickupLines,
  productOf,
  referenceLine,
  resumeValidOf,
  stateAt,
  type ProductView,
} from "./reservationWords.ts";

/** What the page shows, by the reservation's state as of now: to collect, held by a case, or ended. */
export type ReservationKind = "ready" | "expired" | "collected" | "held" | "cancelled" | "resolved";

/** What happened to a reservation that can't simply be collected: one title, what follows, when. */
export type ReservationStatus = {
  icon: "clock" | "check" | "warning" | "info";
  /** Handed over, or held by a case; the others stay on the neutral edge, as F39 and F41 draw them. */
  edge?: "confirmed" | "warn";
  title: string;
  body: string | null;
  line: Said | null;
};

/** What comes back of a payment, as its refund stands. */
export type Refund = Pick<TheirRefund, "state" | "amount">;

/** The request a reservation released, as « Ta recherche peut reprendre » names it. */
export type Released = { state: IntentBody["state"]; expiresAt: string; title: string };

export type ReservationView = {
  kind: ReservationKind;
  /** « À retirer »; otherwise its status says what it is. */
  badge: string | null;
  status: ReservationStatus | null;
  product: ProductView;
  pay: Said | null;
  /** With one a plan made (Stage 6): « Prix final », and « Acompte payé » when that isn't all of it (T39). The
   * phone's copy holds none (T14). */
  parts: readonly { label: string; amount: Said; testID: string }[];
  pickup: {
    title: string;
    address: string;
    landmark: string | null;
    before: string | null;
    hours: readonly string[];
  } | null;
  /** None while a case holds it: the deadline waits for the case's decision (spec §14, §17). */
  deadline: Said | null;
  /** The branch was suspended since, and it can still be collected (FQ46): what to know then. */
  suspended: string | null;
  /** The code's card with its check (« offer »), or masked, the reservation not read now (« masked »). */
  code: "offer" | "masked" | null;
  /** The amount the check names (« J’ai vérifié le produit et le montant de 125 000 F CFA. »), or the product alone when
   * there's nothing left to pay. */
  check: Said | null;
  /** What to do with the code at the counter. */
  howTo: string;
  reference: Said;
  /** « Ta recherche peut reprendre »: the request it released, still valid (spec §4, §14). */
  resume: { title: string; valid: Said } | null;
  /** « Voir mon reçu » (B24), for one collected and read with its purchase. */
  toReceipt: boolean;
  /** « Voir mon paiement »: one a plan made that ended without a handover, where its money is. */
  toPayment: boolean;
};

const saidAt = (key: "pickup.collectedOn" | "reserve.endedAt", iso: string, now: number): Said => ({
  text: tb(key, { date: formatDateTime(iso, { now: new Date(now).toISOString() }) }),
  spoken: tb(key, { date: formatFullDateTime(iso) }),
});

const isFull = (reservation: TheirReservation | OwnReservation): reservation is TheirReservation =>
  "product" in reservation;

/** « J’ai vérifié le produit et le montant de 125 000 F CFA. », heard with the amount in words; with nothing left to pay,
 * the product alone: no money is asked for at the counter. */
export const checkOf = (amount: number): Said =>
  amount === 0
    ? { text: tb("pickup.checkNothing"), spoken: tb("pickup.checkNothing") }
    : {
        text: tb("pickup.check", { amount: formatAmount(amount) }),
        spoken: tb("pickup.check", { amount: spokenAmount(amount) }),
      };

/** What the page is, as of now: a reservation to collect is ready, or held by a case; otherwise its
 * state. */
export function kindOf(
  reservation: Pick<TheirReservation, "state" | "deadline" | "onHold"> & { plan?: object },
  now: number,
): ReservationKind {
  const state = stateAt(reservation, now);
  if (state === "reserved") return reservation.onHold ? "held" : "ready";
  return state;
}

/** The two sums are for every piece the buyer took. */
const partsOf = ({ finalPrice, paidOnline }: OfPlan, quantity: number) => [
  { label: finalFor(quantity), amount: amountOf(finalPrice), testID: "reservation-final" },
  // All of it paid, 0 F CFA left to pay says so.
  ...(paidOnline < finalPrice
    ? [{ label: tb("plan.participation.depositPaid"), amount: amountOf(paidOnline), testID: "reservation-paid" }]
    : []),
];
const amountOf = (amount: number): Said => ({ text: formatAmount(amount), spoken: spokenAmount(amount) });

/** One a plan made, ended without a handover: why, and its refund by its own state's words, once its payment is read
 * (T34, T41). Nothing is said to be lost (T43). */
function planEnded(ended: OfPlan["ended"], refund: Refund | null): ReservationStatus {
  const title = {
    not_supplied: tb("payments.reasons.not_supplied"),
    dispute: tb("payments.reasons.dispute"),
    payment_taken_back: tb("pickup.takenBack"),
    other: tb("pickup.over"),
  }[ended ?? "other"];
  return { icon: "info", title, body: null, line: refund && refundLineOf(refund) };
}

/** What happened, by its state: none while it can be collected in time. */
function statusOf(
  reservation: TheirReservation | OwnReservation,
  kind: ReservationKind,
  now: number,
  handedOverAt: string | null,
  refund: Refund | null,
  old: boolean,
): ReservationStatus | null {
  if (reservation.plan && kind !== "ready" && kind !== "held" && kind !== "collected")
    return planEnded("ended" in reservation.plan ? reservation.plan.ended : null, refund);
  switch (kind) {
    case "ready":
      // A plan's last day has passed: it can still be handed over, and nothing is decided of its money (FQ135), as far
      // as an answer of now says.
      return isLate(reservation, now)
        ? {
            icon: "clock",
            edge: "warn",
            title: tb("reserve.expiredTitle"),
            body: old ? null : tb("pickup.lateBody"),
            line: null,
          }
        : null;
    case "held":
      // The counter can't hand it over until the case is decided (spec §14, §17).
      return { icon: "warning", edge: "warn", title: tb("pickup.heldTitle"), body: tb("pickup.heldBody"), line: null };
    case "expired":
      return {
        icon: "clock",
        title: tb("reserve.expiredTitle"),
        body: tb("reserve.expiredReleased"),
        line: saidAt("reserve.endedAt", reservation.deadline, now),
      };
    case "cancelled":
      return { icon: "info", title: tb("reserve.cancelledTitle"), body: tb("reserve.cancelledReleased"), line: null };
    case "collected":
      return {
        icon: "check",
        edge: "confirmed",
        title: tb("pickup.collectedTitle"),
        body: null,
        line: handedOverAt ? saidAt("pickup.collectedOn", handedOverAt, now) : null,
      };
    case "resolved":
      return { icon: "info", title: tb("reserve.resolvedBody"), body: null, line: null };
  }
}

/**
 * « Ma réservation » as of now. `masked`: it can't be read now (offline, or its read failed), so it shows
 * as last read, in this session or by Mes réservations, and gives no code. `handedOverAt`: when a
 * collected one was handed over, once read. `request`: the request it released, once read. `payment`: a
 * plan's, once read, and what comes back of it. `old`: read a while ago, and not since.
 */
export function reservationViewOf(
  reservation: TheirReservation | OwnReservation,
  now: number,
  options: {
    masked?: boolean;
    old?: boolean;
    handedOverAt?: string | null;
    request?: Released | null;
    refund?: Refund | null;
  } = {},
): ReservationView {
  const kind = kindOf(reservation, now);
  const live = kind === "ready" || kind === "held";
  const pickup = live && isFull(reservation) ? { title: place(reservation), ...pickupLines(reservation.pickup) } : null;
  const request = options.request ?? null;
  return {
    kind,
    badge: kind === "ready" ? badgeOf("reserved") : null,
    status: statusOf(
      reservation,
      kind,
      now,
      options.handedOverAt ?? null,
      options.refund ?? null,
      options.old ?? false,
    ),
    // The shop is named once: in its card, or beside the product when the page has no card.
    product: productOf(
      isFull(reservation)
        ? {
            branch: reservation.branch,
            variant: reservation.product.variant,
            condition: reservation.product.condition,
            quantity: reservation.quantity,
          }
        : {
            branch: reservation.branch,
            variant: { ...reservation.photo, title: reservation.title },
            condition: reservation.condition,
            quantity: reservation.quantity,
          },
      pickup === null,
    ),
    pay: live ? dueOf(reservation.amountDue) : null,
    parts: live && isFull(reservation) && reservation.plan ? partsOf(reservation.plan, reservation.quantity) : [],
    pickup,
    deadline: kind === "ready" && !isLate(reservation, now) ? deadlineOf(reservation.deadline, now) : null,
    suspended:
      kind === "ready" && isFull(reservation) && reservation.standing === "suspended"
        ? tb(reservation.plan ? "pickup.suspendedBody" : "reserve.suspendedBody")
        : null,
    code: kind === "ready" ? (options.masked ? "masked" : "offer") : null,
    check: kind === "ready" && !options.masked ? checkOf(reservation.amountDue) : null,
    howTo: tb(reservation.amountDue === 0 ? "pickup.howToNothing" : "pickup.howTo"),
    reference: referenceLine(reservation.reference),
    resume:
      (kind === "expired" || kind === "cancelled") &&
      request !== null &&
      stateNow(request, new Date(now).toISOString()) === "active"
        ? { title: request.title, valid: resumeValidOf(request.expiresAt, now) }
        : null,
    toReceipt: kind === "collected" && isFull(reservation),
    toPayment: !live && kind !== "collected" && isFull(reservation) && reservation.plan !== undefined,
  };
}

/** The six digits, each heard apart (« Ton code de retrait : 5, 8, 3, 1, 0, 4 »), so a screen reader
 * never reads them as a number. Only this page says it (T13). */
export const codeSpoken = (code: string) => tb("pickup.codeSpoken", { digits: code.split("").join(", ") });

/** « Dernière actualisation · 3 décembre à 10:55 », heard with the full date (T4). */
export const refreshedOf = (at: string): Said => ({
  text: tb("home.lastRefresh", { when: formatDateTime(at, { now: at }) }),
  spoken: tb("home.lastRefresh", { when: formatFullDateTime(at) }),
});
