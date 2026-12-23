// Studio's decisions on a shop's proposal and a buyer's suggestion, on Studio's server (cat §6.1 to
// §6.3; spec §6, §19; ux §19, §27; FQ33, FQ54, FQ55, FQ79; T9, T13, T54): look for the published entry
// a decision names, and send the decision (decideCatalogSubmission, decideCatalogSuggestion). The
// server action (./submission-actions.ts) runs them for both pages' forms (./submission-flow.tsx).
// - A decision sends the body the contract takes (src/submission-decision.ts) with `If-Match` the
//   submission's version as the page read it, under an Idempotency-Key kept while the body and that
//   version are the same (src/command.ts keyFor): a double press or a retry after a lost answer gets
//   the first receipt, never a second decision. If an attempt had gone through and the operator then
//   edits the note, or turns to another decision, the new key meets the version that moved.
// - An attempt that got no answer stays in doubt (`unanswered`, src/command.ts unansweredAfter) until
//   its own key answers; a conflict answered to another key says the decision recorded may be the
//   operator's own.
// - A submission that changed since the page read it (VERSION_CONFLICT: its submitter answered or
//   withdrew it, or another decision was recorded; STATE_CONFLICT: it no longer waits for Studio) is
//   read again with what was typed kept (`changed`). Nothing is sent again. "Même identité et même
//   état que la proposition" is unticked, since it was ticked against a description that may have
//   changed (FQ79).
// - A decision goes only at the version the operator was shown: the one the page showed at the last
//   step, or the one read again with the last `changed` notice (`seen`). A page read again for
//   another reason (an entry refused) that moved to a new version says so first, sending nothing.
// - An entry the API won't take (INVALID_REQUEST naming `entry_id`: a draft, an archived or merged
//   entry, a family for a proposal, or an id that names nothing) is said at its field and left out of
//   the choices while the form stays (`refused`); the submission is read again, so its close
//   references are current.
// - NOT_FOUND says the submission is gone, without reading it again (the page's own missing state
//   would take the message and the focus away). FORBIDDEN shows the refused state without signing out,
//   alone on the page once the operator's roles no longer read the submission.
// - Looking for an entry asks Studio's catalog (listStudioCatalog) for published ones with the words
//   typed: variants for a shop's proposal, families too for a buyer's suggestion.
// Each step says when the submission must be read again (`reread`), and when the session ended (401),
// which only the caller can act on.
import { randomUUID } from "node:crypto";

import {
  call,
  type ApiResult,
  type CatalogEntryBody,
  type CatalogPageBody,
  type ProposalBody,
  type SuggestionBody,
} from "../../../src/api.ts";
import { idOf } from "../../../src/catalog.ts";
import {
  answerOf,
  clip,
  commandOf,
  digestOf,
  keyFor,
  otherKeysOf,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../src/command.ts";
import { attributesLine, kindWords, versionLine } from "../../../src/entries.ts";
import {
  blankDraft,
  chooses,
  OUTCOMES,
  submissionBody,
  type Draft,
  type Outcome,
} from "../../../src/submission-decision.ts";
import { allows } from "../../../src/roles.ts";
import { sourceOf, type Source } from "../../../src/submissions.ts";
import { viewerRoles } from "../../../src/viewer.ts";
import {
  formFor,
  RECORD,
  type Choice,
  type Problem,
  type Search,
  type SubmissionForm,
  type SubmissionState,
} from "./submission-form.ts";

/** A step's result: the next state, or the session's end; and whether to read the submission again. */
export type StepOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: SubmissionState; readonly reread: boolean };

/** Each source's decision: the operation that reads the record, the decision's own and its path. */
const DECISIONS = {
  shop: {
    reads: "getStudioCatalogProposal",
    operation: "decideCatalogSubmission",
    path: (id: string) => `/v1/studio/catalog-proposals/${encodeURIComponent(id)}/reviews`,
  },
  buyer: {
    reads: "getStudioCatalogSuggestion",
    operation: "decideCatalogSuggestion",
    path: (id: string) => `/v1/studio/catalog-suggestions/${encodeURIComponent(id)}/decisions`,
  },
} as const;

/** A text as kept between steps: what was typed, up to a little more than the contract takes, so a
 * text too long is refused as such rather than cut. */
