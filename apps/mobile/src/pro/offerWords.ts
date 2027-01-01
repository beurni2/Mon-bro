// M06 in words (strings/pro.json "offers"; docs/plans/stage-2-app-offers.md, part 6a): the composer's
// checks and the terms it sends, its validity and warranty choices, and what the offer's
// page and Produits show. The flow (src/pro/OffersFlow.tsx) and the Lab use the same functions, so the
// Lab's states are the app's. Nothing here takes a budget, and nothing says whether the buyer sees an
// offer (T8): an offer above the buyer's budget reads exactly like any other.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import { photoHeard } from "../screens/SaleCard.tsx";
import type { LeadDetail, OwnMatch, OwnOffer } from "../api/leads.ts";
import type { OfferSummary, OfferTerms } from "../api/offers.ts";
import type { OwnProduct } from "../api/products.ts";
import type { OwnLine } from "../api/catalog.ts";
import { tp } from "../copy/index.ts";
import type {
  ComposeView,
  OfferCardView,
  OfferErrors,
  OfferFields,
  OfferListCard,
  OfferPageView,
  OfferPhotoItem,
  OfferStatus,
} from "../screens/Offers.tsx";
import {
  askOf,
  leadConditionWord,
  matchOf,
  priceRows,
  requiredLine,
  shortCardOf,
  unlisted,
  whenOf,
} from "./leadWords.ts";
import { cardOf } from "./ProductsFlow.tsx";
import { conditionWord } from "./productWords.ts";

/** The contract's most photos of the actual item on one offer. */
export const MOST_PHOTOS = 6;
/** The contract's largest total: the price times the quantity plus the fees. */
export const MAX_TOTAL = 1_000_000_000;
/** The warranties offered, in months (the contract takes 0 to 60). */
export const WARRANTY_MONTHS = [0, 3, 6, 12, 24] as const;
/** The longest warranty the contract takes, which the shop may have said (slice 6's guidance). */
export const MOST_WARRANTY = 60;
/** The validities offered, from the server's time (T1), never past the request's expiry. */
export const VALIDITIES = ["day", "twoDays", "threeDays", "end"] as const;
export type Validity = (typeof VALIDITIES)[number];

const HOUR = 3_600_000;
const HOURS: Record<Exclude<Validity, "end">, number> = { day: 24, twoDays: 48, threeDays: 72 };

/** The registration the form offers: the one chosen while it still matches the lead, else the only one, else
 * one to choose. `choose`: the only one may not be what's asked for, so the shop says it (`unlisted`). */
export const registrationOf = (matches: readonly OwnMatch[], chosen: string | null, choose = false): string | null =>
  matches.some((one) => one.registration === chosen)
    ? chosen
    : matches.length === 1 && !choose
      ? (matches[0]?.registration ?? null)
      : null;

/** A fresh form for a lead: its one match chosen (several, or one to `choose`: none), no fees, 24
 * hours' validity, the warranty to choose. */
export const newFields = (matches: readonly OwnMatch[], choose = false): OfferFields => ({
  registration: registrationOf(matches, null, choose),
  unitPrice: "",
  fees: "0",
  warranty: "",
  validity: "day",
});

/** Whether a lead's match is the registration an offer comes from: a revision restates every term
 * but its registration (OfferRevise), so it stays on that one. */
export const isOffersMatch = (offer: Pick<OwnOffer, "variant" | "condition">, match: OwnMatch) =>
  match.variant.id === offer.variant.id && match.condition === offer.condition;

/** The form from an offer already sent, for its revision: its terms. */
export function fieldsFromOffer(offer: OwnOffer, matches: readonly OwnMatch[]): OfferFields {
  const match = matches.find((one) => isOffersMatch(offer, one));
  return {
    registration: match?.registration ?? null,
    unitPrice: String(offer.unitPrice),
    fees: String(offer.fees),
    warranty: (WARRANTY_MONTHS as readonly number[]).includes(offer.warrantyMonths) ? String(offer.warrantyMonths) : "",
    validity: "day",
  };
}

/** Whole F CFA as typed ("135000", "135 000"); null for anything else. */
export function francsOf(text: string): number | null {
  const clean = text.replace(/[\s\u00A0\u202F]/gu, "");
  if (!/^\d{1,10}$/u.test(clean)) return null;
  return Number(clean);
}

