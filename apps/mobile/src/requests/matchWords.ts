// B09's words, in the buyer's tu (docs/plans/stage-2-app-offers.md, part 6b; ux §06, §07, §23; spec
// §5; T1, T2, T26, T27, T28, T71, T72, T73; FQ61, FQ69): every card the same fields in the same order
// and no ranking (T73); an offer's state read again at the server's time, so one past its validity
// reads expired at once (T1; ux §07); an offer made for an earlier version of the request apart, after
// the request's change (T26); a withdrawal never says why (FQ69). Nothing here sees a budget but the
// buyer's own, nor any other buyer's or shop's data: only the offers the server lists, and it never
// lists one above the budget (T8).
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { BuyerEntry } from "../api/requests.ts";
import type { MatchState, TheirOffer, TheirTerms } from "../api/matches.ts";
import { tb } from "../copy/index.ts";
import { countText, type AskedProduct } from "./terms.ts";
import { entryLine } from "./termWords.ts";

/** Words on the screen, and what a screen reader says for them (T4). */
export type Said = { text: string; spoken: string };

/** What the request says about itself, for its offers. */
export type RequestFacts = {
  title: string;
  /** The product asked for: one exact model, a family with every model of it, or, `wanted`, the buyer's own words, which
   * name no entry of the catalog (ADR-094). */
  kind: AskedProduct["kind"];
  entryId?: string | undefined;
  revision: number;
  quantity: number;
};

/** An offer's state at the server's time `now` (milliseconds): an active one past its validity is
 * expired, whatever the last answer said (T1, T2's rule at read time; ux §07). */
export function stateAt(offer: Pick<TheirOffer, "state" | "validUntil">, now: number): MatchState {
  return offer.state === "active" && Date.parse(offer.validUntil) <= now ? "expired" : offer.state;
}

/** A state's own badge (F31's « À reconfirmer », F34's « Offre expirée »); none while it's active. */
export const stateBadge = (state: MatchState) => (state === "active" ? null : tb(`compare.badges.${state}`));

