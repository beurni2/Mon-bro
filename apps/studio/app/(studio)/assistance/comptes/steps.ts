// S04 / Recherche masquée and Motif d'accès on Studio's server (spec §19, §24, §32; T6, T13, T54):
// find an account, choose it, and open it for a case with a reason. The server action
// (./actions.ts) runs them for the page's forms (./flow.tsx).
// - The search sends the digits or the reference in searchStudioAccounts' body, never in an
//   address, a cookie or a log; it carries no key, since it changes nothing. Its answer shows masked
//   accounts only (src/support.ts pickSearch), and the state the page gets back never holds what was
//   typed: the field keeps it in the browser.
// - Choosing an account makes the keys of the case a new one would open and of the access (T54).
// - Opening sends the case and the reason with openStudioAccount, under a key kept while the body is
//   the same (src/command.ts keyFor). A new case is opened first (createStudioSupportCase, its own
//   key): once opened, the page keeps it and opens the account with it, so a retry after the access
//   failed never opens a second case; while its opening is in doubt, only the same words are sent
//   again (`unansweredAfter`), since other words would need another key and could open a second.
//   An access that got no answer stays in doubt the same way (`openUnanswered`), so a refusal after
//   the reason was edited never says nothing changed while the account may be open.
// - A resolved case (STATE_CONFLICT) leaves the account's list, a case not of this account
//   (INVALID_REQUEST naming case_id) asks for another, an account gone (NOT_FOUND) asks for a new
//   search; FORBIDDEN shows the refused state without signing out, but where it names `account_id`,
//   at the case's opening or the account's: the account is the operator's own (ADR-058), which the
//   page says, with no form to send again; 401 ends the session. The reason and the words typed stay
//   in the page on every failure.
// - Past its limit (20 searches in 10 minutes per operator, T13), the search answers RATE_LIMITED
//   with the seconds to wait, which the page says.
// - The same key sent again, once the access it opened has ended, answers STATE_CONFLICT too: after
//   an access in doubt, that answer may be its end, not the case's resolution, so the case stays and
//   the next send goes under a new key, whose answer tells the two apart.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type AccountSearchResultBody, type AccountViewBody, type SupportCaseBody } from "../../../../src/api.ts";
import {
  answerOf,
  cleanReason,
  clip,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  pressOf,
  secondOf,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
} from "../../../../src/command.ts";
import { duration } from "../../../../src/format.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import {
  casesOf,
  matchOf,
  NEW_CASE_KINDS,
  pickAccount,
  pickCase,
  pickSearch,
  queryOf,
  statementOf,
  STATEMENT_MAX,
  type CaseRef,
  type Match,
  type NewCaseKind,
} from "../../../../src/support.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** The accounts found, as the results show them. */
export interface Found {
  readonly items: readonly Match[];
  readonly more: boolean;
  /** When the API answered, in words ("4 décembre à 09:05"). */
  readonly at: string;
}

export type SearchProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  /** Past the search's limit (RATE_LIMITED): the wait, in words ("2 min 05 s"). */
  | { readonly kind: "throttled"; readonly wait: string };

export type OpenProblem =
  /** The access got no answer: it may have opened. */
  | { readonly kind: "openUnknown" }
  /** The new case got no answer: it may have opened. */
  | { readonly kind: "createUnknown" }
  | { readonly kind: "refused"; readonly reference: string }
  /** The case was resolved meanwhile (STATE_CONFLICT). */
  | { readonly kind: "resolved" }
  /** The case isn't this account's (INVALID_REQUEST naming case_id). */
  | { readonly kind: "notThisAccount" }
  /** The account is gone (NOT_FOUND). */
  | { readonly kind: "gone" }
  /** The operator's own account (FORBIDDEN naming `account_id`), refused at the case's opening (no
   * case opened) or the account's: nothing more to send. */
  | { readonly kind: "ownAccount"; readonly at: "case" | "access"; readonly reference: string }
  /** STATE_CONFLICT to a key whose access was in doubt: the case resolved, or that access ended. */
  | { readonly kind: "resolvedOrEnded" }
  /** A new case is in doubt and its words changed since: nothing sent. */
  | { readonly kind: "doubtChanged" };

/** What the access reason's form still lacks. */
export type Missing = "case" | "statement" | "reason";

export interface SearchState {
  readonly view: "search";
  readonly found?: Found;
  readonly invalid?: "empty" | "format";
  readonly problem?: SearchProblem;
}

