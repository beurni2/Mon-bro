// S02's decisions on a buyer's suggestion, on Studio's server (cat §6.3; spec §19; ux §19, §27; FQ55;
// T9, T13, T54): open a decision's form, look for the published entry a resolution names, and send the
// decision (decideCatalogSuggestion, slice 4d of docs/plans/stage-2-web.md). The server action
// (./actions.ts) runs them for the suggestion's forms (./flow.tsx). The rules are 4b's for a shop's
// proposal (../../[id]/steps.ts), whose files stay apart so neither flow's words reach the other:
// - Opening a form ("Résoudre vers une entrée publiée", "Demander des informations", "Refuser avec
//   un motif") makes the decision's Idempotency-Key (T54). A decision sends the body the contract
//   takes (src/catalog.ts suggestionBody) with `If-Match` the suggestion's version as the page read
//   it, and the key kept while the body and that version are the same (src/command.ts keyFor): a
//   double press or a retry after a lost answer gets the first receipt, never a second decision.
// - A decision that got no answer may have been recorded: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it (`unanswered`, src/command.ts
//   unansweredAfter); a conflict answered to another key says the decision recorded may be the
//   operator's own.
// - A suggestion that changed since the page read it (VERSION_CONFLICT: the buyer answered it, or
//   another decision was recorded; STATE_CONFLICT: it no longer waits for Studio) is read again with
//   what was typed kept (`changed`): still waiting for Studio, the form stays at the version read
//   again under a new key; otherwise the page shows F33's "Une décision existe déjà", or that the
//   suggestion changed, with the text typed for the record. Nothing is sent again.
// - A decision goes only at the version the operator was shown: the one the form opened at, or the
//   one read again with the last `changed` notice (`seen`). A page read again for another reason (an
//   entry refused) that moved to a new version says so first, sending nothing; a page without a
//   version sends nothing and says so.
// - An entry the API won't take (INVALID_REQUEST naming `entry_id`: not published, archived, or no
//   entry) is said at the entry's field and left out of the choices for as long as the form stays
//   (`refused`); the suggestion is read again.
// - FORBIDDEN shows the refused state (F47) without signing out, from a decision or a search.
// - Looking for an entry asks Studio's catalog (the contract's listStudioCatalog) for published
//   entries of both kinds with the words typed, and keeps the draft.
// Each step says when the suggestion must be read again (`reread`), and when the session ended
// (401), which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type ApiResult, type CatalogPageBody, type SuggestionBody } from "../../../../../src/api.ts";
import {
  idOf,
  suggestionBody,
  type SuggestionDraft,
  type SuggestionMissing,
  type SuggestionOutcome,
} from "../../../../../src/catalog.ts";
import {
  answerOf,
  clip,
  commandOf,
  digestOf,
  keyFor,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../../src/command.ts";
import { attributesLine, kindWords, versionLine } from "../../../../../src/entries.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { pickSuggestion } from "../../../../../src/suggestion-pick.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" }
  /** VERSION_CONFLICT or STATE_CONFLICT, or a version the page moved to without saying so: the
   * suggestion changed since the operator read it, and was read again. */
  | { readonly kind: "changed" }
  /** INVALID_REQUEST naming `entry_id`: the entry chosen isn't one the API takes. */
  | { readonly kind: "entry" }
  /** The page sent no version, so nothing was sent. */
  | { readonly kind: "noVersion" };

/** The decision forms: resolve, request information, reject (F30's "Poursuivre la revue"). */
export type FormView = SuggestionOutcome;

/** A published entry offered: its id, its title, its kind in words ("Famille", "Variante exacte",
 * "Variante générique": part 7's F17 shows it as a badge), what sets it apart in words, and the
 * number of its published version when the search said it. */
export interface Choice {
  readonly id: string;
  readonly label: string;
  readonly kind?: string;
  readonly line: string;
  readonly version?: number;
}

/** A search for an entry: the words, and what came back (null when it failed). */
export interface Search {
  readonly q: string;
  readonly results: readonly Choice[] | null;
}

export type FormState = {
  readonly view: FormView;
  /** The suggestion the form decides. */
  readonly suggestion: string;
  readonly command: CommandKey;
  readonly draft: SuggestionDraft;
  /** The last search, for a resolution. */
  readonly search?: Search;
  /** What the decision still lacks, after a send without it. */
  readonly missing?: readonly SuggestionMissing[];
  readonly problem?: Problem;
  /** The key of an attempt that got no answer, "*" for several: it may have been recorded. */
  readonly unanswered?: string;
  /** The suggestion's version the operator was shown: the one the form opened at, or the one read
   * again with the last `changed` notice; none until the next step says which. */
  readonly seen?: number;
  /** The entries the API wouldn't take for this decision, left out of the choices. */
  readonly refused?: readonly string[];
};

export type SuggestionState =
  | { readonly view: "suggestion" }
  | FormState
  | {
      readonly view: "recorded";
      /** The suggestion as the decision left it: the contract's answer, its fields picked (T9). */
      readonly record: SuggestionBody;
      /** When it was recorded, in words ("2 décembre à 09:05"). */
      readonly at: string;
    }
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end; and whether to read the suggestion again. */
export type StepOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: SuggestionState; readonly reread: boolean };

