// B22's words (slice 7a; docs/plans/stage-2-app-reservations.md), in the buyer's words (tu): the
// review before reserving (F37), the new total to check (F40), the units gone (F42), and the words a
// reservation's page shares with it (src/requests/pickupWords.ts gives the page). Times are the
// branch's, from the server's clock (T1, T4): a reservation still reserved past its deadline reads
// expired at once, unless a case holds it or a plan made it. The screens only draw what these give.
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

/** The product reserved: its title, its catalog photo when it has one (T71), « Neuf · quantité 1 »; and
 * its branch, `placed`, where no card on the page names it. */
export type ProductView = { title: string; photo: BuyerEntry; lines: readonly string[] };

export const productOf = (
  one: { branch: { name: string; zone: string }; variant: BuyerEntry } & Parameters<typeof productLine>[0],
  placed = false,
): ProductView => ({
  title: one.variant.title,
  photo: one.variant,
  lines: [...(placed ? [place(one)] : []), productLine(one)],
});

/** « À payer au retrait · 125 000 F CFA », heard whole. */
export const payOf = (amount: number): Said => ({
  text: formatAmount(amount),
  spoken: tb("reserve.paySpoken", { amount: spokenAmount(amount) }),
});

/** The same once reserved, where « Rien à payer maintenant. » isn't said. */
export const dueOf = (amount: number): Said => ({
  text: formatAmount(amount),
  spoken: tb("reserve.dueSpoken", { amount: spokenAmount(amount) }),
});

/** The state as of now by the server's clock (T1): a reservation still reserved past its deadline
 * has lapsed, unless a support case holds it (`on_hold`), or a Plan d'offre made it: its buyer has paid (T43). */
export function stateAt(
  reservation: Pick<TheirReservation, "state" | "deadline" | "onHold"> & { plan?: object },
  now: number,
) {
  if (
    reservation.state === "reserved" &&
    !reservation.onHold &&
    !reservation.plan &&
    now >= Date.parse(reservation.deadline)
  )
    return "expired" as const;
  return reservation.state;
}

/** A plan's reservation whose last day has passed: still to hand over, and nothing decided of its money (FQ135). By the
 * server's word, or by its clock since (T1). */
export const isLate = (
  { state, plan, deadline }: Pick<TheirReservation, "state" | "deadline"> & { plan?: { late: boolean } },
  now: number,
) => state === "reserved" && plan !== undefined && (plan.late || now >= Date.parse(deadline));

export const badgeOf = (state: ReservationState) => tb(`reserve.badges.${state}`);

/** « Réservation R-3218 »: what the counter and support ask for. */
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
  | { kind: "limit" }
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
      if (failure.code === "OFFER_STALE" || failure.code === "PRICE_STALE") return { kind: "stale" };
      if (failure.code === "INTENT_EXPIRED") return { kind: "expired" };
      if (failure.code === "RESERVATION_LIMIT") return { kind: "limit" };
      return { kind: "failed" };
    default:
      return { kind: "failed" };
  }
}

/** « Il n’en reste que 2. »: fewer units than asked. */
export const stockWords = (available: number) =>
  available === 1 ? tb("reserve.stockOne") : tb("reserve.stockFew", { count: String(available) });

/** The refusals that end the review; the others leave it there. */
export type Ending = Exclude<Refusal["kind"], "stock" | "unconfirmed" | "rateLimited">;
export const endingOf = (refusal: Refusal | null): Ending | null =>
  refusal && refusal.kind !== "stock" && refusal.kind !== "unconfirmed" && refusal.kind !== "rateLimited"
    ? refusal.kind
    : null;

/** The words of a refusal that ends the review (« Revenir aux offres »). */
export const refusalBody = (kind: Ending) =>
  ({
    gone: tb("reserve.goneBody"),
    conflict: tb("reserve.conflictBody"),
    limit: tb("reserve.priceLimit"),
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
 * a case, or made by a plan. */
export const toCollect = (reservation: OwnReservation, now: number) => stateAt(reservation, now) === "reserved";

/** Accueil's « Ton retrait du jour » (ux §05, "Behavior under change": a pickup due today moves
 * ahead of discovery): to collect, its deadline today in branch time by the server's clock, and one
 * the counter can hand over now, so not held by a case (spec §14, §17), and whose time hasn't passed. */
export const dueToday = (reservation: OwnReservation, now: number) =>
  toCollect(reservation, now) &&
  !reservation.onHold &&
  !isLate(reservation, now) &&
  branchDay(reservation.deadline) === branchDay(new Date(now).toISOString());

/** Mes réservations' two parts: À retirer in the server's order (the nearest deadline first), then
 * the history, the last ended first. Those that lapsed since the read ended last, each at its deadline,
 * so they head the history, in the order the next read gives. */
export function splitReservations(items: readonly OwnReservation[], now: number) {
  const due = items.filter((one) => toCollect(one, now));
  const lapsed = items
    .filter((one) => one.state === "reserved" && !toCollect(one, now))
    .sort((a, b) => Date.parse(b.deadline) - Date.parse(a.deadline));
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
  /** To collect, and paid for with the simulated partner's money (T44): said over the cards, or in this one. */
  simulated: boolean;
  deadline: Said | null;
  /** A case holds it: the counter can't hand it over until the case is decided. */
  held: string | null;
  /** « Terminée le 3 décembre à 14 h » once it ended, whatever ended it: the badge says how. */
  ended: Said | null;
  /** What a screen reader hears for the whole card, which opens the reservation. */
  spoken: string;
  /** The same without its state, where the heading above says it (Accueil's « Ton retrait du jour »). */
  spokenStateSaid: string;
  /** To collect: its way to « Ma réservation » is an outlined button; an ended one's, words alone. */
  live: boolean;
};

/** A card's parts heard as one, those it has. */
const asOne = (parts: readonly (string | null | undefined)[]) => parts.filter(Boolean).join(". ");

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
  // Held by a case, the deadline waits for the case's decision (spec §14, §17): none is said. Past a plan's last day,
  // that it has passed.
  const deadline =
    !live || reservation.onHold
      ? null
      : isLate(reservation, now)
        ? { text: tb("reserve.expiredTitle"), spoken: tb("reserve.expiredTitle") }
        : {
            text: tb("reserve.before", { date: at(reservation.deadline, now) }),
            spoken: tb("reserve.before", { date: formatFullDateTime(reservation.deadline) }),
          };
  const simulated = live && Boolean(reservation.plan?.simulated);
  const held = live && reservation.onHold ? tb("reserve.onHoldBody") : null;
  // As the server says it. One that lapsed since the read ended at its deadline (T1); on a copy kept from
  // before the list said when, another says no time rather than its deadline.
  const endedAt = live ? undefined : (reservation.endedAt ?? (state === "expired" ? reservation.deadline : undefined));
  const ended = endedAt
    ? {
        text: tb("reserve.endedAt", { date: at(endedAt, now) }),
        spoken: tb("reserve.endedAt", { date: formatFullDateTime(endedAt) }),
      }
    : null;
  const shownPlace = place(reservation);
  const facts = [shownPlace, line, pay?.spoken, deadline?.spoken, held, ended?.spoken];
  return {
    id: reservation.id,
    badge: badgeOf(state),
    title: reservation.title,
    photo: reservation.photo,
    place: shownPlace,
    line,
    pay,
    simulated,
    deadline,
    held,
    ended,
    live,
    spoken: asOne([tb("reserve.cardSpoken", { title: reservation.title, state: badgeOf(state) }), ...facts]),
    spokenStateSaid: asOne([reservation.title, ...facts]),
  };
}
