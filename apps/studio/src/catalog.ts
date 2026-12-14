// S02's catalog (spec §6, §19, §24, §26; cat §6.1, §6.3; ux §19, §27; T54, T59; FQ79), the parts that
// are rules rather than layout: whether a proposal or a buyer's suggestion waits for Studio's
// decision, how a proposed pack reads, the decision bodies the contract takes (decideCatalogSubmission,
// slice 4b; decideCatalogSuggestion, slice 4d) and what a form still lacks, and the checks a merge
// asks for before it's sent. The queue's filters and submissions v2's words are src/submissions.ts's since
// slice 4a. The pages and the server steps use these; src/catalog.test.ts tests them.
import type { ProposalBody, SuggestionBody, VariantBody } from "./api.ts";
import { cleanReason } from "./command.ts";
import { t } from "./strings.ts";

export type ProposalStatus = ProposalBody["status"];
export type Pack = ProposalBody["proposed"]["pack"];

/** True when the proposal waits for Studio's decision: the contract's decideCatalogSubmission answers
 * STATE_CONFLICT to any other (decided, waiting for the shop's answer, or withdrawn). */
export function decidable(status: ProposalStatus): boolean {
  return status === "submitted";
}

/** An id as the contract writes them ("cpr_riz_5kg"), or null. */
export function idOf(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/u.test(value) ? value : null;
}

/**
 * Whether a category is the one named or one of its subcategories, as listStudioCatalog reads
 * `category_id` (slice 4c: a variant or family prepared for a proposal belongs to its category):
 * true or false from the catalog's categories, each with its parent; null when they couldn't be read
 * or don't hold the category, so nothing can be said beyond the same id.
 */
export function withinCategory(
  categories: readonly { readonly id: string; readonly parent_id?: string | undefined }[] | null,
  root: string,
  category: string,
): boolean | null {
  if (category === root) return true;
  if (categories === null) return null;
  const parents = new Map(categories.map((c) => [c.id, c.parent_id]));
  if (!parents.has(category)) return null;
  const seen = new Set<string>();
  let at: string | undefined = category;
  while (at !== undefined && !seen.has(at)) {
    if (at === root) return true;
    seen.add(at);
    at = parents.get(at);
  }
  return false;
}

const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
/** The units as French writes them: the litre's symbol is a capital (SI), as the catalog's labels
 * write it ("Huile végétale · 5 L"). */
export const UNITS: Readonly<Record<NonNullable<Pack["size"]>["unit"], string>> = {
  g: "g",
  kg: "kg",
  ml: "mL",
  l: "L",
};

/**
 * A pack as one line, from the contract's fields (spec §26: the pack count and the amount in each):
 * "sac de 25 kg", "carton de 12 × 1,5 L", "25 kg", "12 × 1 L", "sac", "12 unités", or "À l’unité"
 * for a single item with nothing more said. Amounts use French decimals; the spaces inside an
 * amount don't break.
 */
export function packText(pack: Pack): string {
  const size = pack.size === undefined ? null : `${NUMBER.format(pack.size.value)}\u00A0${UNITS[pack.size.unit]}`;
  const inner =
    pack.count > 1
      ? size === null
        ? t("catalog.pack.units", { count: pack.count })
        : `${String(pack.count)}\u00A0×\u00A0${size}`
      : size;
  const container = pack.container?.trim() ?? "";
  if (container === "") return inner ?? t("catalog.pack.single");
  return inner === null ? container : t("catalog.pack.inContainer", { container, inner });
}

/** The first letter as a capital, for a value that starts a row ("Sac de 25 kg", F33). */
export function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What sets the proposed product apart, as F33's line under its name: its brand or grade, then
 * its pack ("Marque du Marché · sac de 5 kg"). */
export function proposedLine(proposed: ProposalBody["proposed"]): string {
  const maker = proposed.brand ?? proposed.grade;
  return [...(maker === undefined ? [] : [maker]), packText(proposed.pack)].join("\u00A0· ");
}

/** A variant's line under its label, for a choice: its pack, then its specs. */
export function variantLine(variant: VariantBody): string {
  return [packText(variant.pack), ...variant.specs.map((spec) => `${spec.label}\u00A0: ${spec.value}`)].join(
    "\u00A0· ",
  );
}

/** The decision a form makes (the contract's CatalogSubmissionDecision, cat §6.1): approve as the
 * published variant Studio made for it, match to an existing published variant, ask the shop for
 * information, or reject. */
export type Outcome = "approve" | "match" | "request_information" | "reject";

/** What a decision form holds, as the operator filled it in. */
export interface Draft {
  readonly outcome: Outcome;
  /** The published variant chosen, for an approval or a match; "" when none. */
  readonly variant: string;
  /** Whether Studio found the variant the product the shop described (FQ79), for an approval or a
   * match: ticked by the operator, never by default. */
  readonly asDescribed: boolean;
  /** What the shop reads, for a request for information. */
  readonly message: string;
  /** The note or the reason as typed. */
  readonly reason: string;
}

/** A field a decision still needs: the variant, the message the shop reads, or the note or reason. */
export type Missing = "variant" | "message" | "reason";

export type DecisionBody =
  | { outcome: "approve" | "match"; entry_id: string; as_described: boolean; reason: string }
  | { outcome: "request_information"; message: string; reason?: string }
  | { outcome: "reject"; reason: string };

