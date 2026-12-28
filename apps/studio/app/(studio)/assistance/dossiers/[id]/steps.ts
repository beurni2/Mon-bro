// S04 / Dossier's actions on Studio's server (spec §14, §17, §19; FQ71; T6, T54): take a case, add
// an internal note, write to the buyer, resolve it or answer its appeal; about a payment (S07), write to
// its shop, answer its appeal, and give the buyer a date for news. The server action (./actions.ts) runs them for the case's
// forms (./case-actions.tsx).
// - Each is one command: `updateStudioSupportCase` (take, note, message), `writeToStudioCaseShop`,
//   `promiseStudioCaseNews`, or, an admin's, `resolveStudioSupportCase` and `answerStudioShopAppeal`, with an Idempotency-Key kept while the body
//   and the case's version are the same (src/command.ts keyFor) and `If-Match` the version the page
//   read: a double press or a retry after a lost answer gets the first receipt, never a second step,
//   and a case that moved since the operator read it is VERSION_CONFLICT.
// - An attempt that got no answer stays in doubt until its own key answers (`unansweredAfter`). Sent
//   again after the case moved (the page read it at a new version), it would carry a new key, so the
//   case is read first: if it shows the step (src/cases.ts shows), it's said done and nothing is sent.
// - The API's answer is the case as the step left it; the page reads it again (`reread`). A version
//   conflict, STATE_CONFLICT and INVALID_REQUEST naming `outcome` read it again too, with what was
//   typed kept; NOT_FOUND says the case is gone; FORBIDDEN shows the refused state without signing
//   out; 401 ends the session.
import { randomUUID } from "node:crypto";

import { call, type SupportCaseBody } from "../../../../../src/api.ts";
import {
  answerOf,
  clip,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  pressOf,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
} from "../../../../../src/command.ts";
import {
  actionBody,
  CASE_ACTIONS,
  outcomeOf,
  pickCase,
  shows,
  TEXT_MAX,
  type ActionBody,
  type CaseAction,
  type Missing,
  type Typed,
} from "../../../../../src/cases.ts";
import { lookOf } from "../../../../../src/follow.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** How the last step ended, as the page says it. */
export type Result =
  | { readonly kind: "done"; readonly version: number }
  | { readonly kind: "missing"; readonly fields: readonly Missing[] }
  /** A decision to check before it's sent, or whose words are taken up again: nothing was sent. */
  | { readonly kind: "review" }
  | { readonly kind: "edit" }
  /** No answer: the step may have been taken. */
  | { readonly kind: "unknown" }
  /** VERSION_CONFLICT: the case changed since the page read it. */
  | { readonly kind: "changed" }
  /** STATE_CONFLICT: the case's state no longer allows the step. */
  | { readonly kind: "state" }
  /** INVALID_REQUEST naming `outcome`: the hold changed. */
  | { readonly kind: "outcome" }
  /** INVALID_REQUEST naming `next_news_at`: the date for news has passed since the page was read. */
  | { readonly kind: "past" }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

/** An attempt in doubt: what was typed, the version it was sent at and the API's time of that read. */
export interface Doubt {
  readonly typed: Typed;
  readonly version: number;
  readonly since: string;
}

export interface CaseActionState {
  /** Each action's key and the body and version it was last sent with (T54); none before the first send. */
  readonly commands: Readonly<Partial<Record<CaseAction, CommandKey>>>;
  /** Each action's attempt that got no answer, by its key ("*" for several). */
  readonly unanswered: Readonly<Partial<Record<CaseAction, string>>>;
  /** Each action's attempts in doubt (the last few), to tell whether the case shows one. */
  readonly doubts: Readonly<Partial<Record<CaseAction, readonly Doubt[]>>>;
  /** The last step: which action, what was typed for it, and how it ended. */
  readonly last?: { readonly action: CaseAction; readonly typed: Typed; readonly result: Result };
}

/** A step's result: the next state, or the session's end; and whether to read the case again. */
export type CaseOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: CaseActionState; readonly reread: boolean };

/** The page's state before its first send: no key yet, its forms hold their own
 * (../../../press-key.tsx). */
export const UNSENT: CaseActionState = { commands: {}, unanswered: {}, doubts: {} };
export const NOTHING_TYPED: Typed = { text: "", message: "", reason: "", outcome: null, question: true, look: null };

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
/** A text as kept between steps: what was typed, up to a little more than the contract takes, so a
 * text too long is refused as such rather than cut. */
const KEPT_TEXT = TEXT_MAX + 100;
const KEPT_REASON = REASON_MAX + 100;
/** The attempts in doubt kept per action: a few presses with edited words, never an unbounded list. */
const DOUBTS_KEPT = 5;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const textIn = (value: unknown, max: number): string => (typeof value === "string" ? clip(value, max) : "");