const KEPT_MAX = REASON_MAX + 100;
/** The contract's search words: 1 to 100 characters. */
const QUERY_MAX = 100;
/** The most results a form keeps: the search's first page. */
const RESULTS_MAX = 50;
/** The most entries refused a form remembers. */
const REFUSED_MAX = 20;
/** The most of a title or a line a choice keeps. */
const CHOICE_MAX = 512;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;
const isVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 999_999_999;

/** A decision this source takes, as its form names it, or null. */
export function outcomeOf(source: Source, value: unknown): Outcome | null {
  return OUTCOMES[source].find((outcome) => outcome === value) ?? null;
}

/** The submission's version as its form sent it back ("3"), for `If-Match`, or null. */
export function versionOf(value: unknown): number | null {
  return typeof value === "string" && /^[1-9][0-9]{0,8}$/u.test(value) ? Number(value) : null;
}

/** What a form sent, as a draft its form makes: a field another decision takes is left empty. The box
 * "Même identité et même état que la proposition" is sent only when ticked. */
export function draftOf(
  outcome: Outcome,
  sent: {
    readonly entry: unknown;
    readonly asDescribed: unknown;
    readonly message: unknown;
    readonly reason: unknown;
  },
): Draft {
  const text = (value: unknown) => (typeof value === "string" ? clip(value, KEPT_MAX) : "");
  return {
    ...blankDraft(outcome),
    entry: chooses(outcome) ? (idOf(sent.entry) ?? "") : "",
    asDescribed: (outcome === "approve" || outcome === "match") && sent.asDescribed === "oui",
    message: outcome === "request_information" ? text(sent.message) : "",
    reason: text(sent.reason),
  };
}

function choiceOf(value: unknown): Choice | null {
  if (!isRecord(value) || !isText(value["label"], CHOICE_MAX) || !isText(value["line"], CHOICE_MAX)) return null;
  const id = idOf(value["id"]);
  const kind = value["kind"];
  if (id === null || !(kind === undefined || isText(kind, 64))) return null;
  return { id, label: value["label"], line: value["line"], ...(kind === undefined ? {} : { kind }) };
}

function searchOf(value: unknown): Search | undefined {
  if (!isRecord(value) || !isText(value["q"], QUERY_MAX)) return undefined;
  const results = value["results"];
  if (results === null) return { q: value["q"], results: null };
  if (!Array.isArray(results) || results.length > RESULTS_MAX) return undefined;
  const choices = results.map(choiceOf);
  return choices.every((c) => c !== null) ? { q: value["q"], results: choices } : undefined;
}

/** The entries refused, as the browser sent them back: ids, for a decision that names one. */
function refusedOf(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > REFUSED_MAX) return undefined;
  const ids = value.map(idOf);
  return ids.every((id) => id !== null) ? ids : undefined;
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the page),
 * checked before it's used: the submission, the decision's key, its last search, the attempt in doubt
 * and the version shown; anything malformed is dropped, and a state that names no submission is the
 * record's. What was typed comes from the form, never from here, and what went wrong last time isn't
 * kept. The API still decides what a decision may do (T6).
 */
export function stateOf(value: unknown): SubmissionState {
  if (!isRecord(value)) return RECORD;
  const source = sourceOf(value["source"]);
  const id = idOf(value["id"]);
  const view = source === null ? null : outcomeOf(source, value["view"]);
  if (source === null || id === null || view === null) return RECORD;
  const command = commandOf(value["command"]);
  const search = chooses(view) ? searchOf(value["search"]) : undefined;
  const refused = chooses(view) ? refusedOf(value["refused"]) : undefined;
  const seen = value["seen"];
  return {
    view,
    source,
    id,
    draft: blankDraft(view),
    ...(command === null ? {} : { command }),
    ...otherKeysOf(value["others"], OUTCOMES[source]),
    ...(search === undefined ? {} : { search }),
    ...unansweredOf(value["unanswered"]),
    ...(isVersion(seen) ? { seen } : {}),
    ...(refused === undefined ? {} : { refused }),
  };
}

/** The variant the catalog's editor prepared for this proposal (its "Revenir à la proposition",
 * `?approuver=<id>`), as the page read it: a published variant to choose, or why it can't be chosen
 * (a draft not published yet; a family, an archived or merged variant, or an id that names nothing; a
 * variant outside the proposal's category; a read that failed). */
export type Prepared =
  | { readonly kind: "ready"; readonly choice: Choice }
  | { readonly kind: "draft" | "unusable" | "elsewhere" | "unreadable"; readonly id: string };