export interface ReasonState {
  readonly view: "reason";
  readonly match: Match;
  /** The results it was chosen from, for "Annuler". */
  readonly found: Found | null;
  /** The key of a new case's opening, and of the access (T54). */
  readonly caseCommand: CommandKey;
  readonly openCommand: CommandKey;
  /** The case opened from this page, kept so a retry opens no second one. */
  readonly created?: CaseRef;
  /** The key of a new case's opening that got no answer, "*" for several. */
  readonly caseUnanswered?: string;
  /** The key of an access's opening that got no answer, "*" for several. */
  readonly openUnanswered?: string;
  readonly missing?: readonly Missing[];
  readonly problem?: OpenProblem;
}

export type SupportState =
  | SearchState
  | ReasonState
  | {
      readonly view: "refused";
      readonly operation: "searchStudioAccounts" | "createStudioSupportCase" | "openStudioAccount";
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
      /** An earlier send, of the case or of the opening, is still in doubt. */
      readonly uncertain?: true;
    };

/** A step's result: the next state, the access opened, or the session's end. */
export type Outcome =
  | { readonly ended: true }
  | { readonly ended: false; readonly opened: string }
  | { readonly ended: false; readonly state: SupportState };

export const START: SearchState = { view: "search" };

/** What the form sent, as typed, up to a little more than the contract takes, so too long is
 * refused as such rather than cut. */
const KEPT_REASON = REASON_MAX + 100;
const KEPT_STATEMENT = STATEMENT_MAX + 100;
const ID = /^[A-Za-z0-9_-]{1,64}$/u;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/** An id as the contract writes them ("acs_ben_1"), or null. */
export function idOf(value: unknown): string | null {
  return typeof value === "string" && ID.test(value) ? value : null;
}

function foundOf(value: unknown): Found | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > 20) return null;
  const items = value["items"].map(matchOf);
  const more = value["more"];
  const at = value["at"];
  if (!items.every((item) => item !== null) || typeof more !== "boolean") return null;
  if (typeof at !== "string" || at.length > 100) return null;
  return { items, more, at };
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: the results with their accounts, or the access reason's form
 * with its account, keys and case opened; anything else is the search. The API still decides what
 * the operator may find and open (T6).
 */
export function stateOf(value: unknown): SearchState | ReasonState {
  if (!isRecord(value)) return START;
  if (value["view"] === "reason") {
    const match = matchOf(value["match"]);
    const caseCommand = commandOf(value["caseCommand"]);
    const openCommand = commandOf(value["openCommand"]);
    if (match === null || caseCommand === null || openCommand === null) return START;
    const created = value["created"] === undefined ? null : pickCase(value["created"]);
    return {
      view: "reason",
      match,
      found: foundOf(value["found"]),
      caseCommand,
      openCommand,
      ...(created === null ? {} : { created }),
      ...caseDoubt(value["caseUnanswered"]),
      ...openDoubt(value["openUnanswered"]),
    };
  }
  if (value["view"] === "search") {
    const found = foundOf(value["found"]);
    return found === null ? START : { view: "search", found };
  }
  return START;
}

function caseDoubt(value: unknown): { caseUnanswered?: string } {
  const { unanswered } = unansweredOf(value);
  return unanswered === undefined ? {} : { caseUnanswered: unanswered };
}

function openDoubt(value: unknown): { openUnanswered?: string } {
  const { unanswered } = unansweredOf(value);
  return unanswered === undefined ? {} : { openUnanswered: unanswered };
}

const stay = (state: SupportState): Outcome => ({ ended: false, state });

/** The form's state without what the last send said (its problem, what it lacked), and without the
 * new case's doubt when `doubt` is false; the access's doubt is `open`. */
function base(from: ReasonState, doubt: boolean, open: string | undefined): ReasonState {
  return {
    view: "reason",
    match: from.match,
    found: from.found,
    caseCommand: from.caseCommand,
    openCommand: from.openCommand,
    ...(from.created === undefined ? {} : { created: from.created }),
    ...(doubt && from.caseUnanswered !== undefined ? { caseUnanswered: from.caseUnanswered } : {}),
    ...openDoubt(open),
  };
}

async function refused(
  operation: "searchStudioAccounts" | "createStudioSupportCase" | "openStudioAccount",
  reference: string,
  doubt = false,
): Promise<Outcome> {
  return stay({
    view: "refused",
    operation,
    roles: await viewerRoles(),
    reference,
    ...(doubt ? { uncertain: true as const } : {}),
  });
}

