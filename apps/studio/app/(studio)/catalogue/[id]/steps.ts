// S02's decisions on a shop's proposal, on Studio's server (cat §6.1, §6.2; spec §6, §19; ux §19,
// §27; FQ33, FQ54, FQ79; T54): open a decision's form, look for the published variant it names, and
// send the decision (decideCatalogSubmission, slice 4b of docs/plans/stage-2-web.md). The server
// action (./actions.ts) runs them for the proposal's forms (./flow.tsx).
// - Opening a form ("Préparer une nouvelle variante", "Rattacher à une entrée", "Demander des
//   informations", "Refuser avec un motif") makes the decision's Idempotency-Key (T54). A decision
//   sends the body the contract takes (src/catalog.ts decisionBody) with `If-Match` the proposal's
//   version as the page read it, and the key kept while the body and that version are the same
//   (src/command.ts keyFor): a double press or a retry after a lost answer gets the first receipt,
//   never a second decision. If an attempt had gone through and the operator then edits the note,
//   the new key meets the decided proposal's new version: VERSION_CONFLICT, still never a second
//   decision.
// - A decision that got no answer may have been recorded: the page says so, and a retry with
//   nothing changed sends the same key (./flow.tsx ProblemPanel), whose answer settles it. Until
//   then the attempt stays in doubt (`unanswered`, src/command.ts unansweredAfter), and a conflict
//   answered to another key says the decision recorded may be the operator's own.
// - A proposal that changed since the page read it (VERSION_CONFLICT: the shop answered or withdrew
//   it, or another decision was recorded; STATE_CONFLICT: it no longer waits for Studio) is read
//   again with what was typed kept (`changed`): still waiting for Studio, the form stays, at the
//   version read again; otherwise the page shows F33's "Une décision existe déjà", or that the
//   proposal changed, with the text typed for the record. Nothing is sent again. "Même identité et
//   même état que la proposition" is unticked, since it was ticked against a description that may
//   have changed (FQ79), and the form takes a new key, so the page starts it again from the draft
//   kept here.
// - A decision goes only at the version the operator was shown: the one the form opened at, or the
//   one read again with the last `changed` notice (`seen`). A page read again for another reason (a
//   variant refused) that moved to a new version says so first, sending nothing; a page without a
//   version sends nothing and says so.
// - A variant the API won't take (INVALID_REQUEST naming `entry_id`: a family, a draft, an archived
//   or merged variant, or an id that names nothing) is said at the variant's field and left out of
//   the choices, close references included, for as long as the form stays (`refused`); the proposal
//   is read again, so its close references are current.
// - FORBIDDEN shows the refused state (F47) without signing out, from a decision or a search.
// - Looking for a variant asks Studio's catalog (the contract's listStudioCatalog) for published
//   variants with the words typed, and keeps the draft: the variant chosen and the text typed come
//   back with the results.
// Each step says when the proposal must be read again (`reread`), and when the session ended (401),
// which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import {
  call,
  type ApiResult,
  type CatalogEntryBody,
  type CatalogPageBody,
  type ProposalBody,
} from "../../../../src/api.ts";
import { decisionBody, idOf, type Draft, type Missing, type Outcome } from "../../../../src/catalog.ts";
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
import { attributesLine, versionLine } from "../../../../src/entries.ts";
import { pickProposal } from "../../../../src/proposal-pick.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" }
  /** VERSION_CONFLICT or STATE_CONFLICT, or a version the page moved to without saying so: the
   * proposal changed since the operator read it, and was read again. `unticked`: "Même identité et
   * même état que la proposition" was ticked, and is no longer. */
  | { readonly kind: "changed"; readonly unticked: boolean }
  /** INVALID_REQUEST naming `entry_id`: the variant chosen isn't a published variant the API takes. */
  | { readonly kind: "entry" }
  /** The page sent no version, so nothing was sent. */
  | { readonly kind: "noVersion" };

/** The decision forms: approve, match, request information, reject (F30's "Poursuivre la revue"). */
export type FormView = Outcome;

/** The forms that choose a published variant. */
export type VariantView = Extract<FormView, "approve" | "match">;

