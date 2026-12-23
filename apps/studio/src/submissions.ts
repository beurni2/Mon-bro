// S02's submissions v2 (cat §6.1 to §6.3; FQ54, FQ55, FQ79; T13, T14, T71): the rules the list
// (app/(studio)/catalogue/page.tsx), a shop's proposal (catalogue/[id]/) and a buyer's suggestion
// (catalogue/suggestions/[id]/) share, apart from their layout: the list's two choices and their
// addresses, each row's link and group, the product as a shop's latest answer left it, the consent's
// and the registration's words. A buyer is never named: the contract gives Studio a suggestion's id
// and nothing of its buyer (T13). src/submissions.test.ts tests these.
import type { ProposalBody, SubmissionPageBody, SuggestionBody } from "./api.ts";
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

/** The list's choices and its page. The API answers the two choices together (a shop's state with the
 * buyers' origin lists nothing, said as no result for these filters). */
export interface QueuePlace {
  /** One state, those that wait for Studio unless said; null for every one. */
  readonly status: SubmissionStatus | null;
  readonly source: Source | null;
  readonly cursor: string | null;
}

/** The list as it opens: what waits for Studio's decision. */
export const WAITING: QueuePlace = { status: "submitted", source: null, cursor: null };

/** Every state, as the address says it (`?statut=tous`). */
export const EVERY_STATE = "tous";

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
export function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** The list's choices and page from an address (`?statut=&source=&curseur=`): its own, or a record's,
 * which carries them for the way back (src/areas.ts `keeps`). */
export function placeInQueue(params: Params): QueuePlace {
  return {
    status: params["statut"] === EVERY_STATE ? null : (submissionStatusOf(params["statut"]) ?? WAITING.status),
    source: sourceOf(params["source"]),
    cursor: cursorOf(params["curseur"]),
  };
}

/** An address with the choices it says; those not set are left out. */
export function joined(path: string, said: readonly (readonly [string, string | null])[]): string {
  const query = new URLSearchParams();
  for (const [name, value] of said) if (value !== null) query.set(name, value);
  const text = query.toString();
  return text === "" ? path : `${path}?${text}`;
}

const address = (path: string, { status, source, cursor }: QueuePlace) =>
  joined(path, [
    ["statut", status === WAITING.status ? null : (status ?? EVERY_STATE)],
    ["source", source],
    ["curseur", cursor],
  ]);

/** The list's address for its choices and a page. */
export const queueHref = (at: QueuePlace): string => address("/catalogue", at);

/** The API's path for a page of the list: listStudioCatalogSubmissions. */
export const queuePath = ({ status, source, cursor }: QueuePlace): string =>
  joined("/v1/studio/catalog-submissions", [
    ["status", status],
    ["source", source],
    ["cursor", cursor],
  ]);

/** A submission's page, carrying where the list was: a shop's proposal at `/catalogue/<id>`, a buyer's
 * suggestion at `/catalogue/suggestions/<id>`. */
export function submissionHref(item: { readonly source: Source; readonly id: string }, at: QueuePlace): string {
  const id = encodeURIComponent(item.id);
  return address(item.source === "shop" ? `/catalogue/${id}` : `/catalogue/suggestions/${id}`, at);
}

/** "3 envois du même produit": the submission and the others of its duplicate group, or null when it
 * stands alone. The count is Studio's alone (cat §6.2). */
export function groupWords(duplicates: number): string | null {
  return Number.isSafeInteger(duplicates) && duplicates > 0
    ? t("catalog.submissions.grouped", { n: duplicates + 1 })
    : null;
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

/** Each attribute stated, by its label. */
export const attributeFacts = (attributes: Described["attributes"]) =>
  (attributes ?? []).map(({ label, display }) => ({ label, value: display }));

/** A yes or no reads with its name ("Wi-Fi\u00A0: Oui"); a number or a choice says itself. */
function attributeWords(attribute: NonNullable<Described["attributes"]>[number]): string {
  return attribute.type === "boolean" ? `${attribute.label}\u00A0: ${attribute.display}` : attribute.display;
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

/** What an approval or a match did at the branch, exactly as the API answered it (cat §6.2): never
 * assumed. */
export function registrationWords(registration: Registration): string {
  return registration.outcome === "registered"
    ? t("catalog.proposal.registered")
    : t(`catalog.proposal.notRegistered.${registration.reason}`);
}