/** A case's id as the contract writes them ("cas_debby_a"), or null. */
export function caseIdOf(value: unknown): string | null {
  return typeof value === "string" && ID.test(value) ? value : null;
}

/** The version the page read, or null. */
export function versionOf(value: unknown): number | null {
  const version = typeof value === "string" && /^[1-9][0-9]{0,9}$/u.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(version) && version <= 2_147_483_647 ? version : null;
}

/** The API's time of the page's read, or null. */
export function instantOf(value: unknown): string | null {
  return typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value)) ? value : null;
}

export const actionOf = (value: unknown): CaseAction | null => CASE_ACTIONS.find((a) => a === value) ?? null;

/** What a form sent, each field kept to a little more than the contract takes. */
export function typedOf(fields: {
  readonly text: unknown;
  readonly message: unknown;
  readonly reason: unknown;
  readonly outcome: unknown;
  readonly question: unknown;
  readonly look: unknown;
}): Typed {
  return {
    text: textIn(fields.text, KEPT_TEXT),
    // A form that doesn't ask for it has no such field.
    message: typeof fields.message === "string" ? textIn(fields.message, KEPT_TEXT) : null,
    reason: textIn(fields.reason, KEPT_REASON),
    outcome: outcomeOf(fields.outcome),
    question: fields.question === true || fields.question === "yes",
    look: lookOf(fields.look),
  };
}

function doubtsOf(value: unknown): readonly Doubt[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > DOUBTS_KEPT) return null;
  const doubts = value.map(doubtOf);
  return doubts.every((doubt) => doubt !== null) ? doubts : null;
}

function doubtOf(value: unknown): Doubt | null {
  if (!isRecord(value) || !isRecord(value["typed"])) return null;
  const version = typeof value["version"] === "number" ? versionOf(String(value["version"])) : null;
  const since = instantOf(value["since"]);
  if (version === null || since === null) return null;
  const typed = value["typed"];
  return {
    typed: typedOf({
      text: typed["text"],
      message: typed["message"],
      reason: typed["reason"],
      outcome: typed["outcome"],
      question: typed["question"],
      look: typed["look"],
    }),
    version,
    since,
  };
}

/**
 * The page's state as the browser sent it back (`useActionState` keeps it in the page), checked
 * before it's used: each action's key, its doubt and what was in doubt; anything missing or
 * malformed is dropped (a key is then made anew). What the last step said isn't read back: the
 * step makes its own.
 */
export function caseStateOf(value: unknown): CaseActionState {
  const record = isRecord(value) ? value : {};
  const commands = isRecord(record["commands"]) ? record["commands"] : {};
  const unanswered = isRecord(record["unanswered"]) ? record["unanswered"] : {};
  const doubts = isRecord(record["doubts"]) ? record["doubts"] : {};
  const entries =
    <T>(read: (value: unknown) => T | null | undefined) =>
    (source: Readonly<Record<string, unknown>>) =>
      Object.fromEntries(
        CASE_ACTIONS.flatMap((action) => {
          const read_ = read(source[action]);
          return read_ === null || read_ === undefined ? [] : [[action, read_]];
        }),
      );
  return {
    commands: entries(commandOf)(commands),
    unanswered: entries((v) => unansweredOf(v).unanswered)(unanswered),
    doubts: entries(doubtsOf)(doubts),
  };
}

const fresh = (): CommandKey => ({ key: randomUUID(), sentFor: null });

/** The case's own address in the API. */
const casePath = (caseId: string) => `/v1/studio/support-cases/${encodeURIComponent(caseId)}`;

const ROUTES: Readonly<Record<ActionBody["operation"], string>> = {
  updateStudioSupportCase: "actions",
  writeToStudioCaseShop: "shop-messages",
  promiseStudioCaseNews: "next-news",
  resolveStudioSupportCase: "resolution",
  answerStudioShopAppeal: "shop-appeal-answers",
};

/**
 * Takes one step on the case, as the page read it (its `version`, at the API's time `readAt`), with
 * what the form sent.
 */