/** The server's time now: its answer's time, moved on by the phone's clock since it arrived, and never
 * before it, though that clock was set back since. The phone's wall clock alone decides nothing (T1). */
export const serverNowOf = (serverTime: string, receivedAt: number, wallNow: number) =>
  Date.parse(serverTime) + Math.max(0, wallNow - receivedAt);

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z$/u;

/** An exact validity, as the shop said it and confirmed it (slice 6's guidance: « valable jusqu'au
 * 4 décembre 18 h »): an instant in UTC, beside the four `VALIDITIES`. */
export const isExactValidity = (choice: string) => INSTANT.test(choice) && !Number.isNaN(Date.parse(choice));

/** When a validity ends, from `now` (the server's time, in milliseconds): rounded up to the hour,
 * strictly before the request's expiry, or the expiry itself for "end"; an exact one after `now` and
 * at most the expiry; null when it can't be. */
export function validityUntil(choice: string, now: number, expiresAt: string): string | null {
  const end = Date.parse(expiresAt);
  if (isExactValidity(choice)) {
    const until = Date.parse(choice);
    return until > now && until <= end ? new Date(until).toISOString() : null;
  }
  if (choice === "end") return end > now ? new Date(end).toISOString() : null;
  if (choice !== "day" && choice !== "twoDays" && choice !== "threeDays") return null;
  const until = Math.ceil((now + HOURS[choice] * HOUR) / HOUR) * HOUR;
  return until < end ? new Date(until).toISOString() : null;
}

/** The validity a form reads as now: its first, 24 hours, is the request's end when that comes first. */
export const validityOf = (choice: string, now: number, expiresAt: string): string =>
  choice === "day" && validityUntil("day", now, expiresAt) === null ? "end" : choice;

/** The validities a lead allows now, each with its date in branch time; first, the exact one the
 * form holds, while it still can be. */
export function validityChoices(now: number, expiresAt: string, serverTime: string, held = "") {
  const exact = isExactValidity(held) ? validityUntil(held, now, expiresAt) : null;
  const choices = VALIDITIES.flatMap((value) => {
    const until = validityUntil(value, now, expiresAt);
    if (until === null) return [];
    return [
      { value, label: tp(`offers.compose.validities.${value}`, { date: formatDateTime(until, { now: serverTime }) }) },
    ];
  });
  return exact === null
    ? choices
    : [
        {
          value: held,
          label: tp("offers.compose.validities.exact", { date: formatDateTime(exact, { now: serverTime }) }),
        },
        ...choices,
      ];
}

const monthsWord = (months: number) => (months > 0 ? tp("leads.months", { count: months }) : tp("leads.noWarranty"));

/** Whether a warranty's months are one the form takes: whole, 0 to 60, more than 0 when the request
 * requires one. */
export const isWarranty = (months: number, required: boolean) =>
  Number.isInteger(months) && months >= 0 && months <= MOST_WARRANTY && !(required && months === 0);

/** The warranties a lead allows: "Sans garantie" only when the request doesn't require one; with the
 * months the form holds, in their order, when they're none of the five (the shop said them). */
export function warrantyChoices(required: boolean, held = "") {
  const months = /^\d{1,2}$/u.test(held) ? Number(held) : null;
  const list: number[] = WARRANTY_MONTHS.filter((one) => !required || one > 0);
  if (months !== null && isWarranty(months, required) && !list.includes(months)) {
    list.push(months);
    list.sort((one, other) => one - other);
  }
  return list.map((one) => ({
    value: String(one),
    label: one > 0 ? tp("leads.months", { count: one }) : tp("offers.compose.warrantyNone"),
  }));
}

/** The total for the requested quantity, or null while the price or the fees don't read. */
export function totalOf(fields: Pick<OfferFields, "unitPrice" | "fees">, quantity: number): number | null {
  const price = francsOf(fields.unitPrice);
  const fees = fields.fees.trim() === "" ? 0 : francsOf(fields.fees);
  if (price === null || price < 1 || fees === null) return null;
  return price * quantity + fees;
}

