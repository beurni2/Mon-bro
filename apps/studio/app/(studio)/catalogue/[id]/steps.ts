// S02's decisions on a proposed product, on Studio's server (spec §6, §19; ux §19, §27; T54; FQ33):
// open a decision's form, look for an existing variant to match it to, and send the decision. The
// server action (./actions.ts) runs them for the proposal's forms (./flow.tsx).
// - Opening a form ("Ajouter au catalogue", "Rattacher à une référence existante", "Refuser avec un
//   motif") makes the decision's Idempotency-Key (T54). A decision sends the body the contract takes
//   (src/catalog.ts decisionBody), with the key kept while the body is the same (src/command.ts
//   keyFor): a double press or a retry after a lost answer gets the first receipt, never a second
//   decision. If an attempt had gone through and the operator then edits the reason, the new key
//   meets the decided proposal: STATE_CONFLICT, still never a second decision.
// - A decision that got no answer may have been recorded: the page says so, and a retry with
//   nothing changed sends the same key (./flow.tsx ProblemPanel), whose answer settles it. Until
//   then the attempt stays in doubt (`unanswered`, src/command.ts unansweredAfter), and a
//   STATE_CONFLICT answered to another key says the decision recorded may be the operator's own.
// - An acceptance the catalog refuses (INVALID_REQUEST naming `outcome`: a variant already holds the
//   proposal's equivalence key, or an active one its label, or the label can't be kept) says so,
//   with the proposal read again, and leads to the match or the rejection (`instead`), as the API
//   says to; nothing typed for the acceptance goes with them.
// - A proposal decided meanwhile (STATE_CONFLICT) shows "Proposition déjà décidée" with the
//   proposal read again behind it ("Proposition modifiée" if it's still in review) and the text
//   typed shown for the record; nothing is sent again.
//   FORBIDDEN shows the refused state (F47) without signing out.
// - Looking for a variant asks the catalog's public search (the contract's searchVariants) with the
//   words typed, and keeps the draft: the variant chosen and the reason typed come back with the
//   results.
// Each step says when the proposal must be read again (`reread`), and when the session ended
// (401), which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type ApiResult, type ProposalBody, type VariantPageBody } from "../../../../src/api.ts";
import { decisionBody, idOf, variantLine, type Draft, type Missing, type Outcome } from "../../../../src/catalog.ts";
import { pickProposal } from "../../../../src/proposal-pick.ts";
import {
  clip,
  commandOf,
  digestOf,
  keyFor,
  REASON_MAX,
  settlesDoubt,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" }
  /** The variant chosen for a match isn't in the catalog any more (NOT_FOUND naming `variant_id`). */
  | { readonly kind: "variantGone" }
  /** An acceptance the catalog refuses (INVALID_REQUEST naming `outcome`): a variant already holds
   * the proposal's equivalence key, or an active one its label, or the label would hold a phone
   * number or be longer than the catalog keeps. The API's way out is the match or the rejection. */
  | { readonly kind: "held" };

/** The decision forms: accept as a new variant, match to an existing one, reject (F34). */
export type FormView = Outcome;

/** An existing variant offered for a match: its id, its label and its pack and specs in words. */
export interface Choice {
  readonly id: string;
  readonly label: string;
  readonly line: string;
}

/** A search for a variant to match: the words, and what came back (null when it failed). */
export interface Search {
  readonly q: string;
  readonly results: readonly Choice[] | null;
}

export type FormState = {
  readonly view: FormView;
  /** The proposal the form decides. */
  readonly proposal: string;
  readonly command: CommandKey;
  readonly draft: Draft;
  /** The last search, for a match. */
  readonly search?: Search;
  /** What the decision still lacks, after a send without it. */
  readonly missing?: readonly Missing[];
  readonly problem?: Problem;
  /** The key of an attempt that got no answer, "*" for several: it may have been recorded. */
  readonly unanswered?: string;
};

export type ProposalState =
  | { readonly view: "proposal" }
  | FormState
  | {
      readonly view: "recorded";
      /** The proposal as the decision left it: the contract's answer, its fields picked (T9). */
      readonly record: ProposalBody;
      /** When it was recorded, in words ("2 décembre à 09:05"). */
      readonly at: string;
    }
  | {
      readonly view: "conflict";
      /** The text typed, shown for the record. */
      readonly reason: string;
      /** True when an earlier attempt got no answer: the decision recorded may be this one. */
      readonly uncertain?: true;
    }
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end; and whether to read the proposal again. */
export type StepOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: ProposalState; readonly reread: boolean };