export const choosesVariant = (view: FormView): view is VariantView => view === "approve" || view === "match";

/** A published variant offered: its id, its title, its brand, model, pack and attributes in words,
 * and the number of its published version when the search said it. */
export interface Choice {
  readonly id: string;
  readonly label: string;
  readonly line: string;
  readonly version?: number;
}

/** The variant the catalog's editor prepared for this proposal (slice 4c: the editor's "Revenir à la
 * proposition", `?approuver=<id>`), as the page read it: a published variant to choose, or why it
 * can't be chosen (a draft not published yet; a family, an archived or merged variant, or an id that
 * names nothing; a variant outside the proposal's category; a read that failed). */
export type Prepared =
  { readonly kind: "ready"; readonly choice: Choice } | { readonly kind: PreparedIssue; readonly id: string };

const PREPARED_ISSUES = ["draft", "unusable", "elsewhere", "unreadable"] as const;
export type PreparedIssue = (typeof PREPARED_ISSUES)[number];

/** A search for a variant: the words, and what came back (null when it failed). */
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
  /** The last search, for an approval or a match. */
  readonly search?: Search;
  /** What the decision still lacks, after a send without it. */
  readonly missing?: readonly Missing[];
  readonly problem?: Problem;
  /** The key of an attempt that got no answer, "*" for several: it may have been recorded. */
  readonly unanswered?: string;
  /** The proposal's version the operator was shown: the one the form opened at, or the one read
   * again with the last `changed` notice; none until the next step says which. */
  readonly seen?: number;
  /** The variants the API wouldn't take for this decision, left out of the choices. */
  readonly refused?: readonly string[];
  /** For an approval opened from the editor: the variant it prepared. */
  readonly prepared?: Prepared;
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
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end; and whether to read the proposal again. */
export type StepOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: ProposalState; readonly reread: boolean };

export const PROPOSAL: ProposalState = { view: "proposal" };

/** A text as kept between steps: what was typed, up to a little more than the contract takes, so a
 * text too long is refused as such rather than cut. */
const KEPT_MAX = REASON_MAX + 100;
/** The contract's search words: 1 to 100 characters. */
const QUERY_MAX = 100;
/** The most results a form keeps: the search's first page. */
const RESULTS_MAX = 50;
/** The most variants refused a form remembers. */
const REFUSED_MAX = 20;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;
const isVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 999_999_999;

/** "approve", "match", "request_information" or "reject", as the proposal's buttons send it, or null. */
export function formOf(value: unknown): FormView | null {
  return value === "approve" || value === "match" || value === "request_information" || value === "reject"
    ? value
    : null;
}

/** The proposal's version as its form sent it back ("3"), for `If-Match`, or null. */
export function versionOf(value: unknown): number | null {
  return typeof value === "string" && /^[1-9][0-9]{0,8}$/u.test(value) ? Number(value) : null;
}

/** What a form sent, as a draft its form makes: the outcome is the form's own, and a field another
 * decision takes is left empty. The box "Même identité et même état que la proposition" is sent only
 * when ticked. */
export function draftOf(
  view: FormView,
  sent: {
    readonly variant: unknown;
    readonly asDescribed: unknown;
    readonly message: unknown;
    readonly reason: unknown;
  },
): Draft {
  const text = (value: unknown) => (typeof value === "string" ? clip(value, KEPT_MAX) : "");
  return {
    outcome: view,
    variant: choosesVariant(view) ? (idOf(sent.variant) ?? "") : "",
    asDescribed: choosesVariant(view) && sent.asDescribed === "oui",
    message: view === "request_information" ? text(sent.message) : "",
    reason: text(sent.reason),
  };
}

function choiceOf(value: unknown): Choice | null {
  if (!isRecord(value) || !isText(value["label"], 512) || !isText(value["line"], 512)) return null;
  const id = idOf(value["id"]);
  const version = value["version"];
  if (id === null || !(version === undefined || isVersion(version))) return null;
  return { id, label: value["label"], line: value["line"], ...(version === undefined ? {} : { version }) };
}

