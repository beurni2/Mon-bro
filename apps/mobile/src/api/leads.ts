// Espace Pro's Demandes (M05; spec §5, §18; cat §7, §8.1; ai §7.2; T7, T8, T14, T20, T65;
// docs/plans/stage-2-app-pro-demandes.md): the active branch's leads, one lead, and the branch's own
// offer on it. Every read names the branch in its path (T20), and an answer naming another branch is
// taken as no answer.
// - The list is read whole, every page, and kept on the phone for reading offline (T52), each lead
//   field by field (`ownLead`, a whitelist): the server sends no budget, buyer name or phone (T8;
//   FQ48), and a field it adds later never reaches the phone's storage. The contract gives the full
//   current set, never a delta, so each answer replaces the copy and a lead the branch may no longer
//   read leaves the phone with it (T65).
// - One lead holds the buyer's reference photos through signed URLs (T14) and the branch's offer its
//   price: both stay in memory (`src/api/keys.ts`: neither is a persisted shape). A lead the branch
//   may not read answers NOT_FOUND like one that doesn't exist (T7), read here as null, never as
//   lost access to the branch.
// - A lead reported (`reportIntent`; spec §19; cat §13.3): to Studio's moderation, or as not for this
//   shop, which is counted and never moderated (FQ102). The buyer isn't told.
import { commandHeaders } from "./commands.ts";
import { privatePhoto, type PrivatePhoto } from "./photos.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { ownCard, ownImage, type OwnCard, type OwnImage } from "./products.ts";
import type { Send } from "./session.ts";
import {
  isBranchOffer,
  isLead,
  isLeadPage,
  isReportReceipt,
  type BranchOfferBody,
  type LeadBody,
  type LeadPageBody,
  type LeadSummaryBody,
  type ReportReceiptBody,
} from "./shapes.ts";
import { REPORT_REASONS } from "./threads.ts";

export type LeadState = LeadSummaryBody["state"];
export type BranchOfferState = NonNullable<LeadSummaryBody["offer_state"]>;
export type LeadCondition = LeadSummaryBody["condition"];

/** A requirement as the lead shows it: its label and the catalog's words for its value. */
export type OwnRequirement = {
  key: string;
  label: string;
  display: string;
  importance: "required" | "preferred";
  /** A yes-or-no attribute's value; none for the others. */
  yes?: boolean | undefined;
  /** A number compared at least or at most; none when it must be equal. */
  comparison?: "at_least" | "at_most" | undefined;
};

/** One of the branch's registrations the lead matched (ai §7.2). */
export type OwnMatch = {
  registration: string;
  variant: OwnCard;
  condition: "new" | "used";
  alternative: boolean;
};

/** A lead as Demandes keeps it on the phone. */
export type OwnLead = {
  id: string;
  /** The request's short reference (FQ48): a label the shop and the buyer both say, never a way in
   * (T7) and nothing of the buyer (T8). */
  reference: string;
  state: LeadState;
  title: string;
  image?: OwnImage | undefined;
  quantity: number;
  condition: LeadCondition;
  zone: string;
  expiresAt: string;
  receivedAt: string;
  requirements: OwnRequirement[];
  /** None when the branch sells the category alone (ADR-094): it answers once the product is among its own. */
  matches: OwnMatch[];
  offerState?: BranchOfferState | undefined;
  /** The category whose shops received it, because none of the buyer's zones had the product (ADR-094). */
  category?: string | undefined;
  /** Shops listed it, all above what this buyer would pay: all a shop ever reads of that amount (T8). */
  cheaper?: boolean | undefined;
};

/** The branch's leads, with the server's time of the answer (T1: an expiry is read against it). */
export type BranchLeads = { items: OwnLead[]; serverTime: string };

const ownRequirement = (requirement: LeadSummaryBody["requirements"][number]): OwnRequirement => ({
  key: requirement.key,
  label: requirement.label,
  display: requirement.display,
  importance: requirement.importance,
  ...(requirement.type === "boolean" ? { yes: requirement.value } : {}),
  ...(requirement.type === "number" && requirement.comparison !== "equal"
    ? { comparison: requirement.comparison }
    : {}),
});

const ownMatch = (match: LeadSummaryBody["matches"][number]): OwnMatch => ({
  registration: match.registration_id,
  variant: ownCard(match.variant),
  condition: match.condition,
  alternative: match.alternative,
});

