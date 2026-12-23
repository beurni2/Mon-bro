// B22's words (slice 7a; docs/plans/stage-2-app-reservations.md), in the buyer's words (tu): the
// review before reserving (F37), the new total to check (F40), the units gone (F42), and the
// reservation by its state (F39, F41, F43). Times are the branch's, from the server's clock (T1,
// T4): a reservation still reserved past its deadline reads expired at once, unless a case holds it.
// The screens only draw what these give.
// Slice 7b: the buyer's list (B22 / Mes réservations, F38: À retirer apart from the history) and
// Accueil's pickup due today (B04 / Retrait du jour, F01), each reservation one card.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { OwnReservation, PickupPlace, ReservationState, TheirReservation } from "../api/reservations.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { hoursLines } from "../pro/hours.ts";
import { failureOf } from "../prefs/save.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { place, productLine, type Said } from "./matchWords.ts";
import { countText } from "./terms.ts";

/** A hold's ordinary length (spec §14; FQ47): a deadline later than this moved to the end of the
 * branch's next opening, so the review says so. A minute's leeway for the time the answer took. */
const DAY_MS = 24 * 60 * 60 * 1000;
const LEEWAY_MS = 60 * 1000;

const at = (iso: string, now: number) => formatDateTime(iso, { now: new Date(now).toISOString() });

/** « À retirer avant le 3 décembre à 14 h », heard with the full date (T4). */
export const deadlineOf = (deadline: string, now: number): Said => ({
  text: tb("reserve.deadline", { date: at(deadline, now) }),
  spoken: tb("reserve.deadline", { date: formatFullDateTime(deadline) }),
});

/** How long the hold lasts: 24 hours, or until the end of the branch's next opening (FQ47). */
export const holdLine = (deadline: string, serverTime: string) =>
  Date.parse(deadline) - Date.parse(serverTime) > DAY_MS + LEEWAY_MS
    ? tb("reserve.holdOpening")
    : tb("reserve.holdDay");

/** The branch's card: the address, its landmark, then the week (« Lundi–samedi · 8 h–18 h »). */
export const pickupLines = (pickup: PickupPlace) => ({
  address: pickup.address,
  landmark: pickup.landmark ? tb("reserve.landmark", { landmark: pickup.landmark }) : null,
  hours: hoursLines(pickup.hours),
});

/** F40's label over the new total. */
export const newTotalLabel = (quantity: number) =>
  quantity === 1 ? tb("reserve.newTotalForOne") : tb("reserve.newTotalFor", { count: countText(quantity) });

/** F40's box to tick, naming the total it accepts; the offer as a whole when only its terms changed. */
export const tickLabel = (total: number, termsOnly = false) => {
  const key = termsOnly ? "reserve.tickTerms" : "reserve.tick";
  return { text: tb(key, { amount: formatAmount(total) }), spoken: tb(key, { amount: spokenAmount(total) }) };
};

/** « À payer au retrait · 125 000 F CFA », heard whole. */
export const payOf = (amount: number): Said => ({
  text: formatAmount(amount),
  spoken: tb("reserve.paySpoken", { amount: spokenAmount(amount) }),
});

/** The same at the counter (B23, part 5's F07), where « Rien à payer maintenant. » isn't said. */
export const dueOf = (amount: number): Said => ({
  text: formatAmount(amount),
  spoken: tb("reserve.dueSpoken", { amount: spokenAmount(amount) }),
});

/** The state as of now by the server's clock (T1): a reservation still reserved past its deadline
 * has lapsed, unless a support case holds it (`on_hold`). */
export function stateAt(reservation: Pick<TheirReservation, "state" | "deadline" | "onHold">, now: number) {
  if (reservation.state === "reserved" && !reservation.onHold && now >= Date.parse(reservation.deadline))
    return "expired" as const;
  return reservation.state;
}

export const badgeOf = (state: ReservationState) => tb(`reserve.badges.${state}`);

const referenceSaid = (key: "created" | "ended", reference: string, iso: string, now: number): Said => ({
  text: tb(`reserve.${key}`, { reference: shownReference(reference), date: at(iso, now) }),
  spoken: tb(`reserve.${key}`, { reference: spokenReference(reference), date: formatFullDateTime(iso) }),
});

/** « Réservation R-3218 · créée le 2 décembre à 14 h ». */
export const createdOf = (reservation: Pick<TheirReservation, "reference" | "createdAt">, now: number) =>
  referenceSaid("created", reservation.reference, reservation.createdAt, now);

/** F39's « Réservation R-3218 · terminée le 3 décembre à 14 h »: it ended at its deadline. */
export const endedOf = (reservation: Pick<TheirReservation, "reference" | "deadline">, now: number) =>
  referenceSaid("ended", reservation.reference, reservation.deadline, now);

/** « Réservation R-3218 »: a cancellation's time isn't in the answer, so F41's date isn't said. */
export const referenceLine = (reference: string): Said => ({
  text: tb("reserve.referenceLine", { reference: shownReference(reference) }),
  spoken: tb("reserve.referenceLine", { reference: spokenReference(reference) }),
});

/** « Valable jusqu’au 9 décembre à 10 h »: the request's expiry, for « Ta recherche peut reprendre ». */
export const resumeValidOf = (expiresAt: string, now: number): Said => ({
  text: tb("reserve.resumeValid", { date: at(expiresAt, now) }),
  spoken: tb("reserve.resumeValid", { date: formatFullDateTime(expiresAt) }),
});

/** What stopped "Réserver" or its review, by the server's answer (the contract's order). */
export type Refusal =
  | { kind: "gone" }
  | { kind: "conflict" }
  | { kind: "reserved" }
  | { kind: "stale" }
  | { kind: "expired" }
  | { kind: "stock"; available: number | null }
  | { kind: "unconfirmed" }
  | { kind: "rateLimited"; waitSeconds: number | null }
  | { kind: "failed" };