export const SUGGESTION: SuggestionState = { view: "suggestion" };

/** A text as kept between steps: what was typed, up to a little more than the contract takes, so a
 * text too long is refused as such rather than cut. */
const KEPT_MAX = REASON_MAX + 100;
/** The contract's search words: 1 to 100 characters. */
const QUERY_MAX = 100;
/** The most results a form keeps: the search's first page. */
const RESULTS_MAX = 50;
/** The most entries refused a form remembers. */
const REFUSED_MAX = 20;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;
const isVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 999_999_999;

/** "resolve", "request_information" or "reject", as the suggestion's buttons send it, or null. */
export function formOf(value: unknown): FormView | null {
  return value === "resolve" || value === "request_information" || value === "reject" ? value : null;
}

/** The suggestion's version as its form sent it back ("3"), for `If-Match`, or null. */
export function versionOf(value: unknown): number | null {
  return typeof value === "string" && /^[1-9][0-9]{0,8}$/u.test(value) ? Number(value) : null;
}

/** What a form sent, as a draft its form makes: the outcome is the form's own, and a field another
 * decision takes is left empty. */
export function draftOf(
  view: FormView,
  sent: { readonly entry: unknown; readonly message: unknown; readonly reason: unknown },
): SuggestionDraft {
  const text = (value: unknown) => (typeof value === "string" ? clip(value, KEPT_MAX) : "");
  return {
    outcome: view,
    entry: view === "resolve" ? (idOf(sent.entry) ?? "") : "",
    message: view === "request_information" ? text(sent.message) : "",
    reason: text(sent.reason),
  };
}

/** The longest title or line a choice keeps: a longer one is cut where it's built, so it never makes
 * the browser's copy of the search fail its check. */
const CHOICE_TEXT_MAX = 512;

/** The longest kind a choice keeps: its words are Studio's own ("Variante générique"). */
const KIND_MAX = 40;

/** A choice's title or line, cut with an ellipsis past CHOICE_TEXT_MAX. */
const choiceText = (text: string): string =>
  text.length <= CHOICE_TEXT_MAX ? text : `${clip(text, CHOICE_TEXT_MAX - 1)}…`;

function choiceOf(value: unknown): Choice | null {
  if (!isRecord(value) || !isText(value["label"], CHOICE_TEXT_MAX) || !isText(value["line"], CHOICE_TEXT_MAX)) {
    return null;
  }
  const id = idOf(value["id"]);
  const { kind, version } = value;
  if (id === null || !(version === undefined || isVersion(version))) return null;
  if (!(kind === undefined || isText(kind, KIND_MAX))) return null;
  return {
    id,
    label: value["label"],
    ...(kind === undefined ? {} : { kind }),
    line: value["line"],
    ...(version === undefined ? {} : { version }),
  };
}