function searchOf(value: unknown): Search | undefined {
  if (!isRecord(value) || !isText(value["q"], QUERY_MAX)) return undefined;
  const results = value["results"];
  if (results === null) return { q: value["q"], results: null };
  if (!Array.isArray(results) || results.length > RESULTS_MAX) return undefined;
  const choices = results.map(choiceOf);
  return choices.every((c) => c !== null) ? { q: value["q"], results: choices } : undefined;
}

function draftIn(view: FormView, value: unknown): Draft | null {
  if (!isRecord(value) || value["outcome"] !== view) return null;
  const { variant, asDescribed, message, reason } = value;
  if (!isText(variant, 64) || !isText(message, KEPT_MAX) || !isText(reason, KEPT_MAX)) return null;
  if (typeof asDescribed !== "boolean") return null;
  // Only an approval or a match names a variant or says "as described"; only a request has a message.
  if (variant !== "" && (!choosesVariant(view) || idOf(variant) === null)) return null;
  if (asDescribed && !choosesVariant(view)) return null;
  if (message !== "" && view !== "request_information") return null;
  return { outcome: view, variant, asDescribed, message, reason };
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: a decision's form with its proposal, key, draft and last search,
 * or the proposal; anything else, or anything malformed, is the proposal. What went wrong last time
 * isn't kept. The API still decides what a decision may do (T6).
 */
export function stateOf(value: unknown): ProposalState {
  if (!isRecord(value)) return PROPOSAL;
  const view = formOf(value["view"]);
  if (view === null) return PROPOSAL;
  const proposal = idOf(value["proposal"]);
  const command = commandOf(value["command"]);
  const draft = draftIn(view, value["draft"]);
  if (proposal === null || command === null || draft === null) return PROPOSAL;
  const search = choosesVariant(view) ? searchOf(value["search"]) : undefined;
  const seen = value["seen"];
  const refused = refusedOf(view, value["refused"]);
  const prepared = view === "approve" ? preparedIn(value["prepared"]) : undefined;
  return {
    view,
    proposal,
    command,
    draft,
    ...(search === undefined ? {} : { search }),
    ...unansweredOf(value["unanswered"]),
    ...(isVersion(seen) ? { seen } : {}),
    ...(refused === undefined ? {} : { refused }),
    ...(prepared === undefined ? {} : { prepared }),
  };
}

/** The variant prepared, as the browser sent it back: a choice, or the kind of issue with an id. */
function preparedIn(value: unknown): Prepared | undefined {
  if (!isRecord(value)) return undefined;
  const kind = value["kind"];
  if (kind === "ready") {
    const choice = choiceOf(value["choice"]);
    return choice === null ? undefined : { kind, choice };
  }
  const issue = PREPARED_ISSUES.find((k) => k === kind);
  const id = idOf(value["id"]);
  return issue === undefined || id === null ? undefined : { kind: issue, id };
}

/** The variants refused, as the browser sent them back: ids, for a form that chooses one. */
function refusedOf(view: FormView, value: unknown): readonly string[] | undefined {
  if (!choosesVariant(view) || !Array.isArray(value) || value.length === 0 || value.length > REFUSED_MAX) {
    return undefined;
  }
  const ids = value.map(idOf);
  return ids.every((id) => id !== null) ? ids : undefined;
}

/** Opens a decision's form for the proposal, with a new key and nothing typed or ticked, at the
 * version the page showed (null: the next step takes the one its page shows). */
export function openForm(view: FormView, proposal: string, seen: number | null): FormState {
  return {
    view,
    proposal,
    command: { key: randomUUID(), sentFor: null },
    draft: { outcome: view, variant: "", asDescribed: false, message: "", reason: "" },
    ...(seen === null ? {} : { seen }),
  };
}

/**
 * The variant the editor prepared, as the page read it (getStudioCatalogEntry, `?approuver=<id>`):
 * a published variant, neither archived nor merged, in the proposal's category or one of its
 * subcategories (`within`: false outside it, null when that can't be said), is offered with its
 * family and published version; a variant never published is a draft to publish first; a variant
 * of another category isn't offered as the one prepared for this proposal; anything else (a family,
 * an archived or merged variant, another entry, an id the API doesn't show) can't be chosen; a read
 * that failed says so. A session the API no longer takes ends; a role it refuses is refused, as
 * every Studio page says it. The API still decides what the approval may name (INVALID_REQUEST
 * naming `entry_id`).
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
  const { published } = entry;
  const line = [
    entry.family === undefined ? "" : t("catalog.approve.preparedFamily", { title: entry.family.title }),
    choiceLine(published),
  ]
    .filter((part) => part !== "")
    .join("\u00A0· ");
  return { kind: "ready", choice: { id, label: published.title, line, version: published.number } };
}

/** The approval opened from the editor (slice 4c), at the version the page showed, with a new key:
 * the variant prepared chosen when it can be, "Même identité et même état que la proposition" left
 * for the operator to tick (FQ79), nothing typed. */
export function preparedForm(proposal: string, seen: number | null, prepared: Prepared): FormState {
  const opened = openForm("approve", proposal, seen);
  return {
    ...opened,
    draft: { ...opened.draft, variant: prepared.kind === "ready" ? prepared.choice.id : "" },
    prepared,
  };
}

/** The parts of a form a step keeps as they were. */
function keptOf(from: FormState, draft: Draft) {
  return {
    view: from.view,
    proposal: from.proposal,
    draft,
    ...(from.search === undefined ? {} : { search: from.search }),
    ...(from.refused === undefined ? {} : { refused: from.refused }),
    ...(from.prepared === undefined ? {} : { prepared: from.prepared }),
  } as const;
}

/** Whether the page the form was sent from shows another version than the one the operator was
 * shown: read again for another reason (a variant refused) and moved without a notice. */
const movedSilently = (from: FormState, posted: number | null) =>
  from.seen !== undefined && posted !== null && posted !== from.seen;

/**
 * The proposal changed since the operator read it: read again, nothing sent, what was typed kept.
 * The box "Même identité et même état que la proposition" is unticked, since it was ticked against
 * a description that may have changed (FQ79); the form takes a new key, so the page starts it again
 * from this draft (the next send goes at another version, so no retry needs the old key); the
 * version read again is the one the next step's page shows.
 */
function changedStep(from: FormState, draft: Draft, unanswered: string | undefined): StepOutcome {
  return next(
    {
      ...keptOf(from, { ...draft, asDescribed: false }),
      command: { key: randomUUID(), sentFor: null },
      ...(unanswered === undefined ? {} : { unanswered }),
      problem: { kind: "changed", unticked: draft.asDescribed },
    },
    true,
  );
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: ProposalState, reread = false): StepOutcome => ({ ended: false, state, reread });

/** A published variant's line under its title: its brand and model (or "Générique"), its pack, then
 * the attributes it states. */
function choiceLine(published: NonNullable<CatalogPageBody["items"][number]["published"]>): string {
  return [versionLine("variant", published), attributesLine(published.attributes)]
    .filter((part) => part !== "")
    .join("\u00A0· ");
}

/** Looks for a published variant to approve or match the proposal with, keeping the form's draft.
 * Words outside the contract's 1 to 100 characters search nothing. Studio's catalog answers drafts
 * and archived entries too: only a published variant, never merged, is offered. */
export async function findVariants(
  from: FormState,
  draft: Draft,
  typed: string,
  posted: number | null,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  if (movedSilently(from, posted)) return changedStep(from, draft, from.unanswered);
  const q = clip(typed.trim(), QUERY_MAX + 1);
  const seen = from.seen ?? posted;
  const kept: FormState = {
    view: from.view,
    proposal: from.proposal,
    command: from.command,
    draft,
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
    ...(seen === null ? {} : { seen }),
    ...(from.refused === undefined ? {} : { refused: from.refused }),
    ...(from.prepared === undefined ? {} : { prepared: from.prepared }),
  };
  // Words outside the contract's length (Enter pressed on a choice sends the search's empty
  // field) search nothing and keep the last results, so the choice made among them stays.
  if (q.length === 0 || q.length > QUERY_MAX) {
    return next(from.search === undefined ? kept : { ...kept, search: from.search });
  }
  const query = new URLSearchParams({ q, kind: "variant", state: "published" });
  const result = await call<CatalogPageBody>("listStudioCatalog", {
    method: "get",
    path: `/v1/studio/catalog-entries?${query.toString()}`,
    token,
    mock,
  });
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") return { ended: true };
    if (result.kind === "error" && result.error.code === "FORBIDDEN") {
      return next({ view: "refused", roles: await viewerRoles(), reference: result.error.request_id });
    }
    return next({ ...kept, search: { q, results: null } });
  }
  const results = result.data.items
    .flatMap((entry) =>
      entry.kind === "variant" &&
      entry.state === "published" &&
      entry.merged_into === undefined &&
      entry.published !== undefined
        ? [
            {
              id: entry.id,
              label: entry.published.title,
              line: choiceLine(entry.published),
              version: entry.published.number,
            },
          ]
        : [],
    )
    .slice(0, RESULTS_MAX);
  return next({ ...kept, search: { q, results } });
}