export const PROPOSAL: ProposalState = { view: "proposal" };

/** A reason as kept between steps: what was typed, up to a little more than the contract takes, so
 * a reason too long is refused as such rather than cut. */
const KEPT_MAX = REASON_MAX + 100;
/** The contract's search words: 1 to 100 characters. */
const QUERY_MAX = 100;
/** The most results a form keeps: the search's first page. */
const RESULTS_MAX = 50;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/** "accept", "match" or "reject", as the proposal's buttons send it, or null. */
export function formOf(value: unknown): FormView | null {
  return value === "accept" || value === "match" || value === "reject" ? value : null;
}

/** What a form sent, as a draft its form makes: the outcome is the form's own. */
export function draftOf(view: FormView, sent: { readonly variant: unknown; readonly reason: unknown }): Draft {
  return {
    outcome: view,
    variant: view === "match" ? (idOf(sent.variant) ?? "") : "",
    reason: typeof sent.reason === "string" ? clip(sent.reason, KEPT_MAX) : "",
  };
}

function choiceOf(value: unknown): Choice | null {
  if (!isRecord(value) || !isText(value["label"], 512) || !isText(value["line"], 512)) return null;
  const id = idOf(value["id"]);
  return id === null ? null : { id, label: value["label"], line: value["line"] };
}

