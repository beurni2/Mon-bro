// The retry of a failed indexing job on Studio's server (ai §16.2, §17; T6, T54, T57): the job put back in
// the queue, with the operator's reason, kept in its history. The server action (./actions.ts) runs it for
// the page's form (./flow.tsx).
// - One command, `retryStudioIndexingJob`, with the reason as its body (src/indexing.ts retryBody;
//   nothing is sent without one), `If-Match` the job's version as the page read it, and an
//   Idempotency-Key kept while the job, that version and the reason are the same (src/command.ts
//   keyFor): a double press or a retry after a lost answer gets the first receipt, never a second
//   retry.
// - A retry that got no answer may have been made: the page says so, and a retry with nothing changed
//   sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter), and a job found no longer failed says it may be the operator's
//   own retry.
// - VERSION_CONFLICT (the job changed since the page read it) reads the page again (`reread`), whose
//   new version the next send carries. STATE_CONFLICT (the job isn't failed any more: retried, or gone
//   stale) ends the form and reads the page again; NOT_FOUND says the job is gone (T7); FORBIDDEN
//   shows the refused state without signing out; INVALID_REQUEST naming `reason` (a reason Studio
//   took that the API refuses) marks the reason's field and gives the refusal's reference. What was
//   typed is kept on every failure. 401 ends the session, which only the caller can
//   act on.
// - The retry made reads the page again, which then shows the job back in the queue: pending, or
//   suspended while inference is stopped. The outcome says which, as the retry's answer gave it, or
//   neither when Studio couldn't read that answer.
import { randomUUID } from "node:crypto";

import { call, type IndexingJobBody } from "../../../../../../src/api.ts";
import {
  answerOf,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  pressOf,
  unansweredAfter,
  unansweredOf,
  uncertainIf,
} from "../../../../../../src/command.ts";
import { jobPath, pickJob, retryBody, type RetryTyped } from "../../../../../../src/indexing.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

/** How the last send from the form ended, when the form stays. */
export type Result =
  /** The reason the send lacked. */
  | { readonly kind: "missing" }
  /** INVALID_REQUEST naming the reason: the API refused the reason sent. */
  | { readonly kind: "refusedReason"; readonly reference: string }
  /** No answer: the retry may have been made. */
  | { readonly kind: "unknown" }
  /** VERSION_CONFLICT: the job changed since the page read it, which is read again. */
  | { readonly kind: "changed" }
  /** The job isn't there any more, or this account can't see it (T7). */
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string };

export type RetryState =
  | {
      readonly view: "form";
      /** The job the key is for: a state from another job's page sends nothing under its key. */
      readonly job: string;
      /** The key and the body (with the job and its version) it was last sent with (T54). */
      readonly command?: CommandKey;
      /** The key of an attempt that got no answer, "*" for several. */
      readonly unanswered?: string;
      /** The last send: what was typed, and how it ended. */
      readonly last?: { readonly typed: RetryTyped; readonly result: Result };
    }
  /** STATE_CONFLICT: the job isn't failed any more; `uncertain` when an attempt of this page's got no
   * answer, so the retry found may be the operator's own. */
  | { readonly view: "decided"; readonly job: string; readonly uncertain?: true }
  /** The retry made: the job back in the queue, `state` as the retry's answer gave it (none when
   * Studio couldn't read that answer, or it gave another state). */
  | { readonly view: "done"; readonly job: string; readonly state?: "pending" | "suspended" }
  | {
      readonly view: "refused";
      readonly job: string;
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    };

/** A send's result: the next state, or the session's end; and whether to read the page again. */
export type RetryOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: RetryState; readonly reread: boolean };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The page's state before its first send, for `job`. */
export const unsent = (job: string): RetryState => ({ view: "form", job });

/** The state the form was sent from, as the browser sent it back, checked before it's used: for
 * `job`, the form's key and the attempt in doubt; anything else is the state before any send. What
 * was typed comes from the form, never from here. */
export function stateOf(value: unknown, job: string): Extract<RetryState, { view: "form" }> {
  const start = { view: "form", job } as const;
  if (!isRecord(value) || value["view"] !== "form" || value["job"] !== job) return start;
  const command = commandOf(value["command"]);
  if (command === null) return start;
  return { view: "form", job, command, ...unansweredOf(value["unanswered"]) };
}

/** False for a state the page shows no form in (the retry made, the job no longer failed, the refused
 * state): a send queued behind it does nothing. */
export function fromForm(value: unknown): boolean {
  return !isRecord(value) || value["view"] === undefined || value["view"] === "form";
}

/** The version a form carries, or null for anything Studio wouldn't send. */
export function versionOf(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,8}$/u.test(value)) return null;
  return Number(value);
}

const next = (state: RetryState, reread = false): RetryOutcome => ({ ended: false, state, reread });

/** Retries `job` at `version` with what the form held. */
export async function retry(
  from: Extract<RetryState, { view: "form" }>,
  version: number,
  typed: RetryTyped,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<RetryOutcome> {
  const { job } = from;
  const kept = {
    view: "form",
    job,
    ...(from.command === undefined ? {} : { command: from.command }),
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
  } as const;
  const body = retryBody(typed);
  if (body === null) return next({ ...kept, last: { typed, result: { kind: "missing" } } });
  const command = await keyFor(from.command, await digestOf({ job, version, body }), press);
  const result = await call<IndexingJobBody>("retryStudioIndexingJob", {
    method: "post",
    path: `${jobPath(job)}/retry`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  if (result.ok) {
    const retried = pickJob(result.data);
    if (retried !== null && (retried.id !== job || retried.state === "failed")) {
      // Not this job back in the queue: nothing shows as done, and the attempt stays in doubt, so a
      // retry sends the same key and gets the same receipt.
      const unanswered = unansweredAfter(from.unanswered, command.key, false, press);
      return next({
        view: "form",
        job,
        command,
        ...unansweredOf(unanswered),
        last: { typed, result: { kind: "unknown" } },
      });
    }
    // The API recorded it (a 201 is its receipt): the page read again shows the job as it is now.
    const now = retried?.state;
    return next({ view: "done", job, ...(now === "pending" || now === "suspended" ? { state: now } : {}) }, true);
  }
  // A throttle comes before the key is looked up (src/command.ts answerOf): this attempt wasn't made,
  // and it says nothing of one in doubt before it, which stays so.
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const base = { view: "form", job, command, ...(unanswered === undefined ? {} : { unanswered }) } as const;
  const ending = (outcome: Result, reread = false, state: Extract<RetryState, { view: "form" }> = base) =>
    next({ ...state, last: { typed, result: outcome } }, reread);
  if (result.kind === "unreachable") return ending({ kind: "unknown" });
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return next({
        view: "refused",
        job,
        roles: await viewerRoles(),
        reference,
        ...uncertainIf(unanswered !== undefined),
      });
    case "STATE_CONFLICT":
      // `unanswered` here is an earlier attempt still in doubt (this answer settled its own key).
      return next({ view: "decided", job, ...uncertainIf(unanswered !== undefined) }, true);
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