/** Sends a decision from its form, at the proposal's version as the page showed it (null: the form
 * didn't send one, so nothing is sent, the page says so and the proposal is read again). */
export async function decide(
  from: FormState,
  draft: Draft,
  version: number | null,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  const kept = keptOf(from, draft);
  const doubt = from.unanswered === undefined ? {} : { unanswered: from.unanswered };
  const seenNow = from.seen ?? version;
  const seen = seenNow === null ? {} : { seen: seenNow };
  const checked = decisionBody(draft);
  if ("missing" in checked) {
    return next({ ...kept, ...doubt, ...seen, command: from.command, missing: checked.missing });
  }
  if (version === null) {
    return next({ ...kept, ...doubt, ...seen, command: from.command, problem: { kind: "noVersion" } }, true);
  }
  if (movedSilently(from, version)) return changedStep(from, draft, from.unanswered);
  const { body } = checked;
  const command = keyFor(from.command, await digestOf({ body, version }), randomUUID);
  const result = await call<ProposalBody>("decideCatalogSubmission", {
    method: "post",
    path: `/v1/studio/catalog-proposals/${encodeURIComponent(from.proposal)}/reviews`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  if (result.ok) {
    // A request for information decides nothing: it's recorded when its exchange was.
    const request =
      result.data.status === "needs_information"
        ? result.data.exchanges?.findLast((exchange) => exchange.kind === "request")
        : undefined;
    const decidedAt = request?.at ?? result.data.decided_at ?? result.answeredAt;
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
  const stay = (problem: Problem, reread = false, key: CommandKey = command) =>
    next({ ...kept, ...stillDoubt, seen: version, command: key, problem }, reread);
  if (result.kind === "unreachable") return stay({ kind: "unreachable" });
  const { code, param } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return next({ view: "refused", roles: await viewerRoles(), reference: result.error.request_id });
    case "VERSION_CONFLICT":
    case "STATE_CONFLICT":
      return changedStep(from, draft, unanswered);
    case "NOT_FOUND":
      return stay({ kind: "gone" }, true);
    case "INVALID_REQUEST":
      if (param === "entry_id" && choosesVariant(draft.outcome) && draft.variant !== "") {
        // The choice is dropped and kept out of the choices, close references included, while the
        // form stays; the proposal is read again, so its close references are current.
        const refused = [...(from.refused ?? []), draft.variant].slice(-REFUSED_MAX);
        return next(
          {
            ...kept,
            draft: { ...draft, variant: "" },
            refused,
            ...stillDoubt,
            seen: version,
            command,
            problem: { kind: "entry" },
          },
          true,
        );
      }
      // The API's own word on a text the page let through: said at its field, with the refusal's
      // reference.
      if (param === "message" || param === "reason") {
        return next({ ...kept, ...stillDoubt, seen: version, command, missing: [param], problem: problemOf(result) });
      }
      return stay(problemOf(result));
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body or the version). The API keeps a key's
      // receipt only for a command it made, so a decision was made under this key: it stays in
      // doubt (settlesDoubt), the proposal is read again (a decided one shows F33), and a new key
      // is the way out.
      return stay(problemOf(result), true, { key: randomUUID(), sentFor: null });
    default:
      return stay(problemOf(result));
  }
}
