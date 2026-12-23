// A decision's form on a shop's proposal or a buyer's suggestion, as its steps leave it, and what the
// page does with it by itself: start it, show its check, take its words up again. Nothing here is the
// server's alone: ./submission-flow.tsx runs it in the page, and ./submission-actions.ts on Studio's
// server for a form sent before the page's scripts run.
import { keysFor, type CommandKey, type OtherKeys } from "../../../src/command.ts";
import type { StudioRole } from "../../../src/roles.ts";
import { submissionBody, type Draft, type Missing, type Outcome } from "../../../src/submission-decision.ts";
import type { Source, SubmissionStatus } from "../../../src/submissions.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  /** VERSION_CONFLICT or STATE_CONFLICT, or a version the page moved to without saying so: the
   * submission changed since the operator read it, and was read again. `unticked`: "Même identité et
   * même état que la proposition" was ticked, and is no longer. */
  | { readonly kind: "changed"; readonly unticked: boolean }
  /** INVALID_REQUEST naming `entry_id`: the entry chosen isn't one the API takes. */
  | { readonly kind: "entry" };

/** A published entry offered: its id, its title, its kind in words where both kinds are ("Famille",
 * "Variante exacte"), and what sets it apart in words. */
export interface Choice {
  readonly id: string;
  readonly label: string;
  readonly kind?: string;
  readonly line: string;
}

/** A search for an entry: the words, and what came back (null when it failed). */
export interface Search {
  readonly q: string;
  readonly results: readonly Choice[] | null;
}

export interface SubmissionForm {
  readonly view: Outcome;
  /** The submission the form decides. */
  readonly source: Source;
  readonly id: string;
  /** The decision's key, with the body and the version it was last sent with (T54); none before its
   * first send. */
  readonly command?: CommandKey;
  /** The other forms' keys, each its own. */
  readonly others?: OtherKeys<Outcome>;
  readonly draft: Draft;
  /** The last search, for a decision that names an entry. */
  readonly search?: Search;
  /** The decision to check before it's sent, or its words taken up again: nothing was sent. */
  readonly stage?: "review" | "edit";
  /** What the decision still lacks. */
  readonly missing?: readonly Missing[];
  readonly problem?: Problem;
  /** The key of an attempt on this submission that got no answer, "*" for several: it may have been
   * recorded. */
  readonly unanswered?: string;
  /** The submission's version the operator was shown; none until the next step says which. */
  readonly seen?: number;
  /** The entries the API wouldn't take for this decision, left out of the choices. */
  readonly refused?: readonly string[];
}

export type SubmissionState =
  | { readonly view: "record" }
  | SubmissionForm
  | { readonly view: "recorded"; readonly status: SubmissionStatus }
  /** NOT_FOUND: nothing of the submission stays on the page (T7). */
  | { readonly view: "gone"; readonly unanswered?: string }
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      /** The operator no longer reads the record, or nobody could say: nothing of it stays (T6). */
      readonly closed?: true;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
      readonly unanswered?: string;
    };

export const RECORD: SubmissionState = { view: "record" };

/**
 * The form a step is taken in: the one the last step left, with its search, or another on the same
 * submission, each with its own key. An attempt still in doubt and the version the operator was shown
 * are the submission's, so they go from one form to the other.
 */
export function formFor(
  from: SubmissionState,
  view: Outcome,
  { source, id }: { readonly source: Source; readonly id: string },
  draft: Draft,
): SubmissionForm {
  if (!("draft" in from) || from.source !== source || from.id !== id) return { view, source, id, draft };
  const { search, unanswered, seen, refused } = from;
  const same = from.view === view;
  return {
    view,
    source,
    id,
    draft,
    ...keysFor(from, view),
    ...(!same || search === undefined ? {} : { search }),
    ...(unanswered === undefined ? {} : { unanswered }),
    ...(seen === undefined ? {} : { seen }),
    ...(!same || refused === undefined ? {} : { refused }),
  };
}

/** The decision's check, or what it lacks; or its words again, to change them. */
export function review(form: SubmissionForm, step: "review" | "edit"): SubmissionForm {
  if (step === "edit") return { ...form, stage: "edit" };
  const checked = submissionBody(form.draft);
  return "missing" in checked ? { ...form, missing: checked.missing } : { ...form, stage: "review" };
}
