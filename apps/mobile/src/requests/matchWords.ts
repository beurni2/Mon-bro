// B09's words, in the buyer's tu (docs/plans/stage-2-app-offers.md, part 6b; ux §06, §07, §23; spec
// §5; T1, T2, T26, T27, T28, T71, T72, T73; FQ61, FQ69): every card the same fields in the same order
// and no ranking (T73); an offer's state read again at the server's time, so one past its validity
// reads expired at once (T1; ux §07); an offer made for an earlier version of the request apart, after
// the request's change (T26); a withdrawal never says why (FQ69). Nothing here sees a budget but the
// buyer's own, nor any other buyer's or shop's data: only the offers the server lists, and it never
// lists one above the budget (T8).
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { MatchState, TheirOffer, TheirTerms } from "../api/matches.ts";
import { tb } from "../copy/index.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { countText } from "./terms.ts";

/** Words on the screen, and what a screen reader says for them (T4). */
export type Said = { text: string; spoken: string };

/** What the request says about itself, for its offers. */
export type RequestFacts = {
  reference: string;
  title: string;
  revision: number;
  quantity: number;
  acceptsAlternatives: boolean;
};

/** An offer's state at the server's time `now` (milliseconds): an active one past its validity is
 * expired, whatever the last answer said (T1, T2's rule at read time; ux §07). */
export function stateAt(offer: Pick<TheirOffer, "state" | "validUntil">, now: number): MatchState {
  return offer.state === "active" && Date.parse(offer.validUntil) <= now ? "expired" : offer.state;
}

/** The badge every card and page starts with (F03, F29, F30): « Offre privée », or « Alternative »
 * for another of the branch's products (spec §5; T28). */
export const kindBadge = (offer: Pick<TheirOffer, "alternative">) =>
  offer.alternative ? tb("compare.badges.alternative") : tb("compare.badges.active");

/** A state's own badge (F31's « À reconfirmer », F34's « Offre expirée »); none while it's active. */
export const stateBadge = (state: MatchState) => (state === "active" ? null : tb(`compare.badges.${state}`));

const dated = (
  key: "expires" | "validUntil" | "oldValidUntil" | "expiredOn" | "revisedAt",
  at: string,
  now: number,
) => ({
  text: tb(`compare.${key}`, { date: formatDateTime(at, { now: new Date(now).toISOString() }) }),
  spoken: tb(`compare.${key}`, { date: formatFullDateTime(at) }),
});

const amountSaid = (francs: number): Said => ({ text: formatAmount(francs), spoken: spokenAmount(francs) });

export const conditionWord = (condition: "new" | "used") => tb(`compose.conditions.${condition}`);

export const warrantyWord = (months: number) =>
  months > 0 ? tb("compare.months", { count: countText(months) }) : tb("compare.noWarranty");

/** « Total pour 1 article », or for several. */
export const totalLabel = (quantity: number, old = false) =>
  quantity === 1
    ? tb(old ? "compare.oldTotalForOne" : "compare.totalForOne")
    : tb(old ? "compare.oldTotalFor" : "compare.totalFor", { count: countText(quantity) });

const feesTotal = (terms: Pick<TheirTerms, "fees">) => terms.fees.reduce((sum, fee) => sum + fee.amount, 0);

/** Whether the shop's stock still answers it: the server withdraws an offer whose registration is
 * paused, removed, unavailable or short (spec §5), and only an offer still open says "En stock". An
 * expired one says « Plus disponible », where F34 draws « En stock »: nothing is held for an offer once
 * its validity has passed, and the contract says nothing of the shop's stock then. */
export const availabilityWord = (state: MatchState) =>
  state === "active" || state === "to_reconfirm" || state === "reserved"
    ? tb("compare.inStock")
    : tb("compare.notAvailable");

/** The line under a card's figures: when it expires, when it expired, or, kept as history, until when
 * it was valid. */
const validityLine = (state: MatchState, validUntil: string, now: number) =>
  dated(state === "expired" ? "expiredOn" : isHistory(state) ? "oldValidUntil" : "expires", validUntil, now);

export const place = (offer: Pick<TheirOffer, "branch">) =>
  tb("compare.place", { branch: offer.branch.name, zone: offer.branch.zone });

/** One of B09 / Comparer's cards (F03): every card these fields, in this order (T73). */
export type MatchCardView = {
  id: string;
  badge: string;
  state: string | null;
  title: string;
  photo: TheirOffer["variant"];
  place: string;
  totalLabel: string;
  total: Said;
  /** The label and the total, as a screen reader hears them together. */
  totalSpoken: string;
  rows: { label: string; value: string }[];
  expires: Said;
  /** "Voir cette offre", as a screen reader hears it: with its branch. */
  see: string;
};

