// Demandes in words (M05; strings/pro.json "leads"; docs/plans/stage-2-app-pro-demandes.md): what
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
import type { OwnProduct } from "../api/products.ts";
import { tp } from "../copy/index.ts";
import type { RequestReportWords } from "../requests/reportFlow.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";
import type {
  LeadCardView,
  LeadKind,
  LeadPageView,
  MatchView,
  OfferView,
  RequestView,
  Row,
  Said,
  When,
} from "../screens/Leads.tsx";
import { cardOf } from "./ProductsFlow.tsx";
import { availabilityWord, conditionWord } from "./productWords.ts";

/** A date in branch time, and in full for a screen reader (T4). */
export const whenOf = (words: (date: string) => string, at: string, now: string): When => ({
  text: words(formatDateTime(at, { now })),
  spoken: words(formatFullDateTime(at)),
});

export const leadConditionWord = (condition: LeadCondition) => tp(`leads.conditions.${condition}`);

/** A requirement's value as the lead says it: the catalog's words, at least or at most when it
 * compares so; a yes-or-no one by its label ("Wi-Fi"), or "Wi-Fi : Non". */
function requiredWord(requirement: OwnRequirement): string {
  if (requirement.yes !== undefined)
    return requirement.yes
      ? requirement.label
      : tp("products.attributeOf", { label: requirement.label, value: requirement.display });
  return valueWord(requirement);
}

/** A requirement's value alone ("Oui", "au moins 43 pouces"), as M06 / Explication shows it. */
export function valueWord(requirement: OwnRequirement): string {
  if (requirement.comparison === "at_least") return tp("leads.atLeast", { value: requirement.display });
  if (requirement.comparison === "at_most") return tp("leads.atMost", { value: requirement.display });
  return requirement.display;
}

/** "43 pouces · Smart TV · Wi-Fi": what the buyer requires; null when nothing is. */
export function requiredLine(requirements: readonly OwnRequirement[]): string | null {
  const required = requirements.filter((one) => one.importance === "required").map(requiredWord);
  return required.length > 0 ? required.join(" · ") : null;
}

/** What the buyer requires, one a line, as part 6 draws the request (F11, R01): « Smart TV · obligatoire »;
 * null when nothing is. */
const requiredLines = (requirements: readonly OwnRequirement[]): string | null => {
  const required = requirements.filter((one) => one.importance === "required");
  return required.length > 0
    ? required.map((one) => tp("offers.guide.explainRequired", { label: requiredWord(one) })).join("\n")
    : null;
};

/** Quantité, État and Exigences, as the list's cards and the request list them. */
function termRows(
  lead: { id: string; quantity: number; condition: LeadCondition; requirements: OwnRequirement[] },
  required: string | null,
) {
  const rows: Row[] = [
    { label: tp("leads.quantity"), value: String(lead.quantity), testID: `leads-quantity-${lead.id}` },
    { label: tp("leads.condition"), value: leadConditionWord(lead.condition), testID: `leads-condition-${lead.id}` },
  ];
  if (required) rows.push({ label: tp("leads.requirements"), value: required, testID: `leads-required-${lead.id}` });
  return rows;
}

/** The branch's matched registration alone, as the list's cards name it (part 6's F09). */
const matchCardOf = (match: OwnMatch): MatchView => ({
  ...cardOf(match.variant),
  registration: match.registration,
  alternative: match.alternative,
  rows: [],
});

/** A match on the request's own screen: its condition, then what Mes produits says of its registration
 * when the branch's list has it ("Inscription · Active", "Disponibilité"). */
export function matchOf(match: OwnMatch, registrations: readonly OwnProduct[] | null): MatchView {
  const registration = registrations?.find((one) => one.id === match.registration);
  const rows: Row[] = [{ label: tp("leads.condition"), value: conditionWord(match.condition) }];
  if (registration)
    rows.push(
      {
        label: tp("leads.registration"),
        value: tp(`leads.registrationStates.${registration.state}`),
        testID: `leads-registration-${match.registration}`,
      },
      { label: tp("products.availabilityLabel"), value: availabilityWord(registration.availability) },
    );
  return { ...matchCardOf(match), rows };
}

/** The badge on F16's card: a lead that ended (FQ69: the same words whatever ended it), one past its
 * expiry by the list's server time (T1), the branch's offer, or a pause; none for a plain open lead. */
export function badgeOf(lead: Pick<OwnLead, "state" | "offerState" | "expiresAt">, now: string): string | null {
  if (lead.state === "ended") return tp("leads.badges.leadEnded");
  if (expiredAt(lead, now)) return tp("leads.badges.leadExpired");
  if (lead.offerState) return tp(`leads.badges.${lead.offerState}`);
  if (lead.state === "paused") return tp("leads.badges.paused");
  return null;
}