/** Finds the accounts the field names, masked. What was typed never goes back to the page. */
export async function search(typed: string, token: string, mock: string | undefined): Promise<Outcome> {
  const query = queryOf(typed.slice(0, 200));
  if ("invalid" in query) return stay({ view: "search", invalid: query.invalid });
  const result = await call<AccountSearchResultBody>("searchStudioAccounts", {
    method: "post",
    path: "/v1/studio/account-searches",
    body: query,
    token,
    mock,
  });
  if (result.ok) {
    const picked = pickSearch(result.data);
    if (picked === null) return stay({ view: "search", problem: { kind: "unreachable" } });
    const at = formatDateTime(picked.serverTime, { now: picked.serverTime });
    return stay({ view: "search", found: { items: picked.items, more: picked.more, at } });
  }
  if (result.kind === "unreachable") return stay({ view: "search", problem: { kind: "unreachable" } });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return refused("searchStudioAccounts", result.error.request_id);
    case "INVALID_REQUEST":
      return stay({ view: "search", invalid: "format" });
    case "RATE_LIMITED": {
      // The window is 10 minutes: an answer without a wait Studio can read says that much at most.
      const wait = result.error.retry_after_seconds;
      const seconds = typeof wait === "number" && Number.isInteger(wait) && wait >= 1 && wait <= 600 ? wait : 600;
      return stay({ view: "search", problem: { kind: "throttled", wait: duration(seconds) } });
    }
    default:
      return stay({ view: "search", problem: { kind: "refused", reference: result.error.request_id } });
  }
}

/** The access reason's form for an account of the results, with new keys; the results otherwise. */
export function choose(from: SearchState, account: string): SupportState {
  const match = from.found?.items.find((item) => item.account === account);
  if (match === undefined || from.found === undefined) return from;
  return {
    view: "reason",
    match,
    found: from.found,
    caseCommand: { key: randomUUID(), sentFor: null },
    openCommand: { key: randomUUID(), sentFor: null },
  };
}

/**
 * Back to the results the account was chosen from; to a new search once a case was opened here or
 * may have been, since those results don't list it, and choosing the account again from them would
 * offer to open a second.
 */
export function back(from: ReasonState): SearchState {
  if (from.found === null || from.created !== undefined || from.caseUnanswered !== undefined) return START;
  return { view: "search", found: from.found };
}

/** What the access reason's form sent. `case` is a case's id, or "new" for a new one. */
export interface Sent {
  readonly case: string;
  readonly kind: string;
  readonly statement: string;
  readonly reason: string;
}

/**
 * Opens the account for the case chosen, or for a new one opened first, with the reason; or says
 * what the form lacks.
 */
export async function open(
  from: ReasonState,
  sent: Sent,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<Outcome> {
  const kept = base(from, true, from.openUnanswered);
  const reason = cleanReason(clip(sent.reason, KEPT_REASON));
  const fresh = sent.case === "new";
  const chosen = fresh ? null : (casesOf(from).find((c) => c.id === sent.case) ?? null);
  const kind: NewCaseKind | null = NEW_CASE_KINDS.find((k) => k === sent.kind) ?? null;
  const statement = statementOf(clip(sent.statement, KEPT_STATEMENT));
  const missing: Missing[] = [];
  if ((!fresh && chosen === null) || (fresh && kind === null)) missing.push("case");
  if (fresh && statement === null) missing.push("statement");
  if (reason === null) missing.push("reason");
  if (missing.length > 0 || reason === null) return stay({ ...kept, missing });

  let state: ReasonState = kept;
  let caseRef = chosen;
  if (caseRef === null && kind !== null && statement !== null) {
    const opening = await openCase(state, { account_id: from.match.account, kind, statement }, token, mock, press);
    if (!("created" in opening)) return opening.outcome;
    state = opening.state;
    caseRef = opening.created;
  }
  if (caseRef === null) return stay({ ...state, missing: ["case"] });
  return openAccount(state, caseRef, reason, token, mock, secondOf(press));
}

type CaseOpening = { readonly outcome: Outcome } | { readonly created: CaseRef; readonly state: ReasonState };

async function openCase(
  from: ReasonState,
  body: { readonly account_id: string; readonly kind: NewCaseKind; readonly statement: string },
  token: string,
  mock: string | undefined,
  press: Press,
): Promise<CaseOpening> {
  const digest = await digestOf(body);
  if (from.caseUnanswered !== undefined && from.caseCommand.sentFor !== null && from.caseCommand.sentFor !== digest) {
    return { outcome: stay({ ...from, problem: { kind: "doubtChanged" } }) };
  }
  const caseCommand = await keyFor(from.caseCommand, digest, press);
  const result = await call<SupportCaseBody>("createStudioSupportCase", {
    method: "post",
    path: "/v1/studio/support-cases",
    body,
    token,
    idempotencyKey: caseCommand.key,
    mock,
  });
  const rest = base(from, false, from.openUnanswered);
  if (result.ok) {
    const created = pickCase(result.data);
    if (created !== null) {
      const still = unansweredAfter(from.caseUnanswered, caseCommand.key, true, press);
      return { created, state: { ...rest, caseCommand, created, ...caseDoubt(still) } };
    }
    // Opened, but not as Studio reads a case: kept in doubt, so a retry gets the same receipt.
    const still = unansweredAfter(from.caseUnanswered, caseCommand.key, false, press);
    return { outcome: stay({ ...rest, caseCommand, ...caseDoubt(still), problem: { kind: "createUnknown" } }) };
  }
  const still = unansweredAfter(from.caseUnanswered, caseCommand.key, answerOf(result), press);
  const after = (problem: OpenProblem, command: CommandKey = caseCommand): CaseOpening => ({
    outcome: stay({ ...rest, caseCommand: command, ...caseDoubt(still), problem }),
  });
  if (result.kind === "unreachable") return after({ kind: "createUnknown" });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { outcome: { ended: true } };
    case "FORBIDDEN":
      // Naming the account: the operator's own, on which no case opens and no access either (ADR-058),
      // so nothing was written, by this send or by one still in doubt. A role's refusal names nothing.
      return result.error.param === "account_id"
        ? {
            outcome: stay({
              ...base(from, false, undefined),
              caseCommand,
              problem: { kind: "ownAccount", at: "case", reference: result.error.request_id },
            }),
          }
        : {
            outcome: await refused(
              "createStudioSupportCase",
              result.error.request_id,
              still !== undefined || from.openUnanswered !== undefined,
            ),
          };
    case "NOT_FOUND":
      return after({ kind: "gone" });
    case "IDEMPOTENCY_MISMATCH":
      return after({ kind: "refused", reference: result.error.request_id }, { key: randomUUID(), sentFor: null });
    default:
      return after({ kind: "refused", reference: result.error.request_id });
  }
}