function searchOf(value: unknown): Search | undefined {
  if (!isRecord(value) || !isText(value["q"], QUERY_MAX)) return undefined;
  const results = value["results"];
  if (results === null) return { q: value["q"], results: null };
  if (!Array.isArray(results) || results.length > RESULTS_MAX) return undefined;
  const choices = results.map(choiceOf);
  return choices.every((c) => c !== null) ? { q: value["q"], results: choices } : undefined;
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: a decision's form with its proposal, key, draft and last search,
 * or the proposal; anything else, or anything malformed, is the proposal. The API still decides what
 * a decision may do (T6).
 */
export function stateOf(value: unknown): ProposalState {
  if (!isRecord(value)) return PROPOSAL;
  const view = formOf(value["view"]);
  if (view === null) return PROPOSAL;
  const proposal = idOf(value["proposal"]);
  const command = commandOf(value["command"]);
  const draft = value["draft"];
  if (proposal === null || command === null || !isRecord(draft)) return PROPOSAL;
  if (draft["outcome"] !== view || !isText(draft["reason"], KEPT_MAX) || !isText(draft["variant"], 64)) return PROPOSAL;
  const variant = draft["variant"];
  if (variant !== "" && (view !== "match" || idOf(variant) === null)) return PROPOSAL;
  const search = view === "match" ? searchOf(value["search"]) : undefined;
  return {
    view,
    proposal,
    command,
    draft: { outcome: view, variant, reason: draft["reason"] },
    ...(search === undefined ? {} : { search }),
    ...unansweredOf(value["unanswered"]),
  };
}

/** Opens a decision's form for the proposal, with a new key. */
export function openForm(view: FormView, proposal: string): FormState {
  return {
    view,
    proposal,
    command: { key: randomUUID(), sentFor: null },
    draft: { outcome: view, variant: "", reason: "" },
  };
}

/** From an acceptance the catalog refused, the match or the rejection, with a new key and nothing
 * typed: the acceptance's note is internal, and a rejection's reason is what the shop reads. An
 * earlier attempt that got no answer stays in doubt, so a conflict still says the decision recorded
 * may be the operator's own. */
export function instead(from: FormState, view: "match" | "reject"): FormState {
  return {
    ...openForm(view, from.proposal),
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
  };
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: ProposalState, reread = false): StepOutcome => ({ ended: false, state, reread });

/** Looks for an active variant to match the proposal to, keeping the form's draft. Words outside the
 * contract's 1 to 100 characters search nothing. */
export async function findVariants(
  from: FormState,
  draft: Draft,
  typed: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  const q = clip(typed.trim(), QUERY_MAX + 1);
  const kept: FormState = {
    view: from.view,
    proposal: from.proposal,
    command: from.command,
    draft,
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
  };
  // Words outside the contract's length (Enter pressed on a choice sends the search's empty
  // field) search nothing and keep the last results, so the choice made among them stays.
  if (q.length === 0 || q.length > QUERY_MAX) {
    return next(from.search === undefined ? kept : { ...kept, search: from.search });
  }
  const result = await call<VariantPageBody>("searchVariants", {
    method: "get",
    path: `/v1/catalog/variants?${new URLSearchParams({ q }).toString()}`,
    mock,
  });
  if (!result.ok) return next({ ...kept, search: { q, results: null } });
  const results = result.data.items
    .filter((variant) => variant.status === "active")
    .slice(0, RESULTS_MAX)
    .map((variant) => ({ id: variant.id, label: variant.label, line: variantLine(variant) }));
  return next({ ...kept, search: { q, results } });
}

/** Sends a decision from its form. */
export async function decide(
  from: FormState,
  draft: Draft,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  const kept = {
    view: from.view,
    proposal: from.proposal,
    draft,
    ...(from.search === undefined ? {} : { search: from.search }),
  } as const;
  const doubt = from.unanswered === undefined ? {} : { unanswered: from.unanswered };
  const checked = decisionBody(draft);
  if ("missing" in checked) return next({ ...kept, ...doubt, command: from.command, missing: checked.missing });
  const { body } = checked;
  const command = keyFor(from.command, await digestOf(body), randomUUID);
  const result = await call<ProposalBody>("decideCatalogProposal", {
    method: "post",
    path: `/v1/studio/catalog-proposals/${encodeURIComponent(from.proposal)}/decisions`,
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    const decidedAt = result.data.decided_at ?? result.answeredAt;
    const at = decidedAt === undefined ? "" : formatDateTime(decidedAt, { now: result.answeredAt ?? decidedAt });
    // The receipt goes back to the browser with the contract's fields alone (T9).
    return next({ view: "recorded", record: pickProposal(result.data), at }, true);
  }
  const unanswered = unansweredAfter(
    from.unanswered,
    command.key,
    result.kind === "error" && settlesDoubt(result.error.code),
  );
  const stillDoubt = unanswered === undefined ? {} : { unanswered };
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") {
      return next({ view: "refused", roles: await viewerRoles(), reference: result.error.request_id });
    }
    if (code === "STATE_CONFLICT") {
      const uncertain = unanswered === undefined ? {} : ({ uncertain: true } as const);
      return next({ view: "conflict", reason: draft.reason, ...uncertain }, true);
    }
    if (code === "NOT_FOUND" && result.error.param === "variant_id") {
      // The variant left the catalog (retired, or merged into another): the proposal is read again,
      // so its close references are current, and the choice and that search result are dropped.
      const results = from.search?.results?.filter((choice) => choice.id !== draft.variant);
      return next(
        {
          ...kept,
          draft: { ...draft, variant: "" },
          ...(from.search === undefined ? {} : { search: { q: from.search.q, results: results ?? null } }),
          ...stillDoubt,
          command,
          problem: { kind: "variantGone" },
        },
        true,
      );
    }
    if (code === "NOT_FOUND") return next({ ...kept, ...stillDoubt, command, problem: { kind: "gone" } }, true);
    // The API's word for an acceptance the catalog refuses: nothing written; the proposal is read
    // again, so the match's close references are current.
    if (code === "INVALID_REQUEST" && result.error.param === "outcome" && draft.outcome === "accept") {
      return next({ ...kept, ...stillDoubt, command, problem: { kind: "held" } }, true);
    }
    // Not expected (keyFor changes the key with the body), but a new key is the way out.
    if (code === "IDEMPOTENCY_MISMATCH") {
      return next({
        ...kept,
        ...stillDoubt,
        command: { key: randomUUID(), sentFor: null },
        problem: problemOf(result),
      });
    }
  }
  return next({ ...kept, ...stillDoubt, command, problem: problemOf(result) });
}