/**
 * That variant, as the page read it (getStudioCatalogEntry): a published variant, neither archived nor
 * merged, in the proposal's category or one of its subcategories (`within`: false outside it, null
 * when that can't be said), is offered; a variant never published is a draft to publish first; a
 * variant of another category isn't offered as the one prepared for this proposal; anything else
 * can't be chosen; a read that failed says so. A session the API no longer takes ends; a role it
 * refuses is refused, as every Studio page says it. The API still decides what the approval may name
 * (INVALID_REQUEST naming `entry_id`).
 */
export function preparedOf(
  id: string,
  result: ApiResult<CatalogEntryBody>,
  within: (category: string) => boolean | null = () => null,
): Prepared | "ended" | { readonly refused: string } {
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") return "ended";
    if (result.kind === "error" && result.error.code === "FORBIDDEN") return { refused: result.error.request_id };
    return result.kind === "error" && result.error.code === "NOT_FOUND"
      ? { kind: "unusable", id }
      : { kind: "unreadable", id };
  }
  const entry = result.data;
  if (entry.id !== id || entry.kind !== "variant" || entry.state === "archived" || entry.merged_into !== undefined) {
    return { kind: "unusable", id };
  }
  if (within(entry.category_id) === false) return { kind: "elsewhere", id };
  if (entry.published === undefined) return { kind: "draft", id };
  if (entry.state !== "published") return { kind: "unusable", id };
  return { kind: "ready", choice: choiceFrom(entry.id, "variant", entry.published) };
}

/** Whether the page the form was sent from shows another version than the one the operator was
 * shown: read again for another reason (an entry refused) and moved without a notice. */
const movedSilently = (form: SubmissionForm, posted: number | null) =>
  form.seen !== undefined && posted !== null && posted !== form.seen;

const next = (state: SubmissionState, reread = false): StepOutcome => ({ ended: false, state, reread });

/** The submission changed since the operator read it: read again, nothing sent, what was typed kept,
 * but the box to tick again (FQ79). The version read again is the one the next step's page shows. */
function changedStep(form: SubmissionForm, unanswered: string | undefined): StepOutcome {
  const { view, source, id, draft, others, search, refused } = form;
  return next(
    {
      view,
      source,
      id,
      draft: { ...draft, asDescribed: false },
      ...(others === undefined ? {} : { others }),
      ...(search === undefined ? {} : { search }),
      ...(refused === undefined ? {} : { refused }),
      ...(unanswered === undefined ? {} : { unanswered }),
      problem: { kind: "changed", unticked: draft.asDescribed },
    },
    true,
  );
}

/** The API refuses the operator: the submission is read again too, so what a role no longer opens
 * leaves the page. A role that no longer reads it at all closes it instead: the page read again would
 * take the message and the focus away. */
const refusal = async (source: Source, reference: string, unanswered: string | undefined): Promise<StepOutcome> => {
  const roles = await viewerRoles();
  const reads = allows(roles, DECISIONS[source].reads);
  const doubt = unanswered === undefined ? {} : { unanswered };
  return next({ view: "refused", roles, reference, ...doubt, ...(reads ? {} : { closed: true }) }, reads);
};

type Published = NonNullable<CatalogPageBody["items"][number]["published"]>;
type Kind = CatalogPageBody["items"][number]["kind"];

/** A published entry as a choice: its title, then a family's stated values, or a variant's brand and
 * model (or "Générique"), its pack and the attributes it states. */
function choiceFrom(id: string, kind: Kind, published: Published): Choice {
  const line = [versionLine(kind, published), kind === "family" ? "" : attributesLine(published.attributes)];
  return {
    id,
    label: clip(published.title, CHOICE_MAX),
    line: clip(line.filter((part) => part !== "").join("\u00A0· "), CHOICE_MAX),
  };
}

/** Looks for the published entry a decision names, keeping the form's draft. Words outside the
 * contract's 1 to 100 characters search nothing. Studio's catalog answers drafts and archived entries
 * too: only a published entry, never merged, is offered. */