async function openAccount(
  from: ReasonState,
  caseRef: CaseRef,
  reason: string,
  token: string,
  mock: string | undefined,
  press: Press,
): Promise<Outcome> {
  const body = { account_id: from.match.account, case_id: caseRef.id, reason };
  const openCommand = await keyFor(from.openCommand, await digestOf(body), press);
  const result = await call<AccountViewBody>("openStudioAccount", {
    method: "post",
    path: "/v1/studio/account-accesses",
    body,
    token,
    idempotencyKey: openCommand.key,
    mock,
  });
  // An answer to this key settles it, but a key conflict; a throttle leaves the doubt as it was. An
  // access answered with what Studio won't read stays in doubt, so its retry gets the same receipt.
  const answered = result.ok ? pickAccount(result.data) !== null : answerOf(result);
  const doubt = unansweredAfter(from.openUnanswered, openCommand.key, answered, press);
  const after = (problem: OpenProblem, state: ReasonState = from, command: CommandKey = openCommand): Outcome =>
    stay({ ...base(state, true, doubt), openCommand: command, problem });
  if (result.ok) {
    const opened = pickAccount(result.data);
    return opened === null ? after({ kind: "openUnknown" }) : { ended: false, opened: opened.access.id };
  }
  if (result.kind === "unreachable") return after({ kind: "openUnknown" });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      // Naming the account: the operator's own (ADR-058), on which no access opens and no case either,
      // so no send still in doubt opened one. A role's refusal names nothing.
      return result.error.param === "account_id"
        ? stay({
            ...base(from, false, undefined),
            openCommand,
            problem: { kind: "ownAccount", at: "access", reference: result.error.request_id },
          })
        : refused(
            "openStudioAccount",
            result.error.request_id,
            doubt !== undefined || from.caseUnanswered !== undefined,
          );
    case "STATE_CONFLICT": {
      // The key sent was one in doubt: its access may have opened and ended since. The case stays,
      // and the next send takes a new key, whose answer says which.
      if (from.openUnanswered === "*" || from.openUnanswered === openCommand.key) {
        return after({ kind: "resolvedOrEnded" }, from, { key: randomUUID(), sentFor: null });
      }
      // Resolved meanwhile: it leaves the list, and the form asks for another case. The case opened
      // here, resolved, takes its key with it, so a new case with the same words is a new one.
      const { created, ...rest } = from;
      const match = { ...from.match, cases: from.match.cases.filter((c) => c.id !== caseRef.id) };
      const gone = created !== undefined && created.id === caseRef.id;
      const kept = created === undefined || gone ? {} : { created };
      const caseCommand = gone ? { key: randomUUID(), sentFor: null } : from.caseCommand;
      return after({ kind: "resolved" }, { ...rest, ...kept, match, caseCommand });
    }
    case "INVALID_REQUEST":
      return result.error.param === "case_id"
        ? after({ kind: "notThisAccount" })
        : after({ kind: "refused", reference: result.error.request_id });
    case "NOT_FOUND":
      return after({ kind: "gone" });
    case "IDEMPOTENCY_MISMATCH":
      return after({ kind: "refused", reference: result.error.request_id }, from, { key: randomUUID(), sentFor: null });
    default:
      return after({ kind: "refused", reference: result.error.request_id });
  }
}