/** Why the branch received it, when it's not only that it has the product. */
const sentHow = (lead: Pick<LeadSummaryBody, "category" | "wants_cheaper">): Pick<OwnLead, "category" | "cheaper"> => ({
  ...(lead.category ? { category: lead.category.name } : {}),
  ...(lead.wants_cheaper ? { cheaper: true } : {}),
});

/** The fields kept, by name (T9's whitelist, on this side). */
export const ownLead = (lead: LeadSummaryBody): OwnLead => ({
  id: lead.id,
  reference: lead.reference,
  state: lead.state,
  title: lead.title,
  ...(lead.image ? { image: ownImage(lead.image) } : {}),
  quantity: lead.quantity,
  condition: lead.condition,
  zone: lead.zone.name,
  expiresAt: lead.expires_at,
  receivedAt: lead.received_at,
  requirements: lead.requirements.map(ownRequirement),
  matches: lead.matches.map(ownMatch),
  ...(lead.offer_state ? { offerState: lead.offer_state } : {}),
  ...sentHow(lead),
});

/** The most pages read in one go: a pilot branch gets far fewer leads. */
const MOST_PAGES = 10;

/** `GET /v1/branches/{id}/leads`: every page of the branch's leads, in the server's order (open
 * first, then the newest received). A lead's received time may move later between pages, so a
 * later page may repeat a lead, never skip one (the api lane's PR #151): each is kept once, where it
 * first came. */
export const leadsQuery = (send: Send, branchId: string) => async (): Promise<Fetched<BranchLeads>> => {
  const items: OwnLead[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let at: string | null = null;
  let serverTime = "";
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<LeadPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/leads",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isLeadPage,
    );
    // Another branch's lead in this branch's list is taken as no answer (T20).
    if (answer.data.items.some((one) => one.branch.id !== branchId)) throw new FailureError({ kind: "unavailable" });
    at ??= answer.at;
    serverTime ||= answer.data.server_time;
    for (const lead of answer.data.items) {
      if (seen.has(lead.id)) continue;
      seen.add(lead.id);
      items.push(ownLead(lead));
    }
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  return { data: { items, serverTime }, at };
};

/** One lead as its detail reads it: memory only. */
export type LeadDetail = Omit<OwnLead, "title" | "image" | "offerState"> & {
  revision: number;
  product: {
    /** `wanted`: the buyer's own words, for a product the catalog doesn't know (ADR-094). */
    kind: LeadBody["product"]["kind"];
    title: string;
    brand?: string | undefined;
    image?: OwnImage | undefined;
  };
  description: string;
  acceptsAlternatives: boolean;
  warranty: LeadBody["warranty"];
  photos: PrivatePhoto[];
  offers: { id: string; version: number; state: BranchOfferState }[];
  /** The branch's thread with the buyer on this request, once open (part 6d, part 3). */
  threadId: string | null;
  serverTime: string;
};

const leadDetail = (lead: LeadBody): LeadDetail => ({
  id: lead.id,
  reference: lead.reference,
  state: lead.state,
  quantity: lead.quantity,
  condition: lead.condition,
  zone: lead.zone.name,
  expiresAt: lead.expires_at,
  receivedAt: lead.received_at,
  requirements: lead.requirements.map(ownRequirement),
  matches: lead.matches.map(ownMatch),
  ...sentHow(lead),
  revision: lead.revision,
  product: {
    kind: lead.product.kind,
    title: lead.product.title,
    ...(lead.product.brand ? { brand: lead.product.brand } : {}),
    ...(lead.product.image ? { image: ownImage(lead.product.image) } : {}),
  },
  description: lead.description,
  acceptsAlternatives: lead.accepts_alternatives,
  warranty: lead.warranty,
  photos: lead.photos.map((photo) => privatePhoto(photo, lead.server_time)),
  offers: lead.offers.map((offer) => ({ id: offer.id, version: offer.version, state: offer.state })),
  threadId: lead.thread_id ?? null,
  serverTime: lead.server_time,
});

/** NOT_FOUND read as null: the lead isn't there for this branch (T7). */
async function orGone<T>(read: () => Promise<Fetched<T>>): Promise<Fetched<T | null>> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
}

/** `GET /v1/branches/{id}/leads/{intent_id}`: the lead as this branch may read it, or null. */
export const leadQuery = (send: Send, branchId: string, intentId: string) => (): Promise<Fetched<LeadDetail | null>> =>
  orGone(async () => {
    const answer = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/leads/{intent_id}",
        params: { branch_id: branchId, intent_id: intentId },
      },
      isLead,
    );
    if (answer.data.id !== intentId || answer.data.branch.id !== branchId)
      throw new FailureError({ kind: "unavailable" });
    return { data: leadDetail(answer.data), at: answer.at };
  });