function searchOf(value: unknown): Search | undefined {
  if (!isRecord(value) || !isText(value["q"], QUERY_MAX)) return undefined;
  const results = value["results"];
  if (results === null) return { q: value["q"], results: null };
  if (!Array.isArray(results) || results.length > RESULTS_MAX) return undefined;
  const choices = results.map(choiceOf);
  return choices.every((c) => c !== null) ? { q: value["q"], results: choices } : undefined;
}

function draftIn(view: FormView, value: unknown): SuggestionDraft | null {
  if (!isRecord(value) || value["outcome"] !== view) return null;
  const { entry, message, reason } = value;
  if (!isText(entry, 64) || !isText(message, KEPT_MAX) || !isText(reason, KEPT_MAX)) return null;
  // Only a resolution names an entry; only a request has a message.
  if (entry !== "" && (view !== "resolve" || idOf(entry) === null)) return null;
  if (message !== "" && view !== "request_information") return null;
  return { outcome: view, entry, message, reason };
}

/** The entries refused, as the browser sent them back: ids, for a resolution. */
function refusedOf(view: FormView, value: unknown): readonly string[] | undefined {
  if (view !== "resolve" || !Array.isArray(value) || value.length === 0 || value.length > REFUSED_MAX) {
    return undefined;
  }
  const ids = value.map(idOf);
  return ids.every((id) => id !== null) ? ids : undefined;
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: a decision's form with its suggestion, key, draft and last
 * search, or the suggestion; anything else, or anything malformed, is the suggestion. What went
 * wrong last time isn't kept. The API still decides what a decision may do (T6).
 */
export function stateOf(value: unknown): SuggestionState {
  if (!isRecord(value)) return SUGGESTION;
  const view = formOf(value["view"]);
  if (view === null) return SUGGESTION;
  const suggestion = idOf(value["suggestion"]);
  const command = commandOf(value["command"]);
  const draft = draftIn(view, value["draft"]);
  if (suggestion === null || command === null || draft === null) return SUGGESTION;
  const search = view === "resolve" ? searchOf(value["search"]) : undefined;
  const seen = value["seen"];
  const refused = refusedOf(view, value["refused"]);
  return {
    view,
    suggestion,
    command,
    draft,
    ...(search === undefined ? {} : { search }),
    ...unansweredOf(value["unanswered"]),
    ...(isVersion(seen) ? { seen } : {}),
    ...(refused === undefined ? {} : { refused }),
  };
}

/** Opens a decision's form for the suggestion, with a new key and nothing typed or chosen, at the
 * version the page showed (null: the next step takes the one its page shows). */
export function openForm(view: FormView, suggestion: string, seen: number | null): FormState {
  return {
    view,
    suggestion,
    command: { key: randomUUID(), sentFor: null },
    draft: { outcome: view, entry: "", message: "", reason: "" },
    ...(seen === null ? {} : { seen }),
  };
}

/** The parts of a form a step keeps as they were. */
function keptOf(from: FormState, draft: SuggestionDraft) {
  return {
    view: from.view,
    suggestion: from.suggestion,
    draft,
    ...(from.search === undefined ? {} : { search: from.search }),
    ...(from.refused === undefined ? {} : { refused: from.refused }),
  } as const;
}

/** Whether the page the form was sent from shows another version than the one the operator was
 * shown: read again for another reason (an entry refused) and moved without a notice. */
const movedSilently = (from: FormState, posted: number | null) =>
  from.seen !== undefined && posted !== null && posted !== from.seen;

/**
 * The suggestion changed since the operator read it: read again, nothing sent, what was typed kept.
 * The form takes a new key, so the page starts it again from this draft (the next send goes at
 * another version, so no retry needs the old key); the version read again is the one the next
 * step's page shows.
 */
function changedStep(from: FormState, draft: SuggestionDraft, unanswered: string | undefined): StepOutcome {
  return next(
    {
      ...keptOf(from, draft),
      command: { key: randomUUID(), sentFor: null },
      ...(unanswered === undefined ? {} : { unanswered }),
      problem: { kind: "changed" },
    },
    true,
  );
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: SuggestionState, reread = false): StepOutcome => ({ ended: false, state, reread });

type Published = NonNullable<CatalogPageBody["items"][number]["published"]>;

/** A published entry's line under its title, its kind apart (`Choice.kind`): a family's stated
 * values, or a variant's brand and model, its pack and the attributes it states. */
function choiceLine(kind: CatalogPageBody["items"][number]["kind"], published: Published): string {
  const parts =
    kind === "family"
      ? [versionLine("family", published)]
      : [versionLine("variant", published), attributesLine(published.attributes)];
  return parts.filter((part) => part !== "").join("\u00A0· ");
}

/** Looks for a published family or variant to resolve the suggestion to, keeping the form's draft.
 * Words outside the contract's 1 to 100 characters search nothing. Studio's catalog answers drafts
 * and archived entries too: only a published entry, never merged, is offered. */
export async function findEntries(
  from: FormState,
  draft: SuggestionDraft,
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
    suggestion: from.suggestion,
    command: from.command,
    draft,
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
    ...(seen === null ? {} : { seen }),
    ...(from.refused === undefined ? {} : { refused: from.refused }),
  };
  // Words outside the contract's length (Enter pressed on a choice sends the search's empty field)
  // search nothing and keep the last results, so the choice made among them stays.
  if (q.length === 0 || q.length > QUERY_MAX) {
    return next(from.search === undefined ? kept : { ...kept, search: from.search });
  }
  const query = new URLSearchParams({ q, state: "published" });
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
      entry.state === "published" && entry.merged_into === undefined && entry.published !== undefined
        ? [
            {
              id: entry.id,
              label: choiceText(entry.published.title),
              kind: kindWords(entry.kind, entry.published),
              line: choiceText(choiceLine(entry.kind, entry.published)),
              version: entry.published.number,
            },
          ]
        : [],
    )
    .slice(0, RESULTS_MAX);
  return next({ ...kept, search: { q, results } });
}