export async function act(
  from: CaseActionState,
  action: CaseAction,
  caseId: string,
  version: number,
  readAt: string,
  typed: Typed,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<CaseOutcome> {
  const base: CaseActionState = { commands: from.commands, unanswered: from.unanswered, doubts: from.doubts };
  const settle = (state: CaseActionState, result: Result, reread: boolean): CaseOutcome => ({
    ended: false,
    state: { ...state, last: { action, typed, result } },
    reread,
  });
  const built = actionBody(action, typed, REASON_MAX, readAt);
  if (!built.ok) return settle(base, { kind: "missing", fields: built.missing }, false);
  const sent = built.value;

  // An attempt in doubt with this very body, sent at another version: read the case first, so a
  // step it already shows is never sent again under a new key. An attempt with other words was
  // another step: whether it was made or not, this one is the operator's own, and goes.
  const same = JSON.stringify(sent.body);
  const doubts = (from.doubts[action] ?? []).filter((doubt) => {
    const body = actionBody(action, doubt.typed, REASON_MAX, doubt.since);
    return doubt.version !== version && body.ok && JSON.stringify(body.value.body) === same;
  });
  if (doubts.length > 0) {
    const read = await call<SupportCaseBody>("getStudioSupportCase", {
      method: "get",
      path: casePath(caseId),
      token,
      mock,
    });
    if (!read.ok && read.kind === "error") {
      const { code, request_id: reference } = read.error;
      if (code === "UNAUTHENTICATED") return { ended: true };
      if (code === "NOT_FOUND") return settle(base, { kind: "gone" }, false);
      if (code === "FORBIDDEN")
        return settle(base, { kind: "forbidden", roles: await viewerRoles(), reference }, false);
    }
    const now = read.ok ? pickCase(read.data) : null;
    if (now === null) return settle(base, { kind: "unknown" }, false);
    if (doubts.some((doubt) => shows(now, sent, doubt.since))) {
      return settle(withoutDoubt(base, action), { kind: "done", version: now.version }, true);
    }
    // The case doesn't show it: that attempt wasn't made, and this one goes on.
  }
  if ((from.doubts[action] ?? []).some((doubt) => doubt.version !== version)) {
    return send(withoutDoubt(base, action), action, sent, caseId, version, readAt, typed, token, mock, press);
  }
  return send(base, action, sent, caseId, version, readAt, typed, token, mock, press);
}

function withoutDoubt(state: CaseActionState, action: CaseAction): CaseActionState {
  const drop = <T>(record: Readonly<Partial<Record<CaseAction, T>>>) =>
    Object.fromEntries(Object.entries(record).filter(([other]) => other !== action)) as Partial<Record<CaseAction, T>>;
  return { commands: state.commands, unanswered: drop(state.unanswered), doubts: drop(state.doubts) };
}

async function send(
  from: CaseActionState,
  action: CaseAction,
  sent: ActionBody,
  caseId: string,
  version: number,
  readAt: string,
  typed: Typed,
  token: string,
  mock: string | undefined,
  press: Press,
): Promise<CaseOutcome> {
  const command = await keyFor(from.commands[action], await digestOf({ body: sent.body, version }), press);
  const result = await call<SupportCaseBody>(sent.operation, {
    method: "post",
    path: `${casePath(caseId)}/${ROUTES[sent.operation]}`,
    body: sent.body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  const answered = result.ok ? pickCase(result.data) !== null : answerOf(result);
  const doubtKey = unansweredAfter(from.unanswered[action], command.key, answered, press);
  const others = withoutDoubt(from, action);
  // This attempt joins those in doubt only when it got no answer, now or the first time it was sent (a
  // throttled one wasn't made).
  const kept = from.doubts[action] ?? [];
  const lost = answered === false || (answered === null && press.again);
  const attempts = lost ? [...kept, { typed, version, since: readAt }].slice(-DOUBTS_KEPT) : kept;
  const state = (key: CommandKey = command): CaseActionState => ({
    commands: { ...from.commands, [action]: key },
    unanswered: doubtKey === undefined ? others.unanswered : { ...others.unanswered, [action]: doubtKey },
    doubts: doubtKey === undefined ? others.doubts : { ...others.doubts, [action]: attempts },
  });
  const settle = (result_: Result, reread: boolean, key?: CommandKey): CaseOutcome => ({
    ended: false,
    state: { ...state(key), last: { action, typed, result: result_ } },
    reread,
  });
  if (result.ok) {
    const answer = pickCase(result.data);
    return answer === null
      ? settle({ kind: "unknown" }, false)
      : settle({ kind: "done", version: answer.version }, true);
  }
  if (result.kind === "unreachable") return settle({ kind: "unknown" }, false);
  const { code, param, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return settle({ kind: "forbidden", roles: await viewerRoles(), reference }, false);
    case "VERSION_CONFLICT":
      return settle({ kind: "changed" }, true);
    case "STATE_CONFLICT":
      return settle({ kind: "state" }, true);
    case "NOT_FOUND":
      return settle({ kind: "gone" }, false);
    case "INVALID_REQUEST":
      if (param === "outcome") return settle({ kind: "outcome" }, true);
      if (param === "next_news_at") return settle({ kind: "past" }, true);
      // Words the form doesn't ask for aren't missing from it.
      if (param === "text" || (param === "message" && typed.message !== null) || param === "reason") {
        return settle({ kind: "missing", fields: [param] }, false);
      }
      return settle({ kind: "refused", reference }, false);
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body or the version), but a new key is the way out.
      return settle({ kind: "refused", reference }, false, fresh());
    default:
      return settle({ kind: "refused", reference }, false);
  }
}
