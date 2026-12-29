// M12's words (slice 7c; docs/plans/stage-2-app-reservations.md), for the branch's staff (vous): the
// branch's reservations by state (F28) and one released (F29). Times are the branch's, from the
// server's clock (T1, T4): a reservation still reserved past its deadline has lapsed and its units
// are free, unless a case holds it. A shop never ends a buyer's reservation (FQ45): nothing here
// offers to. The state as of now is the buyer's rule (src/requests/reservationWords.ts `stateAt`). The
// screens only draw what these give.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { ReservationState, ShopReservation } from "../api/reservations.ts";
import { tp } from "../copy/index.ts";
import { stateAt } from "../requests/reservationWords.ts";
import { countText } from "../requests/terms.ts";
import { deadlineSaid } from "./counterWords.ts";
import { cardLine, conditionWord } from "./productWords.ts";
import type { SaleCardView } from "../screens/SaleCard.tsx";
import { shownReference, spokenReference } from "../ui/reference.ts";

/** A line as a screen shows it and as a screen reader hears it. */
export type Said = { text: string; spoken: string };

/** F28's filters: all, then the two states it counts. */
export type ShopFilter = "all" | "reserved" | "expired";

/** The sections, in the order F28 draws them, then the states it doesn't. */
const SECTION_ORDER: readonly ReservationState[] = ["reserved", "expired", "cancelled", "collected", "resolved"];

const at = (iso: string, now: number) => formatDateTime(iso, { now: new Date(now).toISOString() });

/** How many each counted filter holds as of now. */
export function shopCounts(items: readonly ShopReservation[], now: number) {
  const states = items.map((one) => stateAt(one, now));
  return {
    reserved: states.filter((state) => state === "reserved").length,
    expired: states.filter((state) => state === "expired").length,
  };
}

/** The reservations a filter keeps, by state as of now, one section per state present, each in the
 * server's order: reserved by the nearest deadline, then the rest the newest first, so one that
 * lapsed since the read (reserved in the answer) heads Expirées. */
export function shopSections(items: readonly ShopReservation[], now: number, filter: ShopFilter) {
  return SECTION_ORDER.filter((state) => filter === "all" || filter === state)
    .map((state) => ({
      state,
      title: tp(`reservations.sections.${state}`),
      items: items.filter((one) => stateAt(one, now) === state),
    }))
    .filter((section) => section.items.length > 0);
}

/** F28's filters, in its order (its « En attente » comes with the campaigns' checkout, Stage 3). */
const FILTERS: readonly ShopFilter[] = ["all", "reserved", "expired"];

/** F28 as drawn as of now: its filters with their counts, then the sections the filter keeps, each
 * with its cards. */
export function shopListOf(items: readonly ShopReservation[], now: number, filter: ShopFilter) {
  const counts = shopCounts(items, now);
  return {
    filters: FILTERS.map((one) => ({
      filter: one,
      label: filterLabel(one, counts),
      spoken:
        one === "all"
          ? tp("reservations.filters.all")
          : tp("reservations.filters.countedSpoken", {
              label: tp(`reservations.filters.${one}`),
              count: countText(counts[one]),
            }),
    })),
    /** The line when the filter keeps none: none at all (a copy kept offline), or none of this state. */
    none: items.length === 0 ? tp("reservations.none") : tp("reservations.noneFiltered"),
    sections: shopSections(items, now, filter).map((section) => ({
      state: section.state,
      title: section.title,
      cards: section.items.map((one) => shopCardOf(one, now)),
    })),
  };
}

/** The filter's label: « Toutes », « Réservées · 1 », « Expirées · 1 ». */
export const filterLabel = (filter: ShopFilter, counts: { reserved: number; expired: number }) =>
  filter === "all"
    ? tp("reservations.filters.all")
    : tp("reservations.filters.counted", {
        label: tp(`reservations.filters.${filter}`),
        count: countText(counts[filter]),
      });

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

/** Its amount: while reserved, what the counter collects; once expired or cancelled, what was planned, since nothing is
 * collected; none once handed over or closed. */
function amountOf(state: ReservationState, amount: number) {
  const key = state === "reserved" ? "due" : state === "expired" || state === "cancelled" ? "planned" : null;
  if (!key) return null;
  return {
    due: state === "reserved",
    label: tp(`reservations.${key}`),
    text: formatAmount(amount),
    spoken: tp("reservations.amountSpoken", { label: tp(`reservations.${key}`), amount: spokenAmount(amount) }),
  };
}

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

/** One of F28's cards, under its state's heading. */
export type ShopCardView = SaleCardView & {
  /** The line's stock falls short of it (spec §9): still collectable. */
  stockException: string | null;
};

export function shopCardOf(reservation: ShopReservation, now: number): ShopCardView {
  const state = stateAt(reservation, now);
  const live = state === "reserved";
  const line = lineOf(reservation);
  const reference = referenceOf(reservation.reference);
  const amount = amountOf(state, reservation.amountDue);
  const time = timeOf(reservation, state, now);
  const held =
    live && reservation.onHold ? { title: tp("counter.suspended.title"), body: tp("reservations.held") } : null;
  const stockException = live && reservation.stockException ? tp("reservations.stockException") : null;
  // M12 / Libérée for one released; a reserved one opens the counter's handover (M17, slice 8b), and one a plan made its
  // own page there, which says how it ended.
  const opens = live || isReleased(state) || (state === "resolved" && reservation.plan !== undefined);
  return {
    id: reservation.id,
    simulated: amount !== null && (reservation.plan?.simulated ?? false),
    photo: reservation.image ?? null,
    title: reservation.title,
    line,
    reference,
    amount,
    time,
    held,
    stockException,
    opens: opens ? tp("reservations.open") : null,
    spoken: [
      tp("reservations.cardSpoken", { title: reservation.title, state: shopBadgeOf(state) }),
      line,
      reference.spoken,
      amount?.spoken,
      time?.spoken,
      stockException,
      held?.title,
      held?.body,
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