/** What the composer checks against: the lead as read, and the server's time now. */
export type OfferContext = {
  lead: Pick<LeadDetail, "revision" | "quantity" | "expiresAt" | "warranty" | "matches">;
  /** The photos of the actual item on the form (kept and picked). */
  photos: number;
  /** The server's time now, in milliseconds (`serverNowOf`). */
  now: number;
  /** The offer revised, whose fees and note a revision restates as read when they're unchanged. */
  revised?: Pick<OwnOffer, "fees" | "feeLines" | "note"> | null;
};

/** An offer's fees as the server holds them, to restate: only lines the contract takes (from 1). */
export const restatedFees = (offer: Pick<OwnOffer, "feeLines">) =>
  offer.feeLines.filter((fee) => fee.amount >= 1).map((fee) => ({ label: fee.label, amount_xof: fee.amount }));

/** F22's checks, on the phone, before it's sent; and the terms sent. */
export function checkOffer(
  fields: OfferFields,
  context: OfferContext,
): { errors: OfferErrors; terms: OfferTerms | null; match: OwnMatch | null } {
  const errors: OfferErrors = {};
  const { lead } = context;
  const match = lead.matches.find((one) => one.registration === fields.registration) ?? null;
  if (!match) errors.registration = tp("offers.compose.errors.registration");
  const currency = formatAmount(0).replace(/^0\s/u, "");
  const price = francsOf(fields.unitPrice);
  if (price === null || price < 1) errors.unitPrice = tp("offers.compose.errors.unitPrice", { currency });
  const fees = fields.fees.trim() === "" ? 0 : francsOf(fields.fees);
  if (fees === null) errors.fees = tp("offers.compose.errors.fees", { currency });
  const total = totalOf(fields, lead.quantity);
  if (total !== null && total > MAX_TOTAL)
    errors.total = tp("offers.compose.errors.total", { amount: formatAmount(MAX_TOTAL) });
  const months = Number(fields.warranty);
  const warrantyOk = /^\d{1,2}$/u.test(fields.warranty) && isWarranty(months, lead.warranty === "required");
  if (!warrantyOk) errors.warranty = tp("offers.compose.errors.warranty");
  const until = validityUntil(validityOf(fields.validity, context.now, lead.expiresAt), context.now, lead.expiresAt);
  if (until === null) errors.validity = tp("offers.compose.errors.validity");
  if (match?.condition === "used" && context.photos === 0) errors.photos = tp("offers.compose.errors.photo");
  if (Object.keys(errors).length > 0 || price === null || fees === null || until === null || !match)
    return { errors, terms: null, match };
  const revised = context.revised ?? null;
  // Fees left as they were keep their own lines; others are one line, "Frais obligatoires".
  const kept = revised && fees === revised.fees ? restatedFees(revised) : null;
  return {
    errors,
    match,
    terms: {
      intent_revision: lead.revision,
      quantity: lead.quantity,
      unit_price_xof: price,
      fees: kept ?? (fees > 0 ? [{ label: tp("offers.compose.fees"), amount_xof: fees }] : []),
      valid_until: until,
      warranty_months: months,
      ...(revised?.note ? { note: revised.note } : {}),
    },
  };
}

/** "Reconfirmer sans modification" (F26): the offer's terms as read, on the lead's current
 * revision; the server checks the stock again. */
export const reconfirmTermsOf = (offer: OwnOffer, lead: Pick<LeadDetail, "revision" | "quantity">): OfferTerms => ({
  intent_revision: lead.revision,
  quantity: lead.quantity,
  unit_price_xof: offer.unitPrice,
  fees: restatedFees(offer),
  valid_until: offer.validUntil,
  warranty_months: offer.warrantyMonths,
  ...(offer.note ? { note: offer.note } : {}),
  ...(offer.photoIds.length > 0 ? { photo_upload_ids: [...offer.photoIds] } : {}),
});

const countWord = (one: Parameters<typeof tp>[0], many: Parameters<typeof tp>[0], count: number) =>
  tp(count <= 1 ? one : many, { count });

/** « Neuf · 15 disponibles »: the chosen product's condition, and the units free here once they're counted
 * and read. */
const saysOf = (condition: string, free: number | null): string =>
  free === null
    ? condition
    : `${condition} · ${free === 0 ? tp("offers.compose.freeNone") : countWord("offers.compose.freeOne", "offers.compose.free", free)}`;

