// Studio's decision on a product a shop proposed or a buyer suggested (cat §6.1 to §6.3; FQ33, FQ54,
// FQ55, FQ79), the parts that are rules rather than layout: which decisions each takes, which can be
// decided now, and the body the contract takes for one (decideCatalogSubmission,
// decideCatalogSuggestion) or what its form still lacks. src/submission-decision.test.ts tests them.
import { cleanReason } from "./command.ts";
import { idOf } from "./catalog.ts";
import type { Source, SubmissionStatus } from "./submissions.ts";

/** On a shop's proposal: approve it as the published variant made for it, match it to an existing
 * one, ask the shop for information, or reject it. On a buyer's suggestion: resolve it to a published
 * family or variant, ask the buyer, or reject it. */
export type Outcome = "approve" | "match" | "resolve" | "request_information" | "reject";

export const OUTCOMES: Readonly<Record<Source, readonly Outcome[]>> = {
  shop: ["match", "approve", "request_information", "reject"],
  buyer: ["resolve", "request_information", "reject"],
};

export type ChoosingOutcome = Extract<Outcome, "approve" | "match" | "resolve">;

/** The decisions that name an entry of the catalog. */
export const chooses = (outcome: Outcome): outcome is ChoosingOutcome =>
  outcome === "approve" || outcome === "match" || outcome === "resolve";

/** A submission waits for Studio: the contract answers STATE_CONFLICT to a decision on any other
 * (decided, waiting for its submitter's answer, or withdrawn). */
export const waitsForStudio = (status: SubmissionStatus): boolean => status === "submitted";

/** What a decision's form holds, as the operator filled it in. */
export interface Draft {
  readonly outcome: Outcome;
  /** The published entry chosen; "" when none. */
  readonly entry: string;
  /** Whether Studio found the variant the product the shop described (FQ79): ticked by the operator,
   * never by default. A suggestion's is never asked. */
  readonly asDescribed: boolean;
  /** What the submitter reads, for a request for information. */
  readonly message: string;
  /** The internal note, or the reason a rejection gives, as typed. */
  readonly reason: string;
}

export const blankDraft = (outcome: Outcome): Draft => ({
  outcome,
  entry: "",
  asDescribed: false,
  message: "",
  reason: "",
});

/** A field a decision still needs. */
export type Missing = "entry" | "message" | "reason";

export type DecisionBody =
  | { outcome: "approve" | "match"; entry_id: string; as_described: boolean; reason: string }
  | { outcome: "resolve"; entry_id: string; reason: string }
  | { outcome: "request_information"; message: string; reason?: string }
  | { outcome: "reject"; reason: string };

/**
 * The body the contract takes for a draft, or what it still lacks, each text trimmed and at most the
 * contract's 500 characters:
 * - a decision that names an entry carries it with a note the submitter never reads: the contract
 *   makes the note optional, Studio asks it for every decision (ux §19's review lists the reason);
 *   on a shop's proposal it also says whether Studio found it the product described (FQ79);
 * - a request for information carries the message its submitter reads and answers, and Studio's own
 *   note only when one was written;
 * - a rejection carries the reason its submitter reads (FQ33: what's missing, so a shop can propose
 *   again).
 * A decision sends only its own fields.
 */
export function submissionBody(
  draft: Draft,
): { readonly body: DecisionBody } | { readonly missing: readonly Missing[] } {
  const reason = cleanReason(draft.reason);
  switch (draft.outcome) {
    case "approve":
    case "match":
    case "resolve": {
      const entry = idOf(draft.entry);
      if (entry === null || reason === null) {
        return {
          missing: [...(entry === null ? ["entry" as const] : []), ...(reason === null ? ["reason" as const] : [])],
        };
      }
      return draft.outcome === "resolve"
        ? { body: { outcome: "resolve", entry_id: entry, reason } }
        : { body: { outcome: draft.outcome, entry_id: entry, as_described: draft.asDescribed, reason } };
    }
    case "request_information": {
      const message = cleanReason(draft.message);
      // Studio's own note is optional: absent when nothing was typed, lacking only when too long.
      const typed = draft.reason.trim() !== "";
      const tooLong = typed && reason === null;
      if (message === null || tooLong) {
        return {
          missing: [...(message === null ? ["message" as const] : []), ...(tooLong ? ["reason" as const] : [])],
        };
      }
      return { body: { outcome: "request_information", message, ...(typed && reason !== null ? { reason } : {}) } };
    }
    case "reject":
      return reason === null ? { missing: ["reason"] } : { body: { outcome: "reject", reason } };
  }
}
