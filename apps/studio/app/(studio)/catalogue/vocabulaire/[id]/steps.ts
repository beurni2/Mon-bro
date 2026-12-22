// S02 / Vocabulaire / Terme's retirement on Studio's server (handoff 4's F22; ai §16.2, §17; T6, T54):
// retire the term with the operator's reason. The server action (./actions.ts) runs it for the page's
// form (./flow.tsx).
// - One command, `retireStudioVocabularyTerm`, with `If-Match` the term's version as the page read it,
//   and an Idempotency-Key kept while the term, that version and the reason are the same
//   (src/command.ts keyFor): a double press or a retry after a lost answer gets the first receipt,
//   never a second retirement.
// - A retirement that got no answer may have been made: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter), and a term found retired says it may be the operator's own.
// - VERSION_CONFLICT (the term changed since the page read it) reads the page again (`reread`), so the
//   term and its history shown are the API's now; what was typed is kept on every failure.
//   STATE_CONFLICT (the term is retired already) ends the form; NOT_FOUND says the term is gone (T7);
//   FORBIDDEN shows the refused state without signing out; INVALID_REQUEST naming `reason` (a reason
//   Studio took that the API refuses) marks the reason's field and gives the refusal's reference. 401
//   ends the session, which only the caller can act on.
// - The retirement made reads the page again, which then shows the term retired with its history.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type VocabularyTermBody } from "../../../../../src/api.ts";
import {
  answerOf,
  commandOf,
  digestOf,
  keyFor,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../../src/command.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { pickTerm, retireBody, termPath, type RetireTyped } from "../../../../../src/vocabulary.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** How the last send from the form ended, when the form stays. */
export type Result =
  /** The reason the send lacked. */
  | { readonly kind: "missing" }
  /** INVALID_REQUEST naming the reason: the API refused the reason sent. */
  | { readonly kind: "refusedReason"; readonly reference: string }
  /** No answer: the retirement may have been made. */
  | { readonly kind: "unknown" }
  /** VERSION_CONFLICT: the term changed since the page read it, which is read again. */
  | { readonly kind: "changed" }
  /** The term isn't there any more, or this account can't see it (T7). */
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string };

export type RetireState =
  | {
      readonly view: "form";
      /** The term the key is for: a state from another term's page sends nothing under its key. */
      readonly term: string;
      /** The key and the body (with the version) it was last sent with (T54); none before a send. */
      readonly command?: CommandKey;
      /** The key of an attempt that got no answer, "*" for several. */
      readonly unanswered?: string;
      /** The last send: what was typed, and how it ended. */
      readonly last?: { readonly typed: RetireTyped; readonly result: Result };
    }
  /** STATE_CONFLICT: the term is retired already; `uncertain` when an attempt of this page's got no
   * answer, so the retirement found may be the operator's own. */
  | { readonly view: "decided"; readonly term: string; readonly uncertain?: true }
  /** The retirement made: who and when, in words ("Ben · 2 décembre à 08:40"), or null when Studio
   * couldn't read them from the answer. */
  | { readonly view: "done"; readonly term: string; readonly recorded: string | null }
  | {
      readonly view: "refused";
      readonly term: string;
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A send's result: the next state, or the session's end; and whether to read the page again. */
export type RetireOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: RetireState; readonly reread: boolean };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The page's state before its first send, for `term`. */
export const unsent = (term: string): RetireState => ({ view: "form", term });

/** The state the form was sent from, as the browser sent it back, checked before it's used: for
 * `term`, the form's key and the attempt in doubt; anything else is the state before any send. What
 * was typed comes from the form, never from here. */
export function stateOf(value: unknown, term: string): Extract<RetireState, { view: "form" }> {
  const start = { view: "form", term } as const;
  if (!isRecord(value) || value["view"] !== "form" || value["term"] !== term) return start;
  const command = commandOf(value["command"]);
  if (command === null) return start;
  return { view: "form", term, command, ...unansweredOf(value["unanswered"]) };
}

/** False for a state the page shows no form in (the retirement made, the term retired meanwhile, the
 * refused state): a send queued behind it does nothing. */
export function fromForm(value: unknown): boolean {
  return !isRecord(value) || value["view"] === undefined || value["view"] === "form";
}

/** The version a form carries, or null for anything Studio wouldn't send. */
export function versionOf(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,8}$/u.test(value)) return null;
  return Number(value);
}

const next = (state: RetireState, reread = false): RetireOutcome => ({ ended: false, state, reread });

/** Retires `term` at `version` with what the form held. */
export async function retire(
  from: Extract<RetireState, { view: "form" }>,
  version: number,
  typed: RetireTyped,
  token: string,
  mock: string | undefined,
): Promise<RetireOutcome> {
  const { term } = from;
  const kept = {
    view: "form",
    term,
    ...(from.command === undefined ? {} : { command: from.command }),
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
  } as const;
  const body = retireBody(typed);
  if (body === null) return next({ ...kept, last: { typed, result: { kind: "missing" } } });
  const current = from.command ?? { key: randomUUID(), sentFor: null };
  const command = keyFor(current, await digestOf({ term, version, body }), randomUUID);
  const result = await call<VocabularyTermBody>("retireStudioVocabularyTerm", {
    method: "post",
    path: `${termPath(term)}/retirement`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  if (result.ok) {
    const retired = pickTerm(result.data);
    if (retired !== null && (retired.id !== term || retired.status !== "retired")) {
      // Not this term's retirement: nothing shows as done, and the attempt stays in doubt, so a retry
      // sends the same key and gets the same receipt.
      const unanswered = unansweredAfter(from.unanswered, command.key, false);
      return next({
        view: "form",
        term,
        command,
        ...unansweredOf(unanswered),
        last: { typed, result: { kind: "unknown" } },
      });
    }
    // The API recorded it (a 201 is its receipt): an answer Studio can't read still says so, without
    // who and when, and the page read again shows the term as it is now.
    const recorded =
      retired === null
        ? null
        : t("vocabulary.retire.recorded", {
            who: retired.savedBy ?? t("vocabulary.unnamed"),
            when: formatDateTime(retired.savedAt, { now: retired.savedAt }),
          });
    return next({ view: "done", term, recorded }, true);
  }
  // A throttle comes before the key is looked up (src/command.ts answerOf): this attempt wasn't
  // made, and it says nothing of one in doubt before it, which stays so.
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result));
  const base = { view: "form", term, command, ...(unanswered === undefined ? {} : { unanswered }) } as const;
  const ending = (outcome: Result, reread = false, state: Extract<RetireState, { view: "form" }> = base) =>
    next({ ...state, last: { typed, result: outcome } }, reread);
  if (result.kind === "unreachable") return ending({ kind: "unknown" });
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return next({ view: "refused", term, roles: await viewerRoles(), reference });
    case "STATE_CONFLICT":
      // `unanswered` here is an earlier attempt still in doubt (this answer settled its own key).
      return next({ view: "decided", term, ...(unanswered === undefined ? {} : { uncertain: true }) }, true);
    case "VERSION_CONFLICT":
      return ending({ kind: "changed" }, true);
    case "NOT_FOUND":
      return ending({ kind: "gone" });
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body), but a new key is the way out.
      return ending({ kind: "refused", reference }, false, { ...base, command: { key: randomUUID(), sentFor: null } });
    case "INVALID_REQUEST":
      if (result.error.param === "reason") return ending({ kind: "refusedReason", reference });
      return ending({ kind: "refused", reference });
    default:
      return ending({ kind: "refused", reference });
  }
}
