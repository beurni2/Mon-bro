// A form on a shop's verification or on one address's own check, a decision's or the owner's verified
// name's, as its steps leave it, and what the page does with it by itself: show its check, take its words
// up again. Nothing here is the server's alone: ./flow.tsx runs it in the page, and ./actions.ts on
// Studio's server for a form sent before the page's scripts run.
import { keysFor, type CommandKey, type OtherKeys } from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { stepBody, type Draft, type Judged, type Missing, type Step } from "../../../../src/verification.ts";
import type { DecisionProblem } from "../../decision-ending.tsx";

export interface VerificationForm {
  readonly view: Step;
  /** The verification the form is about, or the address. */
  readonly id: string;
  /** An address's own check, when it isn't a shop's file. */
  readonly of?: "branch";
  /** The form's key, with the body and the version it was last sent with (T54); none before its first
   * send. */
  readonly command?: CommandKey;
  /** The other forms' keys, each its own. */
  readonly others?: OtherKeys<Step>;
  readonly draft: Draft;
  /** The form to check before it's sent, or its words taken up again: nothing was sent. */
  readonly stage?: "review" | "edit";
  /** What the form still lacks. */
  readonly missing?: readonly Missing[];
  readonly problem?: DecisionProblem;
  /** The key of an attempt on this verification that got no answer, "*" for several: it may have been
   * recorded. */
  readonly unanswered?: string;
}

export type VerificationState =
  | { readonly view: "record" }
  | VerificationForm
  | { readonly view: "recorded"; readonly step: Step }
  /** NOT_FOUND: nothing of the shop stays on the page (T7). */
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

export const RECORD: VerificationState = { view: "record" };

/** The form a step is taken in: the one the last step left, or another on the same verification, each
 * with its own key. An attempt still in doubt is the verification's, so it goes from one form to the
 * other. */
export function formFor(
  from: VerificationState,
  view: Step,
  id: string,
  draft: Draft,
  of: Judged = "shop",
): VerificationForm {
  const form = { view, id, draft, ...(of === "branch" ? { of } : {}) };
  if (!("draft" in from) || from.id !== id || from.of !== form.of) return form;
  const { unanswered } = from;
  return { ...form, ...keysFor(from, view), ...(unanswered === undefined ? {} : { unanswered }) };
}

/** The form's check, or what it lacks; or its words again, to change them. */
export function review(form: VerificationForm, step: "review" | "edit"): VerificationForm {
  if (step === "edit") return { ...form, stage: "edit" };
  const checked = stepBody(form.draft, form.of);
  return "missing" in checked ? { ...form, missing: checked.missing } : { ...form, stage: "review" };
}