export function refusalOf(error: unknown): Refusal {
  const failure = failureOf(error);
  switch (failure.kind) {
    case "missing":
      return { kind: "gone" };
    case "stateConflict":
      return { kind: "conflict" };
    case "stockConflict":
      return { kind: "stock", available: failure.available };
    case "rateLimited":
      return { kind: "rateLimited", waitSeconds: failure.waitSeconds };
    case "offline":
    case "unavailable":
      return { kind: "unconfirmed" };
    case "rule":
      if (failure.code === "OFFER_STALE") return { kind: "stale" };
      if (failure.code === "INTENT_EXPIRED") return { kind: "expired" };
      return { kind: "failed" };
    default:
      return { kind: "failed" };
  }
}

/** The words of a refusal that ends the review (« Revenir aux offres »). */
export const refusalBody = (kind: "gone" | "conflict" | "reserved" | "stale" | "expired" | "failed") =>
  ({
    gone: tb("reserve.goneBody"),
    conflict: tb("reserve.conflictBody"),
    reserved: tb("reserve.reservedBody"),
    stale: tb("reserve.reconfirmBody"),
    expired: tb("reserve.expiredBody"),
    failed: tb("reserve.conflictBody"),
  })[kind];

// Slice 7b: the buyer's reservations, as Mes réservations and Accueil list them.

/** The branch's day of an instant (« mercredi 2 décembre 2026 »), from the domain's own branch time
 * (T4), so two instants on the same day in Ouagadougou compare equal. */
const branchDay = (iso: string) => formatFullDateTime(iso).split(" à ")[0] ?? iso;

/** À retirer as of now by the server's clock (T1): reserved, its deadline not yet passed, or held by
 * a case. */
export const toCollect = (reservation: OwnReservation, now: number) => stateAt(reservation, now) === "reserved";

/** Accueil's « Ton retrait du jour » (ux §05, "Behavior under change": a pickup due today moves
 * ahead of discovery): to collect, its deadline today in branch time by the server's clock, and one
 * the counter can hand over now, so not held by a case (spec §14, §17). */
export const dueToday = (reservation: OwnReservation, now: number) =>
  toCollect(reservation, now) &&
  !reservation.onHold &&
  branchDay(reservation.deadline) === branchDay(new Date(now).toISOString());

/** Mes réservations' two parts: À retirer in the server's order (the nearest deadline first), then
 * the history, the newest first; one that lapsed since the read ended last, so it heads the history. */
export function splitReservations(items: readonly OwnReservation[], now: number) {
  const due = items.filter((one) => toCollect(one, now));
  const lapsed = items.filter((one) => one.state === "reserved" && !toCollect(one, now));
  const past = items.filter((one) => one.state !== "reserved");
  return { due, history: [...lapsed, ...past] };
}

/** One reservation's card (F38, F01): its state, the product with its catalog photo, the branch, the
 * condition and quantity; to collect, « À payer au retrait » with the amount and « Avant le … »; or when
 * it ended. Its reference is on its own page, for the counter (ADR-067). */
export type ReservationCardView = {
  id: string;
  badge: string;
  title: string;
  /** The catalog photo, labelled, or the labelled placeholder (FQ56). */
  photo: BuyerEntry;
  place: string;
  /** « Neuf · quantité 1 ». */
  line: string;
  pay: Said | null;
  deadline: Said | null;
  /** A case holds it: the counter can't hand it over until the case is decided. */
  held: string | null;
  /** « Terminée le 3 décembre à 14 h » once expired; none for one collected, cancelled or resolved, since
   * the list doesn't say when (docs/plans/simple-labels.md asks for it). */
  ended: Said | null;
  /** What a screen reader hears for the whole card, which opens the reservation. */
  spoken: string;
  /** Slice 8a: to collect, its link opens B23 / Mon retrait (« Voir mon retrait »; F38, F01); an
   * ended one opens B22 / Ma réservation. */
  pickup: boolean;
};

export function reservationCardOf(reservation: OwnReservation, now: number): ReservationCardView {
  const state = stateAt(reservation, now);
  const live = state === "reserved";
  const line = productLine(reservation);
  const pay = live
    ? {
        text: formatAmount(reservation.amountDue),
        spoken: tb("reserve.dueSpoken", { amount: spokenAmount(reservation.amountDue) }),
      }
    : null;
  // Held by a case, the deadline waits for the case's decision (spec §14, §17): none is said.
  const deadline =
    live && !reservation.onHold
      ? {
          text: tb("reserve.before", { date: at(reservation.deadline, now) }),
          spoken: tb("reserve.before", { date: formatFullDateTime(reservation.deadline) }),
        }
      : null;
  const held = live && reservation.onHold ? tb("reserve.onHoldBody") : null;
  const ended =
    state === "expired"
      ? {
          text: tb("reserve.endedAt", { date: at(reservation.deadline, now) }),
          spoken: tb("reserve.endedAt", { date: formatFullDateTime(reservation.deadline) }),
        }
      : null;
  const shownPlace = place(reservation);
  return {
    id: reservation.id,
    badge: badgeOf(state),
    title: reservation.title,
    photo: reservation.photo,
    place: shownPlace,
    line,
    pay,
    deadline,
    held,
    ended,
    pickup: live,
    spoken: [
      tb("reserve.cardSpoken", { title: reservation.title, state: badgeOf(state) }),
      shownPlace,
      line,
      pay?.spoken,
      deadline?.spoken,
      held,
      ended?.spoken,
    ]
      .filter((part): part is string => typeof part === "string")
      .join(". "),
  };
}
