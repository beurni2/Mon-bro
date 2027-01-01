// A client's request in words (M05; strings/pro.json "leads"; docs/plans/stage-2-app-pro-demandes.md): what
// the list's cards and the detail show of a lead, the branch's matched registrations and its offer,
// and which of F17 to F21 a lead reads as. The flow (src/pro/LeadsFlow.tsx) and the Lab use the same
// functions, so the Lab's states are the app's.
import { formatAmount, formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type {
  BranchOfferState,
  LeadCondition,
  LeadDetail,
  OwnLead,
  OwnMatch,
  OwnOffer,
  OwnRequirement,
} from "../api/leads.ts";
import type { OwnCard } from "../api/products.ts";
import { tp } from "../copy/index.ts";
import type { RequestReportWords } from "../requests/reportFlow.ts";
import { unsaid } from "../requests/terms.ts";
import type {
  AskView,
  LeadCardView,
  LeadKind,
  LeadPageView,
  MatchView,
  OfferView,
  Row,
  When,
} from "../screens/Leads.tsx";
import type { CardView } from "../screens/Products.tsx";
import { cardOf } from "./ProductsFlow.tsx";
import { cardWords, conditionWord } from "./productWords.ts";

/** A date in branch time, and in full for a screen reader (T4). */
export const whenOf = (words: (date: string) => string, at: string, now: string): When => ({
  text: words(formatDateTime(at, { now })),
  spoken: words(formatFullDateTime(at)),
});

export const leadConditionWord = (condition: LeadCondition) => tp(`leads.conditions.${condition}`);

/** A requirement's value as the lead says it: the catalog's words, at least or at most when it
 * compares so, after its label when they're a bare number ("Ports HDMI au moins 2"); a yes-or-no one by
 * its label ("Wi-Fi"), or "Wi-Fi : Non". */
function requiredWord(requirement: OwnRequirement): string {
  if (requirement.yes !== undefined)
    return requirement.yes
      ? requirement.label
      : tp("products.attributeOf", { label: requirement.label, value: requirement.display });
  const value = valueWord(requirement);
  return /\p{L}/u.test(requirement.display) ? value : `${requirement.label} ${value}`;
}

/** A requirement's value alone ("Oui", "au moins 43 pouces"), as M06 / Explication shows it. */
export function valueWord(requirement: OwnRequirement): string {
  if (requirement.comparison === "at_least") return tp("leads.atLeast", { value: requirement.display });
  if (requirement.comparison === "at_most") return tp("leads.atMost", { value: requirement.display });
  return requirement.display;
}

const wordsWith = (requirements: readonly OwnRequirement[], importance: OwnRequirement["importance"]) =>
  requirements.filter((one) => one.importance === importance).map(requiredWord);

/** "43 pouces · Smart TV · Wi-Fi": what the buyer requires; null when nothing is. */
export function requiredLine(requirements: readonly OwnRequirement[]): string | null {
  return wordsWith(requirements, "required").join(" · ") || null;
}

/** « 1 article · Neuf », « 2 articles · Neuf ou d’occasion ». */
const quantityLine = (lead: { quantity: number; condition: LeadCondition }) =>
  [countWord("leads.article", "leads.articles", lead.quantity), leadConditionWord(lead.condition)].join(" · ");

/** One of the branch's products on a request's pages: its name, and what its card states beyond it. */
export const shortCardOf = (variant: OwnCard): CardView => ({
  ...cardOf(variant),
  line: unsaid(variant.title, cardWords(variant)).join(" · "),
});

/** One of the branch's products the lead matched. */
export const matchOf = (match: OwnMatch): MatchView => ({
  ...shortCardOf(match.variant),
  registration: match.registration,
  condition: conditionWord(match.condition),
  alternative: match.alternative,
});

/** The badge on F16's card: a lead that ended (FQ69: the same words whatever ended it), one past its
 * expiry by the list's server time (T1), the branch's offer, or a pause; none for a plain open lead. */
export function badgeOf(lead: Pick<OwnLead, "state" | "offerState" | "expiresAt">, now: string): string | null {
  if (lead.state === "ended") return tp("leads.badges.leadEnded");
  if (expiredAt(lead, now)) return tp("leads.badges.leadExpired");
  if (lead.offerState) return tp(`leads.badges.${lead.offerState}`);
  if (lead.state === "paused") return tp("leads.badges.paused");
  return null;
}

/** « Expire le 9 décembre à 10 h », or « Expirée le … » once it has, by the server's time (T1). */
const expiryOf = (lead: Pick<OwnLead, "state" | "expiresAt">, now: string): When =>
  whenOf((date) => tp(expiredAt(lead, now) ? "leads.expired" : "leads.expires", { date }), lead.expiresAt, now);

/** One of the list's cards: the product, what the buyer requires beyond its name, how many and in
 * what condition, until when (docs/plans/simple-answer.md). */
export function leadCardOf(lead: OwnLead, now: string): LeadCardView {
  return {
    id: lead.id,
    title: lead.title,
    badge: badgeOf(lead, now),
    needs: unsaid(lead.title, wordsWith(lead.requirements, "required")).join(" · ") || null,
    terms: quantityLine(lead),
    note: lead.cheaper ? tp("leads.cheaperShort") : null,
    expires: whenOf((date) => tp("leads.answerBefore", { date }), lead.expiresAt, now),
  };
}

/** Which offer the detail shows: one to reconfirm, then one sent or reserved, else the last. */
export function currentOffer<T extends { state: BranchOfferState }>(offers: readonly T[]): T | null {
  return (
    offers.find((one) => one.state === "to_reconfirm") ??
    offers.find((one) => one.state === "sent" || one.state === "reserved") ??
    offers.at(-1) ??
    null
  );
}

/** Whether a lead past its expiry by the server's time of the answer (T1): it reads as expired,
 * whatever a job has done yet. */
export const expiredAt = (lead: { state: string; expiresAt: string }, serverTime: string) =>
  lead.state !== "ended" && Date.parse(lead.expiresAt) <= Date.parse(serverTime);

/** Which of F17 to F21 the lead reads as; "gone" for one the branch may no longer read (T7). */
export function kindOf(lead: LeadDetail | null): LeadKind {
  if (!lead) return "gone";
  if (lead.state === "ended") return "closed";
  if (expiredAt(lead, lead.serverTime)) return "expired";
  const offer = currentOffer(lead.offers);
  if (offer?.state === "to_reconfirm") return "reconfirm";
  if (offer) return "answered";
  return lead.state === "paused" ? "paused" : "open";
}

/** Whether the branch may answer it now (slice 6's "Préparer une offre"): open, not expired,
 * nothing to reconfirm, and not answered yet (T26, spec §4). */
export const answerable = (lead: LeadDetail | null) => kindOf(lead) === "open";

/** Whether the branch must add the product before it can answer: a request sent to its category's shops, whose buyer
 * takes no other product (ADR-094). */
export const toAdd = (lead: LeadDetail | null) => lead !== null && answerable(lead) && lead.matches.length === 0;

/** Whether a request sent to a category's shops asks for something the branch isn't known to have: what it may offer are
 * its other products, or any of them for the buyer's own words. None is chosen for it, and it may add the one asked for
 * (ADR-094). */
export const unlisted = (lead: Pick<LeadDetail, "category" | "product" | "matches">) =>
  lead.category !== undefined && (lead.product.kind === "wanted" || lead.matches.every((one) => one.alternative));

/** Whether M05 offers « Conversation avec l’acheteur » (part 6d, part 3): the branch may write first
 * (open, nothing sent yet: `openLeadThread`), or the thread exists (read, and written while open). An
 * answered lead without one opens it from its offer's page. */
export const conversable = (lead: LeadDetail | null) => lead !== null && (lead.threadId !== null || answerable(lead));

/** Whether M05 offers « Signaler cette demande »: while the request is open to the branch, answered or
 * not, as the server admits a report (one that ended, expired or paused answers NOT_FOUND). */
export const reportable = (lead: LeadDetail | null) =>
  lead !== null && lead.state === "open" && !expiredAt(lead, lead.serverTime);

/** Reporting a request (M05; spec §19): the reasons in a message's words, and one of its own; a request
 * that isn't for the shop is counted, never reviewed, so its thanks promise nothing (FQ102). */
export const leadReportWords = (): RequestReportWords => ({
  label: tp("leads.report.action"),
  done: tp("leads.report.done"),
  thanks: (reason) => ({
    title: tp("leads.report.done"),
    body: tp(reason === "not_relevant" ? "leads.report.thanksNotRelevant" : "leads.report.thanks"),
  }),
  title: tp("leads.report.action"),
  question: tp("leads.report.question"),
  reason: (reason) =>
    reason === "not_relevant" ? tp("leads.report.notRelevant") : tp(`thread.report.reasons.${reason}`),
  noteLabel: tp("thread.report.note"),
  noteHint: tp("thread.report.noteHint"),
  privacy: tp("leads.report.private"),
  send: tp("thread.report.send"),
  sending: tp("thread.report.sending"),
  cancel: tp("thread.report.cancel"),
});

const countWord = (one: Parameters<typeof tp>[0], many: Parameters<typeof tp>[0], count: number) =>
  tp(count <= 1 ? one : many, { count });

/** An offer's price for one and its fees, each only when it isn't its total said twice: for several
 * articles, or with fees. */
export function priceRows(offer: { quantity: number; unitPrice: number; fees: number }): Row[] {
  const rows: Row[] = [];
  if (offer.quantity > 1 || offer.fees > 0)
    rows.push({
      label: tp("leads.unitPrice"),
      value: formatAmount(offer.unitPrice),
      testID: "offer-card-unit-price",
    });
  if (offer.fees > 0)
    rows.push({ label: tp("leads.fees"), value: formatAmount(offer.fees), testID: "offer-card-fees" });
  return rows;
}

/** The branch's offer as F18, F20 and F21 show it. */
export function offerOf(offer: OwnOffer): OfferView {
  const now = offer.serverTime;
  const total = formatAmount(offer.total);
  const warranty =
    offer.warrantyMonths > 0 ? tp("leads.months", { count: offer.warrantyMonths }) : tp("leads.noWarranty");
  return {
    badge: tp(`leads.badges.${offer.state}`),
    card: shortCardOf(offer.variant),
    rows: [
      {
        label: countWord("leads.yourTotalOne", "leads.yourTotal", offer.quantity),
        value: total,
        testID: "lead-offer-total",
      },
      { label: tp("leads.offerWarranty"), value: warranty, testID: "lead-offer-warranty" },
    ],
    history: [
      { label: tp("leads.condition"), value: conditionWord(offer.condition) },
      ...priceRows(offer),
      { label: countWord("leads.totalOne", "leads.total", offer.quantity), value: total, testID: "lead-offer-total" },
      { label: tp("leads.offerWarranty"), value: warranty },
      { label: tp("leads.validity"), value: formatDateTime(offer.validUntil, { now }) },
    ],
    oldTotal: {
      label: countWord("leads.oldTotalOne", "leads.oldTotal", offer.quantity),
      value: total,
      testID: "lead-offer-total",
    },
    validUntil: whenOf((date) => tp("leads.validUntil", { date }), offer.validUntil, now),
  };
}

/** What the buyer wants, each thing once (docs/plans/simple-answer.md): the product as the request
 * names it, with its brand or « Toutes marques » and what's required beyond its name; how many, in what
 * condition, and the warranty when one is asked; what they'd rather have; their words and their photo;
 * until when. Whatever they left open asks nothing of the shop, and has no line. */
export function askOf(lead: LeadDetail): AskView {
  const { product } = lead;
  const line = [
    ...unsaid(product.title, [product.brand ?? (product.kind === "family" ? tp("leads.allBrands") : "")]),
    ...unsaid(product.title, wordsWith(lead.requirements, "required")),
  ]
    .filter((one) => one !== "")
    .join(" · ");
  const wishes = [
    ...wordsWith(lead.requirements, "preferred"),
    ...(lead.warranty === "preferred" ? [tp("leads.warrantyWished")] : []),
  ];
  return {
    card: {
      id: lead.id,
      title: product.title,
      line,
      named: line ? tp("products.named", { title: product.title, line }) : product.title,
      photo: product.image ?? null,
    },
    terms: [
      quantityLine(lead),
      ...(lead.warranty === "required" ? [tp("leads.warrantyRequired")] : []),
      ...(lead.acceptsAlternatives ? [] : [tp("leads.exactOnly")]),
    ].join(" · "),
    wishes: wishes.length > 0 ? tp("leads.wishes", { values: wishes.join(" · ") }) : null,
    note: lead.cheaper
      ? tp("leads.cheaper")
      : lead.category
        ? tp("leads.toCategory", { category: lead.category })
        : null,
    words: wordsOf(lead),
    photos: lead.photos,
    expires: expiryOf(lead, lead.serverTime),
  };
}

/** The buyer's own words: none when they wrote none, which the server holds as the product's title
 * (FQ106), already at the head of the page. */
const wordsOf = ({ description, product }: LeadDetail): string | null => {
  const words = description.trim();
  return words === "" || words === product.title ? null : words;
};

/** The detail's whole view: the state it reads as, its title, and what each part shows. */
export function leadPageOf(lead: LeadDetail | null, offer: OwnOffer | null): LeadPageView {
  const kind = kindOf(lead);
  const shown = offer ? offerOf(offer) : null;
  return {
    kind,
    title: tp(`leads.titles.${kind}`),
    ask: lead ? askOf(lead) : null,
    offer: shown,
    awaitsOffer: lead !== null && currentOffer(lead.offers) !== null && offer === null,
  };
}