/** Sends a decision from its form, at the suggestion's version as the page showed it (null: the form
 * didn't send one, so nothing is sent, the page says so and the suggestion is read again). */
export async function decide(
  from: FormState,
  draft: SuggestionDraft,
  version: number | null,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  const kept = keptOf(from, draft);
  const doubt = from.unanswered === undefined ? {} : { unanswered: from.unanswered };
  const seenNow = from.seen ?? version;
  const seen = seenNow === null ? {} : { seen: seenNow };
  const checked = suggestionBody(draft);
  if ("missing" in checked) {
    return next({ ...kept, ...doubt, ...seen, command: from.command, missing: checked.missing });
  }
  if (version === null) {
    return next({ ...kept, ...doubt, ...seen, command: from.command, problem: { kind: "noVersion" } }, true);
  }
  if (movedSilently(from, version)) return changedStep(from, draft, from.unanswered);
  const { body } = checked;
  const command = keyFor(from.command, await digestOf({ body, version }), randomUUID);
  const result = await call<SuggestionBody>("decideCatalogSuggestion", {
    method: "post",
    path: `/v1/studio/catalog-suggestions/${encodeURIComponent(from.suggestion)}/decisions`,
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
        ? result.data.exchanges.findLast((exchange) => exchange.kind === "request")
        : undefined;
    const decidedAt = request?.at ?? result.data.decided_at ?? result.answeredAt;
    const at = decidedAt === undefined ? "" : formatDateTime(decidedAt, { now: result.answeredAt ?? decidedAt });
    // The receipt goes back to the browser with the contract's fields alone (T9, T13).
    return next({ view: "recorded", record: pickSuggestion(result.data), at }, true);
  }
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result));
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
      if (param === "entry_id" && draft.outcome === "resolve" && draft.entry !== "") {
        // The choice is dropped and kept out of the choices while the form stays; the suggestion is
        // read again.
        const refused = [...(from.refused ?? []), draft.entry].slice(-REFUSED_MAX);
        return next(
          {
            ...kept,
            draft: { ...draft, entry: "" },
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
      // receipt only for a command it made, so a decision was made under this key: it stays in doubt
      // (settlesDoubt), the suggestion is read again (a decided one shows F33), and a new key is the
      // way out.
      return stay(problemOf(result), true, { key: randomUUID(), sentFor: null });
    default:
      return stay(problemOf(result));
  }
}