/** « Recherche RCH7-K4TX », or with its version (F17 to F20): letter by letter to a screen reader. */
function referenceOf(reference: string, revision?: number): Said {
  const said = (shown: string) =>
    revision === undefined
      ? tp("leads.reference", { reference: shown })
      : tp("leads.referenceVersion", { reference: shown, revision });
  return { text: said(shownReference(reference)), spoken: said(spokenReference(reference)) };
}

/** One of the list's cards (F16; part 6's F09). */
export function leadCardOf(lead: OwnLead, now: string): LeadCardView {
  return {
    id: lead.id,
    reference: referenceOf(lead.reference),
    title: lead.title,
    badge: badgeOf(lead, now),
    rows: termRows(lead, requiredLine(lead.requirements)),
    expires: whenOf((date) => tp("leads.expires", { date }), lead.expiresAt, now),
    matches: lead.matches.map(matchCardOf),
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

/** The branch's offer as F18, F20 and F21 show it. */
export function offerOf(offer: OwnOffer): OfferView {
  const now = offer.serverTime;
  const total = formatAmount(offer.total);
  const warranty =
    offer.warrantyMonths > 0 ? tp("leads.months", { count: offer.warrantyMonths }) : tp("leads.noWarranty");
  return {
    badge: tp(`leads.badges.${offer.state}`),
    card: cardOf(offer.variant),
    rows: [
      {
        label: countWord("leads.yourTotalOne", "leads.yourTotal", offer.quantity),
        value: total,
        testID: "lead-offer-total",
      },
      { label: tp("leads.offerWarranty"), value: warranty, testID: "lead-offer-warranty" },
    ],
    history: [
      { label: tp("leads.offeredQuantity"), value: String(offer.quantity) },
      { label: tp("leads.condition"), value: conditionWord(offer.condition) },
      { label: tp("leads.unitPrice"), value: formatAmount(offer.unitPrice) },
      { label: tp("leads.fees"), value: formatAmount(offer.fees) },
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

/** The request as F17's first card shows it: the product as the request names it ("Toutes
 * marques" for a family without a brand), its revision, its terms and the buyer's preferences. */
export function requestOf(lead: LeadDetail): RequestView {
  const { product } = lead;
  const line = product.brand ?? (product.kind === "family" ? tp("leads.allBrands") : "");
  const preferences: Row[] = lead.requirements
    .filter((one) => one.importance === "preferred")
    .map((one) => ({
      label: tp("leads.preference", { label: one.label }),
      value: valueWord(one),
      testID: `lead-preference-${one.key}`,
    }));
  return {
    card: {
      id: lead.id,
      title: product.title,
      line,
      named: line ? tp("products.named", { title: product.title, line }) : product.title,
      photo: product.image ?? null,
      photoKind: product.kind === "family" ? "representative" : "exact",
    },
    version: referenceOf(lead.reference, lead.revision),
    rows: [
      ...termRows(lead, requiredLines(lead.requirements)),
      ...preferences,
      { label: tp("leads.warranty"), value: tp(`leads.warranties.${lead.warranty}`), testID: "lead-warranty" },
      {
        label: tp("leads.alternatives"),
        value: tp(lead.acceptsAlternatives ? "leads.alternativesYes" : "leads.alternativesNo"),
        testID: "lead-alternatives",
      },
    ],
    expires: whenOf((date) => tp("leads.expires", { date }), lead.expiresAt, lead.serverTime),
  };
}

/** The buyer's own words: none when they wrote none, which the server holds as the product's title
 * (FQ106), already at the head of the page. */
const wordsOf = ({ description, product }: LeadDetail): string | null => {
  const words = description.trim();
  return words === "" || words === product.title ? null : words;
};

/** The detail's whole view: the state it reads as, its title, and what each part shows. */
export function leadPageOf(
  lead: LeadDetail | null,
  offer: OwnOffer | null,
  registrations: readonly OwnProduct[] | null,
): LeadPageView {
  const kind = kindOf(lead);
  const shown = offer ? offerOf(offer) : null;
  return {
    kind,
    title: tp(`leads.titles.${kind}`),
    request: lead ? requestOf(lead) : null,
    reference: lead ? referenceOf(lead.reference) : null,
    description: lead ? wordsOf(lead) : null,
    photos: lead?.photos ?? [],
    matches: lead?.matches.map((match) => matchOf(match, registrations)) ?? [],
    offer: shown,
    awaitsOffer: lead !== null && currentOffer(lead.offers) !== null && offer === null,
    suspended:
      kind === "reconfirm" && offer
        ? tp(offer.quantity <= 1 ? "leads.suspendedBodyOne" : "leads.suspendedBody", {
            count: offer.quantity,
            revision: offer.intentRevision,
          })
        : null,
    seenAt:
      kind === "expired" && lead
        ? {
            text: formatDateTime(lead.serverTime, { now: lead.serverTime }),
            spoken: formatFullDateTime(lead.serverTime),
          }
        : null,
  };
}