/** What the chosen product asks of the shop before its offer can go (T22). */
function stockNoteOf(
  product: OwnProduct | undefined,
  stock: OwnLine | null | "unread" | undefined,
  quantity: number,
): string | null {
  if (product && product.availability !== "available") return tp("offers.compose.notAvailable");
  if (stock === "unread") return tp("offers.compose.stockUnread");
  if (stock === null) return tp("offers.compose.stockNone");
  return stock && stock.counts.free < quantity ? tp("offers.compose.stockShort") : null;
}

/** The answer page's view: what the buyer wants, the branch's matched products with the stock read for
 * the chosen one, the choices from the server's time. */
export function composeOf(
  lead: LeadDetail,
  registrations: readonly OwnProduct[] | null,
  stock: OwnLine | null | "unread" | undefined,
  fields: OfferFields,
  photos: OfferPhotoItem[],
  /** The server's time now, in milliseconds (`serverNowOf`), for the validities (T1). */
  now: number,
  /** A revision of the offer already sent. */
  revising = false,
): ComposeView {
  const match = lead.matches.find((one) => one.registration === fields.registration) ?? null;
  const total = totalOf(fields, lead.quantity);
  const several = lead.quantity > 1;
  const fees = francsOf(fields.fees) ?? 0;
  const free = match && stock && stock !== "unread" ? stock.counts.free : null;
  const until = validityUntil(validityOf(fields.validity, now, lead.expiresAt), now, lead.expiresAt);
  return {
    title: tp(revising ? "offers.compose.reviseTitle" : "leads.titles.open"),
    ask: askOf(lead),
    matches: lead.matches.map((one) => {
      const view = matchOf(one);
      return { ...view, says: saysOf(view.condition, one === match ? free : null) };
    }),
    choose: lead.matches.length > 1 || (!revising && unlisted(lead)),
    stockNote: match
      ? stockNoteOf(
          registrations?.find((one) => one.id === match.registration),
          stock,
          lead.quantity,
        )
      : null,
    priceLabel: tp(several ? "offers.compose.unitPriceEach" : "offers.compose.unitPrice"),
    total:
      total !== null && (several || fees > 0)
        ? {
            label: countWord("leads.totalOne", "leads.total", lead.quantity),
            value: formatAmount(total),
            testID: "offer-total",
          }
        : null,
    send: total === null ? tp("offers.compose.send") : tp("offers.compose.sendAmount", { amount: formatAmount(total) }),
    sendSpoken:
      total === null
        ? tp("offers.compose.send")
        : tp("offers.compose.sendAmountSpoken", { amount: spokenAmount(total) }),
    validity: validityOf(fields.validity, now, lead.expiresAt),
    until:
      until === null ? null : tp("offers.compose.until", { date: formatDateTime(until, { now: lead.serverTime }) }),
    confirm: several ? tp("offers.compose.confirmMany", { count: lead.quantity }) : tp("offers.compose.confirm"),
    warranties: warrantyChoices(lead.warranty === "required", fields.warranty),
    validities: validityChoices(now, lead.expiresAt, lead.serverTime, fields.validity),
    used: match?.condition === "used",
    photos,
    photosFull: photos.length >= MOST_PHOTOS,
  };
}

/** A photo's line in the composer: kept from the offer, or picked to send. */
export const photoItem = (key: string, index: number, kept: boolean): OfferPhotoItem => ({
  key,
  label: tp(kept ? "offers.compose.photoKept" : "offers.compose.photoPicked", { n: index + 1 }),
  removeLabel: tp("offers.compose.photoRemoveOf", { n: index + 1 }),
});

/** What every offer card says, from its terms. */
type CardTerms = {
  match: Pick<OwnMatch, "variant" | "condition" | "alternative">;
  quantity: number;
  unitPrice: number;
  fees: number;
  total: number;
  warrantyMonths: number;
  validUntil: string;
  /** The server's time: a date's year is written against it (FQ29). */
  now: string;
};

