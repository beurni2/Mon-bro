// S02's submissions v2 (cat §6.1 to §6.3; FQ54, FQ55, FQ79; T13, T14, T71): the rules the queue
// (app/(studio)/catalogue/page.tsx), a shop's proposal (catalogue/[id]/) and a buyer's suggestion
// (catalogue/suggestions/[id]/) share, apart from their layout: the queue's two filters and their
// addresses, each row's link and group, the product as a shop's latest answer left it, the consent's
// and the registration's words, and whether Stage 1's accept still takes a proposal until slice 4b
// decides through decideCatalogSubmission. A buyer is never named: the contract gives Studio a
// suggestion's id and nothing of its buyer (T13). src/submissions.test.ts tests these.
import type { ProposalBody, SubmissionPageBody, SuggestionBody } from "./api.ts";
import { packText } from "./catalog.ts";
import { t } from "./strings.ts";

export { isHttps } from "./verification.ts";

export type SubmissionRow = SubmissionPageBody["items"][number];
export type SubmissionStatus = SubmissionRow["status"];
export type Source = SubmissionRow["source"];
export type Described = ProposalBody["proposed"];
export type Suggested = SuggestionBody["suggested"];
export type Registration = NonNullable<ProposalBody["registration"]>;

/** The queue's states, in the order a reviewer works: waiting for Studio, then for the submitter,
 * then the final ones (the contract's seven; `accepted`, `matched` and `withdrawn` a shop's alone,
 * `resolved` a buyer's alone). */
export const SUBMISSION_STATUSES: readonly SubmissionStatus[] = [
  "submitted",
  "needs_information",
  "accepted",
  "matched",
  "resolved",
  "rejected",
  "withdrawn",
];

export const SOURCES: readonly Source[] = ["shop", "buyer"];

/** A state a link names (`?statut=needs_information`), or null for none or anything else. */
export function submissionStatusOf(value: unknown): SubmissionStatus | null {
  return SUBMISSION_STATUSES.find((status) => status === value) ?? null;
}

/** A source a link names (`?source=buyer`), or null. */
export function sourceOf(value: unknown): Source | null {
  return SOURCES.find((source) => source === value) ?? null;
}

/** The queue's filters, each optional: the API answers the two together (a shop's state with the
 * buyers' source lists nothing, said as no result for these filters). */
export interface QueueFilters {
  readonly status: SubmissionStatus | null;
  readonly source: Source | null;
}

export const NO_FILTER: QueueFilters = { status: null, source: null };

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** The queue's filters from its address (`?statut=&source=`), or from a submission's page, which
 * carries them as `?file=&source=` so "Revenir à la file" keeps them (ux §19). */
export function filtersOf(params: Params, statusKey: "statut" | "file" = "statut"): QueueFilters {
  return { status: submissionStatusOf(params[statusKey]), source: sourceOf(params["source"]) };
}

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
export function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

function joined(query: URLSearchParams, path: string): string {
  const text = query.toString();
  return text === "" ? path : `${path}?${text}`;
}

/** The queue's address for its filters and a page. */
export function queueHref(filters: QueueFilters, cursor: string | null = null): string {
  const query = new URLSearchParams();
  if (filters.status !== null) query.set("statut", filters.status);
  if (filters.source !== null) query.set("source", filters.source);
  if (cursor !== null) query.set("curseur", cursor);
  return joined(query, "/catalogue");
}

/** The API's path for the queue's page: listStudioCatalogSubmissions. */
export function queuePath(filters: QueueFilters, cursor: string | null): string {
  const query = new URLSearchParams();
  if (filters.status !== null) query.set("status", filters.status);
  if (filters.source !== null) query.set("source", filters.source);
  if (cursor !== null) query.set("cursor", cursor);
  return joined(query, "/v1/studio/catalog-submissions");
}

/** A submission's page, carrying the queue's filters: a shop's proposal at `/catalogue/<id>`, a
 * buyer's suggestion at `/catalogue/suggestions/<id>`. */
export function submissionHref(item: { readonly source: Source; readonly id: string }, filters: QueueFilters): string {
  const query = new URLSearchParams();
  if (filters.status !== null) query.set("file", filters.status);
  if (filters.source !== null) query.set("source", filters.source);
  const id = encodeURIComponent(item.id);
  return joined(query, item.source === "shop" ? `/catalogue/${id}` : `/catalogue/suggestions/${id}`);
}

