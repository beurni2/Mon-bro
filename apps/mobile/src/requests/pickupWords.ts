// B23's words (slice 8a; docs/plans/stage-2-app-pickup.md), in the buyer's words (tu), as handoff 3's
// part 1 draws them: F44 Prêt à retirer, F45 Expiré, F46 Déjà remis, F47 Contesté, F48 Hors connexion.
// The ready state as handoff 4's part 5 draws the same screen later (F07, 8.5a): the product's head
// in place of the time now and the one-line product, and the amount without « Rien à payer
// maintenant. ».
// The state is the reservation's as of now by the server's clock (T1): reserved past its deadline
// reads expired at once, unless a case holds it, which reads Contesté. The code's own words (its card,
// the check, the digits heard one by one) are here too; the screens only draw what these give.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { OwnReservation, TheirReservation } from "../api/reservations.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { place, productLine, type Said } from "./matchWords.ts";
import { badgeOf, deadlineOf, dueOf, payOf, pickupLines, referenceLine, stateAt } from "./reservationWords.ts";

/** What B23 shows, by the reservation's state as of now. */
export type PickupKind = "ready" | "expired" | "collected" | "held" | "cancelled" | "resolved";

/** The product: its title, the branch and the condition with the quantity, beside its catalog photo
 * labelled (T71); from the kept list's card too, which keeps both since the api lane's PR #184. */
export type PickupProduct = { title: string; photo: BuyerEntry; lines: readonly string[] };

export type PickupStatus = {
  icon: "clock" | "check" | "warning" | "info";
  title: string;
  body: string | null;
  line: Said | null;
  warn: boolean;
};

export type PickupView = {
  kind: PickupKind;
  /** The time now by the server's clock (F45), heard in full. */
  now: Said | null;
  badge: string | null;
  heading: string;
  product: PickupProduct | null;
  pay: Said | null;
  /** At the counter (part 5's F07): the amount without « Rien à payer maintenant. », drawn and heard
   * (`dueOf`). */
  atCounter: boolean;
  pickup: { title: string; address: string; landmark: string | null; hours: readonly string[] } | null;
  deadline: Said | null;
  /** F46's « Remis le 3 décembre à 12 h », once the purchase's handover is read. */
  collectedOn: Said | null;
  status: PickupStatus | null;
  /** The code's card with its check (« offer »), the card masked offline (« masked »), or
   * « Afficher mon code » held alone (« held »: expired, held by a case). */
  code: "offer" | "masked" | "held" | null;
  /** The amount the check names (« J’ai vérifié le produit et le montant de 125 000 F CFA. »). */
  check: Said | null;
  reference: Said;
  /** The dock's action: B22 / Ma réservation. F44's « Voir la boutique » is in the branch's card (B31). */
  toReservation: boolean;
  /** F46's « Voir mon reçu » (B24, slice 8c), for a collected reservation read with its purchase: the
   * copy Mes réservations kept names none, so it keeps « Voir ma réservation ». */
  toReceipt: boolean;
};

const at = (iso: string, now: number) => formatDateTime(iso, { now: new Date(now).toISOString() });

const saidAt = (key: "pickup.expiredLine" | "pickup.collectedOn" | "pickup.valid", iso: string, now: number) => ({
  text: tb(key, { date: at(iso, now) }),
  spoken: tb(key, { date: formatFullDateTime(iso) }),
});

/** The time now, as B22 / Réservation expirée shows it (« 3 décembre à 11 h »). */
export const nowOf = (now: number): Said => {
  const iso = new Date(now).toISOString();
  return { text: formatDateTime(iso, { now: iso }), spoken: formatFullDateTime(iso) };
};

const isFull = (reservation: TheirReservation | OwnReservation): reservation is TheirReservation =>
  "product" in reservation;

const productOf = (reservation: TheirReservation | OwnReservation): PickupProduct =>
  isFull(reservation)
    ? {
        title: reservation.product.variant.title,
        photo: reservation.product.variant,
        lines: [
          place(reservation),
          productLine({ condition: reservation.product.condition, quantity: reservation.quantity }),
        ],
      }
    : {
        title: reservation.title,
        photo: reservation.photo,
        lines: [place(reservation), productLine({ condition: reservation.condition, quantity: reservation.quantity })],
      };

/** « J’ai vérifié le produit et le montant de 125 000 F CFA. », heard with the amount in words. */
export const checkOf = (amount: number): Said => ({
  text: tb("pickup.check", { amount: formatAmount(amount) }),
  spoken: tb("pickup.check", { amount: spokenAmount(amount) }),
});

/** What B23 is, as of now: a reservation to collect is ready, or held by a case; otherwise its state. */
export function kindOf(reservation: Pick<TheirReservation, "state" | "deadline" | "onHold">, now: number): PickupKind {
  const state = stateAt(reservation, now);
  if (state === "reserved") return reservation.onHold ? "held" : "ready";
  return state;
}