function cardViewOf(terms: CardTerms): OfferCardView {
  const totalLabel = countWord("leads.totalOne", "leads.total", terms.quantity);
  return {
    card: shortCardOf(terms.match.variant),
    alternative: terms.match.alternative,
    total: {
      label: totalLabel,
      value: formatAmount(terms.total),
      spoken: `${totalLabel}, ${spokenAmount(terms.total)}`,
      testID: "offer-card-total",
    },
    rows: [
      ...priceRows(terms),
      {
        label: tp("leads.condition"),
        value: conditionWord(terms.match.condition),
        testID: "offer-card-condition",
      },
      { label: tp("leads.offerWarranty"), value: monthsWord(terms.warrantyMonths), testID: "offer-card-warranty" },
      {
        label: tp("leads.validity"),
        value: formatDateTime(terms.validUntil, { now: terms.now }),
        testID: "offer-card-validity",
      },
    ],
  };
}

/** The card of an offer on its way, from the terms checked (`checkOffer`). */
export function sentCardOf(match: OwnMatch, terms: OfferTerms, now: string): OfferCardView {
  const fees = terms.fees.reduce((sum, fee) => sum + fee.amount_xof, 0);
  return cardViewOf({
    match,
    quantity: terms.quantity,
    unitPrice: terms.unit_price_xof,
    fees,
    total: terms.unit_price_xof * terms.quantity + fees,
    warrantyMonths: terms.warranty_months,
    validUntil: terms.valid_until,
    now,
  });
}

/** The branch's offer as its page shows it. */
export const offerCardOf = (offer: OwnOffer): OfferCardView =>
  cardViewOf({
    match: offer,
    quantity: offer.quantity,
    unitPrice: offer.unitPrice,
    fees: offer.fees,
    total: offer.total,
    warrantyMonths: offer.warrantyMonths,
    validUntil: offer.validUntil,
    now: offer.serverTime,
  });

/** The offer's state as its page says it: neutral words, no reason (FQ69), nothing about whether the
 * buyer sees it (T8). */
function statusOf(offer: OwnOffer, lead: LeadDetail | null): OfferStatus | null {
  const now = offer.serverTime;
  switch (offer.state) {
    case "to_reconfirm":
      return {
        icon: "refresh",
        title: tp("offers.page.reconfirmTitle"),
        // The quantity only when it's what changed, as read: never guessed.
        body:
          lead && lead.quantity !== offer.quantity
            ? tp(lead.quantity === 1 ? "offers.page.reconfirmBodyOne" : "offers.page.reconfirmBody", {
                count: lead.quantity,
              })
            : tp("offers.page.reconfirmBodyChanged"),
      };
    case "declined":
      return {
        icon: "info",
        title: tp("offers.page.declinedLine"),
        body: tp("offers.page.declinedBody"),
      };
    case "withdrawn":
      return { icon: "info", title: tp("offers.page.withdrawnLine") };
    case "expired":
      return {
        icon: "clock",
        title: tp("offers.page.expiredLine", { date: formatDateTime(offer.validUntil, { now }) }),
        body: lead?.state === "open" ? tp("offers.page.expiredBody") : undefined,
      };
    case "reserved": {
      // A revision the buyer reserved is the version in force (F24); a first version says so alone.
      const revised = offer.version > 1;
      const at = revised ? "offers.page.acceptedAt" : "offers.page.reservedAt";
      const when = offer.acceptedAt ? whenOf((date) => tp(at, { date }), offer.acceptedAt, now) : undefined;
      return revised
        ? {
            icon: "check",
            title: tp("offers.page.acceptedLine", { version: offer.version }),
            body: tp("offers.page.acceptedBody"),
            when,
          }
        : { icon: "check", title: tp("offers.page.reservedLine"), when };
    }
    case "ended":
      return { icon: "info", title: tp("leads.closedBody") };
    default:
      return null;
  }
}

/** Whether the lead takes a revision now: open, and not past its expiry by the server's time (T1). */
const leadOpen = (lead: LeadDetail | null) =>
  lead !== null && lead.state === "open" && Date.parse(lead.expiresAt) > Date.parse(lead.serverTime);

/** « Avant (version 1) : 170 000 F CFA pour 1 article »: the total the buyer's version replaced, where
 * it differs or was for another quantity; null otherwise, so nothing is said twice. */
export function replacedTotalOf(offer: OwnOffer): OfferPageView["replaced"] {
  const before = offer.previous;
  if (!before || (before.total === offer.total && (before.quantity ?? offer.quantity) === offer.quantity)) return null;
  const said = (amount: string) => {
    const values = { version: before.version, amount };
    if (before.quantity === null) return tp("offers.page.replaced", values);
    if (before.quantity === 1) return tp("offers.page.replacedOne", values);
    return tp("offers.page.replacedFor", { ...values, count: before.quantity });
  };
  return { text: said(formatAmount(before.total)), spoken: said(spokenAmount(before.total)) };
}