export function cardOf(offer: TheirOffer, now: number): MatchCardView {
  const state = stateAt(offer, now);
  return {
    id: offer.id,
    badge: kindBadge(offer),
    state: stateBadge(state),
    title: offer.variant.title,
    photo: offer.variant,
    place: place(offer),
    totalLabel: totalLabel(offer.quantity),
    total: amountSaid(offer.total),
    totalSpoken: totalSpoken(totalLabel(offer.quantity), offer.total),
    rows: [
      { label: tb("compare.condition"), value: conditionWord(offer.condition) },
      { label: tb("compare.warranty"), value: warrantyWord(offer.warrantyMonths) },
      { label: tb("compare.fees"), value: formatAmount(feesTotal(offer)) },
      { label: tb("compare.availability"), value: availabilityWord(state) },
    ],
    expires: validityLine(state, offer.validUntil, now),
    see: tb("compare.seeOf", { branch: place(offer) }),
  };
}

/** B09 / Comparer: the request's line, and its offers in the order the server gave, those made for an
 * earlier version of the request apart, after "Ta recherche a changé", one group per version, the
 * latest first (F31; T26). */
export type CompareView = {
  line: string;
  /** F31's change, when offers wait for their shop after the buyer's edit. */
  changed: string | null;
  current: MatchCardView[];
  older: { revision: number; heading: string; cards: MatchCardView[] }[];
};

export function compareOf(offers: readonly TheirOffer[], request: RequestFacts, now: number): CompareView {
  const current = offers.filter((one) => one.intentRevision >= request.revision);
  const older = offers.filter((one) => one.intentRevision < request.revision);
  const waiting = older.filter((one) => stateAt(one, now) === "to_reconfirm");
  // The quantity the offers made for a version before asked, when the edit changed it.
  const quantityBefore = waiting.find((one) => one.quantity !== request.quantity)?.quantity;
  const changed =
    waiting.length === 0
      ? null
      : quantityBefore === undefined
        ? tb("compare.changedBody")
        : request.quantity === 1
          ? tb("compare.changedQuantityOne")
          : tb("compare.changedQuantity", { count: countText(request.quantity) });
  const revisions = [...new Set(older.map((one) => one.intentRevision))].sort((a, b) => b - a);
  return {
    line: tb("compare.line", { title: request.title, count: countText(request.quantity) }),
    changed,
    current: current.map((one) => cardOf(one, now)),
    older: revisions.map((revision) => {
      const cards = older.filter((one) => one.intentRevision === revision);
      return {
        revision,
        heading: tb("compare.older", {
          revision: String(revision),
          count: countText(cards[0]?.quantity ?? request.quantity),
        }),
        cards: cards.map((one) => cardOf(one, now)),
      };
    }),
  };
}

/** What F29's page says of the offer's terms, in F29's order. */
export function termsRowsOf(offer: TheirTerms) {
  return [
    { label: tb("compare.condition"), value: conditionWord(offer.condition) },
    ...offer.variant.attributes.map((one) => ({ label: one.label, value: one.display })),
    { label: tb("compare.warrantyDeclared"), value: warrantyWord(offer.warrantyMonths) },
  ];
}

/** The price's rows under the total: the unit price, then each fee, or « Frais obligatoires · 0 ». */
export function priceRowsOf(offer: Pick<TheirTerms, "unitPrice" | "fees">) {
  return [
    { label: tb("compare.unitPrice"), value: formatAmount(offer.unitPrice) },
    ...(offer.fees.length === 0
      ? [{ label: tb("compare.feesOwed"), value: formatAmount(0) }]
      : offer.fees.map((fee) => ({ label: fee.label, value: formatAmount(fee.amount) }))),
  ];
}

/** What an offer's page shows at its top, by its state (F29, F30, F32, F34; built from components:
 * declined, reserved, suspended). A withdrawal never says why (FQ69): for an offer made for an earlier
 * version, F32's words; for any other, the neutral ones. */
export type OfferStatus = { icon: "info" | "clock" | "check" | "warning"; title: string; body?: string; when?: Said };

export function statusOf(offer: TheirOffer, request: RequestFacts, now: number): OfferStatus | null {
  const state = stateAt(offer, now);
  switch (state) {
    case "active":
      return null;
    case "to_reconfirm":
      return { icon: "clock", title: tb("compare.changedTitle"), body: tb("compare.reconfirmNote") };
    case "expired":
      return {
        icon: "clock",
        title: tb("compare.expiredTitle"),
        body: tb("compare.expiredBody"),
        when: dated("expiredOn", offer.validUntil, now),
      };
    case "withdrawn":
      return {
        icon: "info",
        title: offer.intentRevision < request.revision ? tb("compare.withdrawnRevised") : tb("compare.withdrawnOther"),
        body: tb("compare.historyNote"),
      };
    case "declined":
      return { icon: "info", title: tb("compare.declinedTitle"), body: tb("compare.declinedBody") };
    case "reserved":
      return { icon: "check", title: tb("compare.reservedTitle"), body: tb("compare.reservedBody") };
    case "suspended":
      return { icon: "warning", title: tb("compare.suspendedTitle"), body: tb("compare.suspendedBody") };
  }
}