export async function findEntries(
  form: SubmissionForm,
  typed: string,
  posted: number | null,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  if (movedSilently(form, posted)) return changedStep(form, form.unanswered);
  const seen = form.seen ?? posted;
  const kept: SubmissionForm = { ...form, ...(seen === null ? {} : { seen }) };
  const q = clip(typed.trim(), QUERY_MAX + 1);
  // Words outside the contract's length (Enter pressed on a choice sends the search's empty field)
  // search nothing and keep the last results, so the choice made among them stays.
  if (q.length === 0 || q.length > QUERY_MAX) return next(kept);
  const variants = form.source === "shop";
  const query = new URLSearchParams({ q, ...(variants ? { kind: "variant" } : {}), state: "published" });
  const result = await call<CatalogPageBody>("listStudioCatalog", {
    method: "get",
    path: `/v1/studio/catalog-entries?${query.toString()}`,
    token,
    mock,
  });
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") return { ended: true };
    if (result.kind === "error" && result.error.code === "FORBIDDEN") {
      return refusal(form.source, result.error.request_id, form.unanswered);
    }
    return next({ ...kept, search: { q, results: null } });
  }
  const results = result.data.items
    .flatMap((entry) => {
      if (entry.state !== "published" || entry.merged_into !== undefined || entry.published === undefined) return [];
      if (variants && entry.kind !== "variant") return [];
      const choice = choiceFrom(entry.id, entry.kind, entry.published);
      return [variants ? choice : { ...choice, kind: kindWords(entry.kind, entry.published) }];
    })
    .slice(0, RESULTS_MAX);
  return next({ ...kept, search: { q, results } });
}

/** Sends a decision from its form, at the submission's version as the page showed it. */
export async function decide(
  form: SubmissionForm,
  version: number,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  const { view, source, id, draft } = form;
  const checked = submissionBody(draft);
  if ("missing" in checked) return next({ ...form, seen: form.seen ?? version, missing: checked.missing });
  if (movedSilently(form, version)) return changedStep(form, form.unanswered);
  const { body } = checked;
  const { operation, path } = DECISIONS[source];
  const fresh = (): CommandKey => ({ key: randomUUID(), sentFor: null });
  const command = keyFor(form.command ?? fresh(), await digestOf({ source, id, body, version }), randomUUID);
  const result = await call<ProposalBody | SuggestionBody>(operation, {
    method: "post",
    path: path(id),
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  // The page reads the submission again: the answer gives only what was recorded.
  if (result.ok) return next({ view: "recorded", status: result.data.status }, true);
  const unanswered = unansweredAfter(form.unanswered, command.key, answerOf(result));
  const kept: SubmissionForm = {
    ...formFor(RECORD, view, { source, id }, draft),
    ...(form.others === undefined ? {} : { others: form.others }),
    ...(form.search === undefined ? {} : { search: form.search }),
    ...(form.refused === undefined ? {} : { refused: form.refused }),
    ...(unanswered === undefined ? {} : { unanswered }),
    seen: version,
    command,
  };
  const stay = (problem: Problem) => next({ ...kept, problem });
  if (result.kind === "unreachable") return stay({ kind: "unreachable" });
  const { code, param, request_id: reference } = result.error;
  const refused: Problem = { kind: "refused", reference };
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      // The role is checked before anything stored under the key is answered: nothing is said of an
      // earlier send under it.
      return refusal(source, reference, form.unanswered);
    case "VERSION_CONFLICT":
    case "STATE_CONFLICT":
      return changedStep(form, unanswered);
    case "NOT_FOUND":
      return next({ view: "gone", ...(unanswered === undefined ? {} : { unanswered }) });
    case "INVALID_REQUEST":
      if (param === "entry_id" && chooses(view)) {
        const left = [...(form.refused ?? []), draft.entry].slice(-REFUSED_MAX);
        return next({ ...kept, draft: { ...draft, entry: "" }, refused: left, problem: { kind: "entry" } }, true);
      }
      // The API's own word on a text the page let through: said at its field, with the refusal's
      // reference.
      if (param === "message" || param === "reason") return next({ ...kept, missing: [param], problem: refused });
      return stay(refused);
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body or the version). The API keeps a key's
      // receipt only for a command it made, so a decision was made under this key: it stays in doubt
      // (settlesDoubt), the submission is read again, and a new key is the way out.
      return next({ ...kept, command: fresh(), problem: refused }, true);
    default:
      return stay(refused);
  }
}

/** The approval opened with the variant the editor prepared chosen, when it can be: "Même identité et
 * même état que la proposition" is left for the operator to tick (FQ79). */
export function preparedForm(id: string, prepared: Prepared): SubmissionForm {
  const entry = prepared.kind === "ready" ? prepared.choice.id : "";
  return { view: "approve", source: "shop", id, draft: { ...blankDraft("approve"), entry } };
}
