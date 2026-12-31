// The words of Ventes' list and of one reservation released (M12, M16; ADR-108; docs/plans/stage-6-app-pro-sales.md), for
// the branch's staff (vous). One list in two views: what's to hand over, then what's over. Times are the branch's, from the
// server's clock (T1, T4): a reservation still reserved past its deadline has lapsed and its units are free, unless a case
// holds it. A shop never ends a buyer's reservation (FQ45): nothing here offers to. The state as of now is the buyer's rule
// (src/requests/reservationWords.ts `stateAt`). The screens only draw what these give.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type { ReservationState, ShopReservation } from "../api/reservations.ts";
import { tp } from "../copy/index.ts";
import { stateAt } from "../requests/reservationWords.ts";
import { countText } from "../requests/terms.ts";
import type { SaleCardView } from "../screens/SaleCard.tsx";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { deadlineSaid, dueSaid, isLate } from "./counterWords.ts";
import { cardLine, conditionWord } from "./productWords.ts";

/** A line as a screen shows it and as a screen reader hears it. */
export type Said = { text: string; spoken: string };

/** Ventes' two views: to hand over, and over (handed over, expired, cancelled, closed by a case). */
export type SalesView = "ready" | "done";
export const SALES_VIEWS: readonly SalesView[] = ["ready", "done"];

const at = (iso: string, now: number) => formatDateTime(iso, { now: new Date(now).toISOString() });

/** Those still to hand over as of now, in the order the counter needs them: by the nearest deadline (the server's order),
 * then a plan's nobody came for (FQ135), then what a case holds, which can't be handed over. */
export function toHandOver(items: readonly ShopReservation[], now: number): ShopReservation[] {
  const rank = (one: ShopReservation) => (one.onHold ? 2 : isLate(one, now) ? 1 : 0);
  // Sorting keeps the server's order inside each rank.
  return items.filter((one) => stateAt(one, now) === "reserved").sort((a, b) => rank(a) - rank(b));
}

/** Ventes as of now. The number beside « À remettre » is of those that can be handed over, as Accueil counts them. */
export function salesOf(items: readonly ShopReservation[], now: number, view: SalesView) {
  const ready = toHandOver(items, now);
  const count = ready.filter((one) => !one.onHold).length;
  const kept = view === "ready" ? ready : items.filter((one) => stateAt(one, now) !== "reserved");
  return {
    views: SALES_VIEWS.map((of) => ({
      of,
      label:
        of === "ready" && count > 0
          ? tp("sales.counted", { label: tp("sales.views.ready"), count: countText(count) })
          : tp(`sales.views.${of}`),
    })),
    cards: kept.map((one) => shopCardOf(one, now)),
    none: tp(`sales.none.${view}`),
  };
}

/** A reference's letters and digits alone, as typed or as kept. */
const signs = (reference: string) => reference.toUpperCase().replace(/[^A-Z0-9]/gu, "");

/** Those whose number holds what's typed, whichever view they're in: what's to hand over first. */
export function salesFound(items: readonly ShopReservation[], now: number, typed: string): ShopCardView[] {
  const wanted = signs(typed);
  if (wanted === "") return [];
  return [...toHandOver(items, now), ...items.filter((one) => stateAt(one, now) !== "reserved")]
    .filter((one) => signs(one.reference).includes(wanted))
    .map((one) => shopCardOf(one, now));
}

export const shopBadgeOf = (state: ReservationState) => tp(`reservations.badges.${state}`);

/** What the variant's card names, then the condition as Mes produits labels it: « Taille M · coton ·
 * Neuf », or « Neuf » for a variant whose card names nothing. */
function detailsOf(reservation: Pick<ShopReservation, "variantId" | "title" | "attributes" | "condition">) {
  const named = cardLine({ id: reservation.variantId, title: reservation.title, attributes: reservation.attributes });
  const condition = conditionWord(reservation.condition);
  return named ? tp("reservations.details", { attributes: named, condition }) : condition;
}