/**
 * The body the contract takes for a draft, or what it still lacks (docs/plans/stage-2-web.md, slice
 * 4b), each text trimmed and at most the contract's 500 characters:
 * - an approval or a match names the published variant and says whether Studio found it the product
 *   described (FQ79), with a note: the contract makes the note optional, Studio asks it for every
 *   decision (ux §19's review lists the reason), an audit note the shop never reads;
 * - a request for information carries the message the shop reads and answers, and Studio's own
 *   note only when one was written (the shop never reads it);
 * - a rejection carries the reason the shop reads (FQ33: what's missing, so it can propose again).
 * A decision sends only its own fields: a variant typed before the operator turned to a rejection
 * never goes with it.
 */
export function decisionBody(draft: Draft): { readonly body: DecisionBody } | { readonly missing: readonly Missing[] } {
  const reason = cleanReason(draft.reason);
  const missing: Missing[] = [];
  switch (draft.outcome) {
    case "approve":
    case "match": {
      const variant = idOf(draft.variant);
      if (variant === null) missing.push("variant");
      if (reason === null) missing.push("reason");
      if (variant === null || reason === null) return { missing };
      return { body: { outcome: draft.outcome, entry_id: variant, as_described: draft.asDescribed, reason } };
    }
    case "request_information": {
      const message = cleanReason(draft.message);
      // Studio's own note is optional: absent when nothing was typed, lacking only when too long.
      const typed = draft.reason.trim() !== "";
      if (message === null) missing.push("message");
      if (typed && reason === null) missing.push("reason");
      if (missing.length > 0 || message === null) return { missing };
      return { body: { outcome: "request_information", message, ...(typed && reason !== null ? { reason } : {}) } };
    }
    case "reject":
      return reason === null ? { missing: ["reason"] } : { body: { outcome: "reject", reason } };
  }
}

/** True when a buyer's suggestion waits for Studio's decision: decideCatalogSuggestion answers
 * STATE_CONFLICT to any other (waiting for the buyer's answer, resolved or rejected). */
export function suggestionDecidable(status: SuggestionBody["status"]): boolean {
  return status === "submitted";
}

/** A decision on a buyer's suggestion (cat §6.3): resolve it to a published entry, ask the buyer for
 * information, or reject it. */
export type SuggestionOutcome = "resolve" | "request_information" | "reject";

/** What a suggestion's decision form holds, as the operator filled it in. */
export interface SuggestionDraft {
  readonly outcome: SuggestionOutcome;
  /** The published family or variant chosen, for a resolution; "" when none. */
  readonly entry: string;
  /** What the buyer reads, for a request for information. */
  readonly message: string;
  /** The note or the reason as typed. */
  readonly reason: string;
}

/** A field a suggestion's decision still needs: the entry, the message the buyer reads, or the note
 * or reason. */
export type SuggestionMissing = "entry" | "message" | "reason";

export type SuggestionDecisionBody =
  | { outcome: "resolve"; entry_id: string; reason: string }
  | { outcome: "request_information"; message: string; reason?: string }
  | { outcome: "reject"; reason: string };

/**
 * The body the contract takes for a suggestion's draft, or what it still lacks (slice 4d), each text
 * trimmed and at most the contract's 500 characters:
 * - a resolution names the published family or variant, with a note: the contract makes the note
 *   optional, Studio asks it for every decision as 4b does (ux §19's review lists the reason), an
 *   audit note the buyer never reads;
 * - a request for information carries the message the buyer reads and answers, and Studio's own
 *   note only when one was written;
 * - a rejection carries the reason the buyer reads.
 * A decision sends only its own fields.
 */
export function suggestionBody(
  draft: SuggestionDraft,
): { readonly body: SuggestionDecisionBody } | { readonly missing: readonly SuggestionMissing[] } {
  const reason = cleanReason(draft.reason);
  const missing: SuggestionMissing[] = [];
  switch (draft.outcome) {
    case "resolve": {
      const entry = idOf(draft.entry);
      if (entry === null) missing.push("entry");
      if (reason === null) missing.push("reason");
      if (entry === null || reason === null) return { missing };
      return { body: { outcome: "resolve", entry_id: entry, reason } };
    }
    case "request_information": {
      const message = cleanReason(draft.message);
      const typed = draft.reason.trim() !== "";
      if (message === null) missing.push("message");
      if (typed && reason === null) missing.push("reason");
      if (missing.length > 0 || message === null) return { missing };
      return { body: { outcome: "request_information", message, ...(typed && reason !== null ? { reason } : {}) } };
    }
    case "reject":
      return reason === null ? { missing: ["reason"] } : { body: { outcome: "reject", reason } };
  }
}

/** F51's checks before a merge: the operator confirms the two references are the same product. They
 * aren't sent to the API, which takes the preview and the reason; Studio sends nothing until all
 * three are ticked. */
export const MERGE_CHECKS = ["brand", "variant", "pack"] as const;
export type MergeCheck = (typeof MERGE_CHECKS)[number];

/** A field a merge still needs: a check, or the reason. */
export type MergeMissing = "checks" | "reason";

/** The merge's body (the contract's PreviewApplication), or what it still lacks. */
export function mergeBody(
  previewId: string,
  checks: readonly string[],
  typed: string,
): { readonly body: { preview_id: string; reason: string } } | { readonly missing: readonly MergeMissing[] } {
  const reason = cleanReason(typed);
  const missing: MergeMissing[] = [];
  if (!MERGE_CHECKS.every((check) => checks.includes(check))) missing.push("checks");
  if (reason === null) missing.push("reason");
  if (missing.length > 0 || reason === null) return { missing };
  return { body: { preview_id: previewId, reason } };
}

/** True for an https URL: the only links from the API Studio opens (a proposal's public photos). */
export { isHttps } from "./verification.ts";