/** The branch's own offer as M05 and M06 show it: memory only. */
export type OwnOffer = {
  id: string;
  version: number;
  state: BranchOfferState;
  intentId: string;
  intentRevision: number;
  variant: OwnCard;
  condition: "new" | "used";
  alternative: boolean;
  quantity: number;
  unitPrice: number;
  /** The fees' sum, as the cards show it. */
  fees: number;
  /** The fees as the server holds them, which a reconfirmation restates unchanged. */
  feeLines: { label: string; amount: number }[];
  total: number;
  validUntil: string;
  warrantyMonths: number;
  /** The shop's note, restated by a revision (the app writes none yet). */
  note: string | null;
  /** Its photos of the actual item, by id alone (T71): a revision keeps them by id. */
  photoIds: string[];
  sentAt: string;
  /** When its buyer accepted this version, by reserving it: there while it reads `reserved`. */
  acceptedAt: string | null;
  /** The version before, its total and how many it was for (T27): from version 2 on. */
  previous: { version: number; total: number; quantity: number | null } | null;
  /** The branch's thread with the buyer on this request, once open (6c). */
  threadId: string | null;
  /** The server's time of the answer: a date's year is written against it (FQ29). */
  serverTime: string;
};

export const ownOffer = (offer: BranchOfferBody): OwnOffer => ({
  id: offer.id,
  version: offer.version,
  state: offer.state,
  intentId: offer.intent_id,
  intentRevision: offer.intent_revision,
  variant: ownCard(offer.product.variant),
  condition: offer.product.condition,
  alternative: offer.product.alternative,
  quantity: offer.quantity,
  unitPrice: offer.unit_price_xof,
  fees: offer.fees.reduce((sum, fee) => sum + fee.amount_xof, 0),
  feeLines: offer.fees.map((fee) => ({ label: fee.label, amount: fee.amount_xof })),
  total: offer.total_xof,
  validUntil: offer.valid_until,
  warrantyMonths: offer.warranty_months,
  note: offer.note ?? null,
  photoIds: [...offer.photo_ids],
  sentAt: offer.sent_at,
  acceptedAt: offer.accepted_at ?? null,
  previous: offer.previous
    ? {
        version: offer.previous.version,
        total: offer.previous.total_xof,
        quantity: offer.previous.quantity ?? null,
      }
    : null,
  threadId: offer.thread_id ?? null,
  serverTime: offer.server_time,
});

/** `GET /v1/branches/{id}/offers/{offer_id}`: the branch's own offer, or null. */
export const branchOfferQuery =
  (send: Send, branchId: string, offerId: string) => (): Promise<Fetched<OwnOffer | null>> =>
    orGone(async () => {
      const answer = await fetched(
        send,
        {
          method: "GET",
          path: "/v1/branches/{branch_id}/offers/{offer_id}",
          params: { branch_id: branchId, offer_id: offerId },
        },
        isBranchOffer,
      );
      if (answer.data.id !== offerId || answer.data.branch.id !== branchId)
        throw new FailureError({ kind: "unavailable" });
      return { data: ownOffer(answer.data), at: answer.at };
    });

/** Why a shop reports a request, the contract's `IntentReportReason`: not for this shop first, since any
 * shop may meet one; then a message's five. */
export const INTENT_REPORT_REASONS = ["not_relevant", ...REPORT_REASONS] as const;
export type IntentReportReason = (typeof INTENT_REPORT_REASONS)[number];

/** `POST /v1/branches/{id}/leads/{intent_id}/reports`: the branch reports a request it may read, under
 * `key` (T54: a retry after a lost answer reports once). Answers when it was received, nothing else kept. */
export async function reportIntent(
  send: Send,
  key: string,
  branchId: string,
  intentId: string,
  report: { reason: IntentReportReason; note: string },
) {
  const note = report.note.trim();
  const answer: Fetched<ReportReceiptBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/leads/{intent_id}/reports",
      params: { branch_id: branchId, intent_id: intentId },
      headers: commandHeaders(key),
      body: { reason: report.reason, ...(note ? { note } : {}) },
    },
    isReportReceipt,
  );
  return { data: { receivedAt: answer.data.received_at }, at: answer.at };
}