/** "3 dossiers regroupés": the submission and the others of its duplicate group, or null when it
 * stands alone. The count is Studio's alone (cat §6.2). */
export function groupWords(duplicates: number): string | null {
  return Number.isSafeInteger(duplicates) && duplicates > 0 ? t("catalog.queue.grouped", { n: duplicates + 1 }) : null;
}

export function statusWord(status: SubmissionStatus): string {
  return t(`catalog.status.${status}`);
}

/** A branch as Studio names it: its name and its zone. */
export interface Place {
  readonly name: string;
  readonly zone: { readonly name: string };
}

/** "Maison Awa · Gounghin": the branch and its zone. */
export function placeWords(branch: Place): string {
  return t("catalog.proposal.shop", { name: branch.name, zone: branch.zone.name });
}

/** The branch and its zone, after its merchant's name when the branch is named otherwise ("Wend
 * Électronique · Wend Pissy · Pissy"). */
export function shopWords(merchant: string, branch: Place): string {
  const place = placeWords(branch);
  return merchant === branch.name ? place : `${merchant}\u00A0· ${place}`;
}

/** "Neuf" or "D’occasion". */
export function conditionWord(condition: "new" | "used"): string {
  return t(`catalog.proposal.conditions.${condition}`);
}

/** True once Studio decided it: approved, matched, resolved or rejected. Waiting for Studio or for
 * the submitter, or withdrawn by the shop, it isn't. */
export function isDecided(status: SubmissionStatus): boolean {
  return status === "accepted" || status === "matched" || status === "resolved" || status === "rejected";
}

/** A yes or no reads with its name ("Wi-Fi\u00A0: Oui"); a number or a choice says itself. */
function attributeWords(attribute: NonNullable<Described["attributes"]>[number]): string {
  return attribute.type === "boolean" ? `${attribute.label}\u00A0: ${attribute.display}` : attribute.display;
}

/** A shop's description in one line, as "Telle qu’envoyée" and an answer's correction read: its
 * brand or grade, its model, its pack, then each attribute stated ("Télésahel · 43TS · À l’unité ·
 * 43 pouces · Wi-Fi : Oui"). */
export function describedLine(described: Described): string {
  const maker = described.brand ?? described.grade;
  return [
    ...(maker === undefined ? [] : [maker]),
    ...(described.model === undefined ? [] : [described.model]),
    packText(described.pack),
    ...(described.attributes ?? []).map(attributeWords),
  ].join("\u00A0· ");
}

/** A buyer's description in one line, as "Telle qu’envoyée" and an answer's correction read: its
 * name, its brand, each attribute stated, then what else the buyer wrote. */
export function suggestedLine(suggested: Suggested): string {
  return [
    suggested.product_name,
    ...(suggested.brand === undefined ? [] : [suggested.brand]),
    ...(suggested.attributes ?? []).map(attributeWords),
    ...(suggested.details === undefined ? [] : [suggested.details]),
  ].join("\u00A0· ");
}

/** The product as it stands: as the shop's latest answer corrected it, else as it was sent. */
export function describedNow(proposal: Pick<ProposalBody, "proposed" | "current">): Described {
  return proposal.current ?? proposal.proposed;
}

/** Whether Stage 1's accept (decideCatalogProposal) still takes the proposal: the API answers
 * INVALID_REQUEST naming `outcome` for one that states more than Stage 1's description (a model, a
 * barcode, the category's attributes, even none of them stated, a used condition) or that the shop
 * corrected, since the variant made would not be the one described (FQ79's default): the API asks
 * whether the proposal holds attributes at all, so an empty list counts as stating them. Studio
 * offers that accept only for the others, until slice 4b approves through decideCatalogSubmission. */
export function stageOneAccepts(proposal: Pick<ProposalBody, "proposed" | "current" | "condition">): boolean {
  const { proposed } = proposal;
  return (
    proposal.current === undefined &&
    proposal.condition !== "used" &&
    proposed.model === undefined &&
    proposed.gtin === undefined &&
    proposed.attributes === undefined
  );
}

/** What an approval or a match did at the branch, exactly as the API answered it (cat §6.2): never
 * assumed. */
export function registrationWords(registration: Registration): string {
  return registration.outcome === "registered"
    ? t("catalog.proposal.registered")
    : t(`catalog.proposal.notRegistered.${registration.reason}`);
}