/** « Taille M · coton · Neuf · quantité 1 » (F28). */
const lineOf = (reservation: ShopReservation) =>
  tp("reservations.line", { details: detailsOf(reservation), count: countText(reservation.quantity) });

/** « Réservation R3K8-4TXD », said sign by sign. */
const referenceOf = (reference: string): Said => ({
  text: tp("reservations.reference", { reference: shownReference(reference) }),
  spoken: tp("reservations.reference", { reference: spokenReference(reference) }),
});

/** The clock's line: « Retrait avant le 3 décembre à 14 h » while reserved (none while a case holds it: the case
 * decides), « Délai passé le 2 décembre à 10 h » once expired. */
function timeOf(reservation: ShopReservation, state: ReservationState, now: number): Said | null {
  const key = state === "reserved" && !reservation.onHold ? "deadline" : state === "expired" ? "passed" : null;
  if (!key) return null;
  if (key === "deadline") return deadlineSaid(reservation, now);
  return {
    text: tp("reservations.passed", { date: at(reservation.deadline, now) }),
    spoken: tp("reservations.passed", { date: formatFullDateTime(reservation.deadline) }),
  };
}

/** Released: its units back in free stock, once (T23). Expired, or cancelled by its buyer. Not one a
 * support case closed (`resolved`): the case may have released its units or handed them over, and the
 * list doesn't say which (slice 8 reads the case). */
const isReleased = (state: ReservationState) => state === "expired" || state === "cancelled";

/** Where a card leads: the counter's page (M17), for one to hand over, its receipt once handed over, and how a plan's
 * ended; M12 / Libérée for one released; nowhere for one a case closed. */
export function opensOf(reservation: ShopReservation, now: number): "counter" | "released" | null {
  const state = stateAt(reservation, now);
  if (state === "reserved" || state === "collected" || reservation.plan) return "counter";
  return isReleased(state) ? "released" : null;
}

export type ShopCardView = SaleCardView;

export function shopCardOf(reservation: ShopReservation, now: number): ShopCardView {
  const state = stateAt(reservation, now);
  const live = state === "reserved";
  const line = lineOf(reservation);
  const reference = referenceOf(reservation.reference);
  // Nothing is collected for what isn't to be handed over.
  const amount = live && !reservation.onHold ? dueSaid(reservation.amountDue) : null;
  const time = timeOf(reservation, state, now);
  const held = live && reservation.onHold ? tp("sales.held") : null;
  const problem = live && reservation.stockException ? tp("reservations.stockException") : null;
  const status = live ? null : shopBadgeOf(state);
  return {
    id: reservation.id,
    simulated: live && (reservation.plan?.simulated ?? false),
    photo: reservation.image ?? null,
    title: reservation.title,
    line,
    reference,
    status,
    amount,
    time,
    held,
    problem,
    opens:
      opensOf(reservation, now) === null
        ? null
        : tp(state === "collected" ? "counter.openReceipt" : "reservations.open"),
    spoken: [
      tp("reservations.cardSpoken", { title: reservation.title, state: held ?? shopBadgeOf(state) }),
      line,
      reference.spoken,
      amount?.spoken,
      time?.spoken,
      problem,
    ]
      .filter((part): part is string => Boolean(part))
      .join(". "),
  };
}

/** M12 / Libérée: what was reserved, as its card in the list says it, and its units back in free stock, once (T23).
 * Expired: they're free from its last day, which the card says. Cancelled: the list names no time, so none is said. */
export type ReleasedView = {
  card: ShopCardView;
  units: string;
  /** Cancelled: the buyer cancelled it. */
  cancelled: string | null;
};

export function releasedOf(reservation: ShopReservation, now: number): ReleasedView | null {
  const state = stateAt(reservation, now);
  if (!isReleased(state)) return null;
  return {
    card: { ...shopCardOf(reservation, now), opens: null },
    units:
      reservation.quantity === 1
        ? tp("reservations.released.unitsOne")
        : tp("reservations.released.unitsMany", { count: countText(reservation.quantity) }),
    cancelled: state === "cancelled" ? tp("reservations.released.cancelled") : null,
  };
}