/** F30: the product the offer names in place of the one asked, when it's an alternative. */
export function alternativeOf(offer: TheirOffer, request: RequestFacts) {
  if (!offer.alternative) return null;
  return {
    body: tb("compare.alternativeBody", { offered: offer.variant.title, requested: request.title }),
    requested: request.title,
  };
}

/** One row of F33's "Comparer les changements": the new value, or the old one « · inchangé(e) ». */
export type ChangeRow = { label: string; value: string; changed: boolean };

/** The quantity a version priced: the server's total is the unit price times the quantity plus the
 * fees (services/api/src/offers.ts), so it reads back exactly; null when it can't be (a unit price of
 * 0 F CFA). The contract's earlier version names no quantity of its own. */
export function quantityOf(terms: Pick<TheirTerms, "unitPrice" | "fees" | "total">): number | null {
  if (terms.unitPrice <= 0) return null;
  const quantity = (terms.total - terms.fees.reduce((sum, fee) => sum + fee.amount, 0)) / terms.unitPrice;
  return Number.isInteger(quantity) && quantity >= 1 ? quantity : null;
}

/** F33: the total before and after, and État, Garantie and Validité (ux §23: the changed amount,
 * condition or expiry highlighted). A reconfirmation for a new quantity labels the earlier total with
 * its own quantity (« Ancien total pour 1 article »), so two totals for different quantities never read
 * as one before and after. */
export function changesOf(offer: TheirOffer, now: number) {
  const before = offer.previous;
  if (!before) return null;
  const quantityBefore = quantityOf(before);
  const beforeLabel =
    quantityBefore !== null && quantityBefore !== offer.quantity
      ? totalLabel(quantityBefore, true)
      : tb("compare.before");
  const nowIso = new Date(now).toISOString();
  const row = (label: string, value: string, old: string, feminine: boolean): ChangeRow =>
    value === old
      ? { label, value: tb(feminine ? "compare.unchangedF" : "compare.unchanged", { value }), changed: false }
      : { label, value, changed: true };
  return {
    totalLabel: totalLabel(offer.quantity),
    beforeLabel,
    before: amountSaid(before.total),
    beforeSpoken: totalSpoken(beforeLabel, before.total),
    after: amountSaid(offer.total),
    totalChanged: before.total !== offer.total,
    rows: [
      row(tb("compare.condition"), conditionWord(offer.condition), conditionWord(before.condition), false),
      row(tb("compare.warranty"), warrantyWord(offer.warrantyMonths), warrantyWord(before.warrantyMonths), true),
      row(
        tb("compare.validity"),
        formatDateTime(offer.validUntil, { now: nowIso }),
        formatDateTime(before.validUntil, { now: nowIso }),
        true,
      ),
    ],
    revisedAt: offer.revisedAt ? dated("revisedAt", offer.revisedAt, now) : null,
  };
}

/** « Offre valable jusqu’au … » under the photos (F29), or « Ancienne offre valable jusqu’au … » on
 * an offer kept as history (F32). */
export const validityOf = (offer: Pick<TheirOffer, "validUntil">, now: number, old: boolean) =>
  dated(old ? "oldValidUntil" : "validUntil", offer.validUntil, now);

/** F29's line above the badge: « Recherche RCH7-K4TX · Téléviseur 43 pouces », the reference whole
 * on one line and spelled out to a screen reader (FQ48; src/ui/reference.ts). */
export const referenceOf = (reference: string, title: string): Said => ({
  text: tb("compare.reference", { reference: shownReference(reference), title }),
  spoken: tb("compare.reference", { reference: spokenReference(reference), title }),
});

/** F29's line under the product: « Neuf · quantité 1 ». */
export const productLine = (offer: Pick<TheirOffer, "condition" | "quantity">) =>
  tb("compare.productLine", { condition: conditionWord(offer.condition), count: countText(offer.quantity) });

/** F33's line under its title: « Wend Électronique · Pissy · Hisense 43″ Smart TV Wi-Fi ». */
export const placeAndProduct = (offer: Pick<TheirOffer, "branch" | "variant">) =>
  tb("compare.placeProduct", { place: place(offer), title: offer.variant.title });

/** The total and its label, as a screen reader hears them together (« Total pour 1 article : … »). */
export const totalSpoken = (label: string, francs: number) =>
  tb("compare.totalSpoken", { label, amount: spokenAmount(francs) });

/** Whether the page shows the offer as history: withdrawn, declined or suspended (F32). */
export const isHistory = (state: MatchState) => state === "withdrawn" || state === "declined" || state === "suspended";

/** Whether the buyer may decline it: only an offer still in the comparison (the contract refuses a
 * reserved one, and the others are out of it already). */
/**
 * An earlier version above the budget is never shown (T8): the buyer sees the offer as a first one,
 * as if that version had never reached them. The api lane will leave it out of getOffer itself;
 * until then the app does, against the request's budget as its own getIntent reads it.
 */
export const withinBudget = (offer: TheirOffer, maxTotal: number): TheirOffer =>
  offer.previous && offer.previous.total > maxTotal ? { ...offer, previous: null } : offer;

export const mayDecline = (state: MatchState) => state === "active" || state === "to_reconfirm";