/**
 * B23's view. `offline`: opened without a connection (F48): the reservation as last read, read in
 * this session or kept by Mes réservations, with no code. `handedOverAt`: when a collected one was
 * handed over, once read.
 */
export function pickupViewOf(
  reservation: TheirReservation | OwnReservation,
  now: number,
  options: { offline: boolean; handedOverAt: string | null },
): PickupView {
  const kind = kindOf(reservation, now);
  const reference = referenceLine(reservation.reference);
  const base = {
    kind,
    now: null,
    product: productOf(reservation),
    pay: null,
    atCounter: false,
    pickup: null,
    deadline: null,
    collectedOn: null,
    status: null,
    code: null,
    check: null,
    reference,
    toReservation: true,
    toReceipt: false,
  } satisfies Partial<PickupView>;
  // F48: offline, a reservation to collect shows as last read, its code masked; an ended one reads as
  // its state says below, which needs no code.
  if (options.offline && kind === "ready")
    return {
      ...base,
      badge: null,
      heading: tb("pickup.offlineTitle"),
      pay: payOf(reservation.amountDue),
      pickup: isFull(reservation) ? { title: place(reservation), ...pickupLines(reservation.pickup) } : null,
      deadline: deadlineOf(reservation.deadline, now),
      code: "masked",
      toReservation: false,
    };
  switch (kind) {
    case "ready":
      return {
        ...base,
        badge: tb("pickup.badges.ready"),
        heading: tb("pickup.readyTitle"),
        pay: dueOf(reservation.amountDue),
        atCounter: true,
        pickup: isFull(reservation) ? { title: place(reservation), ...pickupLines(reservation.pickup) } : null,
        deadline: deadlineOf(reservation.deadline, now),
        code: "offer",
        check: checkOf(reservation.amountDue),
        // F44's dock holds « Voir la boutique », which its branch's card holds too, and the app's only
        // there; « Signaler un problème » (B30) is under the reference. In the dock, « Voir ma
        // réservation » keeps B22, and its cancellation, one tap away from Mes réservations and
        // Accueil, which open B23 (the inventory's difference).
        toReservation: true,
      };
    case "held":
      // F47: the counter can't hand it over until the case is decided (spec §14, §17); the code isn't
      // read, and the deadline waits for the decision.
      return {
        ...base,
        badge: tb("pickup.badges.held"),
        heading: tb("pickup.heldTitle"),
        pay: payOf(reservation.amountDue),
        status: { icon: "warning", title: tb("pickup.heldCard"), body: tb("pickup.heldBody"), line: null, warn: true },
        code: "held",
      };
    case "expired":
      return {
        ...base,
        now: nowOf(now),
        badge: tb("pickup.badges.expired"),
        heading: tb("pickup.expiredTitle"),
        status: {
          icon: "clock",
          title: tb("pickup.expiredCard"),
          body: tb("pickup.expiredBody"),
          line: saidAt("pickup.expiredLine", reservation.deadline, now),
          warn: false,
        },
        code: "held",
      };
    case "collected":
      return {
        ...base,
        badge: tb("pickup.badges.collected"),
        heading: tb("pickup.collectedTitle"),
        collectedOn: options.handedOverAt ? saidAt("pickup.collectedOn", options.handedOverAt, now) : null,
        status: {
          icon: "check",
          title: tb("pickup.collectedCard"),
          body: tb("pickup.collectedBody"),
          line: null,
          warn: false,
        },
        toReservation: !isFull(reservation),
        toReceipt: isFull(reservation),
      };
    case "cancelled":
    case "resolved":
      // No frame: B22's words for the reservation's end, with « Voir ma réservation ».
      return {
        ...base,
        badge: badgeOf(kind),
        heading: tb("pickup.endedTitle"),
        status: {
          icon: kind === "cancelled" ? "check" : "info",
          title: kind === "cancelled" ? tb("reserve.cancelledTitle") : tb("reserve.resolvedBody"),
          body: kind === "cancelled" ? tb("reserve.cancelledReleased") : null,
          line: null,
          warn: false,
        },
      };
  }
}

/** The six digits, each heard apart (« Ton code de retrait : 5, 8, 3, 1, 0, 4 »), so a screen reader
 * never reads them as a number. Only B23 says it (T13). */
export const codeSpoken = (code: string) => tb("pickup.codeSpoken", { digits: code.split("").join(", ") });

/** F48's « Dernière actualisation · 3 décembre à 10:55 », heard with the full date (T4). */
export const refreshedOf = (at: string): Said => ({
  text: tb("home.lastRefresh", { when: formatDateTime(at, { now: at }) }),
  spoken: tb("home.lastRefresh", { when: formatFullDateTime(at) }),
});

/** « Valable jusqu’au 3 décembre à 14 h. »: when the code stops working, its reservation's deadline. */
export const validOf = (expiresAt: string, now: number): Said => saidAt("pickup.valid", expiresAt, now);