const dated = (key: "validUntil" | "oldValidUntil" | "expiredOn" | "revisedAt", at: string, now: number) => ({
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

/** The same, for an offer as it is now: « Ancien total … » once it's out of the comparison by the shop's
 * doing or Studio's (F32); one the buyer declined keeps its total as it was (handoff 4's part 3, F28). */
export const offerTotalLabel = (quantity: number, state: MatchState) =>
  totalLabel(quantity, isHistory(state) && state !== "declined");

/** Whether the shop's stock still answers it: the server withdraws an offer whose registration is
 * paused, removed, unavailable or short (spec §5), and only an offer still open says "En stock". An
 * expired one says « Plus disponible », where F34 draws « En stock »: nothing is held for an offer once
 * its validity has passed, and the contract says nothing of the shop's stock then. */
const inStock = (state: MatchState) => state === "active" || state === "to_reconfirm" || state === "reserved";
export const availabilityWord = (state: MatchState) =>
  inStock(state) ? tb("compare.inStock") : tb("compare.notAvailable");

/** « Neuf · garantie 12 mois · en stock »: the same three facts, in this order, on every card. */
const factsLine = (offer: Pick<TheirOffer, "condition" | "warrantyMonths">, state: MatchState) =>
  tb("compare.facts", {
    condition: conditionWord(offer.condition),
    warranty:
      offer.warrantyMonths > 0
        ? tb("compare.factWarranty", { count: countText(offer.warrantyMonths) })
        : tb("compare.factNoWarranty"),
    availability: tb(inStock(state) ? "compare.factInStock" : "compare.factNotAvailable"),
  });

export const place = (offer: { branch: { name: string; zone: string } }) =>
  tb("compare.place", { branch: offer.branch.name, zone: offer.branch.zone });

/** The product as an offer names it: its title, then what its card states that the title doesn't. Two
 * sizes of a polo share a title, so a title alone never tells them apart (ux §06; T28). */
const productOf = (offer: Pick<TheirOffer, "variant">) =>
  [offer.variant.title, entryLine(offer.variant)].filter((one) => one !== "").join(" · ");

/** One of B09 / Comparer's cards (docs/plans/simple-compare.md): every card these fields, in this order
 * (T73): the shop and its zone, the product with its photo, the total, then the three facts. The rest is
 * on the offer's own page. */
export type MatchCardView = {
  id: string;
  /** « Offre expirée », « À reconfirmer »…: none while it's active. */
  state: string | null;
  /** Another of the branch's products than the one asked: « Alternative » (T28). */
  alternative: boolean;
  totalLabel: string;
  total: Said;
  place: string;
  /** The product as the offer names it: on every card or none (`compareOf`). */
  product: string | null;
  /** What its catalog photo is drawn from: on every card that names a product, unless none of them has one. */
  entry: BuyerEntry | null;
  facts: string;
  /** The whole card, as a screen reader hears it: what it opens, then its fields in their order. */
  spoken: string;
};

/** `named`: whether the comparison's cards name their product; `pictured`: whether they show its photo. */
export function cardOf(offer: TheirOffer, now: number, named: boolean, pictured = named): MatchCardView {
  const state = stateAt(offer, now);
  const card = {
    id: offer.id,
    state: stateBadge(state),
    alternative: offer.alternative,
    totalLabel: offerTotalLabel(offer.quantity, state),
    total: amountSaid(offer.total),
    place: place(offer),
    product: named ? productOf(offer) : null,
    entry: pictured ? offer.variant : null,
    facts: factsLine(offer, state),
  };
  const spoken = [
    tb("compare.seeOf", { branch: card.place }),
    card.state,
    card.alternative ? tb("compare.badges.alternative") : null,
    card.product,
    totalSpoken(card.totalLabel, offer.total),
    card.facts,
  ];
  return { ...card, spoken: spoken.filter((one) => one !== null).join(". ") };
}

/** From how many offers the buyer can choose their order: fewer show together on one screen. */
export const SORT_FROM = 3;

/** B09 / Comparer: the request's line, and its offers in the order the server gave, those made for an
 * earlier version of the request apart, after "Ta recherche a changé", one group per quantity asked
 * then, the latest first (F31; T26). */
export type CompareView = {
  line: string;
  /** The one product every offer is for, when the cards don't name theirs and it has a photo: over them all. */
  entry: BuyerEntry | null;
  /** F31's change, when offers wait for their shop after the buyer's edit. */
  changed: string | null;
  /** Whether there are enough offers to put in order (`SORT_FROM`). */
  sortable: boolean;
  current: MatchCardView[];
  older: { quantity: number; heading: string; cards: MatchCardView[] }[];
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
  const latestFirst = [...older].sort((a, b) => b.intentRevision - a.intentRevision);
  const quantities = [...new Set(latestFirst.map((one) => one.quantity))];
  // The page's line names what was asked. Unless every offer is for that exact model, each card names
  // its own product: the same fields on every one (T73).
  const named =
    request.kind !== "variant" || offers.some((one) => one.alternative || one.variant.id !== request.entryId);
  const pictured = offers.find((one) => one.variant.image)?.variant ?? null;
  const card = (one: TheirOffer) => cardOf(one, now, named, named && pictured !== null);
  return {
    line: tb("compare.line", { title: request.title, count: countText(request.quantity) }),
    entry: named ? null : pictured,
    changed,
    sortable: offers.length >= SORT_FROM,
    current: current.map(card),
    older: quantities.map((quantity) => ({
      quantity,
      heading: tb("compare.older", { count: countText(quantity) }),
      cards: older.filter((one) => one.quantity === quantity).map(card),
    })),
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

/** Each mandatory fee, or « Frais obligatoires · 0 ». */
export const feeRowsOf = (offer: Pick<TheirTerms, "fees">) =>
  offer.fees.length === 0
    ? [{ label: tb("compare.feesOwed"), value: formatAmount(0) }]
    : offer.fees.map((fee) => ({ label: fee.label, value: formatAmount(fee.amount) }));

/** The price's rows under the total: the unit price where it isn't the total itself (one article, no
 * fee), then the fees. */
export const priceRowsOf = (offer: Pick<TheirTerms, "unitPrice" | "fees" | "total">) => [
  ...(offer.unitPrice === offer.total
    ? []
    : [{ label: tb("compare.unitPrice"), value: formatAmount(offer.unitPrice) }]),
  ...feeRowsOf(offer),
];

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
      return { icon: "clock", title: tb("compare.badges.to_reconfirm"), body: tb("compare.reconfirmBody") };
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
      // Handoff 4's part 3, F28: the check in its circle.
      return { icon: "check", title: tb("compare.declinedTitle"), body: tb("compare.declinedBody") };
    case "reserved":
      return { icon: "check", title: tb("compare.reservedTitle"), body: tb("compare.reservedBody") };
    case "suspended":
      return { icon: "warning", title: tb("compare.suspendedTitle"), body: tb("compare.suspendedBody") };
  }
}

/** F30: the product the offer names in place of the one asked, when it's an alternative (T28). */
export const alternativeOf = (offer: TheirOffer, request: RequestFacts) =>
  offer.alternative ? tb("compare.alternativeBody", { offered: productOf(offer), requested: request.title }) : null;

/** One row of F33's "Comparer les changements": the new value, or the old one « · inchangé(e) ». */
export type ChangeRow = { label: string; value: string; changed: boolean };

/** The quantity a version priced, for an answer that doesn't say it (`OfferVersion.quantity` came with
 * the api lane's PR #161): the server's total is the unit price times the quantity plus the fees
 * (services/api/src/offers.ts), so it reads back exactly; null when it can't be. */
export function quantityOf(terms: Pick<TheirTerms, "unitPrice" | "fees" | "total">): number | null {
  if (terms.unitPrice <= 0) return null;
  const quantity = (terms.total - terms.fees.reduce((sum, fee) => sum + fee.amount, 0)) / terms.unitPrice;
  return Number.isInteger(quantity) && quantity >= 1 ? quantity : null;
}

/** F33: the total before and after, and État, Garantie and Validité (ux §23: the changed amount,
 * condition or expiry highlighted). A reconfirmation for a new quantity labels the earlier total with
 * its own quantity (« Ancien total pour 1 article »), the one the answer says or else read back from
 * its terms, so two totals for different quantities never read as one before and after. */
export function changesOf(offer: TheirOffer, now: number) {
  const before = offer.previous;
  if (!before) return null;
  const quantityBefore = before.quantity ?? quantityOf(before);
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

/** « Offre valable jusqu’au … » under the total (F29), or « Ancienne offre valable jusqu’au … » on
 * an offer kept as history (F32). */
export const validityOf = (offer: Pick<TheirOffer, "validUntil">, now: number, old: boolean) =>
  dated(old ? "oldValidUntil" : "validUntil", offer.validUntil, now);

/** The line under a reserved product: « Neuf · quantité 1 ». */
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
export const mayDecline = (state: MatchState) => state === "active" || state === "to_reconfirm";