/** M06's page for the branch's offer, by its state; the lead (read alongside, null when it can't
 * be) gives its current revision. */
export function offerPageOf(offer: OwnOffer, lead: LeadDetail | null): OfferPageView {
  const now = offer.serverTime;
  const sent = formatDateTime(offer.sentAt, { now });
  // A revision stays on the offer's own registration: none while the lead no longer matches it.
  const open = leadOpen(lead) && (lead?.matches.some((one) => isOffersMatch(offer, one)) ?? false);
  const reconfirm =
    offer.state === "to_reconfirm" && lead
      ? {
          current: {
            title: lead.product.title,
            line: tp("offers.page.currentLine", {
              title: lead.product.title,
              condition: leadConditionWord(lead.condition),
              count: lead.quantity,
            }),
            required: requiredLine(lead.requirements),
          },
          kept: {
            title: tp("offers.page.kept"),
            card: cardOf(offer.variant),
            rows: [
              { label: tp("offers.page.keptQuantity"), value: String(offer.quantity), testID: "offer-kept-quantity" },
              { label: tp("leads.unitPrice"), value: formatAmount(offer.unitPrice) },
              {
                label: countWord("leads.oldTotalOne", "leads.oldTotal", offer.quantity),
                value: formatAmount(offer.total),
                testID: "offer-kept-total",
              },
            ],
          },
          sameQuantity: lead.quantity === offer.quantity && open,
          adjust: !open
            ? null
            : lead.quantity === offer.quantity
              ? tp("offers.page.adjustSame")
              : tp(lead.quantity === 1 ? "offers.page.adjustOne" : "offers.page.adjust", { count: lead.quantity }),
        }
      : null;
  const taken = offer.state === "reserved";
  return {
    title: tp(taken && offer.version > 1 ? "offers.page.titles.accepted" : `offers.page.titles.${offer.state}`),
    status: statusOf(offer, lead),
    taken,
    replaced: taken ? replacedTotalOf(offer) : null,
    line: {
      text: tp("offers.page.sentAt", { date: sent }),
      spoken: tp("offers.page.sentAt", { date: formatFullDateTime(offer.sentAt) }),
    },
    card: offerCardOf(offer),
    reconfirm,
    revise: open && (offer.state === "sent" || offer.state === "to_reconfirm" || offer.state === "expired"),
    // Nothing to withdraw once it's expired: the buyer can't reserve it (part 6's F17 draws its revision
    // alone).
    withdraw: offer.state === "sent" || offer.state === "to_reconfirm",
    // An expired offer whose request takes none any more has only the way back, as a withdrawn one's.
    backToLeads:
      offer.state === "ended" || offer.state === "withdrawn" || (offer.state === "expired" && lead !== null && !open)
        ? "dock"
        : offer.state === "declined"
          ? "link"
          : null,
  };
}

/** One of « Mes réponses »' cards. */
export function offerListCardOf(offer: OfferSummary, now: string): OfferListCard {
  const card = cardOf(offer.variant);
  const badge = tp(`leads.badges.${offer.state}`);
  const label = countWord("leads.yourTotalOne", "leads.yourTotal", offer.quantity);
  const holds = offer.state === "sent" || offer.state === "to_reconfirm" || offer.state === "reserved";
  const when = holds
    ? whenOf((date) => tp("leads.validUntil", { date }), offer.validUntil, now)
    : whenOf((date) => tp("offers.page.sentAt", { date }), offer.sentAt, now);
  return {
    id: offer.id,
    title: card.title,
    card,
    badge,
    alternative: offer.alternative,
    total: { label, value: formatAmount(offer.total), testID: `offers-total-${offer.id}` },
    when,
    spoken: [
      tp("offers.list.openOn", { title: card.title }),
      badge,
      offer.alternative ? tp("leads.alternative") : null,
      `${label} ${spokenAmount(offer.total)}`,
      when.spoken,
      photoHeard(card.photo),
    ]
      .filter(Boolean)
      .join(". "),
  };
}
